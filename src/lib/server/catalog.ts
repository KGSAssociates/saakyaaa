import "server-only";
import { adminDb, isAdminConfigured } from "@/lib/server/firebase-admin";
import { productCategories } from "@/lib/products";
import { availableStock } from "@/lib/orders";
import { optimizedImage } from "@/lib/images";
import type { StoreCategory, StoreProduct } from "@/lib/store";

export const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

/** Storefront catalog. Reads Firestore; before the database is configured it falls back to the static catalog (not purchasable). */
export async function getStoreCatalog(): Promise<StoreCategory[]> {
  if (!isAdminConfigured()) return staticCatalog();
  try {
    const db = adminDb();
    const [catSnap, prodSnap] = await Promise.all([
      db.collection("categories").orderBy("sortOrder").get(),
      db.collection("products").where("status", "==", "active").get(),
    ]);
    if (catSnap.empty) return staticCatalog();
    const byCat = new Map<string, StoreProduct[]>();
    for (const d of prodSnap.docs) {
      const p = d.data();
      const availableQty = availableStock({ stock: p.stock ?? 0, reserved: p.reserved ?? 0 });
      const priceCents = typeof p.priceCents === "number" && p.priceCents > 0 ? p.priceCents : null;
      const item: StoreProduct = {
        id: d.id,
        slug: p.slug || d.id,
        name: p.name,
        description: p.description || "",
        image: optimizedImage(p.image || ""),
        subtype: p.subtype || undefined,
        categoryId: p.categoryId,
        categoryName: p.categoryName || "",
        priceCents,
        availableQty,
        purchasable: p.available !== false && priceCents !== null && availableQty > 0,
      };
      byCat.set(p.categoryId, [...(byCat.get(p.categoryId) || []), item]);
    }
    return catSnap.docs
      .map((d, i): StoreCategory => {
        const c = d.data();
        return {
          id: d.id,
          number: String(i + 1).padStart(2, "0"),
          name: c.name,
          shortName: c.shortName || c.name,
          heading: c.heading || "",
          description: c.description || "",
          image: c.image || "",
          products: (byCat.get(d.id) || []).sort((a, b) => a.name.localeCompare(b.name)),
        };
      })
      .filter((c) => c.products.length > 0);
  } catch (e) {
    console.error("Catalog load failed, using static catalog:", e instanceof Error ? e.message : "unknown");
    return staticCatalog();
  }
}

function staticCatalog(): StoreCategory[] {
  return productCategories.map((c) => ({
    id: c.id,
    number: c.number,
    name: c.name,
    shortName: c.shortName,
    heading: c.heading,
    description: c.description,
    image: c.image,
    products: c.products.map((p) => ({
      id: slugify(p.name),
      slug: slugify(p.name),
      name: p.name,
      description: p.description,
      image: p.image,
      subtype: p.subtype,
      categoryId: c.id,
      categoryName: c.name,
      priceCents: null,
      availableQty: 0,
      purchasable: false,
    })),
  }));
}
