import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { parseProduct } from "@/lib/server/products-input";
import { discardImage, imageIsFree } from "@/lib/server/product-images";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

// Stock is changed only through /api/admin/inventory (atomic deltas) so edits can't overwrite concurrent sales.
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  const db = adminDb();
  const ref = db.collection("products").doc(id);
  const existing = await ref.get();
  if (!existing.exists) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  const oldPublicId: string = existing.data()!.imagePublicId || "";

  // Quick toggles (status/availability only) or a full edit.
  if (body.quick) {
    const patch: Record<string, unknown> = {};
    if (typeof body.available === "boolean") patch.available = body.available;
    if (["active", "draft", "archived"].includes(body.status)) patch.status = body.status;
    if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    await ref.update({ ...patch, updatedAt: FieldValue.serverTimestamp() });
    return NextResponse.json({ ok: true });
  }
  const parsed = parseProduct(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const cat = await db.collection("categories").doc(parsed.data.categoryId).get();
  if (!cat.exists) return NextResponse.json({ error: "Category not found" }, { status: 400 });
  const newPublicId = parsed.data.imagePublicId;
  if (newPublicId && newPublicId !== oldPublicId && !(await imageIsFree(newPublicId))) {
    return NextResponse.json({ error: "That image is already used by another product" }, { status: 409 });
  }
  // Existing orders keep their own item snapshot, so editing price/name never alters booking history.
  await ref.update({ ...parsed.data, categoryName: cat.data()!.name, updatedAt: FieldValue.serverTimestamp() });
  // Replaced or removed image: delete the previous one from Cloudinary (best effort, after the product is saved).
  if (oldPublicId && oldPublicId !== newPublicId) await discardImage(oldPublicId);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const ref = adminDb().collection("products").doc(id);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  if ((snap.data()!.reserved ?? 0) > 0) {
    return NextResponse.json({ error: "This product has stock reserved by open checkouts. Archive it instead." }, { status: 409 });
  }
  await ref.delete();
  await discardImage(snap.data()!.imagePublicId || ""); // order history is unaffected: orders store their own item snapshot
  return NextResponse.json({ ok: true });
}
