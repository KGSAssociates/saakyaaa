import "server-only";
import { adminDb } from "@/lib/server/firebase-admin";
import { imageStore } from "@/lib/server/cloudinary";
import { PUBLIC_ID_RE } from "@/lib/images";

/** True when no product references this Cloudinary image yet (images are never shared between products). */
export async function imageIsFree(publicId: string): Promise<boolean> {
  const q = await adminDb().collection("products").where("imagePublicId", "==", publicId).limit(1).get();
  return q.empty;
}

/** Deletes an image from Cloudinary if (and only if) it is one of ours and nothing references it. Never throws. */
export async function discardImage(publicId: string): Promise<void> {
  if (!publicId || !PUBLIC_ID_RE.test(publicId)) return;
  try {
    if (await imageIsFree(publicId)) await imageStore.destroy(publicId);
  } catch (e) {
    console.error("Image cleanup failed:", publicId, e instanceof Error ? e.message : "unknown");
  }
}
