import "server-only";
import { adminDb } from "@/lib/server/firebase-admin";
import { ORDER_REF_RE } from "@/lib/server/orders";
import type { AuthedUser } from "@/lib/server/auth";

/** Loads an order + payment by reference and enforces ownership. Admins use the /api/admin routes instead. */
export async function loadOwnedOrder(ref: string, user: AuthedUser) {
  if (!ORDER_REF_RE.test(ref)) return null;
  const db = adminDb();
  const q = await db.collection("orders").where("orderRef", "==", ref).limit(1).get();
  const doc = q.docs[0];
  if (!doc) return null;
  const order = doc.data();
  if (order.userId !== user.uid) return null;
  const payment = await db.collection("payments").doc(doc.id).get();
  return { id: doc.id, order, payment: payment.exists ? payment.data()! : null };
}

type TS = { toMillis?: () => number } | undefined;
const ms = (t: TS) => (t && typeof t.toMillis === "function" ? t.toMillis() : null);

/** Customer-safe order view (no internal flags). */
export function publicOrder(id: string, o: FirebaseFirestore.DocumentData, p: FirebaseFirestore.DocumentData | null) {
  return {
    id,
    orderRef: o.orderRef,
    items: o.items,
    subtotalCents: o.subtotalCents,
    discountCents: o.discountCents,
    totalCents: o.totalCents,
    currency: o.currency,
    customer: o.customer,
    address: o.address,
    notes: o.notes,
    status: o.status,
    paymentStatus: p?.status ?? o.paymentStatus,
    refundAmountMinor: p?.refundAmountMinor ?? 0,
    failureReason: p?.failureReason ?? null,
    reservationExpiresAt: ms(o.reservationExpiresAt),
    createdAt: ms(o.createdAt),
  };
}
