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
    <div className="flex min-h-screen items-center justify-center bg-navy-950 p-4">
      <div className="w-full max-w-[400px] rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-navy-950 font-display text-[11px] font-bold text-gold-500">SC</span>
          <div className="leading-tight">
            <h1 className="font-display text-lg font-semibold text-navy-950">Administrator sign in</h1>
            <p className="text-xs text-neutral-600">Saakya control centre</p>
          </div>
        </div>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormError message={error} />
          <Field label="Email"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Password"><PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <SubmitButton busy={busy}>Sign in</SubmitButton>
        </form>
      </div>
    </div>
  );
}
