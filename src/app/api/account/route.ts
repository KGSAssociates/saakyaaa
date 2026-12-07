import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireUser } from "@/lib/server/auth";
import { rateLimit, str } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

// Customer profile management. Only whitelisted fields; role/status can never be changed here.
export async function PATCH(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth.response) return auth.response;
  const limited = rateLimit(request, "account", 30, 60_000, auth.user.uid);
  if (limited) return limited;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const name = str(body.name, 120);
  if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  const a = (body.address || {}) as Record<string, unknown>;
  const address = {
    line1: str(a.line1, 160),
    line2: str(a.line2, 160),
    city: str(a.city, 80),
    state: str(a.state, 80),
    postalCode: str(a.postalCode, 20),
    country: str(a.country, 80),
  };
  await adminDb().collection("users").doc(auth.user.uid).update({
    name,
    phone: str(body.phone, 40),
    address,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return NextResponse.json({ ok: true });
}
