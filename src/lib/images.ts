// Pure image helpers shared by server and client (no SDK imports).
export const IMAGE_FOLDER = "saakya/products";
/** Public ids we ever create: saakya/products/<id>. Anything else is never touched by the delete path. */
export const PUBLIC_ID_RE = /^saakya\/products\/[A-Za-z0-9_-]{6,80}$/;

export const isCloudinaryUrl = (url: string) => /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(url);

/**
 * Adds Cloudinary's automatic format + quality (f_auto,q_auto) and an optional width cap to a delivery URL.
 * Non-Cloudinary images (the existing /public product photos) are returned unchanged.
 */
export function optimizedImage(url: string, width?: number): string {
  if (!url || !isCloudinaryUrl(url)) return url;
  const t = `f_auto,q_auto${width ? `,c_limit,w_${width}` : ""}`;
  return url.replace("/image/upload/", `/image/upload/${t}/`).replace(`${t}/${t}/`, `${t}/`);
}
