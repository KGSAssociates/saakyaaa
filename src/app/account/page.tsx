"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Container } from "@/components/ui";
import { Field, FormError } from "@/components/auth";
import { StatusBadge, dateTime } from "@/components/OrderParts";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { formatUsd } from "@/lib/money";

type OrderRow = { orderRef: string; totalCents: number; status: string; paymentStatus: string; createdAt: number | null; items: { name: string; qty: number }[] };

export default function AccountPage() {
  const router = useRouter();
  const { firebaseUser, profile, loading, logout, refreshProfile } = useAuth();
  const [orders, setOrders] = useState<OrderRow[] | null>(null);
  const [f, setF] = useState({ name: "", phone: "", line1: "", line2: "", city: "", state: "", postalCode: "", country: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace("/login?next=%2Faccount");
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!profile) return;
    const a = profile.address;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setF({ name: profile.name, phone: profile.phone, line1: a?.line1 || "", line2: a?.line2 || "", city: a?.city || "", state: a?.state || "", postalCode: a?.postalCode || "", country: a?.country || "" });
    api<{ orders: OrderRow[] }>("/api/orders").then((d) => setOrders(d.orders)).catch(() => setOrders([]));
  }, [profile]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (f.name.trim().length < 2) return setMsg({ ok: false, text: "Enter your name." });
    setSaving(true);
    try {
      await api("/api/account", { method: "PATCH", json: { name: f.name, phone: f.phone, address: { line1: f.line1, line2: f.line2, city: f.city, state: f.state, postalCode: f.postalCode, country: f.country } } });
      await refreshProfile();
      setMsg({ ok: true, text: "Profile saved." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Unable to save." });
    }
    setSaving(false);
  };

  if (loading || !profile) {
    return <Container className="py-12"><div className="skeleton h-64" aria-busy /></Container>;
  }

  return (
    <div className="bg-ivory py-8 md:py-12">
      <Container>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-navy-950 md:text-3xl">My account</h1>
            <p className="text-sm text-neutral-600">{profile.email}</p>
          </div>
          <button onClick={async () => { await logout(); router.push("/"); }} className="h-9 rounded-md border border-navy-950/15 bg-white px-4 text-[13px] font-semibold text-navy-950 hover:bg-neutral-50">Sign out</button>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px] lg:items-start">
          <section className="rounded-xl border border-border-subtle bg-white">
            <h2 className="font-display border-b border-border-subtle px-5 py-4 text-base font-semibold text-navy-950">Order history</h2>
            {orders === null ? (
              <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14" />)}</div>
            ) : orders.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-neutral-600">You haven&apos;t placed any orders yet.</p>
                <Link href="/#products" className="mt-3 inline-flex h-9 items-center rounded-md bg-navy-950 px-4 text-[13px] font-semibold text-white">Browse products</Link>
              </div>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {orders.map((o) => (
                  <li key={o.orderRef}>
                    <Link href={`/orders/${o.orderRef}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-neutral-50">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-semibold text-navy-950">{o.orderRef}</p>
                        <p className="truncate text-xs text-neutral-600">{dateTime(o.createdAt)} · {o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusBadge value={o.paymentStatus === "paid" ? o.status : o.paymentStatus} />
                        <span className="text-sm font-semibold tabular-nums text-navy-950">{formatUsd(o.totalCents)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <form onSubmit={save} noValidate className="rounded-xl border border-border-subtle bg-white p-5">
            <h2 className="font-display text-base font-semibold text-navy-950">Profile</h2>
            <div className="mt-4 space-y-3.5">
              <Field label="Full name"><input type="text" value={f.name} onChange={set("name")} autoComplete="name" /></Field>
              <Field label="Phone"><input type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" /></Field>
              <Field label="Address"><input type="text" value={f.line1} onChange={set("line1")} autoComplete="address-line1" /></Field>
              <Field label="Apartment, suite (optional)"><input type="text" value={f.line2} onChange={set("line2")} autoComplete="address-line2" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="City"><input type="text" value={f.city} onChange={set("city")} autoComplete="address-level2" /></Field>
                <Field label="State"><input type="text" value={f.state} onChange={set("state")} autoComplete="address-level1" /></Field>
                <Field label="Postal code"><input type="text" value={f.postalCode} onChange={set("postalCode")} autoComplete="postal-code" /></Field>
                <Field label="Country"><input type="text" value={f.country} onChange={set("country")} autoComplete="country-name" /></Field>
              </div>
              {msg ? msg.ok ? <p role="status" className="text-sm font-medium text-emerald-700">{msg.text}</p> : <FormError message={msg.text} /> : null}
              <button type="submit" disabled={saving} className="h-10 w-full rounded-md bg-navy-950 text-[13px] font-semibold text-white hover:bg-navy-800 disabled:opacity-60">{saving ? "Saving…" : "Save changes"}</button>
            </div>
          </form>
        </div>
      </Container>
    </div>
  );
}
