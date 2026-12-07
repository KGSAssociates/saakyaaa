import "server-only";
// Server-only Firebase Admin access (API routes, server components). Bypasses Firestore rules.
import { generateKeyPairSync } from "crypto";
import { type App, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

// The Firebase emulators (used by the automated test-suite) need no credentials.
const usingEmulator = () => Boolean(process.env.FIRESTORE_EMULATOR_HOST);

export function isAdminConfigured(): boolean {
  return Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_KEY) || usingEmulator();
}

function loadServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY is not configured");
  const text = raw.trim().replace(/^"|"$/g, "");
  let account;
  try {
    account = JSON.parse(text.startsWith("{") ? text : Buffer.from(text, "base64").toString("utf8"));
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY must be the full service-account JSON (raw or base64)");
  }
  if (!account.client_email || !account.private_key) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY is missing client_email or private_key");
  }
  account.private_key = String(account.private_key).replace(/\\n/g, "\n");
  return account;
}

function adminApp(): App {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_KEY && usingEmulator()) {
    // Emulator-only: there are no real credentials, so use a throw-away key (the emulators never verify it).
    if (getApps()[0]) return getApps()[0];
    const projectId = process.env.GCLOUD_PROJECT || "demo-saakya";
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
    return initializeApp({ projectId, credential: cert({ projectId, clientEmail: "emulator@demo-saakya.iam.gserviceaccount.com", privateKey }) });
  }
  return (
    getApps()[0] ??
    initializeApp({ credential: cert(loadServiceAccount()) })
  );
}

export const adminAuth = () => getAuth(adminApp());
export const adminDb = () => getFirestore(adminApp());
