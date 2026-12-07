import { NextRequest, NextResponse } from "next/server";
import { retryFailedEmails } from "@/lib/server/email";
import { timingSafeEqual } from "crypto";
import { retryPendingRefunds, sweepExpiredReservations } from "@/lib/server/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Releases stock held by unpaid orders past their reservation window. Call from a scheduler
// (e.g. Vercel Cron, which sends `Authorization: Bearer $CRON_SECRET`) every few minutes.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const given = request.headers.get("authorization") || "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const released = await sweepExpiredReservations(100);
  const refunds = await retryPendingRefunds();
  const emails = await retryFailedEmails();
  return NextResponse.json({ released, refunds, emails });
}
