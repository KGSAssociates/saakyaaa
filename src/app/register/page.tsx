"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { authErrorMessage, safeNext } from "@/lib/api";
import { AuthCard, Divider, EMAIL_RE, Field, FormError, GoogleButton, SubmitButton } from "@/components/auth";

function RegisterForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"), "/account");
  const { register, profile, firebaseUser, loading } = useAuth();
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && firebaseUser && profile) router.replace(next);
  }, [loading, firebaseUser, profile, next, router]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (f.name.trim().length < 2) errs.name = "Enter your full name.";
    if (!EMAIL_RE.test(f.email.trim())) errs.email = "Enter a valid email address.";
    if (f.password.length < 8) errs.password = "Use at least 8 characters.";
    else if (!/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) errs.password = "Include at least one letter and one number.";
    if (f.confirm !== f.password) errs.confirm = "Passwords do not match.";
    setErrors(errs);
    setFormError("");
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await register(f.name, f.email, f.password);
    } catch (err) {
      setFormError(authErrorMessage(err));
      setBusy(false);
    }
  };

  const qs = next !== "/account" ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <AuthCard
      title="Create your account"
      subtitle="Track orders and check out faster."
      footer={
        <>
          Already have an account?{" "}
          <Link href={`/login${qs}`} className="font-semibold text-navy-950 underline-offset-2 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <GoogleButton onDone={() => {}} onError={setFormError} />
      <Divider />
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <Field label="Full name" error={errors.name}>
          <input type="text" autoComplete="name" value={f.name} onChange={set("name")} aria-invalid={!!errors.name} />
        </Field>
        <Field label="Email" error={errors.email}>
          <input type="email" autoComplete="email" value={f.email} onChange={set("email")} aria-invalid={!!errors.email} />
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number.">
          <input type="password" autoComplete="new-password" value={f.password} onChange={set("password")} aria-invalid={!!errors.password} />
        </Field>
        <Field label="Confirm password" error={errors.confirm}>
          <input type="password" autoComplete="new-password" value={f.confirm} onChange={set("confirm")} aria-invalid={!!errors.confirm} />
        </Field>
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>
    </AuthCard>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
