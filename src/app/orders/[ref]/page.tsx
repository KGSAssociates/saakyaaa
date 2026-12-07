"use client";

import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Container } from "@/components/ui";
import { OrderItems, StatusBadge, Totals, dateTime, type SummaryItem } from "@/components/OrderParts";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { api } from "@/lib/api";
import { formatUsd } from "@/lib/money";

type Order = {
  orderRef: string; items: SummaryItem[]; subtotalCents: number; discountCents: number; totalCents: number;
  customer: { name: string; email: string; phone: string };
  address: { line1: string; line2: string; city: string; state: string; postalCode: string; country: string };
  notes: string; status: string; paymentStatus: string; refundAmountMinor: number; failureReason: string | null; createdAt: number | null;
};

const TERMINAL = ["paid", "failed", "cancelled", "expired", "refunded", "partially_refunded"];

export default function OrderPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = use(params);
  const router = useRouter();
  const { firebaseUser, loading: authLoading } = useAuth();
  const { clear } = useCart();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [waited, setWaited] = useState(0);
  const cleared = useRef(false);

  // Status always comes from the database (written by Stripe's webhook). Poll briefly while it is still settling.
  useEffect(() => {
    if (authLoading) return;
    if (!firebaseUser) return router.replace(`/login?next=${encodeURIComponent(`/orders/${ref}`)}`);
    let stop = false;
    let tries = 0;
    const tick = async () => {
      try {
        const { order: o } = await api<{ order: Order }>(`/api/orders?ref=${encodeURIComponent(ref)}`);
        if (stop) return;
        setOrder(o);
        const returnedFromPayment = new URLSearchParams(window.location.search).has("payment_intent") || sessionStorage.getItem(`paying_${ref}`);
        if (!TERMINAL.includes(o.paymentStatus) && returnedFromPayment && tries++ < 30) {
          setWaited(tries);
          setTimeout(tick, 2000);
        }
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : "Unable to load this order.");
      }
    };
    tick();
    return () => {
      stop = true;
    };
  }, [authLoading, firebaseUser, ref, router]);

  useEffect(() => {
    if (order?.paymentStatus === "paid" && !cleared.current) {
      cleared.current = true;
      clear();
      sessionStorage.removeItem("saakya_checkout_attempt");
    }
  }, [order, clear]);

  const settling = order && !TERMINAL.includes(order.paymentStatus) && waited > 0;
  const paid = order && ["paid", "partially_refunded", "refunded"].includes(order.paymentStatus);

  return (
    <div className="bg-ivory py-8 md:py-12">
      <Container className="max-w-3xl">
        {error ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error} <Link href="/account" className="font-semibold underline">My account</Link></div>
        ) : !order ? (
          <div className="skeleton h-72" aria-busy />
        ) : (
          <>
            <div className="rounded-xl border border-border-subtle bg-white p-6 text-center md:p-8" role="status" aria-live="polite">
              {settling ? (
                <>
                  <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-4 border-neutral-200 border-t-navy-950" aria-hidden />
                  <h1 className="font-display mt-4 text-xl font-semibold text-navy-950">Confirming your payment…</h1>
                  <p className="mt-1 text-sm text-neutral-600">This usually takes a few seconds. Please don&apos;t close this page.</p>
                </>
              ) : paid ? (
                <>
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700" aria-hidden>
                    <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                  </span>
                  <h1 className="font-display mt-4 text-xl font-semibold text-navy-950 md:text-2xl">Thank you, your order is confirmed</h1>
                  <p className="mt-1 text-sm text-neutral-600">A receipt has been sent to {order.customer.email}.</p>
                </>
              ) : order.paymentStatus === "pending" ? (
                <>
                  <h1 className="font-display text-xl font-semibold text-navy-950">Payment not completed yet</h1>
                  <p className="mt-1 text-sm text-neutral-600">Your items are held for a short time while you finish paying.</p>
                  <Link href={`/checkout/pay?ref=${order.orderRef}`} className="mt-4 inline-flex h-10 items-center rounded-md bg-gold-500 px-5 text-[13px] font-semibold text-navy-950 hover:bg-gold-400">Complete payment</Link>
                </>
              ) : order.paymentStatus === "failed" ? (
                <>
                  <h1 className="font-display text-xl font-semibold text-navy-950">Payment failed</h1>
                  <p className="mt-1 text-sm text-neutral-600">{order.failureReason || "Your payment could not be completed."} You have not been charged.</p>
                  <Link href={`/checkout/pay?ref=${order.orderRef}`} className="mt-4 inline-flex h-10 items-center rounded-md bg-gold-500 px-5 text-[13px] font-semibold text-navy-950 hover:bg-gold-400">Try payment again</Link>
                </>
              ) : (
                <>
                  <h1 className="font-display text-xl font-semibold text-navy-950">This order was {order.paymentStatus}</h1>
                  <p className="mt-1 text-sm text-neutral-600">No payment was taken. Your cart is still saved.</p>
                  <Link href="/cart" className="mt-4 inline-flex h-10 items-center rounded-md bg-navy-950 px-5 text-[13px] font-semibold text-white">Back to cart</Link>
                </>
              )}
            </div>

            <section className="mt-5 rounded-xl border border-border-subtle bg-white p-5 md:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.12em] text-neutral-600 uppercase">Order reference</p>
                  <p className="font-display text-lg font-semibold text-navy-950">{order.orderRef}</p>
                </div>
                <div className="flex gap-2"><StatusBadge value={order.status} /><StatusBadge value={order.paymentStatus} /></div>
              </div>
              <p className="mt-1 text-xs text-neutral-600">Placed {dateTime(order.createdAt)}</p>
              <div className="mt-5"><OrderItems items={order.items} /></div>
              <Totals subtotalCents={order.subtotalCents} discountCents={order.discountCents} totalCents={order.totalCents} />
              {order.refundAmountMinor > 0 ? <p className="mt-2 text-sm text-violet-800">Refunded: {formatUsd(order.refundAmountMinor)}</p> : null}
              <div className="mt-5 grid gap-4 border-t border-border-subtle pt-5 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-navy-950">Contact</p>
                  <p className="text-neutral-600">{order.customer.name}<br />{order.customer.email}<br />{order.customer.phone}</p>
                </div>
                <div>
                  <p className="font-semibold text-navy-950">Delivery address</p>
                  <p className="text-neutral-600">{order.address.line1}{order.address.line2 ? `, ${order.address.line2}` : ""}<br />{order.address.city}{order.address.state ? `, ${order.address.state}` : ""} {order.address.postalCode}<br />{order.address.country}</p>
                </div>
                {order.notes ? <div className="sm:col-span-2"><p className="font-semibold text-navy-950">Notes</p><p className="text-neutral-600">{order.notes}</p></div> : null}
              </div>
            </section>
            <div className="mt-5 text-center"><Link href="/account" className="text-sm font-semibold text-navy-950 underline-offset-2 hover:underline">View all my orders</Link></div>
          </>
        )}
      </Container>
    </div>
  );
}
