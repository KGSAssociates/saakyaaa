"use client";
import { useEffect, useMemo, useState } from "react";
import { useCart } from "@/context/CartContext";
import type { CartLine } from "@/lib/orders";

export type LiveProduct = {
  id: string; name: string; image: string; subtype: string;
  priceCents: number | null; availableQty: number; purchasable: boolean;
};
export type CartRow = { line: CartLine; product: LiveProduct | null; issue: string | null; lineTotalCents: number };

/** Cart lines joined with live price/stock from the server (display only; checkout re-prices server-side). */
export function useCartRows() {
  const { items, ready } = useCart();
  const [products, setProducts] = useState<Map<string, LiveProduct> | null>(null);
  const [error, setError] = useState(false);
  const ids = items.map((i) => i.productId).sort().join(",");

  useEffect(() => {
    if (!ready) return;
    if (!ids) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setProducts(new Map());
      return;
    }
    let cancelled = false;
    fetch(`/api/products?ids=${encodeURIComponent(ids)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { products: LiveProduct[] }) => !cancelled && (setProducts(new Map(d.products.map((p) => [p.id, p]))), setError(false)))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [ids, ready]);

  const rows = useMemo<CartRow[]>(() => {
    if (!products) return [];
    return items.map((line) => {
      const product = products.get(line.productId) ?? null;
      let issue: string | null = null;
      if (!product) issue = "No longer available";
      else if (!product.purchasable) issue = product.availableQty === 0 ? "Out of stock" : "Unavailable";
      else if (line.qty > product.availableQty) issue = `Only ${product.availableQty} available`;
      return { line, product, issue, lineTotalCents: product?.priceCents ? product.priceCents * line.qty : 0 };
    });
  }, [items, products]);

  const subtotalCents = rows.reduce((s, r) => s + (r.issue ? 0 : r.lineTotalCents), 0);
  return { rows, loading: !ready || (products === null && !error), error, subtotalCents, hasIssues: rows.some((r) => r.issue) };
}
