import "server-only";
import nodemailer from "nodemailer";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebase-admin";
import { renderOrderEmail } from "@/lib/email-template";
import { site } from "@/lib/products";

/**
 * Email delivery is configured entirely through environment variables:
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, EMAIL_FROM
 * (falls back to the existing GMAIL_USER / GMAIL_APP_PASSWORD used by the contact form).
 */
export function emailConfig() {
  const host = process.env.SMTP_HOST;
  if (host) {
    const port = Number(process.env.SMTP_PORT || 587);
    return {
      transport: { host, port, secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465, auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined },
      from: process.env.EMAIL_FROM || process.env.SMTP_USER || "",
    };
  }
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    return {
      transport: { host: "smtp.gmail.com", port: 587, secure: false, auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } },
      from: process.env.EMAIL_FROM || process.env.GMAIL_USER,
    };
  }
  return null;
}

type Sender = (msg: { from: string; to: string; subject: string; html: string; text: string }) => Promise<unknown>;
let senderOverride: Sender | null = null;
/** Test seam: capture outgoing mail instead of using SMTP. */
export function __setEmailSenderForTests(s: Sender | null) {
  if (process.env.NODE_ENV === "production") throw new Error("not available in production");
  senderOverride = s;
}

/**
 * Sends the confirmation exactly once per order. The `emailStatus` claim is taken in a transaction,
 * so duplicate webhook deliveries or retries can never send twice. Failures are recorded and retried by the sweeper.
 */
export async function sendOrderConfirmation(orderId: string): Promise<"sent" | "skipped" | "failed"> {
  const cfg = emailConfig();
  if (!cfg && !senderOverride) return "skipped"; // email not configured: orders still work
  const db = adminDb();
  const ref = db.collection("orders").doc(orderId);
  const claimed = await db.runTransaction(async (tx) => {
    const o = (await tx.get(ref)).data();
    if (!o || o.paymentStatus !== "paid" || o.status === "cancelled") return null;
    if (o.emailStatus === "sent" || (o.emailStatus === "sending" && Date.now() - (o.emailClaimedAt ?? 0) < 5 * 60_000)) return null;
    tx.update(ref, { emailStatus: "sending", emailClaimedAt: Date.now() });
    return o;
  });
  if (!claimed) return "skipped";
  try {
    const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
    const mail = renderOrderEmail(claimed as never, { storeName: site.name, orderUrl: `${base}/orders/${claimed.orderRef}`, supportEmail: site.email });
    const send: Sender = senderOverride ?? ((m) => nodemailer.createTransport(cfg!.transport).sendMail(m));
    const from = cfg?.from || "orders@localhost";
    await send({ from, to: claimed.customer.email, ...mail });
    if (process.env.ADMIN_NOTIFY_EMAIL) {
      await send({ from, to: process.env.ADMIN_NOTIFY_EMAIL, subject: `New paid order ${claimed.orderRef}`, text: `Order ${claimed.orderRef} has been paid. Total ${(claimed.totalCents / 100).toFixed(2)} USD.`, html: `<p>Order <strong>${claimed.orderRef}</strong> has been paid.</p>` }).catch(() => {});
    }
    await ref.update({ emailStatus: "sent", emailSentAt: FieldValue.serverTimestamp() });
    return "sent";
  } catch (e) {
    console.error("Order email failed (will retry):", claimed.orderRef, e instanceof Error ? e.message : "unknown");
    await ref.update({ emailStatus: "failed" }).catch(() => {});
    return "failed";
  }
}

export async function retryFailedEmails(limit = 20): Promise<number> {
  const q = await adminDb().collection("orders").where("emailStatus", "==", "failed").limit(limit).get();
  let n = 0;
  for (const d of q.docs) if ((await sendOrderConfirmation(d.id)) === "sent") n++;
  return n;
}
