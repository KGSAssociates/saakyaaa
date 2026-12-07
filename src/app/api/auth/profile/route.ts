import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/server/firebase-admin";
import { authenticate, superAdminEmail } from "@/lib/server/auth";
import { rateLimit, str } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

// Creates the customer profile on first sign-in (email/password or Google). The role is ALWAYS
// "customer" here; the super admin is provisioned only by the setup script.
export async function POST(request: NextRequest) {
  const limited = rateLimit(request, "profile", 20, 60_000);
  if (limited) return limited;
  let user;
  try {
    user = await authenticate(request);
  } catch {
    return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (user.profileExists) {
    return NextResponse.json({ role: user.role, mustChangePassword: user.mustChangePassword });
  }
  if (user.email === superAdminEmail()) {
    // Reserved address: refuse self-registration so nobody can squat on the admin account.
    return NextResponse.json({ error: "This email address is reserved" }, { status: 403 });
  }
  let body: { name?: unknown; phone?: unknown } = {};
  try {
    body = await request.json();
  } catch {}
  const authUser = await adminAuth().getUser(user.uid);
  const name = str(body.name, 120) || authUser.displayName || user.email.split("@")[0];
  await adminDb()
    .collection("users")
    .doc(user.uid)
    .create({
      name,
      email: user.email,
      phone: str(body.phone, 40),
      role: "customer",
      status: "active",
      mustChangePassword: false,
      provider: authUser.providerData[0]?.providerId || "password",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    .catch((e) => {
      if ((e as { code?: number }).code !== 6) throw e; // already created by a parallel request
    });
  return NextResponse.json({ role: "customer", mustChangePassword: false });
}
