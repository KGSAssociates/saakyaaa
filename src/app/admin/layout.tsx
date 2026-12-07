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

  const nav = (
    <nav aria-label="Admin" className="flex flex-col gap-0.5 p-3">
      {NAV.map((n) => {
        const active = n.href === "/admin" ? pathname === "/admin" : pathname.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors ${active ? "bg-white/10 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"}`}
          >
            <svg className="h-[18px] w-[18px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d={n.icon} /></svg>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#F4F5F4] lg:grid lg:grid-cols-[240px_1fr]">
        <aside className="hidden bg-navy-950 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
          <Brand />
          <div className="flex-1 overflow-y-auto">{forced ? null : nav}</div>
          <Footer onLogout={async () => { await logout(); router.push("/admin/login"); }} email={profile!.email} />
        </aside>

        {open ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-navy-950/60" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-navy-950">
              <Brand />
              <div className="flex-1 overflow-y-auto">{forced ? null : nav}</div>
              <Footer onLogout={async () => { await logout(); router.push("/admin/login"); }} email={profile!.email} />
            </aside>
          </div>
        ) : null}

        <div className="min-w-0">
          <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border-subtle bg-white/90 px-4 backdrop-blur lg:hidden">
            <button onClick={() => setOpen(true)} aria-label="Open menu" className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-neutral-100">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}><path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
            <span className="font-display text-sm font-semibold text-navy-950">Saakya Admin</span>
            <span className="w-9" />
          </header>
          <main className="mx-auto w-full max-w-[1280px] p-4 md:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}

function Brand() {
  return (
    <div className="flex h-16 items-center gap-2.5 border-b border-white/10 px-5">
      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-gold-500/50 font-display text-[11px] font-bold text-gold-500">SC</span>
      <div className="leading-tight">
        <p className="font-display text-[13px] font-semibold text-white">Saakya Admin</p>
        <p className="text-[10px] text-white/45">Control centre</p>
      </div>
    </div>
  );
}

function Footer({ onLogout, email }: { onLogout: () => void; email: string }) {
  return (
    <div className="border-t border-white/10 p-4">
      <p className="truncate text-[11px] text-white/50">{email}</p>
      <div className="mt-2 flex items-center justify-between">
        <Link href="/" className="text-[12px] font-medium text-white/70 hover:text-white">View store ↗</Link>
        <button onClick={onLogout} className="text-[12px] font-medium text-white/70 hover:text-white">Sign out</button>
      </div>
    </div>
  );
}
