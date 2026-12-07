import "server-only";
import { createHash } from "crypto";
import { FieldValue, Timestamp, type Transaction } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { getStripe, ensureIntent } from "@/lib/server/stripe";
import { CURRENCY } from "@/lib/money";
import { type CartLine, type PricedProduct, priceOrder } from "@/lib/orders";
import { type OrderStatus, type PaymentStatus, planPayment } from "@/lib/payment-state";

export const RESERVATION_MINUTES = 30;
export const ORDER_REF_RE = /^SK-[0-9A-F]{10}$/;

const reservationExpiry = () => Timestamp.fromMillis(Date.now() + RESERVATION_MINUTES * 60_000);

export type CustomerInfo = { name: string; email: string; phone: string };
export type AddressInfo = { line1: string; line2: string; city: string; state: string; postalCode: string; country: string };

export function orderIdentity(uid: string, idempotencyKey: string) {
  const hash = createHash("sha256").update(`${uid}:${idempotencyKey}`).digest("hex");
  return { orderId: `ord_${hash.slice(0, 24)}`, orderRef: `SK-${hash.slice(0, 10).toUpperCase()}` };
}

function toPriced(id: string, d: FirebaseFirestore.DocumentData | undefined): PricedProduct | null {
  if (!d) return null;
  return {
    id,
    name: d.name,
    image: d.image || "",
    priceCents: typeof d.priceCents === "number" ? d.priceCents : null,
    stock: d.stock ?? 0,
    reserved: d.reserved ?? 0,
    status: d.status,
    available: d.available !== false,
  };
}

export type CreateResult =
  | { ok: true; orderRef: string; existing: boolean }
  | { ok: false; error: string; status: number };

/**
 * Prices the cart from the database and reserves stock in ONE transaction, so concurrent
 * orders can never reserve more than is available. Order + payment records are created atomically.
 */
export async function createOrderWithReservation(args: {
  uid: string;
  idempotencyKey: string;
  lines: CartLine[];
  customer: CustomerInfo;
  address: AddressInfo;
  notes: string;
}): Promise<CreateResult> {
  const db = adminDb();
  const { orderId, orderRef } = orderIdentity(args.uid, args.idempotencyKey);
  const orderDoc = db.collection("orders").doc(orderId);
  const paymentDoc = db.collection("payments").doc(orderId);

  try {
    await db.runTransaction(async (tx) => {
      if ((await tx.get(paymentDoc)).exists) throw new Error("EXISTS");
      const refs = args.lines.map((l) => db.collection("products").doc(l.productId));
      const snaps = refs.length ? await tx.getAll(...refs) : [];
      const products = new Map<string, PricedProduct>();
      snaps.forEach((s) => {
        const p = toPriced(s.id, s.data());
        if (p) products.set(s.id, p);
      });
      const priced = priceOrder(args.lines, products);
      if (!priced.ok) throw Object.assign(new Error(priced.error), { code: "INVALID" });

      for (const line of priced.lines) {
        tx.update(db.collection("products").doc(line.productId), {
          reserved: FieldValue.increment(line.qty),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      tx.create(orderDoc, {
        orderRef,
        userId: args.uid,
        items: priced.lines,
        itemCount: priced.lines.reduce((s, l) => s + l.qty, 0),
        subtotalCents: priced.subtotalCents,
        discountCents: priced.discountCents,
        totalCents: priced.totalCents,
        currency: CURRENCY.toUpperCase(),
        customer: args.customer,
        address: args.address,
        notes: args.notes,
        status: "pending" satisfies OrderStatus,
        paymentStatus: "pending" satisfies PaymentStatus,
        inventoryState: "reserved",
        reservationExpiresAt: reservationExpiry(),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(paymentDoc, {
        orderId,
        orderRef,
        userId: args.uid,
        provider: "stripe",
        transactionRef: `TXN-${orderRef}`,
        amountMinor: priced.totalCents,
        currency: CURRENCY.toUpperCase(),
        status: "pending",
        refundAmountMinor: 0,
        paymentIntentId: null,
        failureReason: null,
        lastEventCreated: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
  } catch (e) {
    const err = e as { message?: string; code?: unknown };
    if (err.message === "EXISTS") return { ok: true, orderRef, existing: true };
    if (err.code === "INVALID") return { ok: false, error: err.message || "Invalid order", status: 409 };
    throw e;
  }

  return { ok: true, orderRef, existing: false };
}

export async function createIntentOrRelease(orderId: string, info: Parameters<typeof ensureIntent>[1]) {
  try {
    return await ensureIntent(orderId, info);
  } catch (e) {
    // Stripe unreachable: give the stock back instead of holding it for 30 minutes.
    await applyPaymentChange({ orderId, status: "cancelled", failureReason: "Unable to start payment" }).catch(() => {});
    throw e;
  }
}

export interface Change {
  orderId?: string;
  paymentIntentId?: string;
  status?: PaymentStatus;
  failureReason?: string | null;
  amountMinor?: number;
  currency?: string;
  refundedMinor?: number;
  eventId?: string;
  eventType?: string;
  eventCreated?: number;
}

/**
 * Single place where payment state, order status and inventory change together, in one transaction.
 * Used by the Stripe webhook (authoritative), cancellation and expiry. Replays are no-ops.
 * Returns an outcome string; "refund_required" means the customer paid but the goods can no longer
 * be supplied (reservation expired and stock gone, or order already cancelled): caller must refund.
 */
export async function applyPaymentChange(change: Change): Promise<string> {
  const db = adminDb();
  let orderId = change.orderId;
  if (!orderId && change.paymentIntentId) {
    const q = await db.collection("payments").where("paymentIntentId", "==", change.paymentIntentId).limit(1).get();
    orderId = q.docs[0]?.id;
  }
  const eventRef = change.eventId ? db.collection("stripe_events").doc(change.eventId) : null;

  return db.runTransaction(async (tx: Transaction) => {
    if (eventRef && (await tx.get(eventRef)).exists) return "duplicate";

    let outcome = "ignored";
    if (orderId) {
      const paymentRef = db.collection("payments").doc(orderId);
      const orderRef = db.collection("orders").doc(orderId);
      const [paymentSnap, orderSnap] = await Promise.all([tx.get(paymentRef), tx.get(orderRef)]);
      if (!paymentSnap.exists || !orderSnap.exists) {
        outcome = "unknown_order";
      } else {
        const p = paymentSnap.data()!;
        const o = orderSnap.data()!;
        const current = p.status as PaymentStatus;
        const items = (o.items || []) as { productId: string; qty: number }[];
        const invState = (o.inventoryState || "reserved") as "reserved" | "committed" | "released";
        const update: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
        const orderUpdate: Record<string, unknown> = {};
        let next: PaymentStatus | undefined = change.status;

        // Never confirm if Stripe's amount/currency disagree with what the server priced.
        if (
          next === "paid" &&
          ((change.amountMinor !== undefined && change.amountMinor !== p.amountMinor) ||
            (change.currency !== undefined && change.currency.toUpperCase() !== p.currency))
        ) {
          next = undefined;
          update.needsReview = true;
          orderUpdate.needsReview = true;
          update.failureReason = "Amount or currency mismatch";
          outcome = "amount_mismatch";
        }
        if (change.paymentIntentId && !p.paymentIntentId) update.paymentIntentId = change.paymentIntentId;

        if (change.refundedMinor !== undefined) {
          // Stripe reports the cumulative refunded amount: replay-safe and order-independent.
          const refunded = Math.max(change.refundedMinor, p.refundAmountMinor ?? 0);
          update.refundAmountMinor = refunded;
          next = refunded >= p.amountMinor ? "refunded" : "partially_refunded";
        }

        // All reads first (Firestore requirement): products are read only when stock may move.
        const mayMoveStock =
          items.length > 0 &&
          !!next &&
          next !== current &&
          ((next === "paid" && invState !== "committed") ||
            ((next === "failed" || next === "cancelled" || next === "expired") && invState === "reserved"));
        const productSnaps = mayMoveStock ? await tx.getAll(...items.map((i) => db.collection("products").doc(i.productId))) : [];

        const plan = planPayment({
          current,
          next: next ?? current,
          inventoryState: invState,
          orderStatus: o.status as OrderStatus,
          items: items.map((item, i) => {
            const d = productSnaps[i]?.data();
            return { qty: item.qty, free: d ? (d.stock ?? 0) - (d.reserved ?? 0) : null };
          }),
        });

        if (plan.move && next) {
          update.status = next;
          if (next === "paid") {
            update.paidAt = FieldValue.serverTimestamp();
            update.failureReason = null;
          }
          if (next === "failed" || next === "cancelled" || next === "expired") update.failureReason = change.failureReason ?? null;
          if (next === "refunded" || next === "partially_refunded") update.refundedAt = FieldValue.serverTimestamp();
          orderUpdate.paymentStatus = next;
          orderUpdate.status = plan.orderStatus;

          if (plan.refundRequired) {
            update.refundState = "required";
            update.failureReason = "Paid after the reservation ended and the items could not be supplied. Automatic refund queued.";
            orderUpdate.refundRequired = true;
            orderUpdate.inventoryState = "released";
          }

          if (plan.action !== "none") {
            items.forEach((item, i) => {
              const snap = productSnaps[i];
              if (!snap?.exists) return; // product hard-deleted; order keeps its own snapshot
              const d = snap.data()!;
              if (plan.action === "release") {
                tx.update(snap.ref, { reserved: Math.max(0, (d.reserved ?? 0) - item.qty), updatedAt: FieldValue.serverTimestamp() });
              } else if (plan.action === "commit") {
                tx.update(snap.ref, {
                  stock: Math.max(0, (d.stock ?? 0) - item.qty),
                  reserved: Math.max(0, (d.reserved ?? 0) - item.qty),
                  updatedAt: FieldValue.serverTimestamp(),
                });
              } else {
                // recommit: planPayment verified every line has enough free stock
                tx.update(snap.ref, { stock: (d.stock ?? 0) - item.qty, updatedAt: FieldValue.serverTimestamp() });
              }
              if (plan.action === "commit" || plan.action === "recommit") {
                tx.create(db.collection("stock_movements").doc(), {
                  productId: item.productId,
                  productName: d.name,
                  delta: -item.qty,
                  reason: "sale",
                  orderRef: o.orderRef,
                  createdAt: FieldValue.serverTimestamp(),
                });
              }
            });
            orderUpdate.inventoryState = plan.action === "release" ? "released" : "committed";
          }
          outcome = plan.refundRequired ? "refund_required" : `applied:${next}`;
        } else if (outcome === "ignored") {
          outcome = next ? "stale" : "noop";
        }
        if (change.eventCreated) update.lastEventCreated = Math.max(p.lastEventCreated ?? 0, change.eventCreated);
        tx.update(paymentRef, update);
        if (Object.keys(orderUpdate).length) tx.update(orderRef, { ...orderUpdate, updatedAt: FieldValue.serverTimestamp() });
      }
    }
    if (eventRef) {
      tx.create(eventRef, {
        type: change.eventType ?? null,
        created: change.eventCreated ?? null,
        processedAt: FieldValue.serverTimestamp(),
        orderId: orderId ?? null,
        outcome,
      });
    }
    return outcome;
  });
}

/**
 * Refunds a payment that cannot be fulfilled. Runs after the webhook transaction (Stripe call can't be
 * part of it); the idempotency key makes retries safe and `refundState` lets the sweeper retry failures.
 */
export async function issueAutoRefund(orderId: string): Promise<boolean> {
  const db = adminDb();
  const ref = db.collection("payments").doc(orderId);
  const p = (await ref.get()).data();
  if (!p || p.refundState !== "required" || !p.paymentIntentId) return false;
  const remaining = p.amountMinor - (p.refundAmountMinor ?? 0);
  if (remaining <= 0) return true;
  try {
    await getStripe().refunds.create(
      { payment_intent: p.paymentIntentId, amount: remaining, reason: "requested_by_customer", metadata: { orderId, cause: "unfulfillable" } },
      { idempotencyKey: `autorefund_${orderId}` },
    );
    await ref.update({ refundState: "requested", updatedAt: FieldValue.serverTimestamp() });
    return true;
  } catch (e) {
    console.error("Auto-refund failed (will retry):", orderId, e instanceof Error ? e.message : "unknown");
    return false;
  }
}

export async function retryPendingRefunds(limit = 20): Promise<number> {
  const q = await adminDb().collection("payments").where("refundState", "==", "required").limit(limit).get();
  let n = 0;
  for (const d of q.docs) if (await issueAutoRefund(d.id)) n++;
  return n;
}

/** Puts refunded goods back on the shelf. Idempotent per product: cannot restock more than was sold. */
export async function restockOrderItems(
  orderId: string,
  requests: { productId: string; qty: number }[],
  by: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = adminDb();
  try {
    await db.runTransaction(async (tx) => {
      const orderRef = db.collection("orders").doc(orderId);
      const o = (await tx.get(orderRef)).data();
      if (!o) throw Object.assign(new Error("Order not found"), { code: "BAD" });
      if (o.inventoryState !== "committed") throw Object.assign(new Error("Only orders whose stock was deducted can be restocked"), { code: "BAD" });
      const sold = new Map<string, number>((o.items as { productId: string; qty: number }[]).map((i) => [i.productId, i.qty]));
      const restocked: Record<string, number> = { ...(o.restocked || {}) };
      const wanted = requests.filter((r) => r.qty > 0);
      for (const r of wanted) {
        if (!Number.isInteger(r.qty) || r.qty > (sold.get(r.productId) ?? 0) - (restocked[r.productId] ?? 0)) {
          throw Object.assign(new Error("Restock quantity exceeds what was sold on this order"), { code: "BAD" });
        }
      }
      const snaps = wanted.length ? await tx.getAll(...wanted.map((r) => db.collection("products").doc(r.productId))) : [];
      wanted.forEach((r, i) => {
        restocked[r.productId] = (restocked[r.productId] ?? 0) + r.qty;
        const d = snaps[i].data();
        if (!snaps[i].exists || !d) return;
        tx.update(snaps[i].ref, { stock: FieldValue.increment(r.qty), updatedAt: FieldValue.serverTimestamp() });
        tx.create(db.collection("stock_movements").doc(), {
          productId: r.productId, productName: d.name, delta: r.qty, reason: "refund restock", orderRef: o.orderRef, by, createdAt: FieldValue.serverTimestamp(),
        });
      });
      tx.update(orderRef, { restocked, updatedAt: FieldValue.serverTimestamp() });
    });
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "BAD") return { ok: false, error: (e as Error).message };
    throw e;
  }
}

/** Re-reserves stock for a failed attempt that is being retried (its reservation was released). */
export async function reopenReservation(orderId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = adminDb();
  try {
    await db.runTransaction(async (tx) => {
      const orderRef = db.collection("orders").doc(orderId);
      const o = (await tx.get(orderRef)).data();
      if (!o || o.inventoryState !== "released" || o.paymentStatus !== "failed") return;
      const items = o.items as { productId: string; qty: number }[];
      const snaps = await tx.getAll(...items.map((i) => db.collection("products").doc(i.productId)));
      const products = new Map<string, PricedProduct>();
      snaps.forEach((s) => {
        const p = toPriced(s.id, s.data());
        if (p) products.set(s.id, p);
      });
      // Re-check availability only (price is locked on the order and the PaymentIntent).
      for (const item of items) {
        const p = products.get(item.productId);
        if (!p || p.status !== "active" || p.stock - p.reserved < item.qty) {
          throw Object.assign(new Error(`${item.productId}`), { code: "UNAVAILABLE" });
        }
      }
      items.forEach((item) =>
        tx.update(db.collection("products").doc(item.productId), { reserved: FieldValue.increment(item.qty) }),
      );
      tx.update(orderRef, { inventoryState: "reserved", reservationExpiresAt: reservationExpiry(), updatedAt: FieldValue.serverTimestamp() });
    });
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "UNAVAILABLE") {
      return { ok: false, error: "Some items are no longer available in the requested quantity. Please review your cart." };
    }
    throw e;
  }
}

/** Expires unpaid orders whose reservation window passed and returns their stock. Safe to run often. */
export async function sweepExpiredReservations(limit = 25): Promise<number> {
  const db = adminDb();
  const q = await db
    .collection("orders")
    .where("inventoryState", "==", "reserved")
    .where("reservationExpiresAt", "<=", Timestamp.now())
    .limit(limit)
    .get();
  let n = 0;
  for (const doc of q.docs) {
    const o = doc.data();
    if (!["pending", "failed", "processing"].includes(o.paymentStatus)) continue;
    const paymentIntentId = (await db.collection("payments").doc(doc.id).get()).data()?.paymentIntentId;
    if (paymentIntentId) {
      try {
        const pi = await getStripe().paymentIntents.cancel(paymentIntentId);
        if (pi.status !== "canceled") continue;
      } catch {
        continue; // already succeeded/processing: the webhook is authoritative
      }
    }
    await applyPaymentChange({ orderId: doc.id, status: "expired", failureReason: "Payment window expired" });
    n++;
  }
  return n;
}
