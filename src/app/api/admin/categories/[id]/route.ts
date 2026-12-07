import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { str } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const name = str(body?.name, 80);
  if (!name) return NextResponse.json({ error: "Category name is required" }, { status: 400 });
  const db = adminDb();
  const ref = db.collection("categories").doc(id);
  if (!(await ref.get()).exists) return NextResponse.json({ error: "Category not found" }, { status: 404 });
  await ref.update({
    name,
    shortName: str(body.shortName, 40) || name,
    heading: str(body.heading, 200),
    description: str(body.description, 500),
    image: str(body.image, 600),
    updatedAt: FieldValue.serverTimestamp(),
  });
  // Keep the denormalised name on products in sync.
  const prods = await db.collection("products").where("categoryId", "==", id).get();
  const batch = db.batch();
  prods.docs.forEach((d) => batch.update(d.ref, { categoryName: name }));
  await batch.commit();
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const db = adminDb();
  const used = await db.collection("products").where("categoryId", "==", id).limit(1).get();
  if (!used.empty) return NextResponse.json({ error: "Move or remove this category's products first" }, { status: 409 });
  await db.collection("categories").doc(id).delete();
  return NextResponse.json({ ok: true });
}
