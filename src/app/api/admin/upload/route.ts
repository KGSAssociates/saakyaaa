import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/server/firebase-admin";
import { requireAdmin } from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/rate-limit";
import { cloudinaryConfigured, imageStore } from "@/lib/server/cloudinary";
import { PUBLIC_ID_RE } from "@/lib/images";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;

// Identify the real image type from magic bytes (never trust the client's content-type).
function sniff(b: Buffer): boolean {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true; // jpeg
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true; // png
  if (b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return true;
  if (b.length > 12 && b.subarray(4, 8).toString() === "ftyp" && /avif|avis/.test(b.subarray(8, 12).toString())) return true;
  return false;
}

// Super admin only. Uploads to Cloudinary (folder saakya/products); the browser never sees API credentials.
export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const limited = rateLimit(request, "upload", 30, 60_000, auth.user.uid);
  if (limited) return limited;
  if (!cloudinaryConfigured()) return NextResponse.json({ error: "Image storage is not configured on the server." }, { status: 503 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image must be 5 MB or smaller" }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  if (!sniff(buf)) return NextResponse.json({ error: "Only JPG, PNG, WebP or AVIF images are allowed" }, { status: 415 });
  try {
    return NextResponse.json(await imageStore.upload(buf));
  } catch (e) {
    console.error("Image upload error:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 502 });
  }
}

// Discards an image that was uploaded but never saved on a product (e.g. the form was cancelled or the image replaced).
// Images that any product references can never be deleted here.
export async function DELETE(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const body = await request.json().catch(() => ({}));
  const publicId = typeof body.publicId === "string" ? body.publicId : "";
  if (!PUBLIC_ID_RE.test(publicId)) return NextResponse.json({ error: "Invalid image" }, { status: 400 });
  const used = await adminDb().collection("products").where("imagePublicId", "==", publicId).limit(1).get();
  if (!used.empty) return NextResponse.json({ error: "This image is in use by a product" }, { status: 409 });
  try {
    await imageStore.destroy(publicId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Image delete error:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Unable to delete the image" }, { status: 502 });
  }
}
