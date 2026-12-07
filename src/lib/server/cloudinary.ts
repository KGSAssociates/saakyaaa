import "server-only";
import { IMAGE_FOLDER, PUBLIC_ID_RE } from "@/lib/images";

export type ImageStore = {
  upload(buf: Buffer): Promise<{ url: string; publicId: string }>;
  destroy(publicId: string): Promise<void>;
};

let override: ImageStore | null = null;
/** Test seam: the automated suite injects an in-memory store so no network call to Cloudinary is made. */
export function __setImageStoreForTests(s: ImageStore | null) {
  if (process.env.NODE_ENV === "production") throw new Error("not available in production");
  override = s;
}

/**
 * The Cloudinary SDK throws while being imported if CLOUDINARY_URL is malformed, which would break the whole build.
 * Repair the common mistake (value pasted with a "CLOUDINARY_URL=" prefix) or drop an unusable value, so the
 * discrete CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET variables (preferred) keep working.
 */
function sanitizeCloudinaryUrl() {
  const raw = process.env.CLOUDINARY_URL;
  if (!raw) return;
  const fixed = raw.trim().replace(/^["']|["']$/g, "").replace(/^CLOUDINARY_URL=/, "");
  if (/^cloudinary:\/\/[^:]+:[^@]+@[^/]+$/.test(fixed) && !fixed.includes("*")) process.env.CLOUDINARY_URL = fixed;
  else delete process.env.CLOUDINARY_URL;
}

// Loaded lazily (never at import / build time) after the environment has been sanitised.
async function sdk() {
  sanitizeCloudinaryUrl();
  const { v2 } = await import("cloudinary");
  return v2;
}

export function cloudinaryConfigured(): boolean {
  sanitizeCloudinaryUrl();
  return Boolean(override || process.env.CLOUDINARY_URL || (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET));
}

async function configure() {
  const cloudinary = await sdk();
  if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  } else if (process.env.CLOUDINARY_URL) {
    cloudinary.config({ secure: true }); // the SDK reads CLOUDINARY_URL itself
  } else {
    throw new Error("Cloudinary is not configured (CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET)");
  }
  return cloudinary;
}

export const imageStore: ImageStore = {
  async upload(buf) {
    if (override) return override.upload(buf);
    const cloudinary = await configure();
    return new Promise((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          { folder: IMAGE_FOLDER, resource_type: "image", use_filename: false, unique_filename: true, overwrite: false, allowed_formats: ["jpg", "png", "webp", "avif"] },
          (err, res) => (err || !res ? reject(err ?? new Error("Upload failed")) : resolve({ url: res.secure_url, publicId: res.public_id })),
        )
        .end(buf);
    });
  },
  async destroy(publicId) {
    if (!PUBLIC_ID_RE.test(publicId)) throw new Error("Refusing to delete an image outside the product folder");
    if (override) return override.destroy(publicId);
    const cloudinary = await configure();
    await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
  },
};
