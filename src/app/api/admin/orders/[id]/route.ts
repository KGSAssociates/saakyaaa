import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { plain } from "@/lib/server/serialize";
import { ORDER_STATUSES, canSetOrderStatus, type OrderStatus, type PaymentStatus } from "@/lib/payment-state";
import { applyPaymentChange } from "@/lib/server/orders";
import { getStripe } from "@/lib/server/stripe";
import { str } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const db = adminDb();
  const [o, p] = await Promise.all([db.collection("orders").doc(id).get(), db.collection("payments").doc(id).get()]);
  if (!o.exists) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  return NextResponse.json({ order: plain(o.data(), o.id), payment: p.exists ? plain(p.data(), p.id) : null });
}

// Fulfilment status (separate from payment status). Cancelling an unpaid order also releases its stock.
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const next = body.status as OrderStatus;
  if (!ORDER_STATUSES.includes(next)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  const db = adminDb();
  const [o, p] = await Promise.all([db.collection("orders").doc(id).get(), db.collection("payments").doc(id).get()]);
  if (!o.exists || !p.exists) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const order = o.data()!;
  const payment = p.data()!;
  if (!canSetOrderStatus(order.status, next, payment.status as PaymentStatus)) {
    return NextResponse.json({ error: `Cannot move an order from ${order.status} to ${next} (payment: ${payment.status})` }, { status: 409 });
  }
  if (next === "cancelled" && ["pending", "failed"].includes(payment.status)) {
    try {
      if (payment.paymentIntentId) {
        const pi = await getStripe().paymentIntents.cancel(payment.paymentIntentId);
        if (pi.status !== "canceled") return NextResponse.json({ error: "Payment is in progress" }, { status: 409 });
      }
    } catch {
      return NextResponse.json({ error: "Payment is in progress; try again shortly" }, { status: 409 });
    }
    await applyPaymentChange({ orderId: id, status: "cancelled", failureReason: "Cancelled by administrator" });
  }
  await db.collection("orders").doc(id).update({
    status: next,
    adminNote: str(body.note, 500) || order.adminNote || "",
    needsReview: false,
    statusHistory: FieldValue.arrayUnion({ status: next, by: auth.user.email, at: Date.now() }),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return NextResponse.json({ ok: true });
}
