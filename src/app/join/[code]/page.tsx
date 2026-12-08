"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { Logo } from "@/components/brand";
import { SetupNotice } from "@/components/setup-notice";
import { ErrorState, Spinner } from "@/components/ui";
import { resolveJoinCode } from "@/lib/db";
import { firebaseConfigured } from "@/lib/firebase";

export default function JoinPage() {
  if (!firebaseConfigured) return <SetupNotice />;
  return (
    <Suspense fallback={null}>
      <Join />
    </Suspense>
  );
}

function Join() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    resolveJoinCode(code)
      .then((id) => (id ? router.replace(`/trip/${id}`) : setErr("This invite code doesn't match any trip.")))
      .catch(() => setErr("Couldn't open the invite. Check your connection and retry."));
  }, [user, code, router]);

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-md px-4 py-10 outline-none">
      <Logo />
      {err ? (
        <ErrorState
          title="Invite not found"
          body={err}
          action={
            <Link className="btn-primary" href="/">
              Go home
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col items-center py-20 text-ink-2">
          <Spinner className="size-8 text-brand-600" />
          <p className="mt-3 text-sm">Opening invite {code?.toUpperCase()}…</p>
        </div>
      )}
    </main>
  );
}
