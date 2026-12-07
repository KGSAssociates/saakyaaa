"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, EmptyState, PageHeader, Pagination, TableSkeleton, Td, Th, useAdminData, useDebounced } from "@/components/admin/ui";
import { StatusBadge, dateTime } from "@/components/OrderParts";
import { formatUsd } from "@/lib/money";

type Row = { id: string; name: string; email: string; phone: string; status: string; provider?: string; createdAt: number; orders: number; spentCents: number };
type List = { rows: Row[]; total: number; page: number; pages: number; pageSize: number };

export default function CustomersPage() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [page, setPage] = useState(1);
  const { data, loading, error } = useAdminData<List>(`/api/admin/customers?${new URLSearchParams({ q: dq, page: String(page) })}`);
  return (
    <>
      <PageHeader title="Customers" subtitle="Registered customer accounts." />
      <Card className="overflow-hidden">
        <div className="border-b border-border-subtle p-3"><input type="search" placeholder="Exact customer email" aria-label="Search customers" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        {error ? <p role="alert" className="p-4 text-sm text-red-800">{error}</p> : loading && !data ? <TableSkeleton /> : data && data.rows.length === 0 ? <EmptyState title="No customers found" /> : data ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead className="bg-neutral-50"><tr><Th>Customer</Th><Th>Phone</Th><Th>Joined</Th><Th>Bookings</Th><Th>Spent</Th><Th>Account</Th></tr></thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.rows.map((c) => (
                    <tr key={c.id} className="hover:bg-neutral-50">
                      <Td><Link href={`/admin/customers/${c.id}`} className="font-semibold text-navy-950 hover:underline">{c.name}</Link><p className="text-xs text-neutral-600">{c.email}</p></Td>
                      <Td className="text-neutral-600">{c.phone || "—"}</Td>
                      <Td className="whitespace-nowrap text-neutral-600">{dateTime(c.createdAt)}</Td>
                      <Td className="tabular-nums">{c.orders}</Td>
                      <Td className="tabular-nums">{formatUsd(c.spentCents)}</Td>
                      <Td><StatusBadge value={c.status === "active" ? "confirmed" : "cancelled"} /></Td>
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
