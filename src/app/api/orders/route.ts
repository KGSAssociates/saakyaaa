import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireUser } from "@/lib/server/auth";
import { loadOwnedOrder, publicOrder } from "@/lib/server/order-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Customer: one order by ?ref= (webhook-verified status from the database), or their order history.
export async function GET(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth.response) return auth.response;
  const ref = request.nextUrl.searchParams.get("ref");
  if (ref) {
    const found = await loadOwnedOrder(ref, auth.user);
    if (!found) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    return NextResponse.json({ order: publicOrder(found.id, found.order, found.payment) });
  }
  const snap = await adminDb().collection("orders").where("userId", "==", auth.user.uid).limit(200).get();
  const orders = snap.docs
    .map((d) => publicOrder(d.id, d.data(), null))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return NextResponse.json({ orders });
}
