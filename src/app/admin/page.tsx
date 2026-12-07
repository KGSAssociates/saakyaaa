"use client";

import Link from "next/link";
import { Card, EmptyState, PageHeader, StatCard, Td, Th, useAdminData } from "@/components/admin/ui";
import { StatusBadge, dateTime } from "@/components/OrderParts";
import { formatUsd } from "@/lib/money";
import { useAuth } from "@/context/AuthContext";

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
            <line x1={P.l} x2={W - P.r} y1={y(nice * t)} y2={y(nice * t)} stroke="#eef0f2" strokeWidth={1} strokeDasharray="3 4" />
            <text x={P.l - 8} y={y(nice * t) + 4} textAnchor="end" fontSize={10} fill="#697586">{kind === "revenue" ? `$${Math.round(nice * t)}` : Math.round(nice * t)}</text>
          </g>
        ))}
        <defs>
          <linearGradient id={`g-${kind}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {kind === "revenue" ? (
          <>
            <path d={`${line} L${x(vals.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#g-${kind})`} />
            <path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            {vals.map((v, i) => (v > 0 ? <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill="white" stroke={color} strokeWidth={2}><title>{`${data[i].date}: ${formatUsd(Math.round(v * 100))}`}</title></circle> : null))}
          </>
        ) : (
          vals.map((v, i) => <rect key={i} x={x(i) - 5} y={y(v)} width={10} height={Math.max(0, y(0) - y(v))} rx={4} fill={color}><title>{`${data[i].date}: ${v} booking${v === 1 ? "" : "s"}`}</title></rect>)
        )}
        {[0, 7, 14, 21, 29].map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize={10} fill="#697586">{data[i].date.slice(5)}</text>
        ))}
      </svg>
    </figure>
  );
}

const ICON = {
  revenue: "M12 8c-1.7 0-3 .9-3 2s1.3 2 3 2 3 .9 3 2-1.3 2-3 2m0-8V6m0 12v-2m0-10c1.7 0 3 .9 3 2",
  bookings: "M9 5h10M9 12h10M9 19h10M4 5h.01M4 12h.01M4 19h.01",
  paid: "M5 13l4 4L19 7",
  pending: "M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z",
  failed: "M6 18L18 6M6 6l12 12",
  products: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4",
  low: "M12 9v4m0 4h.01M10.3 4.3L2.6 18a2 2 0 001.7 3h15.4a2 2 0 001.7-3L13.7 4.3a2 2 0 00-3.4 0z",
  out: "M18.4 5.6a9 9 0 11-12.8 12.8 9 9 0 0112.8-12.8zM5.6 5.6l12.8 12.8",
  customers: "M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 20a8 8 0 0116 0",
};

export default function DashboardPage() {
  const { data, error, loading } = useAdminData<Stats>("/api/admin/stats");
  const { profile } = useAuth();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = (profile?.name || "").trim().split(/\s+/)[0];

  return (
    <>
      <PageHeader
        title={`${greeting}${first ? `, ${first}` : ""}`}
        subtitle={new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }) + " · here is how your store is doing."}
      />
      {error ? <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}
      {loading && !data ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-[118px] !rounded-2xl" />)}</div>
      ) : data ? (
        <>
          <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 p-6 text-white shadow-[0_12px_32px_-12px_rgba(7,26,47,0.5)] md:p-8">
            <div className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full bg-gold-500/20 blur-3xl" aria-hidden />
            <div className="relative grid gap-6 md:grid-cols-[1.2fr_1fr] md:items-end">
              <div>
                <p className="text-[12px] font-medium tracking-[0.12em] text-white/60 uppercase">Total revenue</p>
                <p className="font-display mt-2 text-4xl font-semibold tracking-tight tabular-nums md:text-5xl">{formatUsd(data.revenueCents)}</p>
                <p className="mt-2 text-sm text-white/60">Net of refunds, across {data.successfulPayments} successful payment{data.successfulPayments === 1 ? "" : "s"}.</p>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[["Bookings", data.totalBookings], ["Customers", data.totalCustomers], ["Products", data.totalProducts]].map(([l, v]) => (
                  <div key={l as string} className="rounded-xl bg-white/[0.07] p-3 ring-1 ring-white/10">
                    <p className="text-[11px] text-white/55">{l}</p>
                    <p className="font-display mt-1 text-xl font-semibold tabular-nums">{v}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={ICON.bookings} label="Total bookings" value={String(data.totalBookings)} />
            <StatCard icon={ICON.paid} tone="good" label="Successful payments" value={String(data.successfulPayments)} />
            <StatCard icon={ICON.pending} tone={data.pendingBookings ? "warn" : undefined} label="Pending bookings" value={String(data.pendingBookings)} hint="Awaiting payment" />
            <StatCard icon={ICON.failed} tone={data.failedPayments ? "bad" : undefined} label="Failed payments" value={String(data.failedPayments)} />
            <StatCard icon={ICON.products} tone="gold" label="Active products" value={String(data.totalProducts)} />
            <StatCard icon={ICON.low} tone={data.lowStock ? "warn" : undefined} label="Low stock" value={String(data.lowStock)} />
            <StatCard icon={ICON.out} tone={data.outOfStock ? "bad" : undefined} label="Out of stock" value={String(data.outOfStock)} />
            <StatCard icon={ICON.customers} label="Registered customers" value={String(data.totalCustomers)} />
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <Card className="p-5"><div className="mb-3 flex items-center justify-between"><h2 className="font-display text-[15px] font-semibold text-navy-950">Revenue</h2><span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-medium text-neutral-600">Last 30 days</span></div><TrendChart data={data.trend} kind="revenue" /></Card>
            <Card className="p-5"><div className="mb-3 flex items-center justify-between"><h2 className="font-display text-[15px] font-semibold text-navy-950">Bookings</h2><span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-medium text-neutral-600">Last 30 days</span></div><TrendChart data={data.trend} kind="bookings" /></Card>
          </div>

          <Card className="mt-5 overflow-hidden">
            <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4">
              <h2 className="font-display text-[15px] font-semibold text-navy-950">Recent bookings</h2>
              <Link href="/admin/orders" className="text-[13px] font-semibold text-navy-950 hover:text-gold-500">View all →</Link>
            </div>
            {data.recent.length === 0 ? (
              <EmptyState title="No bookings yet" text="Orders will appear here as customers check out." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead className="bg-neutral-50/70"><tr><Th>Reference</Th><Th>Customer</Th><Th>Date</Th><Th>Total</Th><Th>Booking</Th><Th>Payment</Th></tr></thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {data.recent.map((o) => (
                      <tr key={o.id} className="transition-colors hover:bg-neutral-50/70">
                        <Td><Link href={`/admin/orders/${o.id}`} className="font-semibold text-navy-950 hover:underline">{o.orderRef}</Link></Td>
                        <Td>{o.customer?.name}</Td>
                        <Td className="text-neutral-600">{dateTime(o.createdAt)}</Td>
                        <Td className="font-medium tabular-nums">{formatUsd(o.totalCents)}</Td>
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
