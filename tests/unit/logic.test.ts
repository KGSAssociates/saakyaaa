import test from "node:test";
import assert from "node:assert/strict";
import { planPayment } from "../../src/lib/payment-state.ts";
import { validatePassword } from "../../src/lib/password.ts";
import { renderOrderEmail, escapeHtml } from "../../src/lib/email-template.ts";
import { rateLimit } from "../../src/lib/server/rate-limit.ts";
import { parseProduct } from "../../src/lib/server/products-input.ts";
import { evaluateAccess } from "../../src/lib/server/access.ts";

const base: Parameters<typeof planPayment>[0] = { current: "pending", next: "paid", inventoryState: "reserved", orderStatus: "pending", items: [{ qty: 2, free: 0 }] };

test("planPayment: normal payment commits reserved stock and confirms", () => {
  const p = planPayment({ ...base });
  assert.deepEqual([p.action, p.confirm, p.refundRequired, p.orderStatus], ["commit", true, false, "confirmed"]);
});
test("planPayment: late payment re-takes stock only when every line is available", () => {
  const ok = planPayment({ ...base, current: "expired", inventoryState: "released", orderStatus: "cancelled", items: [{ qty: 2, free: 2 }, { qty: 1, free: 5 }] });
  assert.deepEqual([ok.action, ok.refundRequired, ok.orderStatus], ["recommit", false, "confirmed"]);
  const short = planPayment({ ...base, current: "expired", inventoryState: "released", orderStatus: "cancelled", items: [{ qty: 2, free: 2 }, { qty: 1, free: 0 }] });
  assert.deepEqual([short.action, short.refundRequired, short.orderStatus, short.confirm], ["none", true, "cancelled", false]);
  const gone = planPayment({ ...base, current: "failed", inventoryState: "released", items: [{ qty: 1, free: null }] });
  assert.equal(gone.refundRequired, true);
});
test("planPayment: an administrator-cancelled order is never reinstated by a payment", () => {
  const p = planPayment({ ...base, current: "pending", inventoryState: "released", orderStatus: "cancelled", items: [{ qty: 1, free: 99 }] });
  assert.equal(p.refundRequired, true);
});
test("planPayment: stale or repeated transitions do nothing", () => {
  assert.equal(planPayment({ ...base, current: "paid", next: "failed", inventoryState: "committed", orderStatus: "confirmed" }).move, false);
  assert.equal(planPayment({ ...base, current: "paid", next: "paid", inventoryState: "committed", orderStatus: "confirmed" }).move, false);
});
test("planPayment: failure releases the reservation exactly once", () => {
  assert.equal(planPayment({ ...base, next: "failed" }).action, "release");
  assert.equal(planPayment({ ...base, next: "failed", inventoryState: "released" }).action, "none");
});

test("password policy", () => {
  assert.ok(validatePassword("short1A"));
  assert.ok(validatePassword("alllowercase123"));
  assert.ok(validatePassword("NOLOWERCASE123"));
  assert.equal(validatePassword("Str0ngEnough!"), null);
});

test("order email escapes customer-controlled text", () => {
  const evil = '<script>alert(1)</script>"&';
  const m = renderOrderEmail(
    { orderRef: "SK-1", items: [{ name: evil, qty: 1, unitPriceCents: 100, lineTotalCents: 100 }], subtotalCents: 100, discountCents: 0, totalCents: 100, customer: { name: evil, email: "a@b.c", phone: "1" }, address: { line1: evil, line2: "", city: "x", state: "", postalCode: "1", country: "US" }, notes: evil },
    { storeName: "Saakya", orderUrl: "https://x.test/orders/SK-1", supportEmail: "s@x.test" },
  );
  assert.ok(!m.html.includes("<script>"));
  assert.ok(m.html.includes(escapeHtml(evil)));
  assert.ok(m.html.includes("$1.00") && m.subject === "Order SK-1 confirmed");
});

test("rate limiter blocks after the limit and is keyed per caller", () => {
  const r = () => new Request("http://x", { headers: { "x-forwarded-for": "9.9.9.9" } });
  const name = `t${Math.random()}`;
  for (let i = 0; i < 3; i++) assert.equal(rateLimit(r(), name, 3, 60_000), null);
  const blocked = rateLimit(r(), name, 3, 60_000);
  assert.equal(blocked?.status, 429);
  assert.ok(blocked?.headers.get("retry-after"));
  assert.equal(rateLimit(r(), name, 3, 60_000, "another-user"), null);
});

test("product input validation", () => {
  const ok = parseProduct({ name: "Tea", categoryId: "c", price: "12.50", image: "https://x.test/a.png" });
  assert.ok(ok.ok && ok.data.priceCents === 1250);
  for (const bad of [{ name: "", categoryId: "c" }, { name: "T", categoryId: "" }, { name: "T", categoryId: "c", price: "0" }, { name: "T", categoryId: "c", price: "1e3" }, { name: "T", categoryId: "c", image: "javascript:x" }]) {
    assert.equal(parseProduct(bad).ok, false);
  }
  assert.equal((parseProduct({ name: "T", categoryId: "c", price: "" }) as { data: { priceCents: null } }).data.priceCents, null);
});

test("access policy: roles, disabled accounts and forced password change", () => {
  const u = { uid: "1", email: "a@b.c", name: "", role: "customer", status: "active", mustChangePassword: false, profileExists: true } as const;
  assert.equal(evaluateAccess(u, {}), null);
  assert.equal(evaluateAccess(u, { admin: true })?.status, 403);
  assert.equal(evaluateAccess({ ...u, status: "disabled" }, {})?.status, 403);
  assert.equal(evaluateAccess({ ...u, profileExists: false }, {})?.status, 403);
  assert.equal(evaluateAccess({ ...u, profileExists: false }, { allowNoProfile: true }), null);
  const admin = { ...u, role: "superadmin" } as const;
  assert.equal(evaluateAccess(admin, { admin: true }), null);
  assert.equal(evaluateAccess({ ...admin, mustChangePassword: true }, { admin: true })?.code, "PASSWORD_CHANGE_REQUIRED");
  assert.equal(evaluateAccess({ ...admin, mustChangePassword: true }, { admin: true, allowPasswordChange: true }), null);
});

import { optimizedImage, isCloudinaryUrl, PUBLIC_ID_RE } from "../../src/lib/images.ts";
test("image helpers: Cloudinary urls get f_auto,q_auto; local images are untouched", () => {
  const u = "https://res.cloudinary.com/foqae10c/image/upload/v1/saakya/products/abc123.png";
  assert.equal(optimizedImage(u), "https://res.cloudinary.com/foqae10c/image/upload/f_auto,q_auto/v1/saakya/products/abc123.png");
  assert.ok(optimizedImage(u, 400).includes("/f_auto,q_auto,c_limit,w_400/"));
  assert.equal(optimizedImage(optimizedImage(u)), optimizedImage(u), "idempotent");
  assert.equal(optimizedImage("/products/bath-tissues.png"), "/products/bath-tissues.png");
  assert.equal(optimizedImage(""), "");
  assert.ok(isCloudinaryUrl(u) && !isCloudinaryUrl("https://evil.example/image/upload/x"));
  assert.ok(PUBLIC_ID_RE.test("saakya/products/abc123") && !PUBLIC_ID_RE.test("saakya/products/../x") && !PUBLIC_ID_RE.test("other/abc123"));
});
