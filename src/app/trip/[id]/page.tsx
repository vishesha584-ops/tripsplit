"use client";
import clsx from "clsx";
import { Activity as ActivityIcon, ArrowRight, CalendarDays, Lock, Receipt, Route, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { RouteOverview } from "@/components/route-overview";
import { BalanceList, SettlementList, useLedger } from "@/components/balances";
import { useTrip } from "@/components/trip-context";
import { useTripUI } from "@/components/trip-ui";
import { AvatarStack, CATEGORY_META, EmptyState, MODE_META, dayNumber, formatDay, timeAgo } from "@/components/ui";
import { todayISO } from "@/lib/db";
import { dateRange } from "@/lib/engine";
import { formatMoney } from "@/lib/money";

export default function Overview() {
  const { trip, members, stops, expenses, activity, me, tripId } = useTrip();
  const { openExpense, openShare } = useTripUI();
  const { ledger } = useLedger();
  const days = useMemo(() => dateRange(trip!.startDate, trip!.endDate), [trip]);
  const [asOfIdx, setAsOfIdx] = useState<number | null>(null);
  const cur = trip!.currency;
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const myNet = me ? ledger[me.id]?.net ?? 0 : 0;
  const today = todayISO();
  const dayNo = dayNumber(trip!.startDate, today);
  const status = today < trip!.startDate ? `Starts in ${-dayNo + 1} day${-dayNo + 1 === 1 ? "" : "s"}` : today > trip!.endDate ? "Trip finished" : `Day ${dayNo} of ${days.length}`;
  const base = `/trip/${tripId}`;
  const asOf = asOfIdx === null ? undefined : days[asOfIdx];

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
          <div className="mt-8 grid grid-cols-2 gap-4 border-t-2 border-dashed border-white/20 pt-5">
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
          </div>
        </section>

        {/* Quick actions */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "Expenses", sub: `${expenses.length}`, href: `${base}/expenses`, Icon: Receipt },
            { label: "Stops", sub: `${stops.length}`, href: `${base}/route`, Icon: Route },
            { label: "People", sub: `${members.length}`, href: `${base}/people`, Icon: Users },
          ].map(({ label, sub, href, Icon }) => (
            <Link key={label} href={href} className="card flex flex-col gap-2 p-3 transition hover:-translate-y-0.5">
              <Icon className="size-5 text-brand-600" />
              <span>
                <span className="block text-xl font-extrabold tnum">{sub}</span>
                <span className="text-xs font-semibold text-ink-2">{label}</span>
              </span>
            </Link>
          ))}
        </div>

        <RouteOverview tripId={tripId} stops={stops} startDate={trip!.startDate} endDate={trip!.endDate} />

        {/* Balances */}
        <section className="card p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Balances</h2>
            <span className="text-xs font-semibold text-ink-3">{asOf ? `as of end of ${formatDay(asOf)} (Day ${asOfIdx! + 1})` : "live"}</span>
          </div>
          {days.length > 1 && (
            <div className="mt-3">
              <input
                type="range"
                min={0}
                max={days.length}
                value={asOfIdx === null ? days.length : asOfIdx}
                onChange={(e) => setAsOfIdx(Number(e.target.value) >= days.length ? null : Number(e.target.value))}
                className="w-full accent-brand-600"
                aria-label="Show balances as of trip day"
              />
              <div className="flex justify-between text-[11px] font-medium text-ink-3">
                <span>Day 1</span>
                <span>Running balance through the trip</span>
                <span>Now</span>
              </div>
            </div>
          )}
          <div className="mt-2">
            {members.length ? <BalanceList asOfDate={asOf} /> : null}
          </div>
        </section>

        <section className="card p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">Who pays whom</h2>
            <Link href={`${base}/summary`} className="flex items-center gap-1 text-sm font-semibold text-brand-600">
              Full summary <ArrowRight className="size-4" />
            </Link>
          </div>
          <SettlementList compact={trip!.status !== "closed"} />
        </section>
      </div>

      <aside className="min-w-0 space-y-4">
        <section className="card p-4">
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
              {expenses.slice(0, 5).map((e) => {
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
            <ul className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
              {activity.slice(0, 25).map((a) => (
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
        </section>
      </aside>
    </div>
  );
}
