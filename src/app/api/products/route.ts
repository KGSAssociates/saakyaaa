import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/server/firebase-admin";
import { availableStock } from "@/lib/orders";
import { optimizedImage } from "@/lib/images";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Live price / availability for cart lines (display only; checkout re-prices on the server).
export async function GET(request: NextRequest) {
  const limited = rateLimit(request, "products", 120, 60_000);
  if (limited) return limited;
  const ids = [...new Set((request.nextUrl.searchParams.get("ids") || "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 25);
  if (!ids.length) return NextResponse.json({ products: [] });
  try {
    const db = adminDb();
    const snaps = await db.getAll(...ids.map((id) => db.collection("products").doc(id)));
    const products = snaps
      .filter((s) => s.exists && s.data()?.status === "active")
      .map((s) => {
        const p = s.data()!;
        const availableQty = availableStock({ stock: p.stock ?? 0, reserved: p.reserved ?? 0 });
        const priceCents = typeof p.priceCents === "number" && p.priceCents > 0 ? p.priceCents : null;
        return {
          id: s.id,
          name: p.name,
          image: optimizedImage(p.image || "", 200),
          subtype: p.subtype || "",
          priceCents,
          availableQty,
          purchasable: p.available !== false && priceCents !== null && availableQty > 0,
        };
      });
    return NextResponse.json({ products });
  } catch {
    return NextResponse.json({ error: "Unable to load products" }, { status: 503 });
  }
}
