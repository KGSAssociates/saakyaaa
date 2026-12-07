import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireUser } from "@/lib/server/auth";
import { rateLimit, str, EMAIL_RE } from "@/lib/server/rate-limit";
import { normalizeLines } from "@/lib/orders";
import {
  createIntentOrRelease,
  createOrderWithReservation,
  reopenReservation,
  sweepExpiredReservations,
  orderIdentity,
} from "@/lib/server/orders";
import { loadOwnedOrder, publicOrder } from "@/lib/server/order-access";
import { ensureIntent } from "@/lib/server/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Creates the order (pending / unpaid), reserves stock and creates the Stripe PaymentIntent.
// Prices and totals are computed here from the database; the client only sends product ids + quantities.
export async function POST(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth.response) return auth.response;
  const { user } = auth;
  const limited = rateLimit(request, "checkout", 10, 60_000, user.uid);
  if (limited) return limited;

  let body: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const idempotencyKey = str(body.idempotencyKey, 100);
  const customer = { name: str(body.customer?.name, 120), email: str(body.customer?.email, 200).toLowerCase(), phone: str(body.customer?.phone, 40) };
  const a = body.address || {};
  const address = {
    line1: str(a.line1, 160),
    line2: str(a.line2, 160),
    city: str(a.city, 80),
    state: str(a.state, 80),
    postalCode: str(a.postalCode, 20),
    country: str(a.country, 80),
  };
  const lines = normalizeLines(body.items);

  if (idempotencyKey.length < 8) return NextResponse.json({ error: "Missing checkout details" }, { status: 400 });
  if (!customer.name || customer.phone.length < 5 || !EMAIL_RE.test(customer.email)) {
    return NextResponse.json({ error: "A valid name, email and phone number are required" }, { status: 400 });
  }
  if (!address.line1 || !address.city || !address.postalCode || !address.country) {
    return NextResponse.json({ error: "Please complete the delivery address" }, { status: 400 });
  }

  try {
    await sweepExpiredReservations(10).catch(() => {}); // free stock from abandoned checkouts first
    const created = await createOrderWithReservation({
      uid: user.uid,
      idempotencyKey,
      lines,
      customer,
      address,
      notes: str(body.notes, 1000),
    });
    if (!created.ok) return NextResponse.json({ error: created.error }, { status: created.status });

    if (!created.existing) {
      const { orderId } = orderIdentity(user.uid, idempotencyKey);
      const order = (await adminDb().collection("orders").doc(orderId).get()).data()!;
      await createIntentOrRelease(orderId, {
        amountMinor: order.totalCents,
        orderRef: created.orderRef,
        userId: user.uid,
        email: customer.email,
      });
    }
    return NextResponse.json({ orderRef: created.orderRef });
  } catch (error) {
    console.error("Checkout error:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Unable to start payment. Please try again." }, { status: 500 });
  }
}

// Summary + PaymentIntent client secret for an unpaid order owned by the caller (retry-safe).
export async function GET(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth.response) return auth.response;
  await sweepExpiredReservations(10).catch(() => {}); // an overdue reservation must not be payable
  const found = await loadOwnedOrder(request.nextUrl.searchParams.get("ref") || "", auth.user);
  if (!found || !found.payment) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const { id, order, payment } = found;
  const summary = publicOrder(id, order, payment);

  try {
    if (!["pending", "failed"].includes(payment.status)) return NextResponse.json({ state: payment.status, ...summary });

    if (order.inventoryState === "released" && payment.status === "failed") {
      const reopened = await reopenReservation(id);
      if (!reopened.ok) return NextResponse.json({ state: "unavailable", error: reopened.error, ...summary });
    }
    if (order.inventoryState === "released" && payment.status === "pending") {
      return NextResponse.json({ state: "closed", ...summary });
    }
    const intent = await ensureIntent(id, {
      amountMinor: payment.amountMinor,
      orderRef: order.orderRef,
      userId: order.userId,
      email: order.customer?.email,
    });
    if (intent.status === "succeeded" || intent.status === "processing") return NextResponse.json({ state: "processing", ...summary });
    if (intent.status === "canceled" || !intent.client_secret) return NextResponse.json({ state: "closed", ...summary });
    return NextResponse.json({
      state: "payable",
      clientSecret: intent.client_secret,
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || "",
      ...summary,
    });
  } catch (error) {
    console.error("Intent load error:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Unable to load payment form" }, { status: 500 });
  }
}
