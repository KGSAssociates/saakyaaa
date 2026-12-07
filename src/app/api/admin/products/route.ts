import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { paginate, pageParams, plain } from "@/lib/server/serialize";
import { parseProduct } from "@/lib/server/products-input";
import { slugify } from "@/lib/server/catalog";
import { imageIsFree } from "@/lib/server/product-images";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") || "").toLowerCase().trim();
  const category = sp.get("category") || "";
  const status = sp.get("status") || "";
  const stock = sp.get("stock") || ""; // low | out | in
  const sort = sp.get("sort") || "name";
  const dir = sp.get("dir") === "desc" ? -1 : 1;

  const snap = await adminDb().collection("products").get();
  let rows = snap.docs.map((d) => {
    const p = plain<Record<string, any>>(d.data(), d.id); // eslint-disable-line @typescript-eslint/no-explicit-any
    p.available_qty = Math.max(0, (p.stock ?? 0) - (p.reserved ?? 0));
    return p;
  });
  if (q) rows = rows.filter((p) => `${p.name} ${p.categoryName} ${p.subtype}`.toLowerCase().includes(q));
  if (category) rows = rows.filter((p) => p.categoryId === category);
  if (status) rows = rows.filter((p) => p.status === status);
  if (stock === "out") rows = rows.filter((p) => p.available_qty === 0);
  if (stock === "low") rows = rows.filter((p) => p.available_qty > 0 && p.available_qty <= (p.lowStockThreshold ?? 10));
  if (stock === "in") rows = rows.filter((p) => p.available_qty > (p.lowStockThreshold ?? 10));
  const key = ["name", "priceCents", "stock", "updatedAt", "categoryName"].includes(sort) ? sort : "name";
  rows.sort((a, b) => {
    const x = a[key] ?? "", y = b[key] ?? "";
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * dir;
  });
  const { page, pageSize } = pageParams(sp);
  return NextResponse.json(paginate(rows, page, pageSize));
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  const parsed = parseProduct(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const db = adminDb();
  const cat = await db.collection("categories").doc(parsed.data.categoryId).get();
  if (!cat.exists) return NextResponse.json({ error: "Category not found" }, { status: 400 });
  if (parsed.data.imagePublicId && !(await imageIsFree(parsed.data.imagePublicId))) {
    return NextResponse.json({ error: "That image is already used by another product" }, { status: 409 });
  }
  const stock = Number(body.stock ?? 0);
  if (!Number.isInteger(stock) || stock < 0 || stock > 1_000_000) {
    return NextResponse.json({ error: "Stock must be a whole number of 0 or more" }, { status: 400 });
  }
  const ref = db.collection("products").doc();
  await ref.create({
    ...parsed.data,
    slug: `${slugify(parsed.data.name)}-${ref.id.slice(0, 5).toLowerCase()}`,
    categoryName: cat.data()!.name,
    stock,
    reserved: 0,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (stock > 0) {
    await db.collection("stock_movements").add({ productId: ref.id, productName: parsed.data.name, delta: stock, reason: "initial stock", by: auth.user.email, createdAt: FieldValue.serverTimestamp() });
  }
  return NextResponse.json({ id: ref.id }, { status: 201 });
}
