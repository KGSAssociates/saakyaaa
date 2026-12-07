import { NextRequest, NextResponse } from "next/server";
import { Timestamp, type Query } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { pageParams, plain } from "@/lib/server/serialize";
import { ORDER_REF_RE } from "@/lib/server/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = ["pending", "confirmed", "processing", "completed", "cancelled"];
const PAYMENTS = ["pending", "paid", "failed", "cancelled", "expired", "partially_refunded", "refunded"];

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const summary = (o: Row) => ({
  id: o.id, orderRef: o.orderRef, customer: o.customer, itemCount: o.itemCount, totalCents: o.totalCents,
  status: o.status, paymentStatus: o.paymentStatus, needsReview: o.needsReview === true || o.refundRequired === true, createdAt: o.createdAt,
});

/**
 * Bookings list backed by Firestore queries (equality filters + date range + ordering + offset pagination
 * + count aggregation); composite indexes are declared in firestore.indexes.json.
 * Search is exact: by booking reference (SK-…) or customer email.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const sp = request.nextUrl.searchParams;
  const { page, pageSize } = pageParams(sp);
  const status = STATUSES.includes(sp.get("status") || "") ? sp.get("status")! : "";
  const payment = PAYMENTS.includes(sp.get("payment") || "") ? sp.get("payment")! : "";
  const from = sp.get("from") ? Date.parse(sp.get("from")!) : NaN;
  const to = sp.get("to") ? Date.parse(sp.get("to")!) + 86_400_000 : NaN;
  const hasRange = !Number.isNaN(from) || !Number.isNaN(to);
  const userId = sp.get("userId") || "";
  const q = (sp.get("q") || "").trim();
  const dir = sp.get("dir") === "asc" ? "asc" : "desc";
  const sort = sp.get("sort") === "totalCents" && !hasRange ? "totalCents" : "createdAt";
  const col = adminDb().collection("orders");

  // Exact-match search: bounded result set, remaining filters applied to it.
  if (q) {
    const ref = q.toUpperCase();
    const base: Query = ORDER_REF_RE.test(ref) ? col.where("orderRef", "==", ref) : col.where("customer.email", "==", q.toLowerCase());
    const snap = await base.limit(500).get();
    let rows = snap.docs.map((d) => plain<Row>(d.data(), d.id));
    if (status) rows = rows.filter((o) => o.status === status);
    if (payment) rows = rows.filter((o) => o.paymentStatus === payment);
    if (!Number.isNaN(from)) rows = rows.filter((o) => o.createdAt >= from);
    if (!Number.isNaN(to)) rows = rows.filter((o) => o.createdAt < to);
    rows.sort((a, b) => (dir === "asc" ? 1 : -1) * ((a[sort] ?? 0) - (b[sort] ?? 0)));
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    const p = Math.min(page, pages);
    return NextResponse.json({ rows: rows.slice((p - 1) * pageSize, p * pageSize).map(summary), total: rows.length, page: p, pages, pageSize });
  }

  let query: Query = col;
  if (userId) {
    query = query.where("userId", "==", userId);
  } else {
    if (status) query = query.where("status", "==", status);
    if (payment) query = query.where("paymentStatus", "==", payment);
    if (!Number.isNaN(from)) query = query.where("createdAt", ">=", Timestamp.fromMillis(from));
    if (!Number.isNaN(to)) query = query.where("createdAt", "<", Timestamp.fromMillis(to));
  }
  const total = (await query.count().get()).data().count;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(page, pages);
  const snap = await query.orderBy(sort, dir).offset((p - 1) * pageSize).limit(pageSize).get();
  return NextResponse.json({ rows: snap.docs.map((d) => summary(plain<Row>(d.data(), d.id))), total, page: p, pages, pageSize });
}
