import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { loadOwnedOrder } from "@/lib/server/order-access";
import { applyPaymentChange } from "@/lib/server/orders";
import { getStripe } from "@/lib/server/stripe";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

// Owner abandons an unpaid order: cancels the PaymentIntent and releases the reserved stock.
export async function POST(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth.response) return auth.response;
  const limited = rateLimit(request, "cancel", 20, 60_000, auth.user.uid);
  if (limited) return limited;
  const body = await request.json().catch(() => ({}));
  const found = await loadOwnedOrder(String(body.ref || ""), auth.user);
  if (!found || !found.payment) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (!["pending", "failed"].includes(found.payment.status)) {
    return NextResponse.json({ error: "This order can no longer be cancelled" }, { status: 409 });
  }
  try {
    if (found.payment.paymentIntentId) {
      const pi = await getStripe().paymentIntents.cancel(found.payment.paymentIntentId);
      if (pi.status !== "canceled") return NextResponse.json({ error: "Payment is already in progress" }, { status: 409 });
    }
    await applyPaymentChange({ orderId: found.id, status: "cancelled", failureReason: "Cancelled by customer" });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Cancel error:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Unable to cancel this order right now" }, { status: 409 });
  }
}
