"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { validatePassword } from "@/lib/password";
import { Field, FormError, SubmitButton } from "@/components/auth";
import { Card, PageHeader } from "@/components/admin/ui";

export default function ChangePasswordPage() {
  const router = useRouter();
  const { profile, logout } = useAuth();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const forced = profile?.mustChangePassword;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const problem = validatePassword(pw);
    if (problem) return setError(problem);
    if (pw !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    try {
      await api("/api/admin/change-password", { method: "POST", json: { password: pw } });
      // All sessions were revoked server-side; sign in again with the new password.
      await logout();
      router.replace("/admin/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to change password.");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Change password" subtitle={forced ? "You must set a new password before continuing." : undefined} />
      <Card className="p-5">
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormError message={error} />
          <Field label="New password" hint="At least 10 characters with upper-case, lower-case and a number."><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Confirm new password"><input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          <SubmitButton busy={busy}>Update password</SubmitButton>
        </form>
      </Card>
    </div>
  );
}
