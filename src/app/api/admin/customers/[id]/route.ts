import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { plain } from "@/lib/server/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const db = adminDb();
  const u = await db.collection("users").doc(id).get();
  if (!u.exists || u.data()!.role !== "customer") return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  const orders = await db.collection("orders").where("userId", "==", id).limit(200).get();
  return NextResponse.json({
    customer: plain(u.data(), u.id),
    orders: orders.docs
      .map((d) => {
        const o = plain<Record<string, any>>(d.data(), d.id); // eslint-disable-line @typescript-eslint/no-explicit-any
        return { id: o.id, orderRef: o.orderRef, totalCents: o.totalCents, status: o.status, paymentStatus: o.paymentStatus, createdAt: o.createdAt };
      })
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
  });
}

// Enable / disable a customer account (disabled users cannot sign in or call any API).
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  if (!["active", "disabled"].includes(body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  const ref = adminDb().collection("users").doc(id);
  const u = await ref.get();
  if (!u.exists || u.data()!.role !== "customer") return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  await adminAuth().updateUser(id, { disabled: body.status === "disabled" });
  await ref.update({ status: body.status, updatedAt: FieldValue.serverTimestamp() });
  return NextResponse.json({ ok: true });
}
