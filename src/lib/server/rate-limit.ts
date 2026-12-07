import "server-only";
// Fixed-window in-memory limiter keyed by caller. Per server instance: it blunts abuse and accidental
// loops; for multi-instance production add a shared store (Redis/Upstash) behind the same function.
const buckets = new Map<string, { count: number; reset: number }>();

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  return (fwd ? fwd.split(",")[0] : request.headers.get("x-real-ip") || "unknown").trim();
}

/** Returns a 429 Response when the limit is exceeded, otherwise null. */
export function rateLimit(request: Request, name: string, limit: number, windowMs: number, key?: string): Response | null {
  const now = Date.now();
  const id = `${name}:${key ?? clientIp(request)}`;
  let b = buckets.get(id);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(id, b);
    if (buckets.size > 5000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  b.count += 1;
  if (b.count > limit) {
    return Response.json(
      { error: "Too many requests. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(Math.ceil((b.reset - now) / 1000)) } },
    );
  }
  return null;
}

export const str = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max) : "";
export { EMAIL_RE } from "@/lib/validation";
