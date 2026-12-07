"use client";

import { useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { Card, ConfirmDialog, EmptyState, GhostButton, Modal, PageHeader, Pagination, PrimaryButton, SortHeader, TableSkeleton, Td, Th, useAdminData, useDebounced, useToast } from "@/components/admin/ui";
import { Field, FormError } from "@/components/auth";
import { StatusBadge } from "@/components/OrderParts";
import { api } from "@/lib/api";
import { centsToDollars, formatUsd } from "@/lib/money";
import { optimizedImage } from "@/lib/images";

type Product = {
  id: string; name: string; description: string; image: string; imagePublicId?: string; subtype: string; categoryId: string; categoryName: string;
  priceCents: number | null; stock: number; reserved: number; available_qty: number; available: boolean; status: string; lowStockThreshold: number;
};
type List = { rows: Product[]; total: number; page: number; pages: number; pageSize: number };
type Cats = { categories: { id: string; name: string }[] };

function stockTone(p: Product) {
  if (p.available_qty === 0) return <span className="font-semibold text-red-700">Out of stock</span>;
  if (p.available_qty <= p.lowStockThreshold) return <span className="font-semibold text-amber-700">{p.available_qty} · Low</span>;
  return <span className="tabular-nums">{p.available_qty}</span>;
}

export default function AdminProductsPage() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [stock, setStock] = useState("");
  const [sort, setSort] = useState("name");
  const [dir, setDir] = useState("asc");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Product | "new" | null>(null);
  const [del, setDel] = useState<Product | null>(null);

  const qs = new URLSearchParams({ q: dq, category, status, stock, sort, dir, page: String(page) });
  const { data, loading, error, reload } = useAdminData<List>(`/api/admin/products?${qs}`);
  const cats = useAdminData<Cats>("/api/admin/categories");
  const onSort = (f: string) => { setDir(sort === f && dir === "asc" ? "desc" : "asc"); setSort(f); setPage(1); };
  const filter = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); setPage(1); };

  const quick = async (p: Product, patch: object, msg: string) => {
    try {
      await api(`/api/admin/products/${p.id}`, { method: "PATCH", json: { quick: true, ...patch } });
      toast(msg);
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Update failed", "error");
    }
  };

  return (
    <>
      <PageHeader title="Products" subtitle="Prices are in USD. Archived products are hidden from the store but kept in order history." actions={<PrimaryButton onClick={() => setEdit("new")}>+ New product</PrimaryButton>} />
      <Card className="overflow-hidden">
        <div className="grid gap-2 border-b border-border-subtle p-3 sm:grid-cols-2 lg:grid-cols-[1fr_180px_150px_150px]">
          <input type="search" placeholder="Search products…" aria-label="Search products" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <select aria-label="Category" value={category} onChange={filter(setCategory)}><option value="">All categories</option>{cats.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select aria-label="Status" value={status} onChange={filter(setStatus)}><option value="">All statuses</option><option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived</option></select>
          <select aria-label="Stock" value={stock} onChange={filter(setStock)}><option value="">Any stock</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select>
        </div>
        {error ? <p role="alert" className="p-4 text-sm text-red-800">{error}</p> : loading && !data ? <TableSkeleton /> : data && data.rows.length === 0 ? (
          <EmptyState title="No products found" text="Try adjusting your filters, or add a new product." />
        ) : data ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px]">
                <thead className="bg-neutral-50"><tr>
                  <SortHeader label="Product" field="name" sort={sort} dir={dir} onSort={onSort} />
                  <SortHeader label="Category" field="categoryName" sort={sort} dir={dir} onSort={onSort} />
                  <SortHeader label="Price" field="priceCents" sort={sort} dir={dir} onSort={onSort} />
                  <SortHeader label="Available" field="stock" sort={sort} dir={dir} onSort={onSort} />
                  <Th>Status</Th><Th>Online</Th><Th className="text-right">Actions</Th>
                </tr></thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.rows.map((p) => (
                    <tr key={p.id} className="hover:bg-neutral-50">
                      <Td>
                        <div className="flex items-center gap-3">
                          <div className="relative h-10 w-10 shrink-0 rounded-md bg-neutral-50">{p.image ? <Image src={optimizedImage(p.image, 80)} alt="" fill sizes="40px" className="object-contain p-1" /> : null}</div>
                          <span className="font-medium text-navy-950">{p.name}</span>
                        </div>
                      </Td>
                      <Td className="text-neutral-600">{p.categoryName}</Td>
                      <Td className="tabular-nums">{p.priceCents ? formatUsd(p.priceCents) : <span className="text-neutral-600">Not priced</span>}</Td>
                      <Td>{stockTone(p)}{p.reserved ? <span className="ml-1 text-xs text-neutral-600">({p.reserved} held)</span> : null}</Td>
                      <Td><StatusBadge value={p.status === "active" ? "confirmed" : p.status === "draft" ? "pending" : "cancelled"} /></Td>
                      <Td>
                        <button role="switch" aria-checked={p.available} aria-label={`Online availability for ${p.name}`} onClick={() => quick(p, { available: !p.available }, p.available ? "Disabled for online sale" : "Enabled for online sale")} className={`relative h-5 w-9 rounded-full transition-colors ${p.available ? "bg-emerald-600" : "bg-neutral-200"}`}>
                          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${p.available ? "left-[18px]" : "left-0.5"}`} />
                        </button>
                      </Td>
                      <Td className="text-right whitespace-nowrap">
                        <button onClick={() => setEdit(p)} className="mr-3 text-[13px] font-semibold text-navy-950 hover:underline">Edit</button>
                        {p.status === "archived" ? <button onClick={() => quick(p, { status: "active" }, "Product restored")} className="mr-3 text-[13px] font-semibold text-navy-950 hover:underline">Restore</button> : <button onClick={() => quick(p, { status: "archived" }, "Product archived")} className="mr-3 text-[13px] font-semibold text-neutral-600 hover:underline">Archive</button>}
                        <button onClick={() => setDel(p)} className="text-[13px] font-semibold text-red-700 hover:underline">Delete</button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} pageSize={data.pageSize} onPage={setPage} />
          </>
        ) : null}
      </Card>

      {edit ? <ProductForm product={edit === "new" ? null : edit} categories={cats.data?.categories || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} /> : null}
      {del ? <ConfirmDialog danger title="Delete product" message={`Permanently delete “${del.name}”? Existing orders keep their own copy of this item. Archiving is safer if you may sell it again.`} confirmLabel="Delete" onClose={() => setDel(null)} onConfirm={async () => { try { await api(`/api/admin/products/${del.id}`, { method: "DELETE" }); toast("Product deleted"); reload(); } catch (e) { toast(e instanceof Error ? e.message : "Delete failed", "error"); } }} /> : null}
    </>
  );
}

function ProductForm({ product, categories, onClose, onSaved }: { product: Product | null; categories: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    name: product?.name || "", description: product?.description || "", subtype: product?.subtype || "", categoryId: product?.categoryId || "",
    price: product?.priceCents ? centsToDollars(product.priceCents) : "", stock: String(product?.stock ?? 0), lowStockThreshold: String(product?.lowStockThreshold ?? 10),
    image: product?.image || "", imagePublicId: product?.imagePublicId || "", status: product?.status || "active", available: product?.available ?? true,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  // Image uploaded in this session but not yet saved on the product: discarded from Cloudinary if replaced or the form is cancelled.
  const unsaved = useRef("");
  const discardUnsaved = () => {
    const id = unsaved.current;
    unsaved.current = "";
    if (id) api("/api/admin/upload", { method: "DELETE", json: { publicId: id } }).catch(() => {});
  };
  const cancel = () => {
    discardUnsaved();
    onClose();
  };

  const upload = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const { url, publicId } = await api<{ url: string; publicId: string }>("/api/admin/upload", { method: "POST", body });
      discardUnsaved();
      unsaved.current = publicId;
      setF((s) => ({ ...s, image: url, imagePublicId: publicId }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    }
    setUploading(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const stock = Number(f.stock);
    if (!f.name.trim()) return setError("Product name is required.");
    if (!f.categoryId) return setError("Choose a category.");
    if (!Number.isInteger(stock) || stock < 0) return setError("Stock must be a whole number of 0 or more.");
    setBusy(true);
    try {
      const payload = { name: f.name, description: f.description, subtype: f.subtype, categoryId: f.categoryId, price: f.price, image: f.image, imagePublicId: f.imagePublicId, status: f.status, available: f.available, lowStockThreshold: f.lowStockThreshold };
      if (product) {
        await api(`/api/admin/products/${product.id}`, { method: "PATCH", json: payload });
        if (stock !== product.stock) await api("/api/admin/inventory", { method: "POST", json: { productId: product.id, set: stock, reason: "edited in product form" } });
      } else {
        await api("/api/admin/products", { method: "POST", json: { ...payload, stock } });
      }
      unsaved.current = ""; // now referenced by the product
      toast(product ? "Product updated" : "Product created");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save product");
      setBusy(false);
    }
  };

  return (
    <Modal title={product ? "Edit product" : "New product"} onClose={cancel} wide>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError message={error} /></div>
        <div className="sm:col-span-2"><Field label="Name"><input type="text" value={f.name} onChange={set("name")} maxLength={120} /></Field></div>
        <Field label="Category">
          <select value={f.categoryId} onChange={set("categoryId")}><option value="">Select…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </Field>
        <Field label="Label (optional)" hint="e.g. Dehydrated Fruit"><input type="text" value={f.subtype} onChange={set("subtype")} maxLength={80} /></Field>
        <div className="sm:col-span-2"><Field label="Description"><textarea rows={3} value={f.description} onChange={set("description")} maxLength={2000} /></Field></div>
        <Field label="Price (USD)" hint="Leave empty to keep it inquiry-only."><input type="text" inputMode="decimal" value={f.price} onChange={set("price")} placeholder="0.00" /></Field>
        <Field label="Stock on hand"><input type="number" min={0} step={1} value={f.stock} onChange={set("stock")} /></Field>
        <Field label="Low-stock alert at"><input type="number" min={0} step={1} value={f.lowStockThreshold} onChange={set("lowStockThreshold")} /></Field>
        <Field label="Status">
          <select value={f.status} onChange={set("status")}><option value="active">Active (visible)</option><option value="draft">Draft (hidden)</option><option value="archived">Archived (hidden)</option></select>
        </Field>
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-[13px] font-medium text-navy-950">Image</span>
          <div className="flex items-center gap-3">
            <div className="relative h-16 w-16 shrink-0 rounded-lg border border-border-subtle bg-neutral-50">{f.image ? <Image src={optimizedImage(f.image, 160)} alt="" fill sizes="64px" className="object-contain p-1" /> : null}</div>
            <div className="min-w-0 flex-1">
              <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="Upload image" disabled={uploading} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} className="!p-2 text-xs" />
              <p className="mt-1 text-xs text-neutral-600">{uploading ? "Uploading…" : "JPG, PNG, WebP or AVIF up to 5 MB. Optimised automatically."}</p>
            </div>
            {f.image ? <button type="button" onClick={() => { discardUnsaved(); setF((s) => ({ ...s, image: "", imagePublicId: "" })); }} className="text-[13px] font-medium text-neutral-600 hover:text-red-700">Remove</button> : null}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.available} onChange={(e) => setF((s) => ({ ...s, available: e.target.checked }))} className="h-4 w-4" />Available for online purchase</label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <GhostButton type="button" onClick={cancel} disabled={busy}>Cancel</GhostButton>
          <PrimaryButton type="submit" disabled={busy || uploading}>{busy ? "Saving…" : "Save product"}</PrimaryButton>
        </div>
      </form>
    </Modal>
  );
}
