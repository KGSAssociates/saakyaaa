import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { adminDb } from "@/lib/server/firebase-admin";
import { getStripe } from "@/lib/server/stripe";
import { applyPaymentChange, issueAutoRefund, type Change } from "@/lib/server/orders";
import { sendOrderConfirmation } from "@/lib/server/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function orderIdFor(paymentIntentId?: string) {
  if (!paymentIntentId) return undefined;
  const q = await adminDb().collection("payments").where("paymentIntentId", "==", paymentIntentId).limit(1).get();
  return q.docs[0]?.id;
}

const piId = (v: string | Stripe.PaymentIntent | null | undefined) => (typeof v === "string" ? v : v?.id);

// Translate a Stripe event into a normalized change. Returns null for ignored events.
function toChange(event: Stripe.Event): Change | null {
  const base = { eventId: event.id, eventType: event.type, eventCreated: event.created };
  switch (event.type) {
    case "payment_intent.succeeded": {
      const pi = event.data.object as Stripe.PaymentIntent;
      return { ...base, orderId: pi.metadata?.orderId, paymentIntentId: pi.id, status: "paid", amountMinor: pi.amount_received, currency: pi.currency };
    }
    case "payment_intent.payment_failed": {
      const pi = event.data.object as Stripe.PaymentIntent;
      return { ...base, orderId: pi.metadata?.orderId, paymentIntentId: pi.id, status: "failed", failureReason: pi.last_payment_error?.message || pi.last_payment_error?.code || "Payment failed" };
    }
    case "payment_intent.canceled": {
      const pi = event.data.object as Stripe.PaymentIntent;
      return { ...base, orderId: pi.metadata?.orderId, paymentIntentId: pi.id, status: "cancelled", failureReason: pi.cancellation_reason || null };
    }
    case "charge.refunded": {
      const c = event.data.object as Stripe.Charge;
      return { ...base, paymentIntentId: piId(c.payment_intent), refundedMinor: c.amount_refunded };
    }
    default:
      return null;
  }
}

// The webhook is the ONLY thing that confirms a payment (and therefore an order / inventory deduction).
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret || !signature) return NextResponse.json({ error: "Webhook not configured" }, { status: 400 });

  const rawBody = await request.text(); // signature verification needs the exact raw body
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  const change = toChange(event);
  if (!change) return NextResponse.json({ received: true });
  try {
    const outcome = await applyPaymentChange(change);
    // Side effects run after the transaction commits. Both are idempotent and retried by the sweeper if they fail,
    // so a failure here must not make Stripe re-deliver an event that was already applied.
    const orderId = change.orderId ?? (await orderIdFor(change.paymentIntentId));
    if (orderId && outcome === "refund_required") await issueAutoRefund(orderId).catch(() => {});
    if (orderId && outcome === "applied:paid") await sendOrderConfirmation(orderId).catch(() => {});
    return NextResponse.json({ received: true });
  } catch (error) {
    // Non-2xx makes Stripe retry; the transaction guarantees nothing was half-applied.
    console.error("Webhook processing error:", event.id, event.type, error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
