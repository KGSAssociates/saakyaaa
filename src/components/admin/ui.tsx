"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; tone: "ok" | "error" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[min(92vw,360px)] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className={`pointer-events-auto rounded-lg border px-4 py-3 text-sm font-medium shadow-lg ${t.tone === "error" ? "border-red-200 bg-red-50 text-red-900" : "border-emerald-200 bg-white text-navy-950"}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Modal + confirm ---------- */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-navy-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-2xl outline-none sm:rounded-3xl ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <h2 className="font-display text-base font-semibold text-navy-950">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100">✕</button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, message, confirmLabel, danger, onConfirm, onClose }: { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={busy ? () => {} : onClose}>
      <p className="text-sm text-neutral-600">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} disabled={busy} className="h-9 rounded-md border border-border-subtle px-4 text-[13px] font-semibold text-navy-950 hover:bg-neutral-50">Cancel</button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
              onClose();
            } finally {
              setBusy(false);
            }
          }}
          className={`h-9 rounded-md px-4 text-[13px] font-semibold text-white disabled:opacity-60 ${danger ? "bg-red-700 hover:bg-red-800" : "bg-navy-950 hover:bg-navy-800"}`}
        >
          {busy ? "Working…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/* ---------- Data hook ---------- */
export function useAdminData<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    api<T>(url)
      .then((d) => !cancelled && (setData(d), setError("")))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Failed to load"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [url, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}

/* ---------- Layout bits ---------- */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-navy-950 md:text-[28px]">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-neutral-600">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.08)] ${className}`}>{children}</section>;
}

const TONE_STYLES = {
  default: { chip: "bg-navy-950/[0.06] text-navy-950", value: "text-navy-950" },
  gold: { chip: "bg-gold-500/15 text-[#9a7414]", value: "text-navy-950" },
  good: { chip: "bg-emerald-50 text-emerald-700", value: "text-navy-950" },
  warn: { chip: "bg-amber-50 text-amber-700", value: "text-amber-700" },
  bad: { chip: "bg-red-50 text-red-700", value: "text-red-700" },
} as const;

export function StatCard({ label, value, hint, tone, icon }: { label: string; value: string; hint?: string; tone?: "warn" | "bad" | "gold" | "good"; icon?: string }) {
  const t = TONE_STYLES[tone ?? "default"];
  return (
    <Card className="p-5 transition-shadow hover:shadow-[0_1px_2px_rgba(16,24,40,0.05),0_12px_28px_-12px_rgba(16,24,40,0.14)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-medium text-neutral-600">{label}</p>
        {icon ? (
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${t.chip}`}>
            <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d={icon} /></svg>
          </span>
        ) : null}
      </div>
      <p className={`font-display mt-3 text-[28px] leading-none font-semibold tracking-tight tabular-nums ${t.value}`}>{value}</p>
      {hint ? <p className="mt-2 text-xs text-neutral-600">{hint}</p> : null}
    </Card>
  );
}

export function PrimaryButton({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-navy-950 px-4 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-navy-800 hover:shadow-md active:scale-[0.98] disabled:opacity-60 ${p.className || ""}`}>{children}</button>;
}
export function GhostButton({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-white px-3.5 text-[13px] font-semibold text-navy-950 transition-all hover:bg-neutral-50 active:scale-[0.98] disabled:opacity-60 ${p.className || ""}`}>{children}</button>;
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4" aria-busy aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-11" />)}
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="px-6 py-16 text-center">
      <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-600"><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M20 13V7a2 2 0 00-2-2H6a2 2 0 00-2 2v6m16 0v4a2 2 0 01-2 2H6a2 2 0 01-2-2v-4m16 0h-4l-2 3h-4l-2-3H4" /></svg></span>
      <p className="font-display text-base font-semibold text-navy-950">{title}</p>
      {text ? <p className="mx-auto mt-1 max-w-sm text-sm text-neutral-600">{text}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Pagination({ page, pages, total, pageSize, onPage }: { page: number; pages: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle px-4 py-3 text-[13px] text-neutral-600">
      <span>{from}–{to} of {total}</span>
      <div className="flex gap-1.5">
        <GhostButton onClick={() => onPage(page - 1)} disabled={page <= 1} className="!h-8">Previous</GhostButton>
        <span className="flex items-center px-2 tabular-nums">{page} / {pages}</span>
        <GhostButton onClick={() => onPage(page + 1)} disabled={page >= pages} className="!h-8">Next</GhostButton>
      </div>
    </div>
  );
}

export function SortHeader({ label, field, sort, dir, onSort, className = "" }: { label: string; field: string; sort: string; dir: string; onSort: (f: string) => void; className?: string }) {
  const active = sort === field;
  return (
    <th scope="col" aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"} className={`px-5 py-3 text-left text-[11px] font-semibold tracking-[0.08em] text-neutral-600 uppercase ${className}`}>
      <button onClick={() => onSort(field)} className="inline-flex items-center gap-1 uppercase hover:text-navy-950">
        {label}
        <span aria-hidden className={active ? "text-navy-950" : "text-neutral-200"}>{active && dir === "asc" ? "▲" : "▼"}</span>
      </button>
    </th>
  );
}
export const Th = ({ children, className = "" }: { children?: ReactNode; className?: string }) => (
  <th scope="col" className={`px-5 py-3 text-left text-[11px] font-semibold tracking-[0.08em] text-neutral-600 uppercase ${className}`}>{children}</th>
);
export const Td = ({ children, className = "" }: { children?: ReactNode; className?: string }) => <td className={`px-5 py-3.5 text-sm ${className}`}>{children}</td>;

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
