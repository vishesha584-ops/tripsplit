"use client";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import {
  ArrowRight,
  Bus,
  CalendarDays,
  Car,
  HandCoins,
  MapPin,
  Plus,
  Route,
  Sparkles,
  TrainFront,
  Users,
  Wifi,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth";
import { AccountButton, Logo } from "@/components/brand";
import { SetupNotice } from "@/components/setup-notice";
import { EmptyState, NamePrompt, Skeleton, Spinner, formatDay } from "@/components/ui";
import { resolveJoinCode } from "@/lib/db";
import { createDemoTrip } from "@/lib/demo-seed";
import { db, firebaseConfigured } from "@/lib/firebase";
import type { Trip } from "@/lib/types";

export default function Home() {
  if (!firebaseConfigured) return <SetupNotice />;
  return <HomeInner />;
}

function HomeInner() {
  const router = useRouter();
  const { user, actor, name, error: authError } = useAuth();
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"demo" | "join" | null>(null);
  const [askName, setAskName] = useState<null | (() => void)>(null);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(
      query(collection(db(), "trips"), where("memberUids", "array-contains", user.uid)),
      (s) =>
        setTrips(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Trip, "id">) }))
            .sort((a, b) => b.createdAt - a.createdAt),
        ),
      () => setTrips([]),
    );
  }, [user]);

  const withName = (fn: () => void) => (name ? fn() : setAskName(() => fn));

  const startDemo = () =>
    withName(async () => {
      setBusy("demo");
      try {
        const id = await createDemoTrip({ uid: user!.uid, name: localStorage.getItem("ts_name") || actor!.name });
        toast.success("Demo trip ready. Open the share link in another browser to see live sync.");
        router.push(`/trip/${id}`);
      } catch (e) {
        toast.error((e as Error).message);
        setBusy(null);
      }
    });

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length < 4) return toast.error("Enter the 6-character join code");
    setBusy("join");
    try {
      const id = await resolveJoinCode(c);
      if (!id) {
        toast.error("No trip found with that code");
        setBusy(null);
        return;
      }
      router.push(`/trip/${id}`);
    } catch {
      toast.error("Couldn't look up the code. Check your connection.");
      setBusy(null);
    }
  };

  return (
    <div className="flex-1">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Logo />
          <AccountButton />
        </div>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-20 outline-none">
        <section className="mt-8 grid items-center gap-10 lg:mt-14 lg:grid-cols-[1.05fr_1fr]">
          <div className="max-w-xl">
            <h1 className="font-display text-[2.6rem] leading-[1.02] font-bold sm:text-6xl">
              Plan the route together. Settle up in the fewest payments.
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-2">
              One shared trip for the whole group: every stop and leg, every bill, and friends who join late or leave
              early. Each person pays only for the days they were there.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/new" className="btn-primary h-12 px-6 text-[15px]">
                <Plus className="size-5" /> Create a trip
              </Link>
              <button
                onClick={startDemo}
                disabled={busy === "demo" || !user}
                className="btn-accent h-12 px-6 text-[15px]"
              >
                {busy === "demo" ? <Spinner /> : <Sparkles className="size-5" />} Open the Rajasthan demo
              </button>
            </div>
            <p className="mt-4 flex items-center gap-1.5 text-sm text-ink-3">
              <Wifi className="size-4" /> Changes appear on everyone’s phone as they happen.
            </p>
          </div>
          <HeroTicket />
        </section>

        {authError && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{authError}</p>}

        <div className="mt-14 grid gap-6 lg:grid-cols-[1fr_360px]">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">Your trips</h2>
              <Link href="/new" className="btn-ghost btn-sm">
                <Plus className="size-4" /> New
              </Link>
            </div>
            {trips === null ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-32" />
                <Skeleton className="h-32" />
              </div>
            ) : trips.length === 0 ? (
              <div className="card">
                <EmptyState
                  icon={<Route className="size-8" />}
                  title="No trips yet"
                  body="Create a trip and invite friends, join one with a code, or explore the pre-filled Rajasthan demo."
                  action={
                    <button onClick={startDemo} className="btn-soft" disabled={busy === "demo"}>
                      <Sparkles className="size-4" /> Open demo trip
                    </button>
                  }
                />
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {trips.map((t) => (
                  <Link
                    key={t.id}
                    href={`/trip/${t.id}`}
                    className="group animate-in card p-4 transition hover:-translate-y-0.5 hover:shadow-pop"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-bold">{t.name}</h3>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-ink-2">
                          <MapPin className="size-3.5 shrink-0" /> {t.origin} → {t.destination}
                        </p>
                      </div>
                      <span
                        className={`chip ${t.status === "closed" ? "bg-ink/5 text-ink-2" : "bg-green-50 text-green-700"}`}
                      >
                        {t.status === "closed" ? "Settled" : "Active"}
                      </span>
                    </div>
                    <div className="mt-4 flex items-center justify-between text-sm text-ink-2">
                      <span className="flex items-center gap-1.5">
                        <CalendarDays className="size-4" /> {formatDay(t.startDate)} – {formatDay(t.endDate)}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Users className="size-4" /> {t.memberUids.length}
                      </span>
                    </div>
                    {t.isDemo && <span className="mt-3 chip bg-marigold-50 text-marigold-700">Demo</span>}
                  </Link>
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-4">
            <form onSubmit={join} className="card p-5">
              <h2 className="font-bold">Join a trip</h2>
              <p className="mt-1 text-sm text-ink-2">Got a code from a friend? Enter it here.</p>
              <div className="mt-4 flex gap-2">
                <input
                  className="input font-mono tracking-[0.3em] uppercase"
                  placeholder="ABC123"
                  value={code}
                  maxLength={8}
                  onChange={(e) => setCode(e.target.value.replace(/[^a-z0-9]/gi, ""))}
                  aria-label="Join code"
                />
                <button className="btn-primary px-4" disabled={busy === "join"} aria-label="Join">
                  {busy === "join" ? <Spinner /> : <ArrowRight className="size-5" />}
                </button>
              </div>
            </form>
            <div className="card p-5">
              <h2 className="font-bold">How it works</h2>
              <ul className="mt-3 space-y-3 text-sm">
                {[
                  [Route, "Plan the route", "Add stops and a travel mode for each leg."],
                  [Users, "Invite the group", "Share a link. People can join or leave mid-trip."],
                  [HandCoins, "Track & settle", "Log expenses in seconds and settle in the fewest payments."],
                ].map(([Icon, t, b], i) => {
                  const I = Icon as typeof Route;
                  return (
                    <li key={i} className="flex gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                        <I className="size-[18px]" />
                      </span>
                      <span>
                        <b className="block">{t as string}</b>
                        <span className="text-ink-2">{b as string}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>
        </div>
      </main>
      <NamePrompt
        open={!!askName}
        onClose={() => setAskName(null)}
        onDone={() => {
          const fn = askName;
          setAskName(null);
          fn?.();
        }}
      />
    </div>
  );
}

/* The hero is the product itself: a boarding pass with the route as a transit line,
   torn above the settlement it produces. */
function HeroTicket() {
  const stops = [
    { name: "Delhi", mode: null },
    { name: "Jaipur", mode: TrainFront },
    { name: "Ajmer", mode: Car },
    { name: "Pushkar", mode: Car },
    { name: "Udaipur", mode: Bus },
  ];
  return (
    <div className="relative mx-auto w-full max-w-md rotate-[-1.5deg] lg:max-w-none">
      <div className="ticket p-6 text-white [--tear:64%] sm:p-7">
        <div className="flex items-baseline justify-between">
          <p className="font-display text-2xl font-bold">Rajasthan Trip</p>
          <p className="text-sm text-white/60">6 days, 4 friends</p>
        </div>
        <ol className="mt-7 flex items-start justify-between" aria-label="Route">
          {stops.map((s, i) => (
            <li key={s.name} className="relative flex flex-1 flex-col items-center">
              {i > 0 && (
                <span
                  className="absolute top-[9px] right-1/2 flex h-1.5 w-full items-center justify-center rounded-full bg-marigold-500"
                  aria-hidden
                >
                  {s.mode && (
                    <span className="flex size-6 items-center justify-center rounded-full bg-ink ring-2 ring-marigold-500">
                      <s.mode className="size-3.5 text-marigold-300" />
                    </span>
                  )}
                </span>
              )}
              <span
                className={`relative z-10 rounded-full border-4 border-white bg-ink ${i === 0 || i === stops.length - 1 ? "size-6" : "mt-0.5 size-5"}`}
              />
              <span className="mt-2 text-[13px] font-semibold">{s.name}</span>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex gap-6 text-sm">
          <p>
            <span className="block text-white/55">Spent</span>
            <span className="font-display text-xl font-bold">₹27,580</span>
          </p>
          <p>
            <span className="block text-white/55">Neha joined</span>
            <span className="font-display text-xl font-bold">Day 4</span>
          </p>
        </div>
        <div className="mt-8 border-t-2 border-dashed border-white/20 pt-6">
          <p className="text-sm text-white/55">Settle up, 3 payments</p>
          <ul className="mt-2 space-y-1.5 text-[15px]">
            <li className="flex justify-between">
              <span>Karan pays Aman</span>
              <span className="font-semibold tnum">₹3,862</span>
            </li>
            <li className="flex justify-between">
              <span>Riya pays Aman</span>
              <span className="font-semibold tnum">₹2,877</span>
            </li>
            <li className="flex justify-between">
              <span>Riya pays Neha</span>
              <span className="font-semibold tnum">₹135</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
