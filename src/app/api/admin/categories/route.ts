import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { str } from "@/lib/server/rate-limit";
import { plain } from "@/lib/server/serialize";
import { slugify } from "@/lib/server/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const db = adminDb();
  const [cats, prods] = await Promise.all([db.collection("categories").orderBy("sortOrder").get(), db.collection("products").select("categoryId").get()]);
  const counts = new Map<string, number>();
  prods.docs.forEach((d) => counts.set(d.data().categoryId, (counts.get(d.data().categoryId) || 0) + 1));
  return NextResponse.json({ categories: cats.docs.map((d) => ({ ...plain(d.data(), d.id), productCount: counts.get(d.id) || 0 })) });
}

function parseCategory(body: Record<string, unknown>) {
  const name = str(body.name, 80);
  if (!name) return null;
  return { name, shortName: str(body.shortName, 40) || name, heading: str(body.heading, 200), description: str(body.description, 500), image: str(body.image, 600) };
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const body = await request.json().catch(() => null);
  const data = body && parseCategory(body);
  if (!data) return NextResponse.json({ error: "Category name is required" }, { status: 400 });
  const db = adminDb();
  const id = slugify(data.name);
  const ref = db.collection("categories").doc(id);
  if ((await ref.get()).exists) return NextResponse.json({ error: "A category with this name already exists" }, { status: 409 });
  const last = await db.collection("categories").orderBy("sortOrder", "desc").limit(1).get();
  await ref.create({ ...data, sortOrder: (last.docs[0]?.data().sortOrder ?? 0) + 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  return NextResponse.json({ id }, { status: 201 });
}
