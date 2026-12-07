import "server-only";
import Stripe from "stripe";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { CURRENCY } from "@/lib/money";

let client: Stripe | null = null;

/** Test seam: the automated suite injects a stand-in so no network call to Stripe is made. */
export function __setStripeForTests(c: unknown) {
  if (process.env.NODE_ENV === "production") throw new Error("not available in production");
  client = c as Stripe | null;
}

export function getStripe(): Stripe {
  if (client) return client;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
  if (!client) client = new Stripe(key, { maxNetworkRetries: 2 });
  return client;
}

/**
 * Returns the PaymentIntent for an order, creating it once (idempotent) if missing.
 * The amount comes from the payment record written by the server, never from the client.
 */
export async function ensureIntent(
  orderId: string,
  info: { amountMinor: number; orderRef: string; userId: string; email: string },
): Promise<Stripe.PaymentIntent> {
  const stripe = getStripe();
  const paymentRef = adminDb().collection("payments").doc(orderId);
  const existingId = (await paymentRef.get()).data()?.paymentIntentId as string | null | undefined;
  if (existingId) return stripe.paymentIntents.retrieve(existingId);

  const intent = await stripe.paymentIntents.create(
    {
      amount: info.amountMinor,
      currency: CURRENCY,
      automatic_payment_methods: { enabled: true },
      receipt_email: info.email,
      description: `Saakya order ${info.orderRef}`,
      metadata: { orderId, orderRef: info.orderRef, userId: info.userId },
    },
    { idempotencyKey: `intent_${orderId}` },
  );
  await paymentRef.update({ paymentIntentId: intent.id, updatedAt: FieldValue.serverTimestamp() });
  return intent;
}
