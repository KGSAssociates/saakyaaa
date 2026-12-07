"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Container } from "@/components/ui";
import { Field, FormError } from "@/components/auth";
import { OrderItems, Totals } from "@/components/OrderParts";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useCartRows } from "@/lib/use-cart-products";
import { api } from "@/lib/api";
import { EMAIL_RE } from "@/lib/validation";

const KEY = "saakya_checkout_attempt";

export default function CheckoutPage() {
  const router = useRouter();
  const { firebaseUser, profile, loading: authLoading } = useAuth();
  const { items } = useCart();
  const { rows, loading, subtotalCents, hasIssues } = useCartRows();
  const [f, setF] = useState({ name: "", email: "", phone: "", line1: "", line2: "", city: "", state: "", postalCode: "", country: "United States", notes: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const prefilled = useRef(false);

  // Authentication is required before checkout; the cart stays intact through login.
  useEffect(() => {
    if (!authLoading && !firebaseUser) router.replace("/login?next=%2Fcheckout");
  }, [authLoading, firebaseUser, router]);

  useEffect(() => {
    if (!profile || prefilled.current) return;
    prefilled.current = true;
    const a = profile.address;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setF((s) => ({
      ...s,
      name: profile.name || "",
      email: profile.email || "",
      phone: profile.phone || "",
      line1: a?.line1 || "", line2: a?.line2 || "", city: a?.city || "", state: a?.state || "",
      postalCode: a?.postalCode || "", country: a?.country || "United States",
    }));
  }, [profile]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (lock.current) return;
    const errs: Record<string, string> = {};
    if (f.name.trim().length < 2) errs.name = "Enter your full name.";
    if (!EMAIL_RE.test(f.email.trim())) errs.email = "Enter a valid email address.";
    if (f.phone.replace(/\D/g, "").length < 7) errs.phone = "Enter a valid phone number.";
    if (!f.line1.trim()) errs.line1 = "Enter your street address.";
    if (!f.city.trim()) errs.city = "Enter your city.";
    if (!f.postalCode.trim()) errs.postalCode = "Enter your postal code.";
    if (!f.country.trim()) errs.country = "Enter your country.";
    setErrors(errs);
    setFormError("");
    if (Object.keys(errs).length) return;
    if (hasIssues || rows.length === 0) return setFormError("Please fix the items in your cart first.");

    lock.current = true;
    setBusy(true);
    // The same cart + details always reuse one idempotency key, so a double submit or back-button never creates a second order.
    const sig = JSON.stringify([items, f]);
    let attempt: { sig: string; key: string } | null = null;
    try {
      attempt = JSON.parse(sessionStorage.getItem(KEY) || "null");
    } catch {}
    if (!attempt || attempt.sig !== sig) {
      attempt = { sig, key: crypto.randomUUID() };
      sessionStorage.setItem(KEY, JSON.stringify(attempt));
    }
    try {
      const { orderRef } = await api<{ orderRef: string }>("/api/checkout", {
        method: "POST",
        json: {
          idempotencyKey: attempt.key,
          items,
          customer: { name: f.name, email: f.email, phone: f.phone },
          address: { line1: f.line1, line2: f.line2, city: f.city, state: f.state, postalCode: f.postalCode, country: f.country },
          notes: f.notes,
        },
      });
      router.push(`/checkout/pay?ref=${orderRef}`);
    } catch (err) {
      sessionStorage.removeItem(KEY);
      setFormError(err instanceof Error ? err.message : "Unable to start checkout.");
      lock.current = false;
      setBusy(false);
    }
  };

  if (authLoading || !firebaseUser || loading) {
    return (
      <Container className="py-12">
        <div className="skeleton h-64" aria-busy />
      </Container>
    );
  }
  if (rows.length === 0) {
    return (
      <Container className="py-16 text-center">
        <p className="font-display text-lg font-semibold text-navy-950">Your cart is empty</p>
        <Link href="/#products" className="mt-4 inline-flex h-10 items-center rounded-md bg-navy-950 px-5 text-[13px] font-semibold text-white">Browse products</Link>
      </Container>
    );
  }

  const summaryItems = rows
    .filter((r) => r.product && r.product.priceCents)
    .map((r) => ({ productId: r.line.productId, name: r.product!.name, image: r.product!.image, unitPriceCents: r.product!.priceCents!, qty: r.line.qty, lineTotalCents: r.lineTotalCents }));

  return (
    <div className="bg-ivory py-8 md:py-12">
      <Container>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-navy-950 md:text-3xl">Checkout</h1>
        <form onSubmit={onSubmit} noValidate className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          <div className="space-y-6">
            <section className="rounded-xl border border-border-subtle bg-white p-5 md:p-6">
              <h2 className="font-display text-base font-semibold text-navy-950">Contact</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Full name" error={errors.name}><input type="text" autoComplete="name" value={f.name} onChange={set("name")} /></Field>
                <Field label="Phone" error={errors.phone}><input type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} /></Field>
                <div className="sm:col-span-2">
                  <Field label="Email" error={errors.email} hint="Your receipt is sent here."><input type="email" autoComplete="email" value={f.email} onChange={set("email")} /></Field>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-border-subtle bg-white p-5 md:p-6">
              <h2 className="font-display text-base font-semibold text-navy-950">Billing &amp; delivery address</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><Field label="Address" error={errors.line1}><input type="text" autoComplete="address-line1" value={f.line1} onChange={set("line1")} /></Field></div>
                <div className="sm:col-span-2"><Field label="Apartment, suite, etc. (optional)"><input type="text" autoComplete="address-line2" value={f.line2} onChange={set("line2")} /></Field></div>
                <Field label="City" error={errors.city}><input type="text" autoComplete="address-level2" value={f.city} onChange={set("city")} /></Field>
                <Field label="State / region"><input type="text" autoComplete="address-level1" value={f.state} onChange={set("state")} /></Field>
                <Field label="Postal code" error={errors.postalCode}><input type="text" autoComplete="postal-code" value={f.postalCode} onChange={set("postalCode")} /></Field>
                <Field label="Country" error={errors.country}><input type="text" autoComplete="country-name" value={f.country} onChange={set("country")} /></Field>
              </div>
            </section>

            <section className="rounded-xl border border-border-subtle bg-white p-5 md:p-6">
              <h2 className="font-display text-base font-semibold text-navy-950">Order notes</h2>
              <div className="mt-4">
                <Field label="Anything we should know? (optional)"><textarea rows={3} maxLength={1000} value={f.notes} onChange={set("notes")} /></Field>
              </div>
            </section>
          </div>

          <aside className="rounded-xl border border-border-subtle bg-white p-5 lg:sticky lg:top-20">
            <h2 className="font-display mb-4 text-base font-semibold text-navy-950">Order summary</h2>
            <OrderItems items={summaryItems} />
            <Totals subtotalCents={subtotalCents} totalCents={subtotalCents} />
            <div className="mt-4 space-y-3">
              <FormError message={formError} />
              <button
                type="submit"
                disabled={busy || hasIssues}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-gold-500 text-sm font-semibold text-navy-950 transition-colors hover:bg-gold-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-navy-950/30 border-t-navy-950" aria-hidden /> : null}
                {busy ? "Reserving your items…" : "Continue to payment"}
              </button>
              <p className="text-center text-[11px] text-neutral-600">Items are reserved for 30 minutes while you pay. The final amount is calculated securely by our server.</p>
              <Link href="/cart" className="block text-center text-[13px] font-medium text-neutral-600 hover:text-navy-950">← Back to cart</Link>
            </div>
          </aside>
        </form>
      </Container>
    </div>
  );
}
