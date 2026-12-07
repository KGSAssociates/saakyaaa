"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import { firebaseAuth, isFirebaseConfigured } from "@/lib/firebase-client";
import { api } from "@/lib/api";

export type Profile = {
  uid: string;
  email: string;
  name: string;
  phone: string;
  address: { line1: string; line2: string; city: string; state: string; postalCode: string; country: string } | null;
  role: "customer" | "superadmin";
  mustChangePassword: boolean;
};

type AuthCtx = {
  firebaseUser: FirebaseUser | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured());
  const pendingName = useRef("");

  const loadProfile = useCallback(async () => {
    // Idempotent: creates the customer profile on first sign-in (email or Google), then loads it.
    await api("/api/auth/profile", { method: "POST", json: { name: pendingName.current } });
    setProfile(await api<Profile>("/api/me"));
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    return onAuthStateChanged(firebaseAuth(), async (user) => {
      setFirebaseUser(user);
      if (user) setLoading(true);
      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }
      try {
        await loadProfile();
      } catch {
        setProfile(null); // e.g. disabled account or reserved address
      }
      setLoading(false);
    });
  }, [loadProfile]);

  const value = useMemo<AuthCtx>(
    () => ({
      firebaseUser,
      profile,
      loading,
      signIn: async (email, password) => {
        await signInWithEmailAndPassword(firebaseAuth(), email.trim(), password);
      },
      register: async (name, email, password) => {
        pendingName.current = name.trim();
        const cred = await createUserWithEmailAndPassword(firebaseAuth(), email.trim(), password);
        await updateProfile(cred.user, { displayName: name.trim() });
      },
      signInWithGoogle: async () => {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        try {
          await signInWithPopup(firebaseAuth(), provider);
        } catch (e) {
          const code = (e as { code?: string }).code;
          // Popup blocked by the browser: fall back to a full-page redirect (completed by onAuthStateChanged).
          if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
            await signInWithRedirect(firebaseAuth(), provider);
            return;
          }
          throw e;
        }
        // Create/load the profile now so a failure is reported here instead of leaving the page silent.
        await loadProfile();
      },
      resetPassword: async (email) => {
        await sendPasswordResetEmail(firebaseAuth(), email.trim());
      },
      logout: async () => {
        await signOut(firebaseAuth());
        setProfile(null);
      },
      refreshProfile: async () => {
        setProfile(await api<Profile>("/api/me"));
      },
    }),
    [firebaseUser, profile, loading, loadProfile],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
