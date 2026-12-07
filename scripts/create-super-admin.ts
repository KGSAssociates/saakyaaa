// One-time (re-runnable) setup of the super admin account. The password is read from the environment and
// never stored in source. The account is forced to change it on first login.
//   SUPERADMIN_PASSWORD='<temporary password>' node --env-file=.env.local --experimental-strip-types scripts/create-super-admin.ts
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const email = (process.env.SUPERADMIN_EMAIL || "md@kgs-associates.com").trim().toLowerCase();
const password = process.env.SUPERADMIN_PASSWORD;
const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY is not set");
if (!password || password.length < 6) throw new Error("Set SUPERADMIN_PASSWORD (at least 6 characters; it is temporary and must be changed at first login)");

const text = raw.trim().replace(/^"|"$/g, "");
const account = JSON.parse(text.startsWith("{") ? text : Buffer.from(text, "base64").toString("utf8"));
account.private_key = String(account.private_key).replace(/\\n/g, "\n");
if (!getApps().length) initializeApp({ credential: cert(account) });
const auth = getAuth();
const db = getFirestore();

let uid: string;
try {
  const existing = await auth.getUserByEmail(email);
  uid = existing.uid;
  await auth.updateUser(uid, { password, emailVerified: true, disabled: false });
  console.log(`Updated existing auth user ${email}`);
} catch (e) {
  if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
  uid = (await auth.createUser({ email, password, emailVerified: true, displayName: "Super Admin" })).uid;
  console.log(`Created auth user ${email}`);
}
await db.collection("users").doc(uid).set(
  { name: "Super Admin", email, role: "superadmin", status: "active", mustChangePassword: true, updatedAt: FieldValue.serverTimestamp(), createdAt: FieldValue.serverTimestamp() },
  { merge: true },
);
await auth.revokeRefreshTokens(uid);
console.log("Super admin ready. A password change is required at first sign-in at /admin/login.");
