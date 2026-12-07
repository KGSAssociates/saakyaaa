// Pure order helpers (no I/O): shared by API routes, the cart UI and unit tests.
export const MAX_LINES = 25;
export const MAX_QTY_PER_LINE = 99;
export const MIN_CHARGE_CENTS = 50; // Stripe's USD minimum

export type CartLine = { productId: string; qty: number };

export type PricedProduct = {
  id: string;
  name: string;
  image: string;
  priceCents: number | null;
  stock: number;
  reserved: number;
  status: string; // active | draft | archived
  available: boolean;
};

export type PricedLine = {
  productId: string;
  name: string;
  image: string;
  unitPriceCents: number;
  qty: number;
  lineTotalCents: number;
};

export function availableStock(p: Pick<PricedProduct, "stock" | "reserved">): number {
  return Math.max(0, (p.stock || 0) - (p.reserved || 0));
}

/** Merge duplicate lines and drop invalid ones. */
export function normalizeLines(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, number>();
  for (const item of raw) {
    const id = typeof item?.productId === "string" ? item.productId.trim().slice(0, 128) : "";
    const qty = Number(item?.qty);
    if (!id || !Number.isInteger(qty) || qty < 1) continue;
    merged.set(id, Math.min(MAX_QTY_PER_LINE, (merged.get(id) || 0) + qty));
  }
  return [...merged].map(([productId, qty]) => ({ productId, qty }));
}

export type PriceResult =
  | { ok: true; lines: PricedLine[]; subtotalCents: number; discountCents: number; totalCents: number }
  | { ok: false; error: string; productId?: string };

/**
 * Prices the order on the server from database products. Never takes a price from the client.
 * `products` must be the freshly loaded DB records (inside the reservation transaction).
 */
export function priceOrder(lines: CartLine[], products: Map<string, PricedProduct>): PriceResult {
  if (lines.length === 0) return { ok: false, error: "Your cart is empty" };
  if (lines.length > MAX_LINES) return { ok: false, error: `Orders are limited to ${MAX_LINES} different products` };
  const priced: PricedLine[] = [];
  for (const line of lines) {
    const p = products.get(line.productId);
    if (!p || p.status !== "active") {
      return { ok: false, error: "A product in your cart is no longer available", productId: line.productId };
    }
    if (!p.available || p.priceCents === null || p.priceCents <= 0) {
      return { ok: false, error: `${p.name} is not available for online purchase`, productId: p.id };
    }
    const avail = availableStock(p);
    if (avail < 1) return { ok: false, error: `${p.name} is out of stock`, productId: p.id };
    if (line.qty > avail) {
      return { ok: false, error: `Only ${avail} of ${p.name} available`, productId: p.id };
    }
    priced.push({
      productId: p.id,
      name: p.name,
      image: p.image,
      unitPriceCents: p.priceCents,
      qty: line.qty,
      lineTotalCents: p.priceCents * line.qty,
    });
  }
  const subtotalCents = priced.reduce((s, l) => s + l.lineTotalCents, 0);
  const discountCents = 0; // no discount programme exists yet; computed server-side when added
  const totalCents = subtotalCents - discountCents;
  if (totalCents < MIN_CHARGE_CENTS) return { ok: false, error: "Order total is below the minimum chargeable amount" };
  return { ok: true, lines: priced, subtotalCents, discountCents, totalCents };
}
