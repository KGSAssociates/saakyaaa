// Pure payment/order state helpers (no I/O). Pattern ported from the Stripe reference integration.
export type PaymentStatus =
  | "pending" | "processing" | "failed" | "cancelled" | "expired" | "paid" | "partially_refunded" | "refunded";

export type OrderStatus = "pending" | "confirmed" | "processing" | "completed" | "cancelled";
export const ORDER_STATUSES: OrderStatus[] = ["pending", "confirmed", "processing", "completed", "cancelled"];

// Events arriving out of order can only move a payment forward (a late "failed" never downgrades "paid").
const RANK: Record<PaymentStatus, number> = {
  pending: 0, processing: 1, failed: 2, cancelled: 3, expired: 3, paid: 4, partially_refunded: 5, refunded: 6,
};

export function canTransition(current: PaymentStatus, next: PaymentStatus): boolean {
  return RANK[next] > RANK[current];
}

/** Inventory effect of a payment transition. */
export function inventoryAction(
  next: PaymentStatus,
  inventoryState: "reserved" | "committed" | "released",
): "commit" | "release" | "recommit" | "none" {
  if (next === "paid") return inventoryState === "reserved" ? "commit" : inventoryState === "released" ? "recommit" : "none";
  if ((next === "failed" || next === "cancelled" || next === "expired") && inventoryState === "reserved") return "release";
  return "none";
}

/**
 * Order (fulfilment) status is separate from payment status. Payment only moves it
 * pending -> confirmed (paid) or pending -> cancelled; admins drive the rest.
 */
export function orderStatusAfterPayment(current: OrderStatus, next: PaymentStatus): OrderStatus {
  if (next === "paid" && current === "pending") return "confirmed";
  if ((next === "cancelled" || next === "expired") && current === "pending") return "cancelled";
  return current;
}

export function toMinorUnits(amount: number): number {
  return Math.round(amount * 100);
}

const ORDER_FLOW: Record<OrderStatus, OrderStatus[]> = {
  pending: ["cancelled"],
  confirmed: ["processing", "completed", "cancelled"],
  processing: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

/** Admin-driven status changes. A payment must be completed before an order can be fulfilled. */
export function canSetOrderStatus(current: OrderStatus, next: OrderStatus, payment: PaymentStatus): boolean {
  if (!ORDER_FLOW[current].includes(next)) return false;
  if (["processing", "completed"].includes(next) && !["paid", "partially_refunded"].includes(payment)) return false;
  return true;
}

export type PaymentPlan = {
  move: boolean;
  action: "commit" | "release" | "recommit" | "none";
  /** order becomes "confirmed" */
  confirm: boolean;
  /** paid, but the goods can no longer be supplied: the payment must be refunded automatically */
  refundRequired: boolean;
  orderStatus: OrderStatus;
};

/**
 * Pure decision for one payment transition. `items[].free` is current on-hand minus reserved
 * (null when the product no longer exists). A payment is only turned into a confirmed booking
 * when stock can actually be supplied; otherwise the order is cancelled and queued for refund.
 */
export function planPayment(input: {
  current: PaymentStatus;
  next: PaymentStatus;
  inventoryState: "reserved" | "committed" | "released";
  orderStatus: OrderStatus;
  items: { qty: number; free: number | null }[];
}): PaymentPlan {
  const { current, next, inventoryState, orderStatus, items } = input;
  const none: PaymentPlan = { move: false, action: "none", confirm: false, refundRequired: false, orderStatus };
  if (next === current || !canTransition(current, next)) return none;

  if (next === "paid") {
    if (inventoryState === "committed") return { ...none, move: true, confirm: orderStatus === "pending", orderStatus: orderStatus === "pending" ? "confirmed" : orderStatus };
    if (inventoryState === "reserved" && orderStatus !== "cancelled") {
      return { move: true, action: "commit", confirm: orderStatus === "pending", refundRequired: false, orderStatus: orderStatus === "pending" ? "confirmed" : orderStatus };
    }
    // Reservation was released. An order the system cancelled because the payment window expired may be reinstated;
    // an order cancelled by an administrator (or customer) never is. Either way every line must still be in stock.
    const reinstate = orderStatus === "cancelled" && current === "expired";
    const supplied = (orderStatus !== "cancelled" || reinstate) && items.every((i) => i.free !== null && i.free >= i.qty);
    if (supplied) {
      return { move: true, action: "recommit", confirm: true, refundRequired: false, orderStatus: orderStatus === "pending" || reinstate ? "confirmed" : orderStatus };
    }
    return { move: true, action: "none", confirm: false, refundRequired: true, orderStatus: "cancelled" };
  }
  const action = inventoryAction(next, inventoryState);
  return { move: true, action: action === "release" ? "release" : "none", confirm: false, refundRequired: false, orderStatus: orderStatusAfterPayment(orderStatus, next) };
}
