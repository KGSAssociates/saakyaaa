import test, { before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Timestamp } from "firebase-admin/firestore";
import * as checkout from "@/app/api/checkout/route";
import * as webhook from "@/app/api/stripe/webhook/route";
import * as refundRoute from "@/app/api/admin/orders/[id]/refund/route";
import { createOrderWithReservation, sweepExpiredReservations, retryPendingRefunds } from "@/lib/server/orders";
import { __setEmailSenderForTests } from "@/lib/server/email";
import { address, clearAll, customerInfo, db, installStripeStub, makeProduct, makeUser, piEvent, refundEvent, req, signedWebhook, type StripeStub } from "./helpers.ts";

let stripe: StripeStub;
let sent: { to: string; subject: string }[] = [];
let cust: { uid: string; token: string };
let key = 0;

before(() => {
  stripe = installStripeStub();
  __setEmailSenderForTests(async (m) => void sent.push({ to: m.to, subject: m.subject }));
});
beforeEach(async () => {
  await clearAll();
  stripe.refunds.length = 0; stripe.cancelled.length = 0; stripe.intents = 0; stripe.failRefunds = false;
  sent = [];
  cust = await makeUser({ email: "jane@example.com" });
});

const body = (items: { productId: string; qty: number }[], idem = `k-${++key}-${Math.random()}`) => ({ idempotencyKey: idem, items, customer: customerInfo, address, notes: "leave at door" });
async function place(items: { productId: string; qty: number }[], token = cust.token, idem?: string) {
  const res = await checkout.POST(req("/api/checkout", { token, json: body(items, idem) }));
  const json = await res.json();
  return { status: res.status, json, ref: json.orderRef as string };
}
async function orderByRef(ref: string) {
  const q = await db().collection("orders").where("orderRef", "==", ref).get();
  const doc = q.docs[0];
  return { id: doc.id, order: doc.data(), payment: (await db().collection("payments").doc(doc.id).get()).data()! };
}
const product = async (id: string) => (await db().collection("products").doc(id).get()).data()!;
async function sendWebhook(event: Record<string, unknown>) {
  const { payload, header } = signedWebhook(event);
  const res = await webhook.POST(req("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": header }, body: payload }));
  return res.status;
}

test("server prices from the database and ignores any client price", async () => {
  await makeProduct("tea", { priceCents: 1250, stock: 10 });
  const r = await checkout.POST(req("/api/checkout", { token: cust.token, json: { ...body([{ productId: "tea", qty: 3 }]), items: [{ productId: "tea", qty: 3, price: 1, priceCents: 1, unitPriceCents: 1 }], totalCents: 1 } }));
  const ref = (await r.json()).orderRef;
  const { order, payment } = await orderByRef(ref);
  assert.equal(order.totalCents, 3750);
  assert.equal(payment.amountMinor, 3750);
  assert.equal(order.items[0].unitPriceCents, 1250);
  assert.equal((await product("tea")).reserved, 3);
});

test("rejects over-quantity, out-of-stock, unpriced, draft and disabled products", async () => {
  await makeProduct("a", { stock: 2 });
  await makeProduct("b", { stock: 0 });
  await makeProduct("c", { priceCents: null });
  await makeProduct("d", { status: "draft" });
  await makeProduct("e", { available: false });
  for (const [id, qty] of [["a", 3], ["b", 1], ["c", 1], ["d", 1], ["e", 1], ["zz", 1]] as const) {
    const r = await place([{ productId: id, qty }]);
    assert.equal(r.status, 409, id);
  }
  assert.equal((await product("a")).reserved, 0, "failed order must reserve nothing");
});

test("validates required customer and address fields", async () => {
  await makeProduct("a");
  const bad = await checkout.POST(req("/api/checkout", { token: cust.token, json: { ...body([{ productId: "a", qty: 1 }]), customer: { name: "", email: "nope", phone: "1" } } }));
  assert.equal(bad.status, 400);
  const noAddr = await checkout.POST(req("/api/checkout", { token: cust.token, json: { ...body([{ productId: "a", qty: 1 }]), address: { ...address, line1: "" } } }));
  assert.equal(noAddr.status, 400);
});

test("concurrent orders can never oversell the last units", async () => {
  await makeProduct("hot", { stock: 3 });
  const buyers = await Promise.all(Array.from({ length: 8 }, (_, i) => makeUser({ email: `b${i}@example.com` })));
  const results = await Promise.all(buyers.map((b) => place([{ productId: "hot", qty: 1 }], b.token)));
  const ok = results.filter((r) => r.status === 200).length;
  assert.equal(ok, 3);
  assert.equal(results.filter((r) => r.status === 409).length, 5);
  const p = await product("hot");
  assert.equal(p.reserved, 3);
  assert.equal(p.stock, 3);
});

test("duplicate submissions with the same key create one order and one reservation", async () => {
  await makeProduct("a", { stock: 10 });
  const rs = await Promise.all(Array.from({ length: 5 }, () => place([{ productId: "a", qty: 2 }], cust.token, "same-key-12345")));
  assert.ok(rs.every((r) => r.status === 200 && r.ref === rs[0].ref));
  assert.equal((await db().collection("orders").get()).size, 1);
  assert.equal((await product("a")).reserved, 2);
  assert.equal(stripe.intents, 1);
});

test("webhook: signature is mandatory", async () => {
  const res = await webhook.POST(req("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": "t=1,v1=bad" }, body: "{}" }));
  assert.equal(res.status, 400);
  const none = await webhook.POST(req("/api/stripe/webhook", { method: "POST", body: "{}" }));
  assert.equal(none.status, 400);
});

test("payment success is applied once: stock deducted, order confirmed, one email, replays are no-ops", async () => {
  await makeProduct("a", { stock: 10 });
  const { ref } = await place([{ productId: "a", qty: 4 }]);
  const { id, payment, order } = await orderByRef(ref);
  const ev = piEvent("payment_intent.succeeded", id, { pi: payment.paymentIntentId, amount: order.totalCents });
  assert.equal(await sendWebhook(ev), 200);
  assert.equal(await sendWebhook(ev), 200); // exact replay
  assert.equal(await sendWebhook({ ...ev, id: "evt_other_same_pi" }), 200); // different event, already paid
  const after = await orderByRef(ref);
  assert.equal(after.payment.status, "paid");
  assert.equal(after.order.status, "confirmed");
  assert.equal(after.order.inventoryState, "committed");
  const p = await product("a");
  assert.deepEqual([p.stock, p.reserved], [6, 0]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "jane@example.com");
  assert.equal((await db().collection("stock_movements").get()).size, 1);
});

test("the front-end cannot confirm a payment: order stays pending until the webhook", async () => {
  await makeProduct("a");
  const { ref } = await place([{ productId: "a", qty: 1 }]);
  const o = await orderByRef(ref);
  assert.equal(o.order.status, "pending");
  assert.equal(o.payment.status, "pending");
});

test("amount mismatch never confirms a booking", async () => {
  await makeProduct("a");
  const { ref } = await place([{ productId: "a", qty: 2 }]);
  const { id, payment } = await orderByRef(ref);
  await sendWebhook(piEvent("payment_intent.succeeded", id, { pi: payment.paymentIntentId, amount: 1 }));
  const o = await orderByRef(ref);
  assert.equal(o.payment.status, "pending");
  assert.equal(o.order.status, "pending");
  assert.equal(o.order.needsReview, true);
  assert.equal(sent.length, 0);
  assert.equal((await product("a")).stock, 10);
});

test("failed payment releases stock; a late 'failed' never downgrades 'paid'", async () => {
  await makeProduct("a", { stock: 5 });
  const f = await place([{ productId: "a", qty: 2 }]);
  const fo = await orderByRef(f.ref);
  await sendWebhook(piEvent("payment_intent.payment_failed", fo.id, { pi: fo.payment.paymentIntentId, failMsg: "Your card was declined." }));
  const afterFail = await orderByRef(f.ref);
  assert.equal(afterFail.payment.status, "failed");
  assert.equal(afterFail.order.inventoryState, "released");
  assert.equal((await product("a")).reserved, 0);

  const g = await place([{ productId: "a", qty: 1 }]);
  const go = await orderByRef(g.ref);
  await sendWebhook(piEvent("payment_intent.succeeded", go.id, { pi: go.payment.paymentIntentId, amount: go.order.totalCents }));
  await sendWebhook(piEvent("payment_intent.payment_failed", go.id, { pi: go.payment.paymentIntentId }));
  assert.equal((await orderByRef(g.ref)).payment.status, "paid");
  assert.equal((await product("a")).stock, 4);
});

test("a failed attempt that is retried and then succeeds re-takes stock exactly once", async () => {
  await makeProduct("a", { stock: 5 });
  const { ref } = await place([{ productId: "a", qty: 2 }]);
  const { id, payment, order } = await orderByRef(ref);
  await sendWebhook(piEvent("payment_intent.payment_failed", id, { pi: payment.paymentIntentId }));
  // customer reopens the payment page -> reservation is re-taken
  const get = await checkout.GET(req(`/api/checkout?ref=${ref}`, { token: cust.token }));
  assert.equal((await get.json()).state, "payable");
  assert.equal((await product("a")).reserved, 2);
  await sendWebhook(piEvent("payment_intent.succeeded", id, { pi: payment.paymentIntentId, amount: order.totalCents }));
  const p = await product("a");
  assert.deepEqual([p.stock, p.reserved], [3, 0]);
});

test("expired reservations are swept and stock returns", async () => {
  await makeProduct("a", { stock: 5 });
  const { ref } = await place([{ productId: "a", qty: 3 }]);
  const { id } = await orderByRef(ref);
  await db().collection("orders").doc(id).update({ reservationExpiresAt: Timestamp.fromMillis(Date.now() - 60_000) });
  assert.equal(await sweepExpiredReservations(), 1);
  const o = await orderByRef(ref);
  assert.equal(o.payment.status, "expired");
  assert.equal(o.order.status, "cancelled");
  assert.equal((await product("a")).reserved, 0);
  assert.equal(stripe.cancelled.length, 1);
  assert.equal(await sweepExpiredReservations(), 0, "sweeping again is a no-op");
});

test("late payment after expiry WITH stock available is confirmed and stock deducted", async () => {
  await makeProduct("a", { stock: 5 });
  const { ref } = await place([{ productId: "a", qty: 3 }]);
  const { id, order, payment } = await orderByRef(ref);
  await db().collection("orders").doc(id).update({ reservationExpiresAt: Timestamp.fromMillis(Date.now() - 60_000) });
  await sweepExpiredReservations();
  await sendWebhook(piEvent("payment_intent.succeeded", id, { pi: payment.paymentIntentId, amount: order.totalCents }));
  const o = await orderByRef(ref);
  assert.equal(o.payment.status, "paid");
  assert.equal(o.order.status, "confirmed");
  const p = await product("a");
  assert.deepEqual([p.stock, p.reserved], [2, 0]);
  assert.equal(stripe.refunds.length, 0);
});

test("late payment WITHOUT enough stock is NOT confirmed and is refunded automatically (once)", async () => {
  await makeProduct("a", { stock: 5 });
  const late = await place([{ productId: "a", qty: 3 }]);
  const lo = await orderByRef(late.ref);
  await db().collection("orders").doc(lo.id).update({ reservationExpiresAt: Timestamp.fromMillis(Date.now() - 60_000) });
  await sweepExpiredReservations();
  // someone else buys the stock while the first customer's payment is still in flight
  const other = await makeUser({ email: "other@example.com" });
  const o2 = await place([{ productId: "a", qty: 4 }], other.token);
  assert.equal(o2.status, 200);
  const o2o = await orderByRef(o2.ref);
  await sendWebhook(piEvent("payment_intent.succeeded", o2o.id, { pi: o2o.payment.paymentIntentId, amount: o2o.order.totalCents }));
  assert.equal((await product("a")).stock, 1);

  const ev = piEvent("payment_intent.succeeded", lo.id, { pi: lo.payment.paymentIntentId, amount: lo.order.totalCents });
  assert.equal(await sendWebhook(ev), 200);
  await sendWebhook(ev);
  const res = await orderByRef(late.ref);
  assert.equal(res.order.status, "cancelled", "never confirmed");
  assert.equal(res.order.refundRequired, true);
  assert.equal(res.payment.refundState, "requested");
  assert.deepEqual(stripe.refunds.map((r) => r.amount), [lo.order.totalCents]);
  const p = await product("a");
  assert.deepEqual([p.stock, p.reserved], [1, 0], "stock untouched, never negative");
  assert.equal(sent.length, 1, "only the order that was actually fulfilled gets a confirmation");
  assert.ok(sent[0].subject.includes(o2.ref) && !sent[0].subject.includes(late.ref));

  // Stripe then reports the refund
  await sendWebhook(refundEvent(lo.payment.paymentIntentId, lo.order.totalCents, lo.order.totalCents));
  assert.equal((await orderByRef(late.ref)).payment.status, "refunded");
});

test("if the automatic refund fails it is queued and retried by the sweeper", async () => {
  await makeProduct("a", { stock: 1 });
  const first = await place([{ productId: "a", qty: 1 }]);
  const fo = await orderByRef(first.ref);
  await db().collection("orders").doc(fo.id).update({ reservationExpiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  await sweepExpiredReservations();
  const other = await makeUser({ email: "o@example.com" });
  const o2 = await orderByRef((await place([{ productId: "a", qty: 1 }], other.token)).ref);
  await sendWebhook(piEvent("payment_intent.succeeded", o2.id, { pi: o2.payment.paymentIntentId, amount: o2.order.totalCents }));
  stripe.failRefunds = true;
  assert.equal(await sendWebhook(piEvent("payment_intent.succeeded", fo.id, { pi: fo.payment.paymentIntentId, amount: fo.order.totalCents })), 200);
  assert.equal((await orderByRef(first.ref)).payment.refundState, "required");
  assert.equal(stripe.refunds.length, 0);
  stripe.failRefunds = false;
  assert.equal(await retryPendingRefunds(), 1);
  assert.equal((await orderByRef(first.ref)).payment.refundState, "requested");
  assert.equal(await retryPendingRefunds(), 0);
});

test("payment after the admin cancelled the order is refunded, not confirmed", async () => {
  await makeProduct("a", { stock: 5 });
  const { ref } = await place([{ productId: "a", qty: 1 }]);
  const o = await orderByRef(ref);
  await db().collection("orders").doc(o.id).update({ status: "cancelled", inventoryState: "released" });
  await db().collection("products").doc("a").update({ reserved: 0 });
  await sendWebhook(piEvent("payment_intent.succeeded", o.id, { pi: o.payment.paymentIntentId, amount: o.order.totalCents }));
  const r = await orderByRef(ref);
  assert.equal(r.order.status, "cancelled");
  assert.equal(stripe.refunds.length, 1);
  assert.equal((await product("a")).stock, 5);
});

test("partial then full refunds are cumulative, replay-safe and keep payment/booking status separate", async () => {
  await makeProduct("a", { stock: 10, priceCents: 1000 });
  const { ref } = await place([{ productId: "a", qty: 4 }]); // $40
  const { id, payment, order } = await orderByRef(ref);
  await sendWebhook(piEvent("payment_intent.succeeded", id, { pi: payment.paymentIntentId, amount: order.totalCents }));
  const e1 = refundEvent(payment.paymentIntentId, 1500, 4000);
  await sendWebhook(e1); await sendWebhook(e1);
  let s = await orderByRef(ref);
  assert.equal(s.payment.status, "partially_refunded");
  assert.equal(s.payment.refundAmountMinor, 1500);
  assert.equal(s.order.status, "confirmed", "booking status is independent of payment status");
  await sendWebhook(refundEvent(payment.paymentIntentId, 1000, 4000)); // stale / smaller cumulative figure never reduces it
  assert.equal((await orderByRef(ref)).payment.refundAmountMinor, 1500);
  await sendWebhook(refundEvent(payment.paymentIntentId, 4000, 4000));
  s = await orderByRef(ref);
  assert.equal(s.payment.status, "refunded");
  assert.equal(s.payment.refundAmountMinor, 4000);
});

test("admin refund can optionally restock, never more than was sold, and only once", async () => {
  await makeProduct("a", { stock: 10 });
  const { ref } = await place([{ productId: "a", qty: 4 }]);
  const { id, payment, order } = await orderByRef(ref);
  await sendWebhook(piEvent("payment_intent.succeeded", id, { pi: payment.paymentIntentId, amount: order.totalCents }));
  assert.equal((await product("a")).stock, 6);
  const admin = await makeUser({ email: "md@kgs-associates.com", role: "superadmin" });
  const call = (json: unknown) => refundRoute.POST(req(`/api/admin/orders/${id}/refund`, { token: admin.token, json }), { params: Promise.resolve({ id }) });

  const r1 = await call({ amount: "10.00", restock: [{ productId: "a", qty: 1 }] });
  assert.equal(r1.status, 200);
  assert.equal((await product("a")).stock, 7);
  assert.equal(stripe.refunds[0].amount, 1000);
  const r2 = await call({ amount: "10.00", restock: [{ productId: "a", qty: 4 }] }); // only 3 left to restock
  assert.equal((await r2.json()).warning?.includes("exceeds"), true);
  assert.equal((await product("a")).stock, 7);
  const r3 = await call({ amount: "10.00" }); // refund without restock leaves stock alone
  assert.equal(r3.status, 200);
  assert.equal((await product("a")).stock, 7);
  const bad = await call({ amount: "999.00" });
  assert.equal(bad.status, 400);
  const sold = await orderByRef(ref);
  assert.deepEqual(sold.order.restocked, { a: 1 });
});

test("expiring an order whose payment already succeeded does not release stock", async () => {
  await makeProduct("a", { stock: 5 });
  const { ref } = await place([{ productId: "a", qty: 2 }]);
  const { id, payment, order } = await orderByRef(ref);
  await sendWebhook(piEvent("payment_intent.succeeded", id, { pi: payment.paymentIntentId, amount: order.totalCents }));
  await db().collection("orders").doc(id).update({ reservationExpiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  assert.equal(await sweepExpiredReservations(), 0);
  assert.equal((await product("a")).stock, 3);
});

test("createOrderWithReservation is atomic across multiple lines", async () => {
  await makeProduct("x", { stock: 5 });
  await makeProduct("y", { stock: 1 });
  const r = await createOrderWithReservation({ uid: cust.uid, idempotencyKey: "atomic-key-1", lines: [{ productId: "x", qty: 2 }, { productId: "y", qty: 2 }], customer: customerInfo, address, notes: "" });
  assert.equal(r.ok, false);
  assert.equal((await product("x")).reserved, 0, "first line must roll back when the second fails");
});
