import Image from "next/image";
import Link from "next/link";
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
  const count = catalog.reduce((n, c) => n + c.products.length, 0);
  return (
    <div className="bg-ivory">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -top-40 -right-40 h-[520px] w-[520px] rounded-full bg-gold-500/10 blur-3xl" aria-hidden />
        <Container className="relative grid items-center gap-10 py-12 md:py-16 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:py-20">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-gold-500/30 bg-gold-500/10 px-3.5 py-1.5 text-[12px] font-semibold text-[#8a6a12]">
              <span className="h-1.5 w-1.5 rounded-full bg-gold-500" aria-hidden />
              Order online · Wholesale welcome
            </span>
            <h1 className="font-display mt-5 text-[40px] leading-[1.05] font-semibold tracking-tight text-navy-950 sm:text-5xl lg:text-[58px]">
              Everyday essentials,
              <span className="block text-[#b8860b]">naturally better.</span>
            </h1>
            <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-neutral-600 md:text-[18px]">
              Premium tissue &amp; hygiene, tropical dried fruits, Ceylon cinnamon and tea, coconut products and coco peat. Order online, or talk to us about wholesale supply.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="#products" className="inline-flex h-12 items-center justify-center rounded-xl bg-navy-950 px-7 text-[14px] font-semibold text-white shadow-lg shadow-navy-950/20 transition-all hover:-translate-y-0.5 hover:bg-navy-800">
                Shop products
              </Link>
              <Link href="/contact" className="inline-flex h-12 items-center justify-center rounded-xl border border-navy-950/15 bg-white px-7 text-[14px] font-semibold text-navy-950 transition-all hover:-translate-y-0.5 hover:border-navy-950/30">
                Wholesale inquiries
              </Link>
            </div>
            <dl className="mt-10 grid max-w-md grid-cols-3 gap-6 border-t border-black/[0.07] pt-6">
              {[[String(count), "Products"], [String(catalog.length), "Categories"], ["USD", "Secure pricing"]].map(([v, l]) => (
                <div key={l}>
                  <dt className="text-[12px] text-neutral-600">{l}</dt>
                  <dd className="font-display text-2xl font-semibold text-navy-950">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="relative">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] shadow-[0_30px_60px_-24px_rgba(7,26,47,0.45)] ring-1 ring-black/5 lg:aspect-[5/4]">
              <Image src="/Tropical Eco Still Life at Sunrise.png" alt="Tia products styled with tropical ingredients" fill priority sizes="(max-width: 1024px) 100vw, 600px" quality={90} className="object-cover" />
            </div>
            <div className="absolute -bottom-5 left-4 hidden items-center gap-3 rounded-2xl bg-white p-3.5 pr-5 shadow-xl ring-1 ring-black/5 sm:flex md:left-8">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              </span>
              <div className="leading-tight">
                <p className="text-[13px] font-semibold text-navy-950">Secure payments</p>
                <p className="text-[12px] text-neutral-600">Powered by Stripe</p>
              </div>
            </div>
          </div>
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
