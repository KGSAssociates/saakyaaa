import { NextRequest, NextResponse } from "next/server";
import { AggregateField, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { sweepExpiredReservations } from "@/lib/server/orders";
import { availableStock } from "@/lib/orders";
import { plain } from "@/lib/server/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const db = adminDb();
  await sweepExpiredReservations(25).catch(() => {});

  const orders = db.collection("orders");
  const payments = db.collection("payments");
  const since = Timestamp.fromMillis(Date.now() - 30 * DAY);
  const money = (status: string) =>
    payments.where("status", "==", status).aggregate({ n: AggregateField.count(), amount: AggregateField.sum("amountMinor"), refunded: AggregateField.sum("refundAmountMinor") }).get();

  // Every figure below is an aggregation over ALL records (no document cap); only the 30-day trend reads documents.
  const [totalBookings, pending, failed, paid, partial, refunded, products, customers, trendOrders, trendPaid] = await Promise.all([
    orders.count().get(),
    orders.where("status", "==", "pending").where("paymentStatus", "==", "pending").count().get(),
    payments.where("status", "==", "failed").count().get(),
    money("paid"),
    money("partially_refunded"),
    money("refunded"),
    db.collection("products").select("status", "stock", "reserved", "lowStockThreshold").get(),
    db.collection("users").where("role", "==", "customer").count().get(),
    orders.where("createdAt", ">=", since).select("createdAt").get(),
    payments.where("paidAt", ">=", since).select("amountMinor", "refundAmountMinor", "paidAt", "status").get(),
  ]);

  let revenueCents = 0;
  let successful = 0;
  for (const r of [paid, partial, refunded]) {
    const d = r.data();
    successful += d.n;
    revenueCents += (d.amount ?? 0) - (d.refunded ?? 0);
  }
  const trend = new Map<string, { revenueCents: number; bookings: number }>();
  const now = Date.now();
  for (let i = 29; i >= 0; i--) trend.set(dayKey(now - i * DAY), { revenueCents: 0, bookings: 0 });
  for (const d of trendPaid.docs) {
    const p = d.data();
    const bucket = trend.get(dayKey(p.paidAt.toMillis()));
    if (bucket) bucket.revenueCents += (p.amountMinor ?? 0) - (p.refundAmountMinor ?? 0);
  }
  for (const d of trendOrders.docs) {
    const bucket = trend.get(dayKey(d.data().createdAt.toMillis()));
    if (bucket) bucket.bookings++;
  }

  let active = 0, low = 0, out = 0;
  for (const d of products.docs) {
    const p = d.data();
    if (p.status === "archived") continue;
    active++;
    const avail = availableStock({ stock: p.stock ?? 0, reserved: p.reserved ?? 0 });
    if (avail === 0) out++;
    else if (avail <= (p.lowStockThreshold ?? 10)) low++;
  }

  const recent = await db.collection("orders").orderBy("createdAt", "desc").limit(8).get();
  return NextResponse.json({
    revenueCents,
    totalBookings: totalBookings.data().count,
    successfulPayments: successful,
    pendingBookings: pending.data().count,
    failedPayments: failed.data().count,
    totalProducts: active,
    lowStock: low,
    outOfStock: out,
    totalCustomers: customers.data().count,
    trend: [...trend].map(([date, v]) => ({ date, ...v })),
    recent: recent.docs.map((d) => {
      const o = plain<Record<string, unknown>>(d.data(), d.id);
      return { id: o.id, orderRef: o.orderRef, customer: o.customer, totalCents: o.totalCents, status: o.status, paymentStatus: o.paymentStatus, createdAt: o.createdAt };
    }),
  });
}
