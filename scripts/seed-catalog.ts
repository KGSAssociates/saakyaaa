// Imports the existing static catalogue (src/lib/products.ts) into Firestore without touching anything that
// already exists. Idempotent: re-running never overwrites price/stock set by an administrator.
//   node --env-file=.env.local --experimental-strip-types scripts/seed-catalog.ts
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { productCategories } from "../src/lib/products.ts";

const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY is not set");
const text = raw.trim().replace(/^"|"$/g, "");
const account = JSON.parse(text.startsWith("{") ? text : Buffer.from(text, "base64").toString("utf8"));
account.private_key = String(account.private_key).replace(/\\n/g, "\n");
if (!getApps().length) initializeApp({ credential: cert(account) });
const db = getFirestore();

const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

let created = 0;
let skipped = 0;
for (const [i, c] of productCategories.entries()) {
  const catRef = db.collection("categories").doc(c.id);
  if (!(await catRef.get()).exists) {
    await catRef.create({
      name: c.name, shortName: c.shortName, heading: c.heading, description: c.description, image: c.image,
      sortOrder: i + 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
  }
  for (const p of c.products) {
    const ref = db.collection("products").doc(slug(p.name));
    if ((await ref.get()).exists) {
      skipped++;
      continue;
    }
    // Prices were never published for these products, so they start unpriced (inquiry-only) with no stock.
    // An administrator sets the USD price and stock in the dashboard to open each product for online sale.
    await ref.create({
      name: p.name, slug: slug(p.name), description: p.description, image: p.image, subtype: p.subtype || "",
      categoryId: c.id, categoryName: c.name, priceCents: null, stock: 0, reserved: 0, lowStockThreshold: 10,
      available: true, status: "active", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    created++;
  }
}
console.log(`Catalogue import complete: ${created} products created, ${skipped} already present.`);
