import test, { after, before } from "node:test";
import { readFileSync } from "node:fs";
import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs } from "firebase/firestore";

let env: RulesTestEnvironment;
before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-saakya-rules", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, "users/alice"), { role: "customer", email: "alice@example.com" });
    await setDoc(doc(d, "users/admin"), { role: "superadmin" });
    await setDoc(doc(d, "products/p1"), { priceCents: 1000, stock: 5, reserved: 0 });
    await setDoc(doc(d, "orders/o1"), { userId: "alice", totalCents: 1000, paymentStatus: "pending" });
    await setDoc(doc(d, "payments/o1"), { userId: "alice", status: "pending" });
    await setDoc(doc(d, "carts/alice"), { items: [] });
    await setDoc(doc(d, "categories/c1"), { name: "C" });
    await setDoc(doc(d, "stripe_events/e1"), { type: "x" });
    await setDoc(doc(d, "stock_movements/m1"), { delta: 1 });
  });
});
after(() => env.cleanup());

const actors = () => [["anonymous", env.unauthenticatedContext()], ["customer", env.authenticatedContext("alice", { email: "alice@example.com" })], ["even a claimed admin token", env.authenticatedContext("admin", { role: "superadmin", admin: true })]] as const;

test("Firestore rules: no client (anonymous, customer or forged-admin) can read or write any collection", async () => {
  const targets = ["users/alice", "users/admin", "products/p1", "orders/o1", "payments/o1", "carts/alice", "categories/c1", "stripe_events/e1", "stock_movements/m1", "anything/else"];
  for (const [who, ctx] of actors()) {
    const d = ctx.firestore();
    for (const path of targets) {
      await assertFails(getDoc(doc(d, path)));
      await assertFails(setDoc(doc(d, path), { x: 1 }));
      await assertFails(updateDoc(doc(d, path), { x: 1 }));
      await assertFails(deleteDoc(doc(d, path)));
    }
    for (const col of ["users", "products", "orders", "payments", "carts"]) await assertFails(getDocs(collection(d, col)));
    void who;
  }
});

test("Firestore rules: customers cannot change prices, stock, payment status or roles", async () => {
  const d = env.authenticatedContext("alice").firestore();
  await assertFails(updateDoc(doc(d, "products/p1"), { priceCents: 1 }));
  await assertFails(updateDoc(doc(d, "products/p1"), { stock: 9999 }));
  await assertFails(updateDoc(doc(d, "orders/o1"), { paymentStatus: "paid" }));
  await assertFails(updateDoc(doc(d, "payments/o1"), { status: "paid" }));
  await assertFails(updateDoc(doc(d, "users/alice"), { role: "superadmin" }));
  await assertFails(setDoc(doc(d, "users/mallory"), { role: "superadmin" }));
});
