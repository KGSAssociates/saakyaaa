"use client";

import { use, useState } from "react";
import Link from "next/link";
import { Card, ConfirmDialog, EmptyState, GhostButton, PageHeader, Td, Th, useAdminData, useToast } from "@/components/admin/ui";
import { StatusBadge, dateTime } from "@/components/OrderParts";
import { api } from "@/lib/api";
import { formatUsd } from "@/lib/money";

type Detail = {
  customer: { id: string; name: string; email: string; phone: string; status: string; provider?: string; createdAt: number; address?: { line1: string; line2: string; city: string; state: string; postalCode: string; country: string } };
  orders: { id: string; orderRef: string; totalCents: number; status: string; paymentStatus: string; createdAt: number }[];
};

export default function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const { data, error, loading, reload } = useAdminData<Detail>(`/api/admin/customers/${id}`);
  const [confirm, setConfirm] = useState(false);
  if (error) return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>;
  if (loading || !data) return <div className="skeleton h-80" aria-busy />;
  const { customer: c, orders } = data;
  const disabled = c.status === "disabled";
  const a = c.address;
  return (
    <>
      <Link href="/admin/customers" className="mb-3 inline-block text-[13px] font-medium text-neutral-600 hover:text-navy-950">← All customers</Link>
      <PageHeader title={c.name} subtitle={c.email} actions={<><StatusBadge value={disabled ? "cancelled" : "confirmed"} /><GhostButton onClick={() => setConfirm(true)}>{disabled ? "Enable account" : "Disable account"}</GhostButton></>} />
      <div className="grid gap-4 lg:grid-cols-[320px_1fr] lg:items-start">
        <Card className="space-y-3 p-5 text-sm">
          <div><p className="text-xs text-neutral-600">Phone</p><p>{c.phone || "—"}</p></div>
          <div><p className="text-xs text-neutral-600">Address</p><p>{a?.line1 ? <>{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}{a.state ? `, ${a.state}` : ""} {a.postalCode}<br />{a.country}</> : "—"}</p></div>
          <div><p className="text-xs text-neutral-600">Joined</p><p>{dateTime(c.createdAt)}</p></div>
          <div><p className="text-xs text-neutral-600">Sign-in method</p><p>{c.provider === "google.com" ? "Google" : "Email & password"}</p></div>
        </Card>
        <Card className="overflow-hidden">
          <h2 className="font-display border-b border-border-subtle px-5 py-3.5 text-sm font-semibold text-navy-950">Booking history</h2>
          {orders.length === 0 ? <EmptyState title="No bookings yet" /> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[520px]"><thead className="bg-neutral-50"><tr><Th>Reference</Th><Th>Date</Th><Th>Total</Th><Th>Booking</Th><Th>Payment</Th></tr></thead>
              <tbody className="divide-y divide-border-subtle">{orders.map((o) => (
                <tr key={o.id} className="hover:bg-neutral-50"><Td><Link href={`/admin/orders/${o.id}`} className="font-semibold text-navy-950 hover:underline">{o.orderRef}</Link></Td><Td className="text-neutral-600">{dateTime(o.createdAt)}</Td><Td className="tabular-nums">{formatUsd(o.totalCents)}</Td><Td><StatusBadge value={o.status} /></Td><Td><StatusBadge value={o.paymentStatus} /></Td></tr>
              ))}</tbody></table></div>
          )}
        </Card>
      </div>
      {confirm ? <ConfirmDialog danger={!disabled} title={disabled ? "Enable account" : "Disable account"} message={disabled ? "The customer will be able to sign in again." : "The customer will be signed out and unable to sign in or place orders."} confirmLabel={disabled ? "Enable" : "Disable"} onClose={() => setConfirm(false)} onConfirm={async () => { try { await api(`/api/admin/customers/${id}`, { method: "PATCH", json: { status: disabled ? "active" : "disabled" } }); toast("Account updated"); reload(); } catch (e) { toast(e instanceof Error ? e.message : "Update failed", "error"); } }} /> : null}
    </>
  );
}
