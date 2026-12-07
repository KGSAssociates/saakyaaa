import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireUser } from "@/lib/server/auth";
import { normalizeLines, MAX_LINES } from "@/lib/orders";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Server-side copy of a signed-in customer's cart so it follows them across devices and logins.
export async function GET(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth.response) return auth.response;
  const d = (await adminDb().collection("carts").doc(auth.user.uid).get()).data();
  return NextResponse.json({ items: normalizeLines(d?.items) });
}

export async function PUT(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth.response) return auth.response;
  const limited = rateLimit(request, "cart", 120, 60_000, auth.user.uid);
  if (limited) return limited;
  let body: { items?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const items = normalizeLines(body.items).slice(0, MAX_LINES);
  await adminDb().collection("carts").doc(auth.user.uid).set({ items, updatedAt: FieldValue.serverTimestamp() });
  return NextResponse.json({ items });
}
