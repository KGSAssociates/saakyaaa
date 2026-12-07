import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireUser } from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth.response) return auth.response;
  const { user } = auth;
  const d = (await adminDb().collection("users").doc(user.uid).get()).data() || {};
  return NextResponse.json({
    uid: user.uid,
    email: user.email,
    name: user.name,
    phone: d.phone || "",
    address: d.address || null,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  });
}
