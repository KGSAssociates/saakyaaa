import { NextRequest } from "next/server";
import Stripe from "stripe";
import { adminAuth, adminDb } from "@/lib/server/firebase-admin";
import { __setStripeForTests } from "@/lib/server/stripe";

export const db = () => adminDb();

export async function clearAll() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/accounts`, { method: "DELETE" });
}

export type StripeStub = { refunds: { id: string; amount: number; key?: string }[]; cancelled: string[]; intents: number; failRefunds: boolean };

/** A real Stripe client (so webhook signature verification is genuine) with the network resources replaced. */
export function installStripeStub(): StripeStub {
  const stub: StripeStub = { refunds: [], cancelled: [], intents: 0, failRefunds: false };
  const real = new Stripe("sk_test_dummy_not_a_real_key");
  const r = real as unknown as Record<string, unknown>;
  r.paymentIntents = {
    create: async (p: { amount: number }) => ({ id: `pi_test_${++stub.intents}`, client_secret: `cs_${stub.intents}`, amount: p.amount, status: "requires_payment_method" }),
    retrieve: async (id: string) => ({ id, client_secret: "cs_x", status: "requires_payment_method" }),
    cancel: async (id: string) => (stub.cancelled.push(id), { id, status: "canceled" }),
  };
  r.refunds = {
    create: async (p: { payment_intent: string; amount: number }, o?: { idempotencyKey?: string }) => {
      if (stub.failRefunds) throw new Error("stripe down");
      if (o?.idempotencyKey && stub.refunds.some((x) => x.key === o.idempotencyKey)) return { id: "re_dup" };
      stub.refunds.push({ id: `re_${stub.refunds.length + 1}`, amount: p.amount, key: o?.idempotencyKey });
      return { id: `re_${stub.refunds.length}` };
    },
  };
  __setStripeForTests(real);
  return stub;
}

export async function makeUser(opts: { email: string; role?: "customer" | "superadmin"; status?: string; mustChangePassword?: boolean; profile?: boolean }) {
  const u = await adminAuth().createUser({ email: opts.email, password: "Passw0rd!Passw0rd" });
  if (opts.profile !== false) {
    await db().collection("users").doc(u.uid).set({
      name: opts.email.split("@")[0], email: opts.email, role: opts.role ?? "customer", status: opts.status ?? "active",
      mustChangePassword: opts.mustChangePassword ?? false, createdAt: new Date(), phone: "", provider: "password",
    });
  }
  const custom = await adminAuth().createCustomToken(u.uid);
  const res = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  const { idToken } = (await res.json()) as { idToken: string };
  return { uid: u.uid, token: idToken };
}

export function req(url: string, init: { method?: string; token?: string; json?: unknown; headers?: Record<string, string>; body?: string } = {}) {
  const headers: Record<string, string> = { ...(init.headers || {}) };
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  if (init.json !== undefined) headers["content-type"] = "application/json";
  return new NextRequest(`http://localhost:3000${url}`, {
    method: init.method ?? (init.json !== undefined ? "POST" : "GET"),
    headers,
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
}

export async function makeProduct(id: string, o: Partial<{ priceCents: number | null; stock: number; reserved: number; status: string; available: boolean }> = {}) {
  await db().collection("products").doc(id).set({
    name: `Product ${id}`, slug: id, description: "", image: "", subtype: "", categoryId: "cat", categoryName: "Cat",
    priceCents: o.priceCents === undefined ? 1000 : o.priceCents, stock: o.stock ?? 10, reserved: o.reserved ?? 0,
    lowStockThreshold: 2, available: o.available ?? true, status: o.status ?? "active", createdAt: new Date(), updatedAt: new Date(),
  });
}

export const customerInfo = { name: "Jane Doe", email: "jane@example.com", phone: "5551234567" };
export const address = { line1: "1 Main St", line2: "", city: "Austin", state: "TX", postalCode: "78701", country: "United States" };

export function signedWebhook(event: Record<string, unknown>) {
  const payload = JSON.stringify(event);
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET! });
  return { payload, header };
}

let evt = 0;
export function piEvent(type: string, orderId: string, o: { pi?: string; amount?: number; received?: number; created?: number; failMsg?: string } = {}) {
  return {
    id: `evt_${++evt}_${Date.now()}`, object: "event", type, created: o.created ?? Math.floor(Date.now() / 1000),
    data: { object: { id: o.pi ?? "pi_x", object: "payment_intent", amount: o.amount, amount_received: o.received ?? o.amount, currency: "usd", metadata: { orderId }, last_payment_error: o.failMsg ? { message: o.failMsg } : null, cancellation_reason: null } },
  };
}
export function refundEvent(pi: string, refunded: number, amount: number) {
  return { id: `evt_r${++evt}_${Date.now()}`, object: "event", type: "charge.refunded", created: Math.floor(Date.now() / 1000), data: { object: { id: "ch_x", object: "charge", payment_intent: pi, amount_refunded: refunded, amount } } };
}
