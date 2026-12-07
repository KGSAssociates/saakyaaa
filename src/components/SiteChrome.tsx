"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { site } from "@/lib/products";
import { QuoteCTA } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";

/** Storefront chrome for every page except the admin portal, which brings its own layout. */
export function ChromeShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return <>{children}</>;
  return (
    <>
      <AnnouncementBar />
      <Navbar />
      <main>{children}</main>
      <Footer />
    </>
  );
}

function CartLink({ onClick }: { onClick?: () => void }) {
  const { count } = useCart();
  return (
    <Link
      href="/cart"
      onClick={onClick}
      aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}
      className="relative inline-flex h-8 w-8 items-center justify-center rounded-md text-navy-950 transition-colors hover:bg-neutral-100"
    >
      <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h2l2.2 10.2a1 1 0 001 .8h8.6a1 1 0 001-.76L19.5 8H6.1M9 19.5a.5.5 0 100 1 .5.5 0 000-1zm8 0a.5.5 0 100 1 .5.5 0 000-1z" />
      </svg>
      {count > 0 ? (
        <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold-500 px-1 text-[10px] font-bold leading-none text-navy-950">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}

function useIdentity() {
  const { profile, firebaseUser, loading, logout } = useAuth();
  const signedIn = Boolean(firebaseUser);
  const full = (profile?.name || firebaseUser?.displayName || firebaseUser?.email?.split("@")[0] || "").trim();
  const first = full.split(/\s+/)[0] || "Account";
  const href = profile?.role === "superadmin" ? "/admin" : "/account";
  return { signedIn, loading, full, first, href, email: profile?.email || firebaseUser?.email || "", isAdmin: profile?.role === "superadmin", logout };
}

function AccountLink() {
  const id = useIdentity();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (id.loading) return <span className="inline-block h-8 w-16" aria-hidden />;
  if (!id.signedIn) {
    return (
      <Link href="/login" className="inline-flex h-8 items-center rounded-md px-2.5 text-[13px] font-medium text-navy-950 transition-colors hover:bg-neutral-100">
        Sign in
      </Link>
    );
  }
  const item = "block w-full px-3 py-2 text-left text-[13px] text-navy-950 hover:bg-neutral-100";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Account menu for ${id.full || id.email}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-1.5 text-[13px] font-medium text-navy-950 transition-colors hover:bg-neutral-100"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-navy-950 text-[11px] font-semibold uppercase text-gold-500" aria-hidden>
          {id.first.charAt(0)}
        </span>
        <span className="hidden max-w-[7rem] truncate sm:inline">Hi, {id.first}</span>
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 mt-1 w-56 overflow-hidden rounded-lg border border-border-subtle bg-white shadow-lg">
          <div className="border-b border-border-subtle px-3 py-2">
            <p className="truncate text-[13px] font-semibold text-navy-950">{id.full || "Signed in"}</p>
            <p className="truncate text-[11px] text-neutral-600">{id.email}</p>
          </div>
          <Link role="menuitem" href={id.href} onClick={() => setOpen(false)} className={item}>{id.isAdmin ? "Admin dashboard" : "My account & orders"}</Link>
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={async () => { setOpen(false); await id.logout(); router.push("/"); }}
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

const navLinks = [
  { href: "/", label: "Home" },
  { href: "/#products", label: "Products" },
  { href: "/contact", label: "Contact" },
];

function AnnouncementBar() {
  return (
    <div className="bg-navy-950 text-center">
      <p className="px-4 py-1 text-[10px] tracking-wide text-white/60 sm:text-[11px]">
        {site.announcement}
      </p>
    </div>
  );
}

function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header
      className={`sticky top-0 z-50 bg-ivory/95 backdrop-blur-sm transition-[box-shadow,border-color] duration-200 ${
        scrolled
          ? "border-b border-border-subtle shadow-[0_1px_0_rgba(7,26,47,0.04),0_6px_16px_rgba(7,26,47,0.03)]"
          : "border-b border-border-subtle/60"
      }`}
    >
      <div className="container-saakya flex h-[52px] items-center justify-between md:h-[56px]">
        <Link
          href="/"
          className="group flex min-w-0 items-center gap-2"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy-950"
            aria-hidden
          >
            <span className="font-display text-[10px] font-semibold tracking-[0.04em] text-gold-500">
              SC
            </span>
          </div>
          <div className="min-w-0 leading-none">
            <p className="truncate font-display text-[13px] font-medium tracking-tight text-navy-950">
              Saakya Consolidated LLC
            </p>
            <p className="mt-0.5 hidden text-[9px] tracking-wide text-neutral-600 sm:block">
              {site.location}
            </p>
          </div>
        </Link>

        <nav className="hidden items-center gap-6 md:flex" aria-label="Primary">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-[13px] font-medium text-neutral-600 transition-colors duration-200 hover:text-navy-950"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <AccountLink />
          <CartLink onClick={() => setOpen(false)} />
          <QuoteCTA
            variant="navy"
            className="group hidden !h-8 !px-3 !text-[12px] md:inline-flex"
          />

          <button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-navy-950 transition-colors hover:bg-neutral-100 md:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {open ? (
        <div id="mobile-menu" className="border-t border-border-subtle bg-ivory md:hidden">
          <nav className="container-saakya flex flex-col py-2" aria-label="Mobile">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="px-1 py-2 text-sm font-medium text-charcoal/90 transition-colors hover:text-navy-950"
              >
                {link.label}
              </Link>
            ))}
            <MobileAccountLink onClick={() => setOpen(false)} />
            <QuoteCTA
              className="group mt-1 mb-1 w-full justify-center"
              onClick={() => setOpen(false)}
              variant="navy"
            />
          </nav>
        </div>
      ) : null}
    </header>
  );
}

function MobileAccountLink({ onClick }: { onClick: () => void }) {
  const id = useIdentity();
  if (id.loading) return null;
  return (
    <Link
      href={id.signedIn ? id.href : "/login"}
      onClick={onClick}
      className="px-1 py-2 text-sm font-medium text-charcoal/90 transition-colors hover:text-navy-950"
    >
      {id.signedIn ? `My account (${id.first})` : "Sign in"}
    </Link>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-navy-950 text-white">
      <div className="container-saakya pt-8 pb-5 md:pt-9 md:pb-5">
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.7fr_1fr] lg:gap-10">
          <div>
            <div className="mb-2.5 flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-full border border-gold-500/40"
                aria-hidden
              >
                <span className="font-display text-xs font-bold text-gold-500">SC</span>
              </div>
              <p className="font-display text-[16px] font-semibold leading-tight">{site.name}</p>
            </div>
            <p className="max-w-[22rem] text-[13px] leading-[1.5] text-white/50">
              Hygiene, food, cinnamon and coco peat products for wholesale and commercial inquiries.
            </p>
          </div>

          <div>
            <p className="mb-2.5 text-[10px] font-semibold tracking-[0.12em] text-white/40 uppercase">
              Navigation
            </p>
            <ul className="space-y-1.5 text-[13px] text-white/70">
              <li>
                <Link href="/#products" className="transition-colors hover:text-white">
                  Products
                </Link>
              </li>
              <li>
                <Link href="/contact" className="transition-colors hover:text-white">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="mb-2.5 text-[10px] font-semibold tracking-[0.12em] text-white/40 uppercase">
              Business Contact
            </p>
            <div className="space-y-1.5 text-[13px]">
              <a
                href={site.emailHref}
                className="block text-white/75 transition-colors hover:text-white"
              >
                {site.email}
              </a>
              <a
                href={site.phoneHref}
                className="block text-white/75 transition-colors hover:text-white"
              >
                {site.phone}
              </a>
              <QuoteCTA className="group mt-3" variant="gold" />
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-1 border-t border-white/10 pt-4 text-[12px] text-white/40 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Saakya Consolidated LLC. All rights reserved.</p>
          <p>{site.location}</p>
        </div>
      </div>
    </footer>
  );
}
