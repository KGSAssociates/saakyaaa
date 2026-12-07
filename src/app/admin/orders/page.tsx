"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, EmptyState, PageHeader, Pagination, SortHeader, TableSkeleton, Td, Th, useAdminData, useDebounced } from "@/components/admin/ui";
import { StatusBadge, dateTime } from "@/components/OrderParts";
import { formatUsd } from "@/lib/money";

type Row = { id: string; orderRef: string; customer: { name: string; email: string; phone: string }; itemCount: number; totalCents: number; status: string; paymentStatus: string; needsReview: boolean; createdAt: number };
type List = { rows: Row[]; total: number; page: number; pages: number; pageSize: number };

export default function AdminOrdersPage() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [status, setStatus] = useState("");
  const [payment, setPayment] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("createdAt");
  const [dir, setDir] = useState("desc");
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ q: dq, status, payment, from, to, sort, dir, page: String(page) });
  const { data, loading, error } = useAdminData<List>(`/api/admin/orders?${qs}`);
  const onSort = (f: string) => { setDir(sort === f && dir === "desc" ? "asc" : "desc"); setSort(f); setPage(1); };
  const f = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => { set(e.target.value); setPage(1); };

  return (
    <>
      <PageHeader title="Bookings" subtitle="Booking status and payment status are tracked separately." />
      <Card className="overflow-hidden">
        <div className="grid gap-2 border-b border-border-subtle p-3 sm:grid-cols-2 lg:grid-cols-[1fr_150px_160px_140px_140px]">
          <input type="search" placeholder="Exact reference (SK-…) or customer email" aria-label="Search bookings" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <select aria-label="Booking status" value={status} onChange={f(setStatus)}><option value="">All bookings</option>{["pending", "confirmed", "processing", "completed", "cancelled"].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>
          <select aria-label="Payment status" value={payment} onChange={f(setPayment)}><option value="">All payments</option>{["pending", "paid", "failed", "cancelled", "expired", "partially_refunded", "refunded"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
          <input type="date" aria-label="From date" value={from} onChange={f(setFrom)} />
          <input type="date" aria-label="To date" value={to} onChange={f(setTo)} />
        </div>
        {error ? <p role="alert" className="p-4 text-sm text-red-800">{error}</p> : loading && !data ? <TableSkeleton /> : data && data.rows.length === 0 ? <EmptyState title="No bookings found" text="Bookings appear here once customers start checkout." /> : data ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px]">
                <thead className="bg-neutral-50"><tr>
                  <SortHeader label="Reference" field="orderRef" sort={sort} dir={dir} onSort={onSort} />
                  <Th>Customer</Th>
                  <SortHeader label="Date" field="createdAt" sort={sort} dir={dir} onSort={onSort} />
                  <Th>Items</Th>
                  <SortHeader label="Total" field="totalCents" sort={sort} dir={dir} onSort={onSort} />
                  <SortHeader label="Booking" field="status" sort={sort} dir={dir} onSort={onSort} />
                  <SortHeader label="Payment" field="paymentStatus" sort={sort} dir={dir} onSort={onSort} />
                </tr></thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.rows.map((o) => (
                    <tr key={o.id} className="hover:bg-neutral-50">
                      <Td><Link href={`/admin/orders/${o.id}`} className="font-semibold text-navy-950 hover:underline">{o.orderRef}</Link>{o.needsReview ? <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">REVIEW</span> : null}</Td>
                      <Td><p className="font-medium text-navy-950">{o.customer?.name}</p><p className="text-xs text-neutral-600">{o.customer?.email}</p></Td>
                      <Td className="whitespace-nowrap text-neutral-600">{dateTime(o.createdAt)}</Td>
                      <Td className="tabular-nums">{o.itemCount}</Td>
                      <Td className="tabular-nums">{formatUsd(o.totalCents)}</Td>
                      <Td><StatusBadge value={o.status} /></Td>
                      <Td><StatusBadge value={o.paymentStatus} /></Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} pageSize={data.pageSize} onPage={setPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}
