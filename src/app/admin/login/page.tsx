"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { authErrorMessage } from "@/lib/api";
import { EMAIL_RE, Field, FormError, PasswordInput, SubmitButton } from "@/components/auth";

export default function AdminLoginPage() {
  const router = useRouter();
  const { signIn, logout, profile, firebaseUser, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loading || !firebaseUser) return;
    if (profile?.role === "superadmin") router.replace(profile.mustChangePassword ? "/admin/change-password" : "/admin");
    else if (profile) {
      // A customer account signed in here: never grant access, and end that session.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("This account does not have administrator access.");
      setBusy(false);
      logout();
    }
  }, [loading, firebaseUser, profile, router, logout]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!EMAIL_RE.test(email.trim()) || !password) return setError("Enter your administrator email and password.");
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-gold-500/15 blur-3xl" aria-hidden />
        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-gold-400 to-gold-500 font-display text-[13px] font-extrabold text-navy-950">SC</span>
          <span className="font-display text-[15px] font-semibold">Saakya Consolidated</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="font-display text-4xl leading-tight font-semibold tracking-tight">Run your store with clarity.</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-white/60">Bookings, payments, inventory and customers, all in one calm, secure control centre.</p>
        </div>
        <p className="relative text-xs text-white/35">© {new Date().getFullYear()} Saakya Consolidated LLC</p>
      </aside>
      <div className="flex items-center justify-center bg-[#F3F4F6] p-6">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-950 font-display text-[11px] font-bold text-gold-500">SC</span>
            <span className="font-display text-sm font-semibold text-navy-950">Saakya Admin</span>
          </div>
          <h1 className="font-display text-[28px] font-semibold tracking-tight text-navy-950">Welcome back</h1>
          <p className="mt-1.5 text-sm text-neutral-600">Sign in to the administrator console.</p>
          <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4 rounded-2xl border border-black/[0.06] bg-white p-6 shadow-[0_8px_30px_-12px_rgba(16,24,40,0.12)]">
            <FormError message={error} />
            <Field label="Email"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Password"><PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <SubmitButton busy={busy}>Sign in</SubmitButton>
          </form>
          <p className="mt-5 text-center text-xs text-neutral-600">Authorised administrators only.</p>
        </div>
      </div>
    </div>
  );
}
