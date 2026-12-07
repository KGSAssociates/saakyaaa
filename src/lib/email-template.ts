// Pure order-confirmation email rendering (no I/O) so it can be unit tested.
import { formatUsd } from "@/lib/money";

export type EmailOrder = {
  orderRef: string;
  items: { name: string; qty: number; unitPriceCents: number; lineTotalCents: number }[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  customer: { name: string; email: string; phone: string };
  address: { line1: string; line2: string; city: string; state: string; postalCode: string; country: string };
  notes?: string;
};

export const escapeHtml = (s: string) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderOrderEmail(o: EmailOrder, opts: { storeName: string; orderUrl: string; supportEmail: string }) {
  const e = escapeHtml;
  const rows = o.items
    .map(
      (i) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e5e7e6;font-size:14px;color:#18212b">${e(i.name)}<br><span style="color:#697586;font-size:12px">${i.qty} × ${formatUsd(i.unitPriceCents)}</span></td><td style="padding:10px 0;border-bottom:1px solid #e5e7e6;font-size:14px;text-align:right;color:#18212b">${formatUsd(i.lineTotalCents)}</td></tr>`,
    )
    .join("");
  const a = o.address;
  const addr = [a.line1, a.line2, [a.city, a.state, a.postalCode].filter(Boolean).join(", "), a.country].filter(Boolean).map(e).join("<br>");
  const html = `<!doctype html><html><body style="margin:0;background:#fafaf7;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e5e7e6;border-radius:12px">
<tr><td style="background:#071a2f;padding:20px 28px;border-radius:12px 12px 0 0;color:#ffffff;font-size:16px;font-weight:600">${e(opts.storeName)}</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 6px;font-size:20px;color:#071a2f">Thank you, ${e(o.customer.name.split(" ")[0] || "there")}. Your order is confirmed.</h1>
<p style="margin:0 0 20px;color:#697586;font-size:14px">Order reference <strong style="color:#071a2f">${e(o.orderRef)}</strong></p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">
<tr><td style="font-size:14px;color:#697586;padding:3px 0">Subtotal</td><td style="text-align:right;font-size:14px">${formatUsd(o.subtotalCents)}</td></tr>
${o.discountCents > 0 ? `<tr><td style="font-size:14px;color:#697586;padding:3px 0">Discount</td><td style="text-align:right;font-size:14px">−${formatUsd(o.discountCents)}</td></tr>` : ""}
<tr><td style="font-size:16px;font-weight:700;color:#071a2f;padding-top:8px">Total paid (USD)</td><td style="text-align:right;font-size:16px;font-weight:700;color:#071a2f;padding-top:8px">${formatUsd(o.totalCents)}</td></tr></table>
<p style="margin:24px 0 4px;font-size:13px;font-weight:600;color:#071a2f">Delivery address</p>
<p style="margin:0;font-size:14px;color:#697586;line-height:1.5">${e(o.customer.name)}<br>${addr}</p>
${o.notes ? `<p style="margin:16px 0 4px;font-size:13px;font-weight:600;color:#071a2f">Your notes</p><p style="margin:0;font-size:14px;color:#697586">${e(o.notes)}</p>` : ""}
<p style="margin:28px 0 0"><a href="${e(opts.orderUrl)}" style="display:inline-block;background:#c99a20;color:#071a2f;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:6px">View your order</a></p>
<p style="margin:24px 0 0;font-size:12px;color:#697586">Questions? Reply to this email or contact ${e(opts.supportEmail)}.</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    `${opts.storeName} - order confirmed`,
    `Order reference: ${o.orderRef}`,
    "",
    ...o.items.map((i) => `${i.qty} x ${i.name}  ${formatUsd(i.lineTotalCents)}`),
    "",
    `Total paid (USD): ${formatUsd(o.totalCents)}`,
    "",
    `Delivery: ${o.customer.name}, ${[a.line1, a.line2, a.city, a.state, a.postalCode, a.country].filter(Boolean).join(", ")}`,
    `View your order: ${opts.orderUrl}`,
  ].join("\n");
  return { subject: `Order ${o.orderRef} confirmed`, html, text };
}
