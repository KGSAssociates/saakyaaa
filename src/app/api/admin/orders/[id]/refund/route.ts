import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { getStripe } from "@/lib/server/stripe";
import { restockOrderItems } from "@/lib/server/orders";
import { dollarsToCents } from "@/lib/money";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

// Issues a Stripe refund (full or partial). The payment record is updated by the charge.refunded webhook.
// Optionally returns refunded goods to stock: body.restock = [{ productId, qty }].
export async function POST(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const p = (await adminDb().collection("payments").doc(id).get()).data();
  if (!p || !p.paymentIntentId || !["paid", "partially_refunded"].includes(p.status)) {
    return NextResponse.json({ error: "Only paid orders can be refunded" }, { status: 409 });
  }
  const remaining = p.amountMinor - (p.refundAmountMinor ?? 0);
  let amount = remaining;
  if (body.amount !== undefined && body.amount !== "") {
    const c = dollarsToCents(body.amount);
    if (c === null || c < 1 || c > remaining) return NextResponse.json({ error: "Invalid refund amount" }, { status: 400 });
    amount = c;
  }
  const restock = Array.isArray(body.restock)
    ? body.restock
        .map((r: { productId?: unknown; qty?: unknown }) => ({ productId: String(r.productId || ""), qty: Number(r.qty) }))
        .filter((r: { productId: string; qty: number }) => r.productId && r.qty > 0)
    : [];
  if (restock.some((r: { qty: number }) => !Number.isInteger(r.qty))) return NextResponse.json({ error: "Restock quantities must be whole numbers" }, { status: 400 });

  try {
    await getStripe().refunds.create(
      { payment_intent: p.paymentIntentId, amount },
      { idempotencyKey: `refund_${id}_${p.refundAmountMinor ?? 0}_${amount}` },
    );
  } catch (e) {
    console.error("Refund error:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Stripe could not process the refund" }, { status: 502 });
  }
  if (restock.length) {
    const r = await restockOrderItems(id, restock, auth.user.email);
    if (!r.ok) return NextResponse.json({ ok: true, warning: `Refund issued, but stock was not updated: ${r.error}` });
  }
  return NextResponse.json({ ok: true });
}
