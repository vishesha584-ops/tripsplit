"use client";
// Home: only what matters right now. Where the trip stands (the ticket), what's next, what needs
// you, and the latest spending. Everything else lives in its own tab.
import clsx from "clsx";
import { ArrowRight, CalendarDays, Lock } from "lucide-react";
import Link from "next/link";
import { useLedger } from "@/components/balances";
import { PollCard } from "@/components/polls";
import { useTrip } from "@/components/trip-context";
import { useTripUI } from "@/components/trip-ui";
import { UpNext } from "@/components/up-next";
import { useLegs } from "@/components/use-legs";
import { Avatar, CATEGORY_META, MODE_META, dayNumber, formatDay } from "@/components/ui";
import { todayISO } from "@/lib/db";
import { dateRange } from "@/lib/engine";
import { formatMoney } from "@/lib/money";

export default function Home() {
  const { trip, members, stops, expenses, me, tripId, polls, memberById } = useTrip();
  const { openExpense } = useTripUI();
  const { ledger, transfers } = useLedger();
  useLegs(tripId, stops); // keeps travel times and km filled in for the ticket
  const cur = trip!.currency;
  const base = `/trip/${tripId}`;
  const closed = trip!.status === "closed";

  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const myNet = me ? (ledger[me.id]?.net ?? 0) : 0;
  const nights = dateRange(trip!.startDate, trip!.endDate).length - 1;
  const km = stops.reduce((s, x) => s + (x.leg?.km ?? 0), 0);
  const today = todayISO();
  const dayNo = dayNumber(trip!.startDate, today);
  const status = closed
    ? "Closed"
    : today < trip!.startDate
      ? `Starts in ${-dayNo + 1} ${-dayNo + 1 === 1 ? "day" : "days"}`
      : today > trip!.endDate
        ? "Trip finished"
        : `Day ${dayNo} of ${nights + 1}`;

  // Needs you: an open poll (yours to vote first) and what you owe.
  const uid = me?.uid;
  const openPolls = uid
    ? polls.filter((p) => !p.closed).sort((a, b) => Number(!!a.votes[uid]) - Number(!!b.votes[uid]))
    : [];
  const myPays = me ? transfers.filter((t) => t.from === me.id) : [];

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {/* The boarding pass: the trip at a glance, your money below the tear */}
      <section className="ticket p-5 text-white [--tear:60%] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-1.5 text-white/70">
            <CalendarDays className="size-4" /> {formatDay(trip!.startDate)} to {formatDay(trip!.endDate)}
          </span>
          <span className="chip h-6 bg-marigold-500 text-ink">
            {closed && <Lock className="size-3" />} {status}
          </span>
        </div>

        <Link href={`${base}/route`} className="mt-5 block" aria-label="Open the route">
          <ol className="flex [scrollbar-width:none] items-start overflow-x-auto pb-1">
            {stops.map((s, i) => {
              const M = s.modeFromPrev ? MODE_META[s.modeFromPrev] : null;
              return (
                <li key={s.id} className="relative flex min-w-[60px] flex-1 flex-col items-center">
                  {i > 0 && (
                    <span
                      className="absolute top-[9px] right-1/2 flex h-1.5 w-full items-center justify-center rounded-full bg-marigold-500"
                      aria-hidden
                    >
                      {M && (
                        <span className="flex size-6 items-center justify-center rounded-full bg-ink ring-2 ring-marigold-500">
                          <M.Icon className="size-3.5 text-marigold-300" />
                        </span>
                      )}
                    </span>
                  )}
                  <span
                    className={clsx(
                      "relative z-10 rounded-full border-4 border-white bg-ink",
                      i === 0 || i === stops.length - 1 ? "size-6" : "mt-0.5 size-5",
                    )}
                  />
                  <span className="mt-2 max-w-[84px] truncate text-[12px] font-semibold">{s.name}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-center text-xs text-white/60">
            {[
              `${stops.length} stops`,
              km ? `${km.toLocaleString("en-IN")} km` : null,
              `${nights} ${nights === 1 ? "night" : "nights"}`,
              `${members.length} people`,
            ]
              .filter(Boolean)
              .join("   ·   ")}
          </p>
        </Link>

        {/* Below the tear: the one number people open the app for */}
        <Link
          href={`${base}/balances`}
          aria-label="Open settle up"
          className="mt-7 flex items-end justify-between gap-4 border-t-2 border-dashed border-white/20 pt-5"
        >
          <span>
            <span className="block text-sm text-white/60">
              {myNet > 0 ? "You get back" : myNet < 0 ? "You owe" : "Your balance"}
            </span>
            <span
              className={clsx(
                "block font-display text-[34px] leading-tight font-bold tnum",
                myNet > 0 ? "text-[#7ee2a8]" : myNet < 0 ? "text-[#ffa8a8]" : "",
              )}
            >
              {myNet === 0 ? "All square" : `${myNet > 0 ? "+" : "−"}${formatMoney(Math.abs(myNet), cur)}`}
            </span>
          </span>
          <span className="text-right">
            <span className="block text-xs text-white/60">Group spend</span>
            <span className="block text-lg font-bold tnum">{formatMoney(total, cur)}</span>
          </span>
        </Link>
      </section>

      <UpNext />

      {/* Needs you: only when there is something to do */}
      {openPolls.slice(0, 1).map((p) => (
        <PollCard key={p.id} poll={p} compact />
      ))}
      {openPolls.length > 1 && (
        <Link href={`${base}/people#polls`} className="block px-1 text-sm font-semibold text-brand-600">
          {openPolls.length - 1} more open {openPolls.length - 1 === 1 ? "poll" : "polls"}
        </Link>
      )}
      {myPays.map((t) => (
        <Link
          key={t.to}
          href={`${base}/balances`}
          className="flex items-center gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-line transition hover:ring-ink/30"
        >
          <Avatar member={memberById[t.to]} size={34} />
          <span className="min-w-0 flex-1 text-sm">
            Pay <b>{memberById[t.to]?.name}</b> <b className="tnum">{formatMoney(t.amount, cur)}</b>
          </span>
          <span className="text-sm font-semibold text-brand-600">Settle up</span>
        </Link>
      ))}

      {/* Latest spending: three rows, the rest is one tap away */}
      <section className="rounded-2xl bg-white ring-1 ring-line">
        <div className="flex items-center justify-between px-4 pt-4 pb-1 sm:px-5">
          <h2 className="text-sm font-semibold text-ink-2">Latest spending</h2>
          <Link href={`${base}/expenses`} className="flex items-center gap-1 text-sm font-semibold text-brand-600">
            All {expenses.length} <ArrowRight className="size-4" />
          </Link>
        </div>
        {expenses.length === 0 ? (
          <div className="px-4 pt-1 pb-4 sm:px-5">
            <p className="text-sm text-ink-2">Nothing spent yet.</p>
            {!closed && (
              <button className="btn-primary mt-3 btn-sm" onClick={() => openExpense()}>
                Add the first expense
              </button>
            )}
          </div>
        ) : (
          <ul className="px-2 pb-2">
            {expenses.slice(0, 3).map((e) => {
              const C = CATEGORY_META[e.category];
              const payer = memberById[e.paidBy];
              return (
                <li key={e.id}>
                  <button
                    onClick={() => openExpense(e)}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-surface"
                  >
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                      style={{ background: C.bg }}
                    >
                      <C.Icon className="size-4" style={{ color: C.color }} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{e.title}</span>
                      <span className="text-xs text-ink-3">
                        {payer?.id === me?.id ? "You" : (payer?.name ?? "Someone")} paid, {formatDay(e.date)}
                      </span>
                    </span>
                    <span className="text-sm font-bold tnum">{formatMoney(e.amount, cur)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
