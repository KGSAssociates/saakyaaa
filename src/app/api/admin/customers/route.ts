import { NextRequest, NextResponse } from "next/server";
import { AggregateField, type Query } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { pageParams, plain } from "@/lib/server/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") || "").trim().toLowerCase();
  const { page, pageSize } = pageParams(sp);
  const db = adminDb();

  let query: Query = db.collection("users").where("role", "==", "customer");
  if (q) query = query.where("email", "==", q); // exact email search
  const total = (await query.count().get()).data().count;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(page, pages);
  const snap = await query.orderBy("createdAt", "desc").offset((p - 1) * pageSize).limit(pageSize).get();

  // Per-customer booking totals for this page only (aggregation queries, no document reads).
  const rows = await Promise.all(
    snap.docs.map(async (d) => {
      const u = plain<Record<string, any>>(d.data(), d.id); // eslint-disable-line @typescript-eslint/no-explicit-any
      const mine = db.collection("orders").where("userId", "==", d.id);
      const [all, paid] = await Promise.all([
        mine.count().get(),
        mine.where("paymentStatus", "==", "paid").aggregate({ spent: AggregateField.sum("totalCents") }).get(),
      ]);
      return { id: u.id, name: u.name, email: u.email, phone: u.phone || "", status: u.status || "active", provider: u.provider, createdAt: u.createdAt, orders: all.data().count, spentCents: paid.data().spent ?? 0 };
    }),
  );
  return NextResponse.json({ rows, total, page: p, pages, pageSize });
}
