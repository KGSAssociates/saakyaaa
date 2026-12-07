import "server-only";
import { dollarsToCents } from "@/lib/money";
import { str } from "@/lib/server/rate-limit";
import { PUBLIC_ID_RE, isCloudinaryUrl } from "@/lib/images";

export type ProductInput = {
  name: string; description: string; image: string; imagePublicId: string; subtype: string; categoryId: string;
  priceCents: number | null; available: boolean; status: "active" | "draft" | "archived"; lowStockThreshold: number;
};

const IMG_OK = /^(\/[^\s]*|https:\/\/[^\s]+)$/;

/** Validates admin product input. `price` is a USD amount (string/number) or empty (inquiry-only). */
export function parseProduct(body: Record<string, unknown>): { ok: true; data: ProductInput } | { ok: false; error: string } {
  const name = str(body.name, 120);
  if (!name) return { ok: false, error: "Product name is required" };
  const categoryId = str(body.categoryId, 128);
  if (!categoryId) return { ok: false, error: "Choose a category" };
  let priceCents: number | null = null;
  if (body.price !== "" && body.price !== null && body.price !== undefined) {
    priceCents = dollarsToCents(body.price as string | number);
    if (priceCents === null || priceCents <= 0) return { ok: false, error: "Enter a valid USD price greater than 0" };
  }
  const image = str(body.image, 600);
  if (image && !IMG_OK.test(image)) return { ok: false, error: "Image must be an uploaded image or an https URL" };
  // A Cloudinary public id is only kept when it is ours (saakya/products/…) and is the id inside the image URL.
  const rawId = str(body.imagePublicId, 200);
  const imagePublicId = rawId && PUBLIC_ID_RE.test(rawId) && isCloudinaryUrl(image) && image.includes(`/${rawId}`) ? rawId : "";
  if (rawId && !imagePublicId) return { ok: false, error: "Invalid product image" };
  const status = body.status === "draft" || body.status === "archived" ? body.status : "active";
  const threshold = Number(body.lowStockThreshold ?? 10);
  return {
    ok: true,
    data: {
      name,
      description: str(body.description, 2000),
      image,
      imagePublicId,
      subtype: str(body.subtype, 80),
      categoryId,
      priceCents,
      available: body.available !== false,
      status,
      lowStockThreshold: Number.isInteger(threshold) && threshold >= 0 && threshold <= 100000 ? threshold : 10,
    },
  };
}
