import Link from "next/link";
import { PromotionalBanner } from "@/components/PromotionalBanner";
import { ShopSection } from "@/components/Commerce";
import { Container } from "@/components/ui";
import { getStoreCatalog } from "@/lib/server/catalog";

export const revalidate = 30;

const TRUST = [
  { title: "Secure checkout", text: "Card payments processed by Stripe. We never see or store your card.", icon: "M12 3l8 3v6c0 4.5-3.2 8.3-8 9-4.8-.7-8-4.5-8-9V6l8-3zM9 12l2 2 4-4" },
  { title: "Order confirmations", text: "A receipt and order reference emailed the moment you pay.", icon: "M3 7l9 6 9-6M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1z" },
  { title: "Track your orders", text: "Sign in any time to see your order history and status.", icon: "M9 5h10M9 12h10M9 19h10M4 5h.01M4 12h.01M4 19h.01" },
  { title: "Wholesale welcome", text: "Commercial and bulk supply inquiries answered by our team.", icon: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" },
];

export default async function Home() {
  const catalog = await getStoreCatalog();
  return (
    <div className="bg-ivory">
      {/* Original promotional banner */}
      <section className="pt-4 pb-2 md:pt-6 md:pb-3" aria-label="Featured promotion">
        <Container>
          <PromotionalBanner />
        </Container>
      </section>

      {/* Trust */}
      <section className="border-y border-black/[0.06] bg-white" aria-label="Why shop with us">
        <Container className="grid gap-6 py-8 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((t) => (
            <div key={t.title} className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy-950/[0.05] text-navy-950">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d={t.icon} /></svg>
              </span>
              <div>
                <p className="text-[14px] font-semibold text-navy-950">{t.title}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-neutral-600">{t.text}</p>
              </div>
            </div>
          ))}
        </Container>
      </section>

      {/* Products */}
      <section id="products" className="scroll-mt-20 py-14 md:py-20">
        <Container>
          <div className="mb-8 max-w-2xl">
            <p className="mb-2 text-[12px] font-semibold tracking-[0.16em] text-gold-500 uppercase">Shop</p>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 md:text-4xl">Our complete range</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-neutral-600">Everyday essentials for home, pantry and growing. Add to your cart and check out in minutes.</p>
          </div>
          <ShopSection categories={catalog} />
        </Container>
      </section>

      {/* Wholesale band */}
      <section className="pb-16 md:pb-24">
        <Container>
          <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 px-6 py-12 text-white md:px-14 md:py-16">
            <div className="pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full bg-gold-500/20 blur-3xl" aria-hidden />
            <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-xl">
                <h2 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">Buying for your business?</h2>
                <p className="mt-3 text-[15px] leading-relaxed text-white/70">Restaurants, retailers and distributors: tell us what you need and our team will get back to you with wholesale and commercial supply options.</p>
              </div>
              <Link href="/contact" className="inline-flex h-12 shrink-0 items-center justify-center rounded-xl bg-gold-500 px-7 text-[14px] font-semibold text-navy-950 shadow-lg transition-all hover:-translate-y-0.5 hover:bg-gold-400">
                Contact our team
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}
