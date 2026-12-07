"use client";

import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Appearance } from "@stripe/stripe-js";
import { Container } from "@/components/ui";
import { OrderItems, Totals, type SummaryItem } from "@/components/OrderParts";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { formatUsd } from "@/lib/money";

// Matches the Saakya palette (navy text, gold focus).
const appearance: Appearance = {
  theme: "flat",
  variables: {
    colorPrimary: "#071a2f",
    colorBackground: "#ffffff",
    colorText: "#18212b",
    colorTextSecondary: "#697586",
    colorDanger: "#b91c1c",
    fontFamily: "DM Sans, system-ui, sans-serif",
    spacingUnit: "4px",
    borderRadius: "10px",
  },
  rules: {
    ".Input": { border: "1px solid #e5e7e6", boxShadow: "none", padding: "12px 14px" },
    ".Input:focus": { border: "1px solid #12304a", boxShadow: "0 0 0 3px rgba(7,26,47,0.08)" },
    ".Label": { fontWeight: "500", fontSize: "13px" },
    ".Tab": { border: "1px solid #e5e7e6", boxShadow: "none" },
    ".Tab--selected": { border: "1px solid #c99a20", boxShadow: "0 0 0 3px rgba(201,154,32,0.2)" },
  },
};

type PayData = {
  state: string;
  error?: string;
  clientSecret?: string;
  publishableKey?: string;
  orderRef: string;
  items: SummaryItem[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  reservationExpiresAt: number | null;
  failureReason: string | null;
};

function PayForm({ data, onCancel }: { data: PayData; onCancel: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const locked = useRef(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements || locked.current) return;
    locked.current = true;
    setSubmitting(true);
    setError("");
    const { error: err } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}/orders/${data.orderRef}` },
      redirect: "if_required",
    });
    if (err) {
      setError(err.type === "validation_error" ? "Please check the highlighted payment details and try again." : err.message || "Your payment could not be completed. Please try again.");
      locked.current = false;
      setSubmitting(false);
      return;
    }
    sessionStorage.setItem(`paying_${data.orderRef}`, "1");
    // The confirmation page shows the status recorded by our server from Stripe's webhook, not this client result.
    router.push(`/orders/${data.orderRef}`);
  };

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={submitting}>
      <PaymentElement onReady={() => setReady(true)} options={{ layout: "accordion" }} />
      {!ready ? <div className="skeleton mt-2 h-40" role="status" aria-label="Loading payment form" /> : null}
      <div aria-live="assertive">
        {error ? <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div> : null}
      </div>
      <button
        type="submit"
        disabled={!stripe || !ready || submitting}
        className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-gold-500 text-sm font-semibold text-navy-950 transition-colors hover:bg-gold-400 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? (<><span className="h-4 w-4 animate-spin rounded-full border-2 border-navy-950/30 border-t-navy-950" aria-hidden />Processing payment…</>) : `Pay ${formatUsd(data.totalCents)}`}
      </button>
      <p className="mt-3 text-center text-xs text-neutral-600">Encrypted and processed by Stripe. Your card details never reach Saakya.</p>
      <button type="button" onClick={onCancel} disabled={submitting} className="mt-4 w-full text-[13px] text-neutral-600 underline-offset-2 hover:text-navy-950 hover:underline disabled:opacity-50">
        Cancel this order
      </button>
    </form>
  );
}

function PayContent() {
  const router = useRouter();
  const ref = useSearchParams().get("ref") || "";
  const { firebaseUser, loading: authLoading } = useAuth();
  const [data, setData] = useState<PayData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!firebaseUser) return router.replace(`/login?next=${encodeURIComponent(`/checkout/pay?ref=${ref}`)}`);
    api<PayData>(`/api/checkout?ref=${encodeURIComponent(ref)}`)
      .then((d) => {
        if (["paid", "partially_refunded", "refunded", "processing"].includes(d.state)) return router.replace(`/orders/${ref}`);
        setData(d);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load this order."));
  }, [authLoading, firebaseUser, ref, router]);

  const publishableKey = data?.publishableKey;
  const stripePromise = useMemo(() => (publishableKey ? loadStripe(publishableKey) : null), [publishableKey]);

  const cancel = async () => {
    if (!confirm("Cancel this order and release your items?")) return;
    try {
      await api("/api/checkout/cancel", { method: "POST", json: { ref } });
      router.push("/cart");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to cancel.");
    }
  };

  return (
    <div className="bg-ivory py-8 md:py-12">
      <Container>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-navy-950 md:text-3xl">Payment</h1>
        {error ? (
          <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error} <Link href="/cart" className="font-semibold underline">Back to cart</Link>
          </div>
        ) : !data ? (
          <div className="skeleton mt-6 h-72" aria-busy />
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
            <section className="rounded-xl border border-border-subtle bg-white p-5 md:p-6">
              {data.state === "payable" && stripePromise && data.clientSecret ? (
                <>
                  {data.failureReason ? <p role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Your last payment attempt didn&apos;t go through: {data.failureReason}. You can try again below.</p> : null}
                  <Elements stripe={stripePromise} options={{ clientSecret: data.clientSecret, appearance, fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&display=swap" }] }}>
                    <PayForm data={data} onCancel={cancel} />
                  </Elements>
                </>
              ) : (
                <div className="py-6 text-center">
                  <p className="font-display text-base font-semibold text-navy-950">{data.state === "unavailable" ? "Some items are unavailable" : "This payment is closed"}</p>
                  <p className="mt-1 text-sm text-neutral-600">{data.error || "The reservation for this order has ended. Your cart is still saved."}</p>
                  <Link href="/cart" className="mt-4 inline-flex h-10 items-center rounded-md bg-navy-950 px-5 text-[13px] font-semibold text-white">Back to cart</Link>
                </div>
              )}
            </section>
            <aside className="rounded-xl border border-border-subtle bg-white p-5 lg:sticky lg:top-20">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-neutral-600 uppercase">Order {data.orderRef}</p>
              <div className="mt-3"><OrderItems items={data.items} /></div>
              <Totals subtotalCents={data.subtotalCents} discountCents={data.discountCents} totalCents={data.totalCents} />
              {data.reservationExpiresAt && data.state === "payable" ? <p className="mt-3 text-[12px] text-neutral-600">Items held until {new Date(data.reservationExpiresAt).toLocaleTimeString("en-US", { timeStyle: "short" })}.</p> : null}
            </aside>
          </div>
        )}
      </Container>
    </div>
  );
}

export default function PayPage() {
  return (
    <Suspense>
      <PayContent />
    </Suspense>
  );
}
