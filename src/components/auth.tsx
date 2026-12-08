"use client";
import {
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  updateProfile,
  type User,
} from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { auth, firebaseConfigured } from "@/lib/firebase";
import type { Actor } from "@/lib/db";

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  name: string;
  setName: (n: string) => Promise<void>;
  actor: Actor | null;
  signInGoogle: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(firebaseConfigured);
  const [error, setError] = useState<string | null>(null);
  const [name, setNameState] = useState("");

  useEffect(() => {
    if (!firebaseConfigured) return;
    const a = auth();
    return onAuthStateChanged(a, async (u) => {
      if (!u) {
        // Zero-friction: everyone gets an anonymous account instantly; Google can be linked later.
        signInAnonymously(a).catch((e) => {
          setError(
            e?.code === "auth/operation-not-allowed"
              ? "Enable Anonymous sign-in in Firebase Auth."
              : "Could not sign in. Check your connection.",
          );
          setLoading(false);
        });
        return;
      }
      setUser(u);
      setNameState(u.displayName || localStorage.getItem("ts_name") || "");
      setLoading(false);
    });
  }, []);

  const setName = useCallback(
    async (n: string) => {
      const clean = n.trim().slice(0, 40);
      localStorage.setItem("ts_name", clean);
      setNameState(clean);
      if (user) await updateProfile(user, { displayName: clean }).catch(() => {});
    },
    [user],
  );

  const signInGoogle = useCallback(async () => {
    const a = auth();
    const provider = new GoogleAuthProvider();
    try {
      if (a.currentUser?.isAnonymous) {
        // Upgrade the anonymous account in place so existing trips are kept.
        const res = await linkWithPopup(a.currentUser, provider);
        setUser(res.user);
        if (res.user.displayName) setNameState(res.user.displayName);
      } else {
        await signInWithPopup(a, provider);
      }
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code;
      if (code === "auth/credential-already-in-use") {
        await signInWithPopup(a, provider);
      } else if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        throw e;
      }
    }
  }, []);

  const actor = user ? { uid: user.uid, name: name || "Traveller" } : null;

  return <Ctx.Provider value={{ user, loading, error, name, setName, actor, signInGoogle }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
