"use client";

import Link from "next/link";
import { Card, EmptyState, PageHeader, StatCard, Td, Th, useAdminData } from "@/components/admin/ui";
import { StatusBadge, dateTime } from "@/components/OrderParts";
import { formatUsd } from "@/lib/money";

type Stats = {
  revenueCents: number; totalBookings: number; successfulPayments: number; pendingBookings: number; failedPayments: number;
  totalProducts: number; lowStock: number; outOfStock: number; totalCustomers: number;
  trend: { date: string; revenueCents: number; bookings: number }[];
  recent: { id: string; orderRef: string; customer: { name: string; email: string }; totalCents: number; status: string; paymentStatus: string; createdAt: number }[];
};

function TrendChart({ data, kind }: { data: Stats["trend"]; kind: "revenue" | "bookings" }) {
  const W = 640, H = 200, P = { l: 44, r: 12, t: 12, b: 26 };
  const vals = data.map((d) => (kind === "revenue" ? d.revenueCents / 100 : d.bookings));
  const max = Math.max(1, ...vals);
  const pow = 10 ** Math.floor(Math.log10(max));
  const nice = Math.max(kind === "bookings" ? 4 : 1, Math.ceil(max / pow) * pow);
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / (data.length - 1);
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / nice);
  const color = kind === "revenue" ? "#c99a20" : "#12304a";
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const line = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const total = vals.reduce((a, b) => a + b, 0);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${kind === "revenue" ? "Revenue" : "Bookings"} over the last 30 days, total ${kind === "revenue" ? formatUsd(total * 100) : total}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(nice * t)} y2={y(nice * t)} stroke="#e5e7e6" strokeWidth={1} />
            <text x={P.l - 8} y={y(nice * t) + 4} textAnchor="end" fontSize={10} fill="#697586">{kind === "revenue" ? `$${Math.round(nice * t)}` : Math.round(nice * t)}</text>
          </g>
        ))}
        {kind === "revenue" ? (
          <>
            <path d={`${line} L${x(vals.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={color} opacity={0.12} />
            <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
          </>
        ) : (
          vals.map((v, i) => <rect key={i} x={x(i) - 5} y={y(v)} width={10} height={Math.max(0, y(0) - y(v))} rx={2} fill={color} />)
        )}
        {[0, 7, 14, 21, 29].map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize={10} fill="#697586">{data[i].date.slice(5)}</text>
        ))}
      </svg>
    </figure>
  );
}

export default function DashboardPage() {
  const { data, error, loading } = useAdminData<Stats>("/api/admin/stats");

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Live figures from your store." />
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}
      {loading && !data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-24" />)}</div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total revenue" value={formatUsd(data.revenueCents)} hint="Net of refunds" />
            <StatCard label="Total bookings" value={String(data.totalBookings)} />
            <StatCard label="Successful payments" value={String(data.successfulPayments)} />
            <StatCard label="Pending bookings" value={String(data.pendingBookings)} hint="Awaiting payment" tone={data.pendingBookings ? "warn" : undefined} />
            <StatCard label="Failed payments" value={String(data.failedPayments)} tone={data.failedPayments ? "bad" : undefined} />
            <StatCard label="Products" value={String(data.totalProducts)} />
            <StatCard label="Low stock" value={String(data.lowStock)} tone={data.lowStock ? "warn" : undefined} />
            <StatCard label="Out of stock" value={String(data.outOfStock)} tone={data.outOfStock ? "bad" : undefined} />
          </div>
          <div className="mt-3"><StatCard label="Registered customers" value={String(data.totalCustomers)} /></div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <Card className="p-4"><h2 className="font-display mb-2 text-sm font-semibold text-navy-950">Revenue · last 30 days</h2><TrendChart data={data.trend} kind="revenue" /></Card>
            <Card className="p-4"><h2 className="font-display mb-2 text-sm font-semibold text-navy-950">Bookings · last 30 days</h2><TrendChart data={data.trend} kind="bookings" /></Card>
          </div>

          <Card className="mt-5 overflow-hidden">
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <h2 className="font-display text-sm font-semibold text-navy-950">Recent bookings</h2>
              <Link href="/admin/orders" className="text-[13px] font-semibold text-navy-950 hover:underline">View all</Link>
            </div>
            {data.recent.length === 0 ? (
              <EmptyState title="No bookings yet" text="Orders will appear here as customers check out." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead className="bg-neutral-50"><tr><Th>Reference</Th><Th>Customer</Th><Th>Date</Th><Th>Total</Th><Th>Booking</Th><Th>Payment</Th></tr></thead>
                  <tbody className="divide-y divide-border-subtle">
                    {data.recent.map((o) => (
                      <tr key={o.id} className="hover:bg-neutral-50">
                        <Td><Link href={`/admin/orders/${o.id}`} className="font-semibold text-navy-950 hover:underline">{o.orderRef}</Link></Td>
                        <Td>{o.customer?.name}</Td>
                        <Td className="text-neutral-600">{dateTime(o.createdAt)}</Td>
                        <Td className="tabular-nums">{formatUsd(o.totalCents)}</Td>
                        <Td><StatusBadge value={o.status} /></Td>
                        <Td><StatusBadge value={o.paymentStatus} /></Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </>
  );
}
