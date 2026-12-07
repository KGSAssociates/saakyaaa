import test, { before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { adminAuth } from "@/lib/server/firebase-admin";
import * as profile from "@/app/api/auth/profile/route";
import * as me from "@/app/api/me/route";
import * as account from "@/app/api/account/route";
import * as cart from "@/app/api/cart/route";
import * as orders from "@/app/api/orders/route";
import * as checkout from "@/app/api/checkout/route";
import * as cancel from "@/app/api/checkout/cancel/route";
import * as changePw from "@/app/api/admin/change-password/route";
import * as adminStats from "@/app/api/admin/stats/route";
import * as adminProducts from "@/app/api/admin/products/route";
import * as adminProduct from "@/app/api/admin/products/[id]/route";
import * as adminOrders from "@/app/api/admin/orders/route";
import * as adminOrder from "@/app/api/admin/orders/[id]/route";
import * as adminRefund from "@/app/api/admin/orders/[id]/refund/route";
import * as adminCustomers from "@/app/api/admin/customers/route";
import * as adminCustomer from "@/app/api/admin/customers/[id]/route";
import * as adminCategories from "@/app/api/admin/categories/route";
import * as adminInventory from "@/app/api/admin/inventory/route";
import * as adminUpload from "@/app/api/admin/upload/route";
import * as cron from "@/app/api/cron/sweep/route";
import { address, clearAll, customerInfo, db, installStripeStub, makeProduct, makeUser, req } from "./helpers.ts";

before(() => void installStripeStub());
beforeEach(clearAll);

const ctx = { params: Promise.resolve({ id: "x" }) };
// Every administrative handler, invoked with a given token (or none).
const adminCalls = (token?: string) => [
  () => adminStats.GET(req("/api/admin/stats", { token })),
  () => adminProducts.GET(req("/api/admin/products", { token })),
  () => adminProducts.POST(req("/api/admin/products", { token, json: { name: "x" } })),
  () => adminProduct.PATCH(req("/api/admin/products/x", { token, method: "PATCH", json: { quick: true, status: "archived" } }), ctx),
  () => adminProduct.DELETE(req("/api/admin/products/x", { token, method: "DELETE" }), ctx),
  () => adminOrders.GET(req("/api/admin/orders", { token })),
  () => adminOrder.GET(req("/api/admin/orders/x", { token }), ctx),
  () => adminOrder.PATCH(req("/api/admin/orders/x", { token, method: "PATCH", json: { status: "cancelled" } }), ctx),
  () => adminRefund.POST(req("/api/admin/orders/x/refund", { token, json: {} }), ctx),
  () => adminCustomers.GET(req("/api/admin/customers", { token })),
  () => adminCustomer.GET(req("/api/admin/customers/x", { token }), ctx),
  () => adminCustomer.PATCH(req("/api/admin/customers/x", { token, method: "PATCH", json: { status: "disabled" } }), ctx),
  () => adminCategories.GET(req("/api/admin/categories", { token })),
  () => adminCategories.POST(req("/api/admin/categories", { token, json: { name: "x" } })),
  () => adminInventory.GET(req("/api/admin/inventory", { token })),
  () => adminInventory.POST(req("/api/admin/inventory", { token, json: { productId: "x", delta: 5 } })),
  () => adminUpload.POST(req("/api/admin/upload", { token, method: "POST", body: "" })),
  () => adminUpload.DELETE(req("/api/admin/upload", { token, method: "DELETE", json: { publicId: "saakya/products/abcdef1" } })),
  () => changePw.POST(req("/api/admin/change-password", { token, json: { password: "Abcdefghij1" } })),
];

test("unauthenticated callers are rejected everywhere", async () => {
  for (const call of adminCalls()) assert.equal((await call()).status, 401);
  for (const r of [
    await me.GET(req("/api/me")), await account.PATCH(req("/api/account", { method: "PATCH", json: {} })),
    await cart.GET(req("/api/cart")), await cart.PUT(req("/api/cart", { method: "PUT", json: { items: [] } })),
    await orders.GET(req("/api/orders")), await checkout.POST(req("/api/checkout", { json: {} })),
    await checkout.GET(req("/api/checkout?ref=SK-AAAAAAAAAA")), await cancel.POST(req("/api/checkout/cancel", { json: {} })),
  ]) assert.equal(r.status, 401);
  assert.equal((await cron.GET(req("/api/cron/sweep"))).status, 401);
  assert.equal((await cron.GET(req("/api/cron/sweep", { headers: { authorization: "Bearer wrong" } }))).status, 401);
});

test("a garbage / forged token is rejected", async () => {
  assert.equal((await adminStats.GET(req("/api/admin/stats", { token: "not.a.jwt" }))).status, 401);
});

test("a customer can never reach any administrative endpoint", async () => {
  const c = await makeUser({ email: "cust@example.com" });
  for (const call of adminCalls(c.token)) assert.equal((await call()).status, 403);
});

test("an authenticated user without a profile document gets no access", async () => {
  const u = await makeUser({ email: "ghost@example.com", profile: false });
  assert.equal((await me.GET(req("/api/me", { token: u.token }))).status, 403);
  assert.equal((await adminStats.GET(req("/api/admin/stats", { token: u.token }))).status, 403);
});

test("disabled accounts are locked out of every API", async () => {
  const u = await makeUser({ email: "off@example.com", status: "disabled" });
  assert.equal((await me.GET(req("/api/me", { token: u.token }))).status, 403);
  assert.equal((await checkout.POST(req("/api/checkout", { token: u.token, json: {} }))).status, 403);
});

test("public registration can never create an administrator", async () => {
  const u = await makeUser({ email: "new@example.com", profile: false });
  const r = await profile.POST(req("/api/auth/profile", { token: u.token, json: { name: "Eve", role: "superadmin", isAdmin: true } }));
  assert.equal(r.status, 200);
  assert.equal((await db().collection("users").doc(u.uid).get()).data()!.role, "customer");
  const again = await profile.POST(req("/api/auth/profile", { token: u.token, json: { name: "Eve", role: "superadmin" } }));
  assert.equal((await again.json()).role, "customer");
});

test("the super-admin address cannot be claimed through public sign-up (email or Google)", async () => {
  const u = await makeUser({ email: "MD@KGS-Associates.com", profile: false });
  const r = await profile.POST(req("/api/auth/profile", { token: u.token, json: { name: "Squatter" } }));
  assert.equal(r.status, 403);
  assert.equal((await db().collection("users").doc(u.uid).get()).exists, false);
  assert.equal((await adminStats.GET(req("/api/admin/stats", { token: u.token }))).status, 403);
});

test("customers cannot escalate privileges through the profile endpoint", async () => {
  const c = await makeUser({ email: "c@example.com" });
  const r = await account.PATCH(req("/api/account", { token: c.token, method: "PATCH", json: { name: "C", role: "superadmin", status: "active", mustChangePassword: false, address: {} } }));
  assert.equal(r.status, 200);
  assert.equal((await db().collection("users").doc(c.uid).get()).data()!.role, "customer");
  assert.equal((await adminStats.GET(req("/api/admin/stats", { token: c.token }))).status, 403);
});

test("customers can only see their own orders and cannot cancel or pay for another customer's", async () => {
  await makeProduct("a");
  const alice = await makeUser({ email: "alice@example.com" });
  const bob = await makeUser({ email: "bob@example.com" });
  const r = await checkout.POST(req("/api/checkout", { token: alice.token, json: { idempotencyKey: "alice-key-1", items: [{ productId: "a", qty: 1 }], customer: customerInfo, address } }));
  const { orderRef } = await r.json();
  assert.equal((await orders.GET(req(`/api/orders?ref=${orderRef}`, { token: alice.token }))).status, 200);
  assert.equal((await orders.GET(req(`/api/orders?ref=${orderRef}`, { token: bob.token }))).status, 404);
  assert.equal((await checkout.GET(req(`/api/checkout?ref=${orderRef}`, { token: bob.token }))).status, 404);
  assert.equal((await cancel.POST(req("/api/checkout/cancel", { token: bob.token, json: { ref: orderRef } }))).status, 404);
  const list = await (await orders.GET(req("/api/orders", { token: bob.token }))).json();
  assert.equal(list.orders.length, 0);
  assert.equal((await db().collection("orders").get()).docs[0].data().paymentStatus, "pending");
});

test("carts are private per user", async () => {
  const a = await makeUser({ email: "a@example.com" });
  const b = await makeUser({ email: "b@example.com" });
  await cart.PUT(req("/api/cart", { token: a.token, method: "PUT", json: { items: [{ productId: "p", qty: 2 }, { productId: "p", qty: 1 }, { productId: "q", qty: -3 }] } }));
  assert.deepEqual((await (await cart.GET(req("/api/cart", { token: a.token }))).json()).items, [{ productId: "p", qty: 3 }]);
  assert.deepEqual((await (await cart.GET(req("/api/cart", { token: b.token }))).json()).items, []);
});

test("forced password change: admin APIs are blocked until the password is changed", async () => {
  const admin = await makeUser({ email: "md@kgs-associates.com", role: "superadmin", mustChangePassword: true });
  const blocked = await adminStats.GET(req("/api/admin/stats", { token: admin.token }));
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).code, "PASSWORD_CHANGE_REQUIRED");
  assert.equal((await changePw.POST(req("/api/admin/change-password", { token: admin.token, json: { password: "short" } }))).status, 400); // under 6 characters
  assert.equal((await changePw.POST(req("/api/admin/change-password", { token: admin.token, json: { password: "x".repeat(129) } }))).status, 400);
  await new Promise((r) => setTimeout(r, 1100)); // token revocation has one-second granularity
  assert.equal((await changePw.POST(req("/api/admin/change-password", { token: admin.token, json: { password: "abcdef" } }))).status, 200);
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal((await db().collection("users").doc(admin.uid).get()).data()!.mustChangePassword, false);
  // the old session was revoked server-side
  assert.equal((await adminStats.GET(req("/api/admin/stats", { token: admin.token }))).status, 401);
  const fresh = await adminAuth().getUser(admin.uid);
  assert.ok(fresh.tokensValidAfterTime);
});

test("a normal super admin can use the admin API", async () => {
  const admin = await makeUser({ email: "md@kgs-associates.com", role: "superadmin" });
  assert.equal((await adminStats.GET(req("/api/admin/stats", { token: admin.token }))).status, 200);
  assert.equal((await adminProducts.GET(req("/api/admin/products", { token: admin.token }))).status, 200);
});

test("admin can disable a customer, who is then locked out", async () => {
  const admin = await makeUser({ email: "md@kgs-associates.com", role: "superadmin" });
  const c = await makeUser({ email: "c@example.com" });
  const r = await adminCustomer.PATCH(req(`/api/admin/customers/${c.uid}`, { token: admin.token, method: "PATCH", json: { status: "disabled" } }), { params: Promise.resolve({ id: c.uid }) });
  assert.equal(r.status, 200);
  assert.ok([401, 403].includes((await me.GET(req("/api/me", { token: c.token }))).status), "disabled customer is locked out");
});
