import test, { before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import * as upload from "@/app/api/admin/upload/route";
import * as adminProducts from "@/app/api/admin/products/route";
import * as adminProduct from "@/app/api/admin/products/[id]/route";
import { __setImageStoreForTests } from "@/lib/server/cloudinary";
import { clearAll, db, installStripeStub, makeUser, req } from "./helpers.ts";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
let stored: Set<string>;
let admin: { uid: string; token: string };
let n = 0;

before(() => {
  installStripeStub();
  __setImageStoreForTests({
    upload: async () => {
      const publicId = `saakya/products/img${String(++n).padStart(6, "0")}`;
      stored.add(publicId);
      return { url: `https://res.cloudinary.com/demo/image/upload/v1/${publicId}.png`, publicId };
    },
    destroy: async (id) => void stored.delete(id),
  });
});
beforeEach(async () => {
  await clearAll();
  stored = new Set();
  admin = await makeUser({ email: "md@kgs-associates.com", role: "superadmin" });
  await db().collection("categories").doc("cat").set({ name: "Cat", sortOrder: 1 });
});

const send = (token: string | undefined, file: Buffer | string, name = "a.png", type = "image/png", size?: number) => {
  const fd = new FormData();
  fd.set("file", new File([typeof file === "string" ? Buffer.from(file) : new Uint8Array(file)], name, { type }));
  void size;
  return upload.POST(new NextRequest("http://localhost:3000/api/admin/upload", { method: "POST", body: fd, headers: token ? { authorization: `Bearer ${token}` } : {} }));
};
const saveProduct = (json: Record<string, unknown>) => adminProducts.POST(req("/api/admin/products", { token: admin.token, json: { name: "Tea", categoryId: "cat", price: "5", stock: 3, ...json } }));
const patch = (id: string, json: Record<string, unknown>) => adminProduct.PATCH(req(`/api/admin/products/${id}`, { token: admin.token, method: "PATCH", json: { name: "Tea", categoryId: "cat", price: "5", status: "active", available: true, ...json } }), { params: Promise.resolve({ id }) });

test("image upload is restricted to super admins", async () => {
  const cust = await makeUser({ email: "c@example.com" });
  assert.equal((await send(undefined, PNG)).status, 401);
  assert.equal((await send(cust.token, PNG)).status, 403);
  const del = (token?: string) => upload.DELETE(req("/api/admin/upload", { token, method: "DELETE", json: { publicId: "saakya/products/abcdef1" } }));
  assert.equal((await del()).status, 401);
  assert.equal((await del(cust.token)).status, 403);
  assert.equal(stored.size, 0);
});

test("only real JPG/PNG/WebP/AVIF images are accepted (content is checked, not the file name or type)", async () => {
  assert.equal((await send(admin.token, "<?php echo 1; ?>", "shell.png", "image/png")).status, 415);
  assert.equal((await send(admin.token, "<svg onload=alert(1)/>", "x.svg", "image/svg+xml")).status, 415);
  assert.equal((await send(admin.token, Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]))).status, 413);
  const ok = await send(admin.token, PNG, "evil-name.exe", "application/octet-stream");
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.match(body.publicId, /^saakya\/products\//);
  assert.ok(body.url.startsWith("https://res.cloudinary.com/"));
});

test("product stores url + public id; replacing the image deletes the old one from Cloudinary", async () => {
  const a = await (await send(admin.token, PNG)).json();
  const created = await saveProduct({ image: a.url, imagePublicId: a.publicId });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const doc = async () => (await db().collection("products").doc(id).get()).data()!;
  assert.deepEqual([(await doc()).image, (await doc()).imagePublicId], [a.url, a.publicId]);

  const b = await (await send(admin.token, PNG)).json();
  assert.equal((await patch(id, { image: b.url, imagePublicId: b.publicId })).status, 200);
  assert.equal((await doc()).imagePublicId, b.publicId);
  assert.equal(stored.has(a.publicId), false, "old image removed");
  assert.equal(stored.has(b.publicId), true);

  assert.equal((await patch(id, { image: "", imagePublicId: "" })).status, 200);
  assert.equal(stored.has(b.publicId), false, "removed image deleted");
  assert.equal((await doc()).image, "");
});

test("deleting a product deletes its Cloudinary image", async () => {
  const a = await (await send(admin.token, PNG)).json();
  const { id } = await (await saveProduct({ image: a.url, imagePublicId: a.publicId })).json();
  const r = await adminProduct.DELETE(req(`/api/admin/products/${id}`, { token: admin.token, method: "DELETE" }), { params: Promise.resolve({ id }) });
  assert.equal(r.status, 200);
  assert.equal(stored.has(a.publicId), false);
});

test("existing (non-Cloudinary) product images are preserved and never deleted", async () => {
  const { id } = await (await saveProduct({ image: "/products/bath-tissues.png" })).json();
  const d = (await db().collection("products").doc(id).get()).data()!;
  assert.deepEqual([d.image, d.imagePublicId], ["/products/bath-tissues.png", ""]);
  assert.equal((await patch(id, { image: "/products/bath-tissues.png", name: "Renamed" })).status, 200);
  assert.equal((await db().collection("products").doc(id).get()).data()!.image, "/products/bath-tissues.png");
});

test("an image can only be deleted through the API when nothing references it and it is in our folder", async () => {
  const a = await (await send(admin.token, PNG)).json();
  await saveProduct({ image: a.url, imagePublicId: a.publicId });
  const del = (publicId: string) => upload.DELETE(req("/api/admin/upload", { token: admin.token, method: "DELETE", json: { publicId } }));
  assert.equal((await del(a.publicId)).status, 409, "referenced image is protected");
  assert.equal((await del("other-folder/secret")).status, 400, "outside saakya/products is refused");
  assert.equal((await del("saakya/products/../../x")).status, 400);
  const orphan = await (await send(admin.token, PNG)).json();
  assert.equal((await del(orphan.publicId)).status, 200, "unsaved upload can be discarded");
  assert.equal(stored.has(orphan.publicId), false);
  assert.equal(stored.has(a.publicId), true);
});

test("a product cannot claim another product's image or a forged public id", async () => {
  const a = await (await send(admin.token, PNG)).json();
  await saveProduct({ image: a.url, imagePublicId: a.publicId });
  assert.equal((await saveProduct({ name: "Copycat", image: a.url, imagePublicId: a.publicId })).status, 409);
  assert.equal((await saveProduct({ name: "Forged", image: "https://evil.example/x.png", imagePublicId: "saakya/products/abcdef1" })).status, 400);
  assert.equal((await saveProduct({ name: "Other", image: a.url, imagePublicId: "someone-else/asset" })).status, 400);
});
