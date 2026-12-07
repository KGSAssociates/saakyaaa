"use client";

import { useState, type FormEvent } from "react";
import { Card, ConfirmDialog, EmptyState, GhostButton, Modal, PageHeader, PrimaryButton, TableSkeleton, Td, Th, useAdminData, useToast } from "@/components/admin/ui";
import { Field, FormError } from "@/components/auth";
import { api } from "@/lib/api";

type Cat = { id: string; name: string; shortName: string; heading: string; description: string; image: string; productCount: number };

export default function CategoriesPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAdminData<{ categories: Cat[] }>("/api/admin/categories");
  const [edit, setEdit] = useState<Cat | "new" | null>(null);
  const [del, setDel] = useState<Cat | null>(null);

  return (
    <>
      <PageHeader title="Categories" subtitle="Categories group products on the storefront." actions={<PrimaryButton onClick={() => setEdit("new")}>+ New category</PrimaryButton>} />
      <Card className="overflow-hidden">
        {error ? <p role="alert" className="p-4 text-sm text-red-800">{error}</p> : loading && !data ? <TableSkeleton rows={4} /> : data && data.categories.length === 0 ? <EmptyState title="No categories yet" /> : data ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead className="bg-neutral-50"><tr><Th>Name</Th><Th>Description</Th><Th>Products</Th><Th className="text-right">Actions</Th></tr></thead>
              <tbody className="divide-y divide-border-subtle">
                {data.categories.map((c) => (
                  <tr key={c.id} className="hover:bg-neutral-50">
                    <Td className="font-medium text-navy-950">{c.name}</Td>
                    <Td className="max-w-xs truncate text-neutral-600">{c.description}</Td>
                    <Td className="tabular-nums">{c.productCount}</Td>
                    <Td className="text-right whitespace-nowrap">
                      <button onClick={() => setEdit(c)} className="mr-3 text-[13px] font-semibold text-navy-950 hover:underline">Edit</button>
                      <button onClick={() => setDel(c)} className="text-[13px] font-semibold text-red-700 hover:underline">Delete</button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
      {edit ? <CategoryForm cat={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} /> : null}
      {del ? <ConfirmDialog danger title="Delete category" message={`Delete “${del.name}”? This is only possible when it has no products.`} confirmLabel="Delete" onClose={() => setDel(null)} onConfirm={async () => { try { await api(`/api/admin/categories/${del.id}`, { method: "DELETE" }); toast("Category deleted"); reload(); } catch (e) { toast(e instanceof Error ? e.message : "Delete failed", "error"); } }} /> : null}
    </>
  );
}

function CategoryForm({ cat, onClose, onSaved }: { cat: Cat | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: cat?.name || "", shortName: cat?.shortName || "", heading: cat?.heading || "", description: cat?.description || "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return setError("Category name is required.");
    setBusy(true);
    try {
      await api(cat ? `/api/admin/categories/${cat.id}` : "/api/admin/categories", { method: cat ? "PATCH" : "POST", json: { ...f, image: cat?.image || "" } });
      toast(cat ? "Category updated" : "Category created");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save");
      setBusy(false);
    }
  };
  return (
    <Modal title={cat ? "Edit category" : "New category"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={error} />
        <Field label="Name"><input type="text" value={f.name} onChange={set("name")} maxLength={80} /></Field>
        <Field label="Short name (navigation)"><input type="text" value={f.shortName} onChange={set("shortName")} maxLength={40} /></Field>
        <Field label="Heading"><input type="text" value={f.heading} onChange={set("heading")} maxLength={200} /></Field>
        <Field label="Description"><textarea rows={3} value={f.description} onChange={set("description")} maxLength={500} /></Field>
        <div className="flex justify-end gap-2"><GhostButton type="button" onClick={onClose}>Cancel</GhostButton><PrimaryButton type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</PrimaryButton></div>
      </form>
    </Modal>
  );
}
