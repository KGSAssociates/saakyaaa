"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { StoreProduct } from "@/lib/store";
import { formatUsd } from "@/lib/money";
import { useCart } from "@/context/CartContext";
import { ArrowUpRightIcon } from "@/components/icons";

type ProductCardVariant = "default" | "compact";

function inquireHref(productName: string) {
  return `/contact?product=${encodeURIComponent(productName)}`;
}

function Price({ product, className = "" }: { product: StoreProduct; className?: string }) {
  if (product.priceCents === null) return null;
  return <p className={`font-display font-semibold text-navy-950 ${className}`}>{formatUsd(product.priceCents)}</p>;
}

/** Quantity stepper + add to cart. Never allows more than the stock currently available. */
function AddToCart({ product, compact }: { product: StoreProduct; compact?: boolean }) {
  const { items, add } = useCart();
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const inCart = items.find((i) => i.productId === product.id)?.qty ?? 0;
  const room = Math.max(0, product.availableQty - inCart);

  if (product.priceCents === null) {
    return (
      <Link href={inquireHref(product.name)} className="text-[12px] font-semibold text-navy-950 underline-offset-2 hover:underline">
        Inquire for pricing
      </Link>
    );
  }
  if (!product.purchasable) {
    return <p className="text-[12px] font-semibold text-neutral-600">{product.availableQty === 0 ? "Out of stock" : "Currently unavailable"}</p>;
  }
  if (room === 0) {
    return (
      <Link href="/cart" className="text-[12px] font-semibold text-navy-950 underline-offset-2 hover:underline">
        All {product.availableQty} in your cart · View cart
      </Link>
    );
  }
  const q = Math.min(qty, room);
  const btn = "inline-flex h-8 w-8 items-center justify-center text-navy-950 transition-colors hover:bg-neutral-100 disabled:opacity-30";
  return (
    <div className={`flex items-center gap-2 ${compact ? "flex-wrap" : ""}`}>
      <div className="inline-flex items-center rounded-md border border-border-subtle bg-white" role="group" aria-label={`Quantity for ${product.name}`}>
        <button type="button" className={btn} onClick={() => setQty(Math.max(1, q - 1))} disabled={q <= 1} aria-label="Decrease quantity">−</button>
        <span className="min-w-7 text-center text-[13px] font-medium tabular-nums" aria-live="polite">{q}</span>
        <button type="button" className={btn} onClick={() => setQty(Math.min(room, q + 1))} disabled={q >= room} aria-label="Increase quantity">+</button>
      </div>
      <button
        type="button"
        onClick={() => {
          add(product.id, q, product.availableQty);
          setQty(1);
          setAdded(true);
          setTimeout(() => setAdded(false), 1400);
        }}
        className="inline-flex h-8 flex-1 items-center justify-center rounded-md bg-navy-950 px-3 text-[12px] font-semibold text-white transition-colors hover:bg-navy-800"
      >
        {added ? "Added ✓" : "Add to cart"}
      </button>
    </div>
  );
}

export function ProductCard({ product, variant = "default" }: { product: StoreProduct; variant?: ProductCardVariant }) {
  const label = product.subtype;
  const lowStock = product.purchasable && product.availableQty <= 5;

  if (variant === "compact") {
    return (
      <article className="group flex h-full flex-col overflow-hidden rounded-lg border border-border-subtle bg-white transition-all duration-200 hover:border-navy-950/20">
        <div className="relative h-[95px] bg-[#F7F7F5] px-2.5 py-2">
          {product.image ? (
            <Image src={product.image} alt="" fill sizes="(max-width: 640px) 50vw, (max-width: 1280px) 25vw, 20vw" quality={85} className="object-contain p-1 transition-transform duration-200 group-hover:scale-[1.02]" />
          ) : null}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 px-2.5 py-2">
          {label ? <p className="text-[9px] font-medium tracking-[0.1em] text-neutral-600 uppercase">{label}</p> : null}
          <h3 className="font-display line-clamp-2 text-[13px] font-semibold leading-[1.25] text-navy-950 sm:text-[14px]">{product.name}</h3>
          <Price product={product} className="text-[14px]" />
          <div className="mt-auto pt-1">
            <AddToCart product={product} compact />
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-border-subtle bg-white transition-all duration-200 hover:border-navy-950/15">
      <div className="relative aspect-[4/3] bg-neutral-50 p-4">
        <div className="relative h-full w-full">
          {product.image ? (
            <Image src={product.image} alt="" fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" quality={90} className="object-contain transition-transform duration-200 group-hover:scale-[1.02]" />
          ) : null}
        </div>
        {lowStock ? (
          <span className="absolute top-3 left-3 rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] font-semibold text-navy-950">Only {product.availableQty} left</span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col border-t border-border-subtle p-4 md:p-5">
        {label ? <p className="mb-1.5 text-[11px] font-medium tracking-[0.12em] text-neutral-600 uppercase">{label}</p> : null}
        <h3 className="font-display text-[15px] font-semibold text-navy-950 md:text-base">{product.name}</h3>
        <p className="mt-2 flex-1 text-sm leading-relaxed text-neutral-600 line-clamp-2">{product.description}</p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <Price product={product} className="text-lg" />
          <Link
            href={inquireHref(product.name)}
            aria-label={`Inquire about ${product.name}`}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-neutral-600 transition-colors hover:text-navy-950"
          >
            Inquire
            <ArrowUpRightIcon className="h-3 w-3" />
          </Link>
        </div>
        <div className="mt-3">
          <AddToCart product={product} />
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products, variant = "default" }: { products: StoreProduct[]; variant?: ProductCardVariant }) {
  if (variant === "compact") {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-3.5 xl:grid-cols-5 xl:gap-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} variant="compact" />
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 md:gap-5">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}
