"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { authErrorMessage, safeNext } from "@/lib/api";
import { AuthCard, Divider, EMAIL_RE, Field, FormError, GoogleButton, PasswordInput, SubmitButton } from "@/components/auth";

function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"), "/account");
  const { signIn, profile, firebaseUser, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  // Already signed in (or just signed in): continue to where the customer was headed, cart intact.
  useEffect(() => {
    if (!loading && firebaseUser && profile) router.replace(profile.role === "superadmin" ? "/admin" : next);
  }, [loading, firebaseUser, profile, next, router]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) errs.email = "Enter a valid email address.";
    if (!password) errs.password = "Enter your password.";
    setErrors(errs);
    setFormError("");
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setFormError(authErrorMessage(err));
      setBusy(false);
    }
  };

  const qs = next !== "/account" ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <AuthCard
      title="Sign in"
      subtitle={next.startsWith("/checkout") ? "Sign in to complete your order. Your cart is saved." : "Welcome back to Saakya."}
      footer={
        <>
          New to Saakya?{" "}
          <Link href={`/register${qs}`} className="font-semibold text-navy-950 underline-offset-2 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <GoogleButton onDone={() => {}} onError={setFormError} />
      <Divider />
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <Field label="Email" error={errors.email}>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} />
        </Field>
        <Field label="Password" error={errors.password}>
          <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} invalid={!!errors.password} />
        </Field>
        <div className="text-right">
          <Link href="/forgot-password" className="text-[13px] font-medium text-neutral-600 hover:text-navy-950">
            Forgot password?
          </Link>
        </div>
        <SubmitButton busy={busy}>Sign in</SubmitButton>
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
