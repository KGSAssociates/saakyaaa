"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Container } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useCartRows } from "@/lib/use-cart-products";
import { formatUsd } from "@/lib/money";

export default function CartPage() {
  const router = useRouter();
  const { firebaseUser, loading: authLoading } = useAuth();
  const { setQty, remove, count } = useCart();
  const { rows, loading, error, subtotalCents, hasIssues } = useCartRows();

  const goCheckout = () => router.push(firebaseUser ? "/checkout" : "/login?next=%2Fcheckout");

  return (
    <div className="bg-ivory py-8 md:py-12">
      <Container>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-navy-950 md:text-3xl">Your cart</h1>

        {loading ? (
          <div className="mt-6 space-y-3" aria-busy>
            {[0, 1].map((i) => (
              <div key={i} className="skeleton h-24" />
            ))}
          </div>
        ) : error ? (
          <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            We couldn&apos;t load your cart. Please refresh the page.
          </p>
        ) : rows.length === 0 ? (
          <div className="mt-8 rounded-xl border border-border-subtle bg-white px-6 py-14 text-center">
            <p className="font-display text-lg font-semibold text-navy-950">Your cart is empty</p>
            <p className="mt-1 text-sm text-neutral-600">Add something from the range to get started.</p>
            <Link href="/#products" className="mt-5 inline-flex h-10 items-center rounded-md bg-navy-950 px-5 text-[13px] font-semibold text-white hover:bg-navy-800">
              Browse products
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px] lg:items-start">
            <ul className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-white">
              {rows.map(({ line, product, issue, lineTotalCents }) => (
                <li key={line.productId} className="flex gap-3 p-3.5 sm:gap-4 sm:p-4">
                  <div className="relative h-20 w-20 shrink-0 rounded-lg bg-neutral-50">
                    {product?.image ? <Image src={product.image} alt="" fill sizes="80px" className="object-contain p-1.5" /> : null}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-display truncate text-[15px] font-semibold text-navy-950">{product?.name ?? "Unavailable product"}</p>
                      {product?.priceCents ? <p className="text-[13px] text-neutral-600">{formatUsd(product.priceCents)} each</p> : null}
                      {issue ? <p role="alert" className="mt-0.5 text-[12px] font-semibold text-red-700">{issue}</p> : null}
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="inline-flex items-center rounded-md border border-border-subtle" role="group" aria-label={`Quantity for ${product?.name ?? "item"}`}>
                        <button type="button" className="h-8 w-8 hover:bg-neutral-100 disabled:opacity-30" aria-label="Decrease quantity" onClick={() => setQty(line.productId, line.qty - 1)}>−</button>
                        <span className="min-w-8 text-center text-sm font-medium tabular-nums">{line.qty}</span>
                        <button type="button" className="h-8 w-8 hover:bg-neutral-100 disabled:opacity-30" aria-label="Increase quantity" disabled={!product || line.qty >= product.availableQty} onClick={() => setQty(line.productId, line.qty + 1, product?.availableQty)}>+</button>
                      </div>
                      <p className="w-20 text-right font-display text-[15px] font-semibold tabular-nums text-navy-950">{issue ? "—" : formatUsd(lineTotalCents)}</p>
                      <button type="button" onClick={() => remove(line.productId)} className="text-[12px] font-medium text-neutral-600 underline-offset-2 hover:text-red-700 hover:underline" aria-label={`Remove ${product?.name ?? "item"}`}>
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <aside className="rounded-xl border border-border-subtle bg-white p-5 lg:sticky lg:top-20">
              <h2 className="font-display text-base font-semibold text-navy-950">Order summary</h2>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-neutral-600">Items ({count})</dt><dd className="tabular-nums">{formatUsd(subtotalCents)}</dd></div>
                <div className="flex justify-between border-t border-border-subtle pt-3 text-base font-semibold text-navy-950"><dt>Total</dt><dd className="tabular-nums">{formatUsd(subtotalCents)}</dd></div>
              </dl>
              {hasIssues ? <p className="mt-3 text-[12px] text-red-700">Remove or adjust the highlighted items to continue.</p> : null}
              <button
                type="button"
                onClick={goCheckout}
                disabled={hasIssues || authLoading || subtotalCents <= 0}
                className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-md bg-gold-500 text-sm font-semibold text-navy-950 transition-colors hover:bg-gold-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {firebaseUser ? "Proceed to checkout" : "Sign in to check out"}
              </button>
              {!firebaseUser ? <p className="mt-2 text-center text-[12px] text-neutral-600">Your cart is saved when you sign in.</p> : null}
              <p className="mt-3 text-center text-[11px] text-neutral-600">Final amount is confirmed securely at checkout.</p>
            </aside>
          </div>
        )}
      </Container>
    </div>
  );
}
