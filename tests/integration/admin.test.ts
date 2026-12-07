import test, { before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Timestamp } from "firebase-admin/firestore";
import * as adminOrders from "@/app/api/admin/orders/route";
import * as adminOrder from "@/app/api/admin/orders/[id]/route";
import * as adminStats from "@/app/api/admin/stats/route";
import * as adminCustomers from "@/app/api/admin/customers/route";
import * as adminProducts from "@/app/api/admin/products/route";
import * as adminProduct from "@/app/api/admin/products/[id]/route";
import * as adminInventory from "@/app/api/admin/inventory/route";
import { clearAll, db, installStripeStub, makeProduct, makeUser, req } from "./helpers.ts";

let admin: { uid: string; token: string };
before(() => void installStripeStub());
beforeEach(async () => {
  await clearAll();
  admin = await makeUser({ email: "md@kgs-associates.com", role: "superadmin" });
});

const DAY = 86_400_000;
async function seedOrder(i: number, o: { uid: string; email: string; status: string; payment: string; total: number; daysAgo: number; refunded?: number }) {
  const id = `ord_${String(i).padStart(3, "0")}`;
  const ref = `SK-${String(i).padStart(10, "0").replace(/\d/g, (d) => "0123456789ABCDEF"[Number(d)])}`;
  const at = Timestamp.fromMillis(Date.now() - o.daysAgo * DAY - i * 1000);
  await db().collection("orders").doc(id).set({
    orderRef: ref, userId: o.uid, items: [], itemCount: 1, totalCents: o.total, status: o.status, paymentStatus: o.payment,
    customer: { name: `Cust ${i}`, email: o.email, phone: "1" }, createdAt: at, updatedAt: at,
  });
  await db().collection("payments").doc(id).set({
    orderId: id, amountMinor: o.total, status: o.payment, refundAmountMinor: o.refunded ?? 0, createdAt: at,
    ...(["paid", "partially_refunded", "refunded"].includes(o.payment) ? { paidAt: at } : {}),
  });
  return { id, ref };
}

async function seedMany() {
  const u1 = await makeUser({ email: "one@example.com" });
  const u2 = await makeUser({ email: "two@example.com" });
  const rows: { id: string; ref: string }[] = [];
  let i = 1;
  // 12 paid/confirmed ($10 each), 4 paid/completed ($20), 6 pending, 3 failed, 2 partially refunded ($50, $15 refunded), 1 refunded ($30 fully refunded)
  for (let n = 0; n < 12; n++) rows.push(await seedOrder(i++, { uid: u1.uid, email: "one@example.com", status: "confirmed", payment: "paid", total: 1000, daysAgo: n % 5 }));
  for (let n = 0; n < 4; n++) rows.push(await seedOrder(i++, { uid: u2.uid, email: "two@example.com", status: "completed", payment: "paid", total: 2000, daysAgo: 2 }));
  for (let n = 0; n < 6; n++) rows.push(await seedOrder(i++, { uid: u2.uid, email: "two@example.com", status: "pending", payment: "pending", total: 500, daysAgo: 1 }));
  for (let n = 0; n < 3; n++) rows.push(await seedOrder(i++, { uid: u1.uid, email: "one@example.com", status: "pending", payment: "failed", total: 700, daysAgo: 3 }));
  for (let n = 0; n < 2; n++) rows.push(await seedOrder(i++, { uid: u1.uid, email: "one@example.com", status: "confirmed", payment: "partially_refunded", total: 5000, daysAgo: 4, refunded: 1500 }));
  rows.push(await seedOrder(i++, { uid: u2.uid, email: "two@example.com", status: "cancelled", payment: "refunded", total: 3000, daysAgo: 40, refunded: 3000 }));
  return { u1, u2, rows };
}

const list = async (qs: string) => (await adminOrders.GET(req(`/api/admin/orders?${qs}`, { token: admin.token }))).json();

test("orders list is paginated by Firestore queries across ALL records (28 > page size)", async () => {
  await seedMany();
  const p1 = await list("pageSize=10&page=1");
  assert.equal(p1.total, 28);
  assert.equal(p1.pages, 3);
  assert.equal(p1.rows.length, 10);
  const p3 = await list("pageSize=10&page=3");
  assert.equal(p3.rows.length, 8);
  const ids = new Set([...p1.rows, ...(await list("pageSize=10&page=2")).rows, ...p3.rows].map((r: { id: string }) => r.id));
  assert.equal(ids.size, 28, "no duplicates or gaps between pages");
  assert.equal((await list("pageSize=10&page=99")).page, 3, "out-of-range page is clamped");
});

test("orders list filters by booking status, payment status, date range, and combination", async () => {
  await seedMany();
  assert.equal((await list("status=pending")).total, 9);
  assert.equal((await list("payment=paid")).total, 16);
  assert.equal((await list("payment=failed")).total, 3);
  assert.equal((await list("status=pending&payment=pending")).total, 6);
  assert.equal((await list("status=completed&payment=paid")).total, 4);
  const day = (d: number) => new Date(Date.now() - d * DAY).toISOString().slice(0, 10);
  assert.ok((await list(`from=${day(1)}`)).total >= 6, "recent orders are included");
  const recent = await list(`from=${day(1)}&to=${day(0)}`);
  assert.ok(recent.rows.every((r: { createdAt: number }) => r.createdAt >= Date.parse(day(1))));
  assert.equal((await list(`to=${day(10)}`)).total, 1, "only the 40-day-old order is before the cut-off");
});

test("orders list sorts by total and by date, ascending or descending", async () => {
  await seedMany();
  const desc = await list("sort=totalCents&dir=desc&pageSize=5");
  assert.deepEqual(desc.rows.map((r: { totalCents: number }) => r.totalCents), [5000, 5000, 3000, 2000, 2000]);
  const asc = await list("sort=totalCents&dir=asc&pageSize=5");
  assert.deepEqual(asc.rows.map((r: { totalCents: number }) => r.totalCents), [500, 500, 500, 500, 500]);
  const newest = await list("sort=createdAt&dir=desc&pageSize=50");
  const times = newest.rows.map((r: { createdAt: number }) => r.createdAt);
  assert.deepEqual(times, [...times].sort((a: number, b: number) => b - a));
});

test("orders search is exact by reference or by customer email", async () => {
  const { rows } = await seedMany();
  const byRef = await list(`q=${rows[4].ref.toLowerCase()}`);
  assert.equal(byRef.total, 1);
  assert.equal(byRef.rows[0].id, rows[4].id);
  const byEmail = await list("q=Two@Example.com&pageSize=100");
  assert.equal(byEmail.total, 11);
  assert.equal((await list("q=two@example.com&status=pending")).total, 6);
  assert.equal((await list("q=nobody@example.com")).total, 0);
});

test("dashboard statistics are exact across all bookings (aggregations, no document cap)", async () => {
  await makeProduct("a", { stock: 100, reserved: 0 });
  await makeProduct("low", { stock: 2 });
  await makeProduct("out", { stock: 0 });
  await makeProduct("old", { stock: 0, status: "archived" });
  await seedMany();
  const s = await (await adminStats.GET(req("/api/admin/stats", { token: admin.token }))).json();
  assert.equal(s.totalBookings, 28);
  assert.equal(s.pendingBookings, 6);
  assert.equal(s.failedPayments, 3);
  assert.equal(s.successfulPayments, 12 + 4 + 2 + 1);
  // net of refunds: 12*10 + 4*20 + 2*(50-15) + (30-30) = 120+80+70+0
  assert.equal(s.revenueCents, 12000 + 8000 + 7000);
  assert.equal(s.totalCustomers, 2);
  assert.equal(s.totalProducts, 3, "archived products are excluded");
  assert.equal(s.lowStock, 1);
  assert.equal(s.outOfStock, 1);
  assert.equal(s.trend.length, 30);
  assert.equal(s.trend.reduce((n: number, d: { bookings: number }) => n + d.bookings, 0), 27, "the 40-day-old booking is outside the 30-day trend");
  assert.equal(s.recent.length, 8);
});

test("statistics stay correct beyond 2,000 bookings", async () => {
  const u = await makeUser({ email: "bulk@example.com" });
  let batch = db().batch();
  for (let i = 0; i < 2100; i++) {
    const at = Timestamp.fromMillis(Date.now() - 1000 * i);
    batch.set(db().collection("orders").doc(`b${i}`), { orderRef: `SK-B${i}`, userId: u.uid, totalCents: 100, status: "confirmed", paymentStatus: "paid", itemCount: 1, customer: { email: "bulk@example.com" }, createdAt: at });
    batch.set(db().collection("payments").doc(`b${i}`), { amountMinor: 100, status: "paid", refundAmountMinor: 0, paidAt: at });
    if (i % 400 === 399) { await batch.commit(); batch = db().batch(); }
  }
  await batch.commit();
  const s = await (await adminStats.GET(req("/api/admin/stats", { token: admin.token }))).json();
  assert.equal(s.totalBookings, 2100);
  assert.equal(s.revenueCents, 210000);
  assert.equal((await list("pageSize=100&page=21")).rows.length, 100);
  assert.equal((await list("pageSize=100")).total, 2100);
});

test("customers list is paginated with exact per-customer booking totals", async () => {
  await seedMany();
  const r = await (await adminCustomers.GET(req("/api/admin/customers?pageSize=5", { token: admin.token }))).json();
  assert.equal(r.total, 2);
  const one = r.rows.find((c: { email: string }) => c.email === "one@example.com");
  const two = r.rows.find((c: { email: string }) => c.email === "two@example.com");
  assert.equal(one.orders, 17);
  assert.equal(one.spentCents, 12 * 1000);
  assert.equal(two.orders, 11);
  assert.equal(two.spentCents, 4 * 2000);
  const search = await (await adminCustomers.GET(req("/api/admin/customers?q=One@Example.com", { token: admin.token }))).json();
  assert.equal(search.total, 1);
});

test("order status is separate from payment status and cannot skip payment", async () => {
  const u = await makeUser({ email: "x@example.com" });
  const pending = await seedOrder(1, { uid: u.uid, email: "x@example.com", status: "pending", payment: "pending", total: 1000, daysAgo: 0 });
  const paid = await seedOrder(2, { uid: u.uid, email: "x@example.com", status: "confirmed", payment: "paid", total: 1000, daysAgo: 0 });
  const patch = (id: string, status: string) => adminOrder.PATCH(req(`/api/admin/orders/${id}`, { token: admin.token, method: "PATCH", json: { status } }), { params: Promise.resolve({ id }) });
  assert.equal((await patch(pending.id, "processing")).status, 409, "an unpaid booking cannot be fulfilled");
  assert.equal((await patch(paid.id, "processing")).status, 200);
  assert.equal((await patch(paid.id, "completed")).status, 200);
  assert.equal((await patch(paid.id, "cancelled")).status, 409, "completed bookings are final");
  const d = (await db().collection("orders").doc(paid.id).get()).data()!;
  assert.equal(d.status, "completed");
  assert.equal(d.paymentStatus, "paid", "payment status untouched by fulfilment changes");
});

test("product CRUD: validation, price in USD, archive keeps order history, delete blocked while reserved", async () => {
  await db().collection("categories").doc("cat").set({ name: "Cat", sortOrder: 1 });
  const post = (json: unknown) => adminProducts.POST(req("/api/admin/products", { token: admin.token, json }));
  assert.equal((await post({ name: "", categoryId: "cat" })).status, 400);
  assert.equal((await post({ name: "Tea", categoryId: "nope", price: "5" })).status, 400);
  assert.equal((await post({ name: "Tea", categoryId: "cat", price: "-5" })).status, 400);
  assert.equal((await post({ name: "Tea", categoryId: "cat", price: "5.999" })).status, 400);
  assert.equal((await post({ name: "Tea", categoryId: "cat", price: "5", stock: -1 })).status, 400);
  assert.equal((await post({ name: "Tea", categoryId: "cat", price: "5", image: "javascript:alert(1)" })).status, 400);
  const ok = await post({ name: "Tea", categoryId: "cat", price: "12.50", stock: 7, description: "<b>x</b>" });
  assert.equal(ok.status, 201);
  const { id } = await ok.json();
  const doc = (await db().collection("products").doc(id).get()).data()!;
  assert.equal(doc.priceCents, 1250);
  assert.equal(doc.stock, 7);
  assert.equal(doc.categoryName, "Cat");
  const ctx = { params: Promise.resolve({ id }) };
  assert.equal((await adminProduct.PATCH(req(`/api/admin/products/${id}`, { token: admin.token, method: "PATCH", json: { name: "Tea 2", categoryId: "cat", price: "15", status: "active", available: true, stock: 9999 } }), ctx)).status, 200);
  const edited = (await db().collection("products").doc(id).get()).data()!;
  assert.equal(edited.priceCents, 1500);
  assert.equal(edited.stock, 7, "stock only changes through the inventory endpoint");
  await db().collection("products").doc(id).update({ reserved: 2 });
  assert.equal((await adminProduct.DELETE(req(`/api/admin/products/${id}`, { token: admin.token, method: "DELETE" }), ctx)).status, 409);
  await db().collection("products").doc(id).update({ reserved: 0 });
  assert.equal((await adminProduct.DELETE(req(`/api/admin/products/${id}`, { token: admin.token, method: "DELETE" }), ctx)).status, 200);
});

test("inventory adjustments are atomic, logged, and cannot drop below reserved stock", async () => {
  await makeProduct("a", { stock: 10, reserved: 4 });
  const adj = (json: unknown) => adminInventory.POST(req("/api/admin/inventory", { token: admin.token, json }));
  assert.equal((await adj({ productId: "a", delta: -7 })).status, 409);
  assert.equal((await adj({ productId: "a", delta: 1.5 })).status, 400);
  assert.equal((await adj({ productId: "nope", delta: 1 })).status, 404);
  await Promise.all(Array.from({ length: 10 }, () => adj({ productId: "a", delta: 1 })));
  assert.equal((await db().collection("products").doc("a").get()).data()!.stock, 20);
  assert.equal((await adj({ productId: "a", set: 6 })).status, 200);
  assert.equal((await db().collection("products").doc("a").get()).data()!.stock, 6);
  assert.equal((await db().collection("stock_movements").get()).size, 11);
});
