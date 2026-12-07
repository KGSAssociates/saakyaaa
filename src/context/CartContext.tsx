"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { MAX_QTY_PER_LINE, normalizeLines, type CartLine } from "@/lib/orders";

const KEY = "saakya_cart_v1";

type CartCtx = {
  items: CartLine[];
  count: number;
  ready: boolean;
  add: (productId: string, qty: number, max: number) => void;
  setQty: (productId: string, qty: number, max?: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
};

const Ctx = createContext<CartCtx | null>(null);

const readLocal = (): CartLine[] => {
  try {
    return normalizeLines(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    return [];
  }
};

export function CartProvider({ children }: { children: ReactNode }) {
  const { firebaseUser, loading } = useAuth();
  const [items, setItems] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const syncedFor = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate from localStorage (guests and signed-in users alike).
  useEffect(() => {
    setItems(readLocal());
    setReady(true);
    const onStorage = (e: StorageEvent) => e.key === KEY && setItems(readLocal());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // On login: merge the guest cart with the saved server cart (quantities add up, capped).
  useEffect(() => {
    if (!ready || loading) return;
    const uid = firebaseUser?.uid ?? null;
    if (!uid) {
      if (syncedFor.current) {
        // Signed out: don't leave the previous customer's cart on a shared device (it is saved server-side).
        localStorage.removeItem(KEY);
        setItems([]);
      }
      syncedFor.current = null;
      return;
    }
    if (syncedFor.current === uid) return;
    syncedFor.current = uid;
    api<{ items: CartLine[] }>("/api/cart")
      .then(({ items: remote }) => {
        const merged = normalizeLines([...remote, ...readLocal()]);
        localStorage.setItem(KEY, JSON.stringify(merged));
        setItems(merged);
        return api("/api/cart", { method: "PUT", json: { items: merged } });
      })
      .catch(() => {});
  }, [ready, loading, firebaseUser]);

  const commit = (next: CartLine[]) => {
    setItems(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    if (firebaseUser) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => api("/api/cart", { method: "PUT", json: { items: next } }).catch(() => {}), 600);
    }
  };

  const value = useMemo<CartCtx>(() => {
    const clamp = (q: number, max?: number) => Math.max(0, Math.min(q, MAX_QTY_PER_LINE, max ?? MAX_QTY_PER_LINE));
    return {
      items,
      count: items.reduce((s, i) => s + i.qty, 0),
      ready,
      add: (productId, qty, max) => {
        const cur = items.find((i) => i.productId === productId)?.qty ?? 0;
        const q = clamp(cur + qty, max);
        if (q < 1) return;
        commit(cur ? items.map((i) => (i.productId === productId ? { ...i, qty: q } : i)) : [...items, { productId, qty: q }]);
      },
      setQty: (productId, qty, max) => {
        const q = clamp(qty, max);
        commit(q < 1 ? items.filter((i) => i.productId !== productId) : items.map((i) => (i.productId === productId ? { ...i, qty: q } : i)));
      },
      remove: (productId) => commit(items.filter((i) => i.productId !== productId)),
      clear: () => commit([]),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, ready, firebaseUser]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
