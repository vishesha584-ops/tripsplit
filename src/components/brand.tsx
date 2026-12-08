"use client";
import Image from "next/image";
import Link from "next/link";
import { LogIn } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "./auth";

export function Logo({ small }: { small?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2 text-ink">
      <span
        className={`relative inline-flex items-center justify-center rounded-[10px] bg-ink text-white ${small ? "size-8" : "size-9"}`}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle cx="5" cy="18" r="2.2" />
          <circle cx="19" cy="6" r="2.2" />
          <path d="M7 17c5-1 3-9 10-10" strokeDasharray="2.5 2.8" />
        </svg>
        <span className="absolute -right-1 -bottom-1 size-3 rounded-full bg-marigold-500 ring-2 ring-white" />
      </span>
      <span className={`font-display font-bold ${small ? "text-lg" : "text-xl"}`}>TripSplit</span>
    </Link>
  );
}

// Google sign-in needs the Google provider enabled in Firebase Auth; until then the button is hidden.
const GOOGLE_SIGNIN = process.env.NEXT_PUBLIC_GOOGLE_SIGNIN === "1";

export function AccountButton() {
  const { user, signInGoogle, name } = useAuth();
  if (!user || (user.isAnonymous && !GOOGLE_SIGNIN)) return null;
  if (!user.isAnonymous)
    return (
      <span className="hidden items-center gap-2 text-sm text-ink-2 sm:inline-flex">
        {user.photoURL ? (
          <Image src={user.photoURL} alt="" width={28} height={28} unoptimized className="size-7 rounded-full" />
        ) : null}
        {name}
      </span>
    );
  return (
    <button
      className="btn-outline btn-sm"
      onClick={() =>
        signInGoogle()
          .then(() => toast.success("Signed in. Your trips now follow you across devices."))
          .catch(() => toast.error("Google sign-in failed. Is the Google provider enabled?"))
      }
    >
      <LogIn className="size-4" /> <span className="hidden sm:inline">Sign in with Google</span>
      <span className="sm:hidden">Sign in</span>
    </button>
  );
}
