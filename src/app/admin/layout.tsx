"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { ToastProvider } from "@/components/admin/ui";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { href: "/admin/orders", label: "Bookings", icon: "M9 5h10M9 12h10M9 19h10M4 5h.01M4 12h.01M4 19h.01" },
  { href: "/admin/products", label: "Products", icon: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" },
  { href: "/admin/categories", label: "Categories", icon: "M4 6h7v7H4zM13 6h7v7h-7zM4 15h7v5H4zM13 15h7v5h-7z" },
  { href: "/admin/inventory", label: "Inventory", icon: "M4 7h16M4 12h16M4 17h10" },
  { href: "/admin/customers", label: "Customers", icon: "M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 20a8 8 0 0116 0" },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, firebaseUser, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const isLogin = pathname === "/admin/login";

  const allowed = Boolean(profile && profile.role === "superadmin");
  useEffect(() => {
    if (isLogin || loading) return;
    if (!firebaseUser || !profile) router.replace("/admin/login");
    else if (profile.role !== "superadmin") router.replace("/admin/login");
    else if (profile.mustChangePassword && pathname !== "/admin/change-password") router.replace("/admin/change-password");
  }, [isLogin, loading, firebaseUser, profile, pathname, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false);
  }, [pathname]);

  if (isLogin) return <ToastProvider>{children}</ToastProvider>;
  if (loading || !allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ivory" aria-busy>
        <span className="h-8 w-8 animate-spin rounded-full border-4 border-neutral-200 border-t-navy-950" />
      </div>
    );
  }
  const forced = profile!.mustChangePassword;

  const doLogout = async () => { await logout(); router.push("/admin/login"); };
  const current = NAV.find((n) => (n.href === "/admin" ? pathname === "/admin" : pathname.startsWith(n.href)));
  const initial = (profile!.name || profile!.email).trim().charAt(0).toUpperCase();

  const nav = (
    <nav aria-label="Admin" className="flex flex-col gap-1 px-3 py-4">
      <p className="px-3 pb-2 text-[10px] font-semibold tracking-[0.14em] text-white/35 uppercase">Manage</p>
      {NAV.map((n) => {
        const active = n.href === "/admin" ? pathname === "/admin" : pathname.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all ${active ? "bg-white/[0.09] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]" : "text-white/60 hover:bg-white/[0.05] hover:text-white"}`}
          >
            {active ? <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-gold-500" aria-hidden /> : null}
            <span className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${active ? "bg-gold-500/15 text-gold-500" : "bg-white/[0.04] text-white/55 group-hover:text-white"}`}>
              <svg className="h-[17px] w-[17px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d={n.icon} /></svg>
            </span>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );

  const sidebar = (
    <>
      <Brand />
      <div className="flex-1 overflow-y-auto">{forced ? null : nav}</div>
      <SideFooter onLogout={doLogout} email={profile!.email} name={profile!.name} initial={initial} />
    </>
  );

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#F3F4F6] lg:grid lg:grid-cols-[264px_1fr]">
        <aside className="hidden bg-gradient-to-b from-navy-950 via-navy-950 to-[#0a2540] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">{sidebar}</aside>

        {open ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-navy-950/60 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-gradient-to-b from-navy-950 to-[#0a2540] shadow-2xl">{sidebar}</aside>
          </div>
        ) : null}

        <div className="min-w-0">
          <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-black/5 bg-white/80 px-4 backdrop-blur-md md:px-8">
            <div className="flex items-center gap-3">
              <button onClick={() => setOpen(true)} aria-label="Open menu" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-neutral-100 lg:hidden">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}><path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" /></svg>
              </button>
              <div className="leading-tight">
                <p className="text-[11px] font-medium tracking-wide text-neutral-600">Saakya Admin</p>
                <p className="font-display text-[15px] font-semibold text-navy-950">{current?.label ?? "Account"}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/" target="_blank" className="hidden h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-white px-3 text-[13px] font-medium text-navy-950 transition-colors hover:bg-neutral-50 sm:inline-flex">
                View store
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M8 7h9v9" /></svg>
              </Link>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-navy-950 text-[13px] font-semibold text-gold-500 ring-2 ring-gold-500/30" title={profile!.email}>{initial}</span>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1320px] p-4 md:p-8">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}

function Brand() {
  return (
    <div className="flex h-16 items-center gap-3 border-b border-white/[0.07] px-6">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-gold-400 to-gold-500 font-display text-[12px] font-extrabold text-navy-950 shadow-lg shadow-gold-500/20">SC</span>
      <div className="leading-tight">
        <p className="font-display text-[14px] font-semibold text-white">Saakya Admin</p>
        <p className="text-[11px] text-white/45">Control centre</p>
      </div>
    </div>
  );
}

function SideFooter({ onLogout, email, name, initial }: { onLogout: () => void; email: string; name: string; initial: string }) {
  return (
    <div className="border-t border-white/[0.07] p-4">
      <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-500/20 text-[13px] font-semibold text-gold-500">{initial}</span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[13px] font-medium text-white">{name || "Administrator"}</p>
          <p className="truncate text-[11px] text-white/45">{email}</p>
        </div>
      </div>
      <button onClick={onLogout} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-white/65 transition-colors hover:bg-white/[0.06] hover:text-white">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M15 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2h7a2 2 0 002-2v-2M10 12h10m0 0l-3-3m3 3l-3 3" /></svg>
        Sign out
      </button>
    </div>
  );
}
