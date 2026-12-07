import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { plain } from "@/lib/server/serialize";
import { str } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const db = adminDb();
  const moves = await db.collection("stock_movements").orderBy("createdAt", "desc").limit(30).get();
  return NextResponse.json({ movements: moves.docs.map((d) => plain(d.data(), d.id)) });
}

// Atomic stock adjustment: either a relative `delta` or an absolute `set` (counted stock on hand).
export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const body = await request.json().catch(() => ({}));
  const productId = str(body.productId, 128);
  const hasSet = body.set !== undefined && body.set !== "";
  const n = Number(hasSet ? body.set : body.delta);
  if (!productId || !Number.isInteger(n) || Math.abs(n) > 1_000_000 || (hasSet && n < 0)) {
    return NextResponse.json({ error: "Enter a whole number" }, { status: 400 });
  }
  const db = adminDb();
  const ref = db.collection("products").doc(productId);
  try {
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw Object.assign(new Error("Product not found"), { code: "NF" });
      const p = snap.data()!;
      const delta = hasSet ? n - (p.stock ?? 0) : n;
      const stock = (p.stock ?? 0) + delta;
      if (stock < (p.reserved ?? 0)) {
        throw Object.assign(new Error(`Stock cannot go below the ${p.reserved} units reserved by open checkouts`), { code: "LOW" });
      }
      tx.update(ref, { stock, updatedAt: FieldValue.serverTimestamp() });
      tx.create(db.collection("stock_movements").doc(), {
        productId, productName: p.name, delta, reason: str(body.reason, 120) || "manual adjustment", by: auth.user.email, createdAt: FieldValue.serverTimestamp(),
      });
      return { stock };
    });
    return NextResponse.json(result);
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err.code === "NF") return NextResponse.json({ error: err.message }, { status: 404 });
    if (err.code === "LOW") return NextResponse.json({ error: err.message }, { status: 409 });
    throw e;
  }
}
