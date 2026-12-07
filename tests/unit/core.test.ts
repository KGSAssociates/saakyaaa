import test from "node:test";
import assert from "node:assert/strict";
import { dollarsToCents } from "../../src/lib/money.ts";
import { normalizeLines, priceOrder, type PricedProduct } from "../../src/lib/orders.ts";
import { canTransition, inventoryAction, orderStatusAfterPayment, canSetOrderStatus } from "../../src/lib/payment-state.ts";

const prod = (o: Partial<PricedProduct> = {}): PricedProduct => ({
  id: "p1", name: "Tea", image: "/t.png", priceCents: 1250, stock: 10, reserved: 2, status: "active", available: true, ...o,
});

test("dollarsToCents parses and rejects", () => {
  assert.equal(dollarsToCents("12.5"), 1250);
  assert.equal(dollarsToCents("$1,200.00"), 120000);
  assert.equal(dollarsToCents("-3"), null);
  assert.equal(dollarsToCents("1.234"), null);
  assert.equal(dollarsToCents("abc"), null);
});

test("normalizeLines merges and filters", () => {
  const lines = normalizeLines([{ productId: "a", qty: 1 }, { productId: "a", qty: 2 }, { productId: "b", qty: 0 }, { productId: "", qty: 1 }, { productId: "c", qty: 1.5 }]);
  assert.deepEqual(lines, [{ productId: "a", qty: 3 }]);
});

test("priceOrder uses DB price and enforces availability (stock - reserved)", () => {
  const m = new Map([["p1", prod()]]);
  const ok = priceOrder([{ productId: "p1", qty: 3 }], m);
  assert.ok(ok.ok && ok.totalCents === 3750);
  const over = priceOrder([{ productId: "p1", qty: 9 }], m);
  assert.ok(!over.ok && /Only 8/.test(over.error));
});

test("priceOrder rejects unavailable, archived, unpriced, out of stock", () => {
  for (const o of [{ available: false }, { status: "archived" }, { priceCents: null }, { stock: 2, reserved: 2 }]) {
    assert.equal(priceOrder([{ productId: "p1", qty: 1 }], new Map([["p1", prod(o)]])).ok, false);
  }
  assert.equal(priceOrder([{ productId: "zz", qty: 1 }], new Map()).ok, false);
  assert.equal(priceOrder([], new Map()).ok, false);
});

test("payment transitions only move forward", () => {
  assert.ok(canTransition("pending", "paid"));
  assert.ok(!canTransition("paid", "failed"));
  assert.ok(canTransition("failed", "paid"));
});

test("inventory actions", () => {
  assert.equal(inventoryAction("paid", "reserved"), "commit");
  assert.equal(inventoryAction("paid", "released"), "recommit");
  assert.equal(inventoryAction("paid", "committed"), "none");
  assert.equal(inventoryAction("failed", "reserved"), "release");
  assert.equal(inventoryAction("expired", "released"), "none");
});

test("order status stays separate from payment status", () => {
  assert.equal(orderStatusAfterPayment("pending", "paid"), "confirmed");
  assert.equal(orderStatusAfterPayment("processing", "refunded"), "processing");
  assert.ok(!canSetOrderStatus("pending", "processing", "pending"));
  assert.ok(canSetOrderStatus("confirmed", "processing", "paid"));
  assert.ok(!canSetOrderStatus("completed", "cancelled", "paid"));
});
