import Image from "next/image";
import { formatUsd } from "@/lib/money";

export type SummaryItem = { productId: string; name: string; image: string; unitPriceCents: number; qty: number; lineTotalCents: number };

export function OrderItems({ items }: { items: SummaryItem[] }) {
  return (
    <ul className="divide-y divide-border-subtle">
      {items.map((i) => (
        <li key={i.productId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          <div className="relative h-12 w-12 shrink-0 rounded-md bg-neutral-50">
            {i.image ? <Image src={i.image} alt="" fill sizes="48px" className="object-contain p-1" /> : null}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-navy-950">{i.name}</p>
            <p className="text-xs text-neutral-600">
              {i.qty} × {formatUsd(i.unitPriceCents)}
            </p>
          </div>
          <p className="text-sm font-semibold tabular-nums text-navy-950">{formatUsd(i.lineTotalCents)}</p>
        </li>
      ))}
    </ul>
  );
}

export function Totals({ subtotalCents, discountCents = 0, totalCents }: { subtotalCents: number; discountCents?: number; totalCents: number }) {
  return (
    <dl className="mt-4 space-y-2 border-t border-border-subtle pt-4 text-sm">
      <div className="flex justify-between"><dt className="text-neutral-600">Subtotal</dt><dd className="tabular-nums">{formatUsd(subtotalCents)}</dd></div>
      {discountCents > 0 ? <div className="flex justify-between"><dt className="text-neutral-600">Discount</dt><dd className="tabular-nums">−{formatUsd(discountCents)}</dd></div> : null}
      <div className="flex justify-between text-base font-semibold text-navy-950"><dt>Total (USD)</dt><dd className="tabular-nums">{formatUsd(totalCents)}</dd></div>
    </dl>
  );
}

const TONES: Record<string, string> = {
  paid: "bg-emerald-50 text-emerald-800 border-emerald-200",
  confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  processing: "bg-sky-50 text-sky-800 border-sky-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  failed: "bg-red-50 text-red-800 border-red-200",
  cancelled: "bg-neutral-100 text-neutral-700 border-neutral-200",
  expired: "bg-neutral-100 text-neutral-700 border-neutral-200",
  refunded: "bg-violet-50 text-violet-800 border-violet-200",
  partially_refunded: "bg-violet-50 text-violet-800 border-violet-200",
};

export function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${TONES[value] || TONES.cancelled}`}>
      {value.replace(/_/g, " ")}
    </span>
  );
}

export const dateTime = (ms: number | null | undefined) =>
  ms ? new Date(ms).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "—";
