"use client";
import clsx from "clsx";
import { Activity as ActivityIcon, CalendarDays, Lock, Receipt } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { RouteOverview } from "@/components/route-overview";
import { useLedger } from "@/components/balances";
import { PollCard } from "@/components/polls";
import { TodayCard } from "@/components/today-card";
import { useTrip } from "@/components/trip-context";
import { useTripUI } from "@/components/trip-ui";
import { Avatar, AvatarStack, CATEGORY_META, EmptyState, MODE_META, dayNumber, formatDay, timeAgo } from "@/components/ui";
import { todayISO } from "@/lib/db";
import { dateRange } from "@/lib/engine";
import { formatMoney } from "@/lib/money";

export default function Overview() {
  const { trip, members, stops, expenses, activity, me, tripId, polls, memberById } = useTrip();
  const { openExpense, openShare } = useTripUI();
  const { ledger, transfers } = useLedger();
  const days = useMemo(() => dateRange(trip!.startDate, trip!.endDate), [trip]);
  const [allActivity, setAllActivity] = useState(false);
  // Open polls stay on Home (unvoted first) until closed, so you see results come in after voting.
  const toVote = me?.uid ? polls.filter((p) => !p.closed).sort((a, b) => Number(!!a.votes[me.uid!]) - Number(!!b.votes[me.uid!])) : [];
  const myPays = me ? transfers.filter((t) => t.from === me.id) : [];
  const cur = trip!.currency;
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const myNet = me ? ledger[me.id]?.net ?? 0 : 0;
  const today = todayISO();
  const dayNo = dayNumber(trip!.startDate, today);
  const status = today < trip!.startDate ? `Starts in ${-dayNo + 1} day${-dayNo + 1 === 1 ? "" : "s"}` : today > trip!.endDate ? "Trip finished" : `Day ${dayNo} of ${days.length}`;
  const base = `/trip/${tripId}`;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        {/* Boarding pass: route on top, money below the tear */}
        <section className="ticket p-5 text-white sm:p-6 [--tear:58%]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-1.5 text-white/70">
              <CalendarDays className="size-4" /> {formatDay(trip!.startDate)} to {formatDay(trip!.endDate)}
            </span>
            <span className="chip h-6 bg-marigold-500 text-ink">{trip!.status === "closed" ? <><Lock className="size-3" /> Closed</> : status}</span>
          </div>
          <Link href={`${base}/route`} className="group mt-5 block" aria-label="Open route">
            <ol className="flex items-start overflow-x-auto pb-1 [scrollbar-width:none]">
              {stops.map((s, i) => {
                const M = s.modeFromPrev ? MODE_META[s.modeFromPrev] : null;
                return (
                  <li key={s.id} className="relative flex min-w-[62px] flex-1 flex-col items-center sm:min-w-[76px]">
                    {i > 0 && (
                      <span className="absolute right-1/2 top-[9px] flex h-1.5 w-full items-center justify-center rounded-full bg-marigold-500" aria-hidden>
                        {M && (
                          <span className="flex size-6 items-center justify-center rounded-full bg-ink ring-2 ring-marigold-500">
                            <M.Icon className="size-3.5 text-marigold-300" />
                          </span>
                        )}
                      </span>
                    )}
                    <span className={clsx("relative z-10 rounded-full border-4 border-white bg-ink", i === 0 || i === stops.length - 1 ? "size-6" : "mt-0.5 size-5")} />
                    <span className="mt-2 max-w-[86px] truncate text-[12px] font-semibold sm:text-[13px]">{s.name}</span>
                  </li>
                );
              })}
            </ol>
          </Link>
          <Link href={`${base}/balances`} aria-label="Open settle up" className="mt-8 grid grid-cols-2 gap-4 border-t-2 border-dashed border-white/20 pt-5">
            <div>
              <p className="text-sm text-white/60">Group spend</p>
              <p className="font-display mt-0.5 text-3xl font-bold tnum">{formatMoney(total, cur)}</p>
            </div>
            <div>
              <p className="text-sm text-white/60">{myNet > 0 ? "You get back" : myNet < 0 ? "You owe" : "Your balance"}</p>
              <p className={clsx("font-display mt-0.5 text-3xl font-bold tnum", myNet > 0 ? "text-[#7ee2a8]" : myNet < 0 ? "text-[#ffa8a8]" : "")}>
                {myNet === 0 ? "Settled" : formatMoney(Math.abs(myNet), cur)}
              </p>
            </div>
          </Link>
        </section>

        {/* Needs you: things only you can do, right here */}
        {(toVote.length > 0 || myPays.length > 0) && (
          <section aria-label="Needs you" className="space-y-2">
            {toVote.slice(0, 1).map((p) => (
              <PollCard key={p.id} poll={p} compact />
            ))}
            {toVote.length > 1 && (
              <Link href={`${base}/people#polls`} className="block px-1 text-sm font-semibold text-brand-600">
                {toVote.length - 1} more open {toVote.length - 1 === 1 ? "poll" : "polls"}
              </Link>
            )}
            {myPays.map((t) => (
              <Link key={t.to} href={`${base}/balances`} className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-line transition hover:ring-ink/30">
                <Avatar member={memberById[t.to]} size={34} />
                <span className="min-w-0 flex-1 text-sm">
                  You owe <b>{memberById[t.to]?.name}</b> <b className="tnum">{formatMoney(t.amount, cur)}</b>
                </span>
                <span className="text-sm font-semibold text-brand-600">Settle up</span>
              </Link>
            ))}
          </section>
        )}

        <TodayCard />

        <RouteOverview tripId={tripId} stops={stops} startDate={trip!.startDate} endDate={trip!.endDate} />
      </div>

      <aside className="min-w-0 space-y-4">
        <section className="card hidden p-4 lg:block">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Group</h2>
            <button onClick={openShare} className="text-sm font-semibold text-brand-600">Invite</button>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <AvatarStack members={members} max={6} size={34} />
            <span className="font-mono text-sm font-bold tracking-widest text-ink-2">{trip!.joinCode}</span>
          </div>
        </section>

        <section className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-bold">Latest expenses</h2>
            <Link href={`${base}/expenses`} className="text-sm font-semibold text-brand-600">All</Link>
          </div>
          {expenses.length === 0 ? (
            <EmptyState icon={<Receipt className="size-7" />} title="No expenses yet" body="Add the first one in a few taps." action={trip!.status === "open" ? <button className="btn-primary" onClick={() => openExpense()}>Add expense</button> : null} />
          ) : (
            <ul className="divide-y divide-line">
              {expenses.slice(0, 4).map((e) => {
                const C = CATEGORY_META[e.category];
                return (
                  <li key={e.id}>
                    <button onClick={() => openExpense(e)} className="flex w-full items-center gap-3 py-2.5 text-left">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl" style={{ background: C.bg }}>
                        <C.Icon className="size-4" style={{ color: C.color }} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{e.title}</span>
                        <span className="text-xs text-ink-3">{formatDay(e.date)}</span>
                      </span>
                      <span className="text-sm font-bold tnum">{formatMoney(e.amount, cur)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card p-4">
          <h2 className="mb-2 flex items-center gap-2 font-bold">
            <ActivityIcon className="size-4 text-brand-600" /> Activity
          </h2>
          {activity.length === 0 ? (
            <p className="py-4 text-center text-sm text-ink-3">Changes by anyone in the group show up here live.</p>
          ) : (
            <ul className="space-y-2.5">
              {activity.slice(0, allActivity ? 40 : 6).map((a) => (
                <li key={a.id} className="flex gap-2 text-sm animate-in">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-400" />
                  <span className="min-w-0">
                    <b>{a.by}</b> <span className="text-ink-2">{a.text}</span>
                    <span className="block text-[11px] text-ink-3">{timeAgo(a.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {activity.length > 6 && (
            <button className="mt-3 text-sm font-semibold text-brand-600" onClick={() => setAllActivity((v) => !v)}>
              {allActivity ? "Show less" : "Show more"}
            </button>
          )}
        </section>
      </aside>
    </div>
  );
}
