"use client";

import { useState, type FormEvent } from "react";
import { Card, EmptyState, GhostButton, Modal, PageHeader, Pagination, PrimaryButton, TableSkeleton, Td, Th, useAdminData, useDebounced, useToast } from "@/components/admin/ui";
import { Field, FormError } from "@/components/auth";
import { dateTime } from "@/components/OrderParts";
import { api } from "@/lib/api";

type P = { id: string; name: string; categoryName: string; stock: number; reserved: number; available_qty: number; lowStockThreshold: number; status: string };
type List = { rows: P[]; total: number; page: number; pages: number; pageSize: number };
type Moves = { movements: { id: string; productName: string; delta: number; reason: string; by?: string; orderRef?: string; createdAt: number }[] };

export default function InventoryPage() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [stock, setStock] = useState("");
  const [page, setPage] = useState(1);
  const [adjust, setAdjust] = useState<P | null>(null);
  const { data, loading, error, reload } = useAdminData<List>(`/api/admin/products?${new URLSearchParams({ q: dq, stock, page: String(page), pageSize: "25" })}`);
  const moves = useAdminData<Moves>("/api/admin/inventory");

  return (
    <>
      <PageHeader title="Inventory" subtitle="Available = on hand − reserved by open checkouts. Stock is deducted only when Stripe confirms payment." />
      <div className="grid gap-4 xl:grid-cols-[1fr_340px] xl:items-start">
        <Card className="overflow-hidden">
          <div className="grid gap-2 border-b border-border-subtle p-3 sm:grid-cols-[1fr_170px]">
            <input type="search" placeholder="Search products…" aria-label="Search products" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
            <select aria-label="Stock level" value={stock} onChange={(e) => { setStock(e.target.value); setPage(1); }}><option value="">All stock levels</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="in">Healthy</option></select>
          </div>
          {error ? <p role="alert" className="p-4 text-sm text-red-800">{error}</p> : loading && !data ? <TableSkeleton /> : data && data.rows.length === 0 ? <EmptyState title="No products found" /> : data ? (
            <>
              <div className="overflow-x-auto"><table className="w-full min-w-[640px]">
                <thead className="bg-neutral-50"><tr><Th>Product</Th><Th>On hand</Th><Th>Reserved</Th><Th>Available</Th><Th>Level</Th><Th className="text-right">Action</Th></tr></thead>
                <tbody className="divide-y divide-border-subtle">{data.rows.map((p) => (
                  <tr key={p.id} className="hover:bg-neutral-50">
                    <Td><p className="font-medium text-navy-950">{p.name}</p><p className="text-xs text-neutral-600">{p.categoryName}</p></Td>
                    <Td className="tabular-nums">{p.stock}</Td><Td className="tabular-nums text-neutral-600">{p.reserved}</Td><Td className="font-semibold tabular-nums">{p.available_qty}</Td>
                    <Td>{p.available_qty === 0 ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">Out of stock</span> : p.available_qty <= p.lowStockThreshold ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Low</span> : <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Healthy</span>}</Td>
                    <Td className="text-right"><button onClick={() => setAdjust(p)} className="text-[13px] font-semibold text-navy-950 hover:underline">Adjust</button></Td>
                  </tr>))}</tbody></table></div>
              <Pagination page={data.page} pages={data.pages} total={data.total} pageSize={data.pageSize} onPage={setPage} />
            </>
          ) : null}
        </Card>
        <Card className="p-4">
          <h2 className="font-display mb-3 text-sm font-semibold text-navy-950">Recent stock movements</h2>
          {moves.loading && !moves.data ? <div className="skeleton h-40" /> : moves.data?.movements.length ? (
            <ul className="divide-y divide-border-subtle text-sm">{moves.data.movements.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 py-2.5"><div className="min-w-0"><p className="truncate font-medium text-navy-950">{m.productName}</p><p className="text-xs text-neutral-600">{m.reason}{m.orderRef ? ` · ${m.orderRef}` : ""} · {dateTime(m.createdAt)}</p></div><span className={`font-semibold tabular-nums ${m.delta < 0 ? "text-red-700" : "text-emerald-700"}`}>{m.delta > 0 ? "+" : ""}{m.delta}</span></li>))}</ul>
          ) : <p className="text-sm text-neutral-600">No movements yet.</p>}
        </Card>
      </div>
      {adjust ? <AdjustDialog p={adjust} onClose={() => setAdjust(null)} onDone={() => { setAdjust(null); toast("Stock updated"); reload(); moves.reload(); }} /> : null}
    </>
  );
}

function AdjustDialog({ p, onClose, onDone }: { p: P; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"delta" | "set">("delta");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(value);
    if (value === "" || !Number.isInteger(n)) return setError("Enter a whole number.");
    setBusy(true);
    try {
      await api("/api/admin/inventory", { method: "POST", json: { productId: p.id, [mode]: n, reason } });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update stock");
      setBusy(false);
    }
  };
  return (
    <Modal title={`Adjust stock · ${p.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-neutral-600">On hand: <strong>{p.stock}</strong> · Reserved: <strong>{p.reserved}</strong></p>
        <FormError message={error} />
        <div className="inline-flex rounded-md border border-border-subtle p-0.5 text-[13px] font-semibold" role="group">
          {(["delta", "set"] as const).map((m) => <button key={m} type="button" onClick={() => setMode(m)} className={`rounded px-3 py-1.5 ${mode === m ? "bg-navy-950 text-white" : "text-navy-950"}`}>{m === "delta" ? "Add / remove" : "Set count"}</button>)}
        </div>
        <Field label={mode === "delta" ? "Change (use − to remove)" : "New stock on hand"}><input type="number" step={1} value={value} onChange={(e) => setValue(e.target.value)} autoFocus /></Field>
        <Field label="Reason (optional)"><input type="text" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} /></Field>
        <div className="flex justify-end gap-2"><GhostButton type="button" onClick={onClose}>Cancel</GhostButton><PrimaryButton type="submit" disabled={busy}>{busy ? "Saving…" : "Update stock"}</PrimaryButton></div>
      </form>
    </Modal>
  );
}
