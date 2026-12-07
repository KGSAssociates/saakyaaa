import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/rate-limit";
import { validatePassword } from "@/lib/password";

export const runtime = "nodejs";

// Sets a new admin password server-side, clears the forced-change flag and revokes existing sessions.
export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request, { allowPasswordChange: true });
  if (auth.response) return auth.response;
  const limited = rateLimit(request, "admin-pw", 5, 15 * 60_000, auth.user.uid);
  if (limited) return limited;
  const body = await request.json().catch(() => ({}));
  const password = typeof body.password === "string" ? body.password : "";
  const problem = validatePassword(password);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  await adminAuth().updateUser(auth.user.uid, { password });
  await adminDb().collection("users").doc(auth.user.uid).update({ mustChangePassword: false, passwordChangedAt: FieldValue.serverTimestamp() });
  await adminAuth().revokeRefreshTokens(auth.user.uid);
  return NextResponse.json({ ok: true });
}
