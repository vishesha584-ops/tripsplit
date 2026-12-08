"use client";
import clsx from "clsx";
import {
  ArrowLeft,
  CloudUpload,
  House,
  Lock,
  Map as MapIcon,
  Plus,
  Receipt,
  Share2,
  Users,
  Wallet,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { TripUI } from "@/components/trip-ui";
import { AccountButton } from "@/components/brand";
import { InstallButton } from "@/components/pwa";
import { ExpenseSheet } from "@/components/expense-sheet";
import { JoinGate } from "@/components/join-gate";
import { SetupNotice } from "@/components/setup-notice";
import { ShareSheet } from "@/components/share-sheet";
import { TripProvider, useTrip } from "@/components/trip-context";
import { ErrorState, PageSkeleton } from "@/components/ui";
import { firebaseConfigured } from "@/lib/firebase";
import type { Expense } from "@/lib/types";

export default function TripLayout({ children }: { children: React.ReactNode }) {
  if (!firebaseConfigured) return <SetupNotice />;
  // Route params & search params are runtime data: stream them in behind a skeleton.
  return (
    <Suspense fallback={<LoadingShell />}>
      <TripRoot>{children}</TripRoot>
    </Suspense>
  );
}

function TripRoot({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  return (
    <TripProvider tripId={id}>
      <Shell>{children}</Shell>
    </TripProvider>
  );
}

function LoadingShell() {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="h-16" />
      <PageSkeleton />
    </div>
  );
}

const TABS = [
  { href: "", label: "Home", Icon: House, also: [] as string[] },
  { href: "/route", label: "Plan", Icon: MapIcon, also: ["/days"] },
  { href: "/expenses", label: "Expenses", Icon: Receipt, also: [] },
  { href: "/balances", label: "Money", Icon: Wallet, also: ["/summary"] },
  { href: "/people", label: "Group", Icon: Users, also: [] },
];

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
function useOnline() {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const t = useTrip();
  const path = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const online = useOnline();
  const base = `/trip/${t.tripId}`;
  const [exp, setExp] = useState<{ open: boolean; expense: Expense | null; preset?: Partial<Expense> }>({
    open: false,
    expense: null,
  });
  // Freshly created trips land with ?invite=1 so the share sheet opens straight away.
  const [share, setShare] = useState(() => search.get("invite") === "1");
  const hasInvite = search.get("invite") === "1";
  useEffect(() => {
    if (hasInvite) router.replace(base);
  }, [hasInvite, router, base]);

  const openExpense = useCallback(
    (e?: Expense | null, preset?: Partial<Expense>) => setExp({ open: true, expense: e ?? null, preset }),
    [],
  );
  const openShare = useCallback(() => setShare(true), []);

  if (t.notFound)
    return (
      <ErrorState
        title="Trip not found"
        body="It may have been deleted, or the link is wrong."
        action={
          <Link href="/" className="btn-primary">
            Go home
          </Link>
        }
      />
    );
  if (t.error && !t.trip)
    return (
      <ErrorState
        body={t.error}
        action={
          <button className="btn-primary" onClick={() => location.reload()}>
            Retry
          </button>
        }
      />
    );
  if (t.loading || !t.trip) return <LoadingShell />;
  if (t.notMember) return <JoinGate />;

  const closed = t.trip.status === "closed";
  const active = (tab: (typeof TABS)[number]) =>
    tab.href === "" ? path === base : [tab.href, ...tab.also].some((h) => path.startsWith(base + h));
  // Polls waiting for my vote: shown as a dot on the Group tab.
  const uid = t.me?.uid;
  const toVote = uid ? t.polls.filter((p) => !p.closed && !p.votes[uid]).length : 0;

  return (
    <TripUI.Provider value={{ openExpense, openShare }}>
      <div className="flex-1 pb-24 md:pb-10">
        <header className="sticky top-0 z-30 border-b border-line/70 bg-white/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-3 sm:px-4">
            <Link href="/" className="btn-ghost btn-sm !px-2" aria-label="All trips">
              <ArrowLeft className="size-5" />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-[17px] font-extrabold tracking-tight">{t.trip.name}</h1>
                {closed && (
                  <span className="chip h-6 bg-ink/5 text-ink-2">
                    <Lock className="size-3" /> Closed
                  </span>
                )}
              </div>
              <div role="status" aria-live="polite">
                <SyncStatus online={online} pending={t.pending} />
              </div>
            </div>
            <AccountButton />
            <InstallButton />
            <button onClick={openShare} className="btn-soft btn-sm" aria-label="Invite people">
              <Share2 className="size-4" /> <span className="hidden sm:inline">Invite</span>
            </button>
          </div>
          <nav className="mx-auto hidden max-w-5xl gap-1 px-4 md:flex" aria-label="Trip sections">
            {TABS.map((tab) => (
              <Link
                key={tab.href}
                href={base + tab.href}
                aria-current={active(tab) ? "page" : undefined}
                className={clsx(
                  "relative flex items-center gap-2 border-b-2 px-3 pt-1 pb-3 text-sm font-semibold transition",
                  active(tab) ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink",
                )}
              >
                <tab.Icon className="size-4" /> {tab.label}
                {tab.href === "/people" && toVote > 0 && (
                  <span className="size-2 rounded-full bg-marigold-500" aria-label={`${toVote} poll to vote on`} />
                )}
              </Link>
            ))}
          </nav>
        </header>

        <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-3 pt-4 outline-none sm:px-4 sm:pt-6">
          {children}
        </main>

        {!closed && (path === base || path.startsWith(`${base}/expenses`)) && (
          <button
            onClick={() => openExpense()}
            className="btn-accent fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 h-14 rounded-2xl px-5 text-[15px] shadow-pop md:right-8 md:bottom-8"
          >
            <Plus className="size-5" /> Expense
          </button>
        )}

        <nav
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
          aria-label="Trip sections"
        >
          <div className="grid grid-cols-5">
            {TABS.map((tab) => (
              <Link
                key={tab.href}
                href={base + tab.href}
                aria-current={active(tab) ? "page" : undefined}
                className={clsx(
                  "relative flex flex-col items-center gap-1 py-2 text-[11px] font-semibold",
                  active(tab) ? "text-ink" : "text-ink-3",
                )}
              >
                <span
                  className={clsx(
                    "flex h-7 w-12 items-center justify-center rounded-full transition",
                    active(tab) && "bg-marigold-100",
                  )}
                >
                  <tab.Icon className={clsx("size-[20px]", active(tab) && "stroke-[2.4]")} />
                </span>
                {tab.label}
                {tab.href === "/people" && toVote > 0 && (
                  <span className="absolute top-1.5 right-[calc(50%-1.1rem)] size-2 rounded-full bg-marigold-500 ring-2 ring-white" />
                )}
              </Link>
            ))}
          </div>
        </nav>
      </div>
      <ExpenseSheet
        open={exp.open}
        expense={exp.expense}
        preset={exp.preset}
        onClose={() => setExp({ open: false, expense: null })}
      />
      <ShareSheet open={share} onClose={() => setShare(false)} />
    </TripUI.Provider>
  );
}

function SyncStatus({ online, pending }: { online: boolean; pending: boolean }) {
  if (!online)
    return (
      <p className="flex items-center gap-1 text-[12px] font-medium text-amber-600">
        <WifiOff className="size-3.5" aria-hidden /> Offline · changes will sync when you reconnect
      </p>
    );
  if (pending)
    return (
      <p className="flex items-center gap-1 text-[12px] font-medium text-ink-3">
        <CloudUpload className="size-3.5" aria-hidden /> Syncing…
      </p>
    );
  return (
    <p className="flex items-center gap-1 text-[12px] font-medium text-green-700">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-500 opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-green-500" />
      </span>
      Live
    </p>
  );
}
