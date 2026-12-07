import "server-only";
import { adminAuth, adminDb } from "@/lib/server/firebase-admin";
import { evaluateAccess } from "@/lib/server/access";

export type Role = "customer" | "superadmin";

export interface AuthedUser {
  uid: string;
  email: string;
  name: string;
  role: Role;
  status: "active" | "disabled";
  mustChangePassword: boolean;
  profileExists: boolean;
}

export const superAdminEmail = () => (process.env.SUPERADMIN_EMAIL || "md@kgs-associates.com").trim().toLowerCase();

/** Verifies the Firebase ID token and loads the role from Firestore (never from the client). */
export async function authenticate(request: Request): Promise<AuthedUser | null> {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token, true);
  } catch (e) {
    console.error("Token verification failed:", e instanceof Error ? e.message : "unknown");
    return null;
  }
  const snap = await adminDb().collection("users").doc(decoded.uid).get();
  const data = snap.data() || {};
  const email = (decoded.email || data.email || "").toLowerCase();
  return {
    uid: decoded.uid,
    email,
    name: data.name || decoded.name || "",
    role: data.role === "superadmin" ? "superadmin" : "customer",
    status: data.status === "disabled" ? "disabled" : "active",
    mustChangePassword: data.mustChangePassword === true,
    profileExists: snap.exists,
  };
}

type Guard = { user: AuthedUser; response?: undefined } | { user?: undefined; response: Response };

async function guard(request: Request, opts: { admin?: boolean; allowPasswordChange?: boolean; allowNoProfile?: boolean }): Promise<Guard> {
  let user: AuthedUser | null;
  try {
    user = await authenticate(request);
  } catch (e) {
    console.error("Auth configuration error:", e instanceof Error ? e.message : "unknown");
    return { response: Response.json({ error: "Service temporarily unavailable" }, { status: 503 }) };
  }
  if (!user) return { response: Response.json({ error: "Authentication required" }, { status: 401 }) };
  const denied = evaluateAccess(user, opts);
  if (denied) return { response: Response.json({ error: denied.error, ...(denied.code ? { code: denied.code } : {}) }, { status: denied.status }) };
  return { user };
}

export const requireUser = (request: Request, opts: { allowNoProfile?: boolean } = {}) => guard(request, opts);
export const requireAdmin = (request: Request, opts: { allowPasswordChange?: boolean } = {}) =>
  guard(request, { admin: true, ...opts });
