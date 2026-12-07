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
  const btn = `inline-flex ${compact ? "h-8 w-8" : "h-10 w-10"} items-center justify-center text-navy-950 transition-colors hover:bg-neutral-100 disabled:opacity-30`;
  return (
    <div className={`flex items-center gap-2 ${compact ? "flex-wrap" : ""}`}>
      <div className={`inline-flex items-center border border-black/10 bg-white ${compact ? "rounded-md" : "rounded-xl"}`} role="group" aria-label={`Quantity for ${product.name}`}>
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
        className={`inline-flex flex-1 items-center justify-center font-semibold transition-all active:scale-[0.98] ${compact ? "h-8 rounded-md px-3 text-[12px]" : "h-10 rounded-xl px-4 text-[13px] shadow-sm hover:shadow-md"} ${added ? "bg-emerald-600 text-white" : "bg-navy-950 text-white hover:bg-navy-800"}`}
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

  const soldOut = product.priceCents !== null && !product.purchasable && product.availableQty === 0;
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_-18px_rgba(7,26,47,0.28)]">
      <div className="relative aspect-square overflow-hidden bg-gradient-to-b from-[#F8F8F4] to-[#EFEFE8]">
        {product.image ? (
          <Image src={product.image} alt={product.name} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" quality={90} className="object-contain p-6 transition-transform duration-500 group-hover:scale-[1.06]" />
        ) : null}
        {label ? <span className="absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-[10.5px] font-semibold tracking-wide text-navy-950 shadow-sm backdrop-blur">{label}</span> : null}
        {lowStock ? (
          <span className="absolute top-3 right-3 rounded-full bg-gold-500 px-2.5 py-1 text-[10.5px] font-bold text-navy-950">Only {product.availableQty} left</span>
        ) : null}
        {soldOut ? <span className="absolute top-3 right-3 rounded-full bg-navy-950 px-2.5 py-1 text-[10.5px] font-bold text-white">Sold out</span> : null}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-[16px] leading-snug font-semibold text-navy-950">{product.name}</h3>
        <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-neutral-600 line-clamp-2">{product.description}</p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <Price product={product} className="text-[22px] leading-none tracking-tight" />
          <Link
            href={inquireHref(product.name)}
            aria-label={`Inquire about ${product.name}`}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-neutral-600 transition-colors hover:text-navy-950"
          >
            Wholesale inquiry
            <ArrowUpRightIcon className="h-3 w-3" />
          </Link>
        </div>
        <div className="mt-4">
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
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 md:gap-6">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

/** Category filter + product grid for the home page. */
export function ShopSection({ categories }: { categories: { id: string; name: string; shortName: string; products: StoreProduct[] }[] }) {
  const [active, setActive] = useState("all");
  const all = categories.flatMap((c) => c.products);
  const shown = active === "all" ? all : categories.find((c) => c.id === active)?.products ?? [];
  const pill = (on: boolean) => `shrink-0 rounded-full border px-4 py-2 text-[13px] font-medium transition-all ${on ? "border-navy-950 bg-navy-950 text-white shadow-sm" : "border-black/10 bg-white text-navy-950 hover:border-navy-950/30"}`;
  return (
    <div>
      <div className="-mx-1 mb-8 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Product categories">
        <button role="tab" aria-selected={active === "all"} className={pill(active === "all")} onClick={() => setActive("all")}>All products <span className="ml-1 opacity-60">{all.length}</span></button>
        {categories.map((c) => (
          <button key={c.id} role="tab" aria-selected={active === c.id} className={pill(active === c.id)} onClick={() => setActive(c.id)}>{c.shortName}</button>
        ))}
      </div>
      <ProductGrid products={shown} />
    </div>
  );
}
