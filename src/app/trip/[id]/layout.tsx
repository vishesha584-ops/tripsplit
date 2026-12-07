"use client";
import clsx from "clsx";
import { ArrowLeft, ChartPie, CloudCheck, CloudUpload, House, Lock, Plus, Receipt, Route, Share2, Users, WifiOff } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { TripUI } from "@/components/trip-ui";
import { AccountButton } from "@/components/brand";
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
  { href: "", label: "Overview", Icon: House },
  { href: "/route", label: "Route", Icon: Route },
  { href: "/expenses", label: "Expenses", Icon: Receipt },
  { href: "/people", label: "People", Icon: Users },
  { href: "/summary", label: "Summary", Icon: ChartPie },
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
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

function Shell({ children }: { children: React.ReactNode }) {
  const t = useTrip();
  const path = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const online = useOnline();
  const base = `/trip/${t.tripId}`;
  const [exp, setExp] = useState<{ open: boolean; expense: Expense | null; preset?: Partial<Expense> }>({ open: false, expense: null });
  // Freshly created trips land with ?invite=1 so the share sheet opens straight away.
  const [share, setShare] = useState(() => search.get("invite") === "1");
  const hasInvite = search.get("invite") === "1";
  useEffect(() => {
    if (hasInvite) router.replace(base);
  }, [hasInvite, router, base]);

  const openExpense = useCallback((e?: Expense | null, preset?: Partial<Expense>) => setExp({ open: true, expense: e ?? null, preset }), []);
  const openShare = useCallback(() => setShare(true), []);

  if (t.notFound) return <ErrorState title="Trip not found" body="It may have been deleted, or the link is wrong." action={<Link href="/" className="btn-primary">Go home</Link>} />;
  if (t.error && !t.trip) return <ErrorState body={t.error} action={<button className="btn-primary" onClick={() => location.reload()}>Retry</button>} />;
  if (t.loading || !t.trip) return <LoadingShell />;
  if (t.notMember) return <JoinGate />;

  const closed = t.trip.status === "closed";
  const active = (href: string) => (href === "" ? path === base : path.startsWith(base + href));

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
              <SyncStatus online={online} pending={t.pending} />
            </div>
            <AccountButton />
            <button onClick={openShare} className="btn-soft btn-sm">
              <Share2 className="size-4" /> <span className="hidden sm:inline">Invite</span>
            </button>
          </div>
          <nav className="mx-auto hidden max-w-5xl gap-1 px-4 md:flex" aria-label="Trip sections">
            {TABS.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={base + href}
                className={clsx(
                  "flex items-center gap-2 border-b-2 px-3 pb-3 pt-1 text-sm font-semibold transition",
                  active(href) ? "border-brand-600 text-brand-700" : "border-transparent text-ink-2 hover:text-ink",
                )}
              >
                <Icon className="size-4" /> {label}
              </Link>
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-5xl px-3 pt-4 sm:px-4 sm:pt-6">{children}</main>

        {!closed && (
          <button
            onClick={() => openExpense()}
            className="btn-accent fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 h-14 rounded-2xl px-5 text-[15px] shadow-pop md:bottom-8 md:right-8"
          >
            <Plus className="size-5" /> Expense
          </button>
        )}

        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Trip sections">
          <div className="grid grid-cols-5">
            {TABS.map(({ href, label, Icon }) => (
              <Link key={href} href={base + href} className={clsx("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold", active(href) ? "text-brand-700" : "text-ink-3")}>
                <Icon className={clsx("size-[22px]", active(href) && "stroke-[2.4]")} />
                {label}
              </Link>
            ))}
          </div>
        </nav>
      </div>
      <ExpenseSheet open={exp.open} expense={exp.expense} preset={exp.preset} onClose={() => setExp({ open: false, expense: null })} />
      <ShareSheet open={share} onClose={() => setShare(false)} />
    </TripUI.Provider>
  );
}

function SyncStatus({ online, pending }: { online: boolean; pending: boolean }) {
  if (!online)
    return (
      <p className="flex items-center gap-1 text-[12px] font-medium text-amber-600">
        <WifiOff className="size-3.5" /> Offline · changes will sync when you reconnect
      </p>
    );
  if (pending)
    return (
      <p className="flex items-center gap-1 text-[12px] font-medium text-ink-3">
        <CloudUpload className="size-3.5" /> Syncing…
      </p>
    );
  return (
    <p className="flex items-center gap-1 text-[12px] font-medium text-green-700">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-500 opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-green-500" />
      </span>
      <CloudCheck className="hidden" /> Live · synced
    </p>
  );
}
