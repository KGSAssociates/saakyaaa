"use client";

import { use, useState } from "react";
import Link from "next/link";
import { Card, ConfirmDialog, GhostButton, Modal, PageHeader, PrimaryButton, useAdminData, useToast } from "@/components/admin/ui";
import { OrderItems, StatusBadge, Totals, dateTime, type SummaryItem } from "@/components/OrderParts";
import { Field, FormError } from "@/components/auth";
import { api } from "@/lib/api";
import { formatUsd } from "@/lib/money";
import { canSetOrderStatus, type OrderStatus, type PaymentStatus } from "@/lib/payment-state";

type Detail = {
  order: {
    id: string; orderRef: string; items: SummaryItem[]; subtotalCents: number; discountCents: number; totalCents: number;
    customer: { name: string; email: string; phone: string };
    address: { line1: string; line2: string; city: string; state: string; postalCode: string; country: string };
    notes: string; adminNote?: string; status: OrderStatus; paymentStatus: string; inventoryState: string; needsReview?: boolean; refundRequired?: boolean; restocked?: Record<string, number>; emailStatus?: string;
    createdAt: number; userId: string; statusHistory?: { status: string; by: string; at: number }[];
  };
  payment: { transactionRef: string; paymentIntentId: string | null; amountMinor: number; refundAmountMinor: number; status: PaymentStatus; failureReason: string | null; paidAt?: number; refundState?: string } | null;
};

const NEXT: OrderStatus[] = ["processing", "completed", "cancelled"];

export default function AdminOrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const { data, loading, error, reload } = useAdminData<Detail>(`/api/admin/orders/${id}`);
  const [confirm, setConfirm] = useState<OrderStatus | null>(null);
  const [refund, setRefund] = useState(false);

  if (error) return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>;
  if (loading || !data) return <div className="skeleton h-96" aria-busy />;
  const { order: o, payment: p } = data;
  const actions = (["confirmed", ...NEXT] as OrderStatus[]).filter((s) => s !== "confirmed" && p && canSetOrderStatus(o.status, s, p.status));
  const refundable = p && ["paid", "partially_refunded"].includes(p.status);

  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-block text-[13px] font-medium text-neutral-600 hover:text-navy-950">← All bookings</Link>
      <PageHeader title={o.orderRef} subtitle={`Placed ${dateTime(o.createdAt)}`} actions={<><StatusBadge value={o.status} /><StatusBadge value={o.paymentStatus} /></>} />
      {o.refundRequired ? <p role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">The customer paid after their reservation ended and the items could not be supplied, so the order was cancelled and a full refund {p?.refundState === "requested" ? "has been requested from Stripe" : "is queued (it retries automatically)"}.</p> : null}
      {o.needsReview && !o.refundRequired ? <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">This booking needs review: a payment amount mismatch, a late payment after cancellation/expiry, or insufficient stock after a late payment was detected. Check Stripe before fulfilling.</p> : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="space-y-4">
          <Card className="p-5"><h2 className="font-display mb-3 text-sm font-semibold text-navy-950">Ordered products</h2><OrderItems items={o.items} /><Totals subtotalCents={o.subtotalCents} discountCents={o.discountCents} totalCents={o.totalCents} /></Card>
          <Card className="grid gap-5 p-5 text-sm sm:grid-cols-2">
            <div><h2 className="font-display mb-1 text-sm font-semibold text-navy-950">Customer</h2><p className="text-neutral-600">{o.customer.name}<br /><a href={`mailto:${o.customer.email}`} className="hover:underline">{o.customer.email}</a><br /><a href={`tel:${o.customer.phone}`} className="hover:underline">{o.customer.phone}</a></p><Link href={`/admin/customers/${o.userId}`} className="mt-1 inline-block text-[13px] font-semibold text-navy-950 hover:underline">View customer</Link></div>
            <div><h2 className="font-display mb-1 text-sm font-semibold text-navy-950">Billing &amp; delivery</h2><p className="text-neutral-600">{o.address.line1}{o.address.line2 ? `, ${o.address.line2}` : ""}<br />{o.address.city}{o.address.state ? `, ${o.address.state}` : ""} {o.address.postalCode}<br />{o.address.country}</p></div>
            <div className="sm:col-span-2"><h2 className="font-display mb-1 text-sm font-semibold text-navy-950">Customer notes</h2><p className="whitespace-pre-wrap text-neutral-600">{o.notes || "None"}</p></div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5 text-sm">
            <h2 className="font-display mb-3 text-sm font-semibold text-navy-950">Payment</h2>
            <dl className="space-y-2">
              <Row k="Status"><StatusBadge value={o.paymentStatus} /></Row>
              <Row k="Amount">{formatUsd(o.totalCents)}</Row>
              {p && p.refundAmountMinor > 0 ? <Row k="Refunded">{formatUsd(p.refundAmountMinor)}</Row> : null}
              <Row k="Transaction"><span className="break-all font-mono text-xs">{p?.transactionRef}</span></Row>
              <Row k="Stripe PaymentIntent"><span className="break-all font-mono text-xs">{p?.paymentIntentId ?? "—"}</span></Row>
              {p?.paidAt ? <Row k="Paid">{dateTime(p.paidAt)}</Row> : null}
              {p?.failureReason ? <Row k="Note"><span className="text-red-700">{p.failureReason}</span></Row> : null}
              <Row k="Inventory"><span className="capitalize">{o.inventoryState}</span></Row>
              <Row k="Confirmation email"><span className="capitalize">{o.emailStatus || "not sent"}</span></Row>
            </dl>
            {refundable ? <GhostButton className="mt-4 w-full" onClick={() => setRefund(true)}>Issue refund</GhostButton> : null}
          </Card>
          <Card className="p-5">
            <h2 className="font-display mb-1 text-sm font-semibold text-navy-950">Booking status</h2>
            <p className="mb-3 text-xs text-neutral-600">Fulfilment only. Payment status is updated by Stripe.</p>
            {actions.length ? (
              <div className="flex flex-col gap-2">
                {actions.map((s) => (
                  <button key={s} onClick={() => setConfirm(s)} className={`h-9 rounded-md border text-[13px] font-semibold ${s === "cancelled" ? "border-red-200 text-red-700 hover:bg-red-50" : "border-border-subtle text-navy-950 hover:bg-neutral-50"}`}>Mark as {s}</button>
                ))}
              </div>
            ) : <p className="text-sm text-neutral-600">{o.status === "pending" ? "Waiting for payment." : "No further actions."}</p>}
            {o.statusHistory?.length ? <ul className="mt-4 space-y-1 border-t border-border-subtle pt-3 text-xs text-neutral-600">{[...o.statusHistory].reverse().map((h, i) => <li key={i}>{h.status} · {dateTime(h.at)} · {h.by}</li>)}</ul> : null}
          </Card>
        </div>
      </div>

      {confirm ? <ConfirmDialog danger={confirm === "cancelled"} title={`Mark as ${confirm}`} message={confirm === "cancelled" ? "This cancels the booking. If it is unpaid the reserved stock is released. A paid booking is not refunded automatically." : `Move this booking to “${confirm}”?`} confirmLabel="Confirm" onClose={() => setConfirm(null)} onConfirm={async () => { try { await api(`/api/admin/orders/${id}`, { method: "PATCH", json: { status: confirm } }); toast(`Booking marked ${confirm}`); reload(); } catch (e) { toast(e instanceof Error ? e.message : "Update failed", "error"); } }} /> : null}
      {refund && p ? <RefundDialog items={o.items} restocked={o.restocked || {}} canRestock={o.inventoryState === "committed"} remainingCents={p.amountMinor - p.refundAmountMinor} onClose={() => setRefund(false)} onDone={(w) => { setRefund(false); toast(w || "Refund requested. Status updates when Stripe confirms.", w ? "error" : "ok"); setTimeout(reload, 2500); }} id={id} /> : null}
    </>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex items-start justify-between gap-3"><dt className="shrink-0 text-neutral-600">{k}</dt><dd className="text-right text-navy-950">{children}</dd></div>;
}

function RefundDialog({ id, items, restocked, canRestock, remainingCents, onClose, onDone }: { id: string; items: SummaryItem[]; restocked: Record<string, number>; canRestock: boolean; remainingCents: number; onClose: () => void; onDone: (warning?: string) => void }) {
  const [amount, setAmount] = useState("");
  const [back, setBack] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const room = (i: SummaryItem) => i.qty - (restocked[i.productId] ?? 0);
  return (
    <Modal title="Issue refund" onClose={onClose}>
      <div className="space-y-4">
        <FormError message={error} />
        <Field label="Amount (USD)" hint={`Leave empty to refund the full remaining ${formatUsd(remainingCents)}.`}><input type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        {canRestock ? (
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-navy-950">Return items to stock (optional)</legend>
            <ul className="space-y-2">
              {items.filter((i) => room(i) > 0).map((i) => (
                <li key={i.productId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{i.name} <span className="text-neutral-600">(up to {room(i)})</span></span>
                  <input type="number" min={0} max={room(i)} step={1} aria-label={`Restock ${i.name}`} value={back[i.productId] ?? ""} placeholder="0" onChange={(e) => setBack((s) => ({ ...s, [i.productId]: e.target.value }))} className="!w-20 !py-1.5" />
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-xs text-neutral-600">Only tick this when the goods are physically back on the shelf.</p>
          </fieldset>
        ) : null}
        <div className="flex justify-end gap-2">
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton disabled={busy} onClick={async () => {
            const restock = Object.entries(back).map(([productId, q]) => ({ productId, qty: Number(q) })).filter((r) => r.qty > 0);
            if (restock.some((r) => !Number.isInteger(r.qty))) return setError("Restock quantities must be whole numbers.");
            setBusy(true);
            try { const r = await api<{ warning?: string }>(`/api/admin/orders/${id}/refund`, { method: "POST", json: { amount, restock } }); onDone(r.warning); } catch (e) { setError(e instanceof Error ? e.message : "Refund failed"); setBusy(false); }
          }}>{busy ? "Refunding…" : "Refund"}</PrimaryButton>
        </div>
      </div>
    </Modal>
  );
}
