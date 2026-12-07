"use client";
import { firebaseAuth } from "@/lib/firebase-client";

/** fetch() with the signed-in user's Firebase ID token. JSON in/out; throws Error(message) on non-2xx. */
export async function api<T = unknown>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const user = firebaseAuth().currentUser;
  const headers = new Headers(init.headers);
  if (user) headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  }
  const res = await fetch(url, { ...init, headers, body, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong. Please try again."), { status: res.status, code: data.code });
  return data as T;
}

/** Only allow same-site relative redirects (prevents open redirects via ?next=). */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  return next && /^\/(?!\/)[^\s\\]*$/.test(next) ? next : fallback;
}

const FIREBASE_ERRORS: Record<string, string> = {
  "auth/invalid-credential": "Incorrect email or password.",
  "auth/wrong-password": "Incorrect email or password.",
  "auth/user-not-found": "Incorrect email or password.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/email-already-in-use": "An account with this email already exists. Try signing in.",
  "auth/weak-password": "Choose a stronger password (at least 6 characters).",
  "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/popup-closed-by-user": "Sign-in was cancelled.",
  "auth/cancelled-popup-request": "Sign-in was cancelled.",
  "auth/unauthorized-domain": "Google sign-in is not enabled for this website address yet. Please contact support.",
  "auth/operation-not-allowed": "Google sign-in is not enabled yet. Please contact support.",
  "auth/popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups and try again.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
  "auth/requires-recent-login": "Please sign in again to continue.",
};

export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code || "";
  if (FIREBASE_ERRORS[code]) return FIREBASE_ERRORS[code];
  return e instanceof Error && !code.startsWith("auth/") ? e.message : "Something went wrong. Please try again.";
}
