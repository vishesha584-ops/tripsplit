"use client";
import clsx from "clsx";
import { BedDouble, CalendarX, ChevronRight, MapPin } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { DaySheet } from "@/components/day-sheet";
import { formatClock } from "@/lib/format";
import { PLAN_NAV, SubNav } from "@/components/sub-nav";
import { useTrip } from "@/components/trip-context";
import { EmptyState, MODE_META, formatDay } from "@/components/ui";
import { todayISO } from "@/lib/db";
import { buildItinerary, dayHeadline } from "@/lib/itinerary";
import { formatMoney } from "@/lib/money";

export default function DaysPage() {
  const { trip, stops, members, expenses, plans, tripId } = useTrip();
  const { days, undated } = useMemo(
    () => buildItinerary(trip!.startDate, trip!.endDate, stops, members, expenses),
    [trip, stops, members, expenses],
  );
  const today = todayISO();
  const todayRef = useRef<HTMLLIElement>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const openDay = days.find((d) => d.date === openDate) ?? null; // always the live version
  const cur = trip!.currency;

  useEffect(() => {
    todayRef.current?.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
  }, []);

  const noDates = stops.length > 0 && undated.length === stops.length && plans.length === 0;

  return (
    <div className="mx-auto max-w-2xl">
      <SubNav items={PLAN_NAV} />
      <div className="mb-5">
        <h2 className="font-display text-2xl font-bold">Day by day</h2>
        <p className="mt-0.5 text-sm text-ink-2">
          Tap a day to see its full schedule, add plans and get ideas. Everyone sees changes live.
        </p>
      </div>

      {noDates ? (
        <div className="rounded-2xl bg-white ring-1 ring-line">
          <EmptyState
            icon={<CalendarX className="size-8" />}
            title="Add times to your stops"
            body="Set when you arrive and leave each stop, and each day fills in here."
            action={
              <Link href={`/trip/${tripId}/route`} className="btn-primary">
                Go to route
              </Link>
            }
          />
        </div>
      ) : (
        <ol className="space-y-3">
          {days.map((d) => {
            const isToday = d.date === today;
            const past = d.date < today;
            const dayPlans = plans.filter((p) => p.date === d.date);
            const travel = d.events.find((e) => e.kind === "travel");
            // A peek at the day: timed items first, travel and plans together.
            const peek = [
              ...d.events
                .filter((e) => e.kind === "leave" || e.kind === "arrive")
                .map((e) => ({
                  t: e.time,
                  text: e.kind === "leave" ? `Leave ${e.stop.name}` : `Arrive in ${e.stop.name}`,
                })),
              ...dayPlans.map((p) => ({ t: p.time, text: p.title })),
            ].sort((a, b) => (a.t ?? "99").localeCompare(b.t ?? "99"));
            return (
              <li key={d.date} ref={isToday ? todayRef : undefined}>
                <button
                  onClick={() => setOpenDate(d.date)}
                  className={clsx(
                    "group w-full rounded-2xl bg-white p-4 text-left ring-1 transition hover:shadow-card sm:p-5",
                    isToday ? "ring-2 ring-marigold-400" : "ring-line hover:ring-ink/20",
                  )}
                >
                  <div className="flex items-start gap-4">
                    {/* Day number: the calendar page */}
                    <span
                      className={clsx(
                        "flex w-12 shrink-0 flex-col items-center rounded-xl py-1.5",
                        isToday ? "bg-marigold-500 text-ink" : past ? "bg-surface text-ink-3" : "bg-ink text-white",
                      )}
                    >
                      <span className="text-[10px] leading-none font-semibold">Day</span>
                      <span className="font-display text-2xl leading-tight font-bold tnum">{d.dayNo}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-xs font-semibold text-ink-3">
                        {formatDay(d.date, { weekday: "short", day: "numeric", month: "short" })}
                        {isToday && (
                          <span className="chip h-5 bg-marigold-100 px-2 text-[10px] text-marigold-700">Today</span>
                        )}
                      </span>
                      <span className="block font-display text-lg leading-snug font-bold">{dayHeadline(d)}</span>
                      {travel && travel.kind === "travel" && (
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-2">
                          {(() => {
                            const M = MODE_META[travel.mode];
                            return <M.Icon className="size-3.5" style={{ color: M.color }} />;
                          })()}
                          {MODE_META[travel.mode].label.split(" /")[0]}
                          {travel.minutes ? `, ${Math.floor(travel.minutes / 60)}h ${travel.minutes % 60}m` : ""}
                        </span>
                      )}
                    </span>
                    <ChevronRight className="mt-6 size-5 shrink-0 text-ink-3 transition group-hover:translate-x-0.5" />
                  </div>

                  {peek.length > 0 && (
                    <ul className="mt-3 space-y-1 pl-16">
                      {peek.slice(0, 3).map((x, i) => (
                        <li key={i} className="flex items-center gap-2 text-[13px]">
                          <span className="w-14 shrink-0 text-xs font-semibold text-ink-3 tnum">
                            {x.t ? formatClock(x.t) : ""}
                          </span>
                          <span className="truncate font-medium text-ink">{x.text}</span>
                        </li>
                      ))}
                      {peek.length > 3 && (
                        <li className="text-xs font-semibold text-brand-600">+{peek.length - 3} more</li>
                      )}
                    </ul>
                  )}

                  <span className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-2.5 pl-16 text-xs text-ink-2">
                    {dayPlans.length > 0 ? (
                      <span>
                        {dayPlans.length} {dayPlans.length === 1 ? "plan" : "plans"}
                      </span>
                    ) : (
                      <span className="text-brand-600">Nothing planned yet</span>
                    )}
                    {d.spend > 0 && (
                      <span className="font-semibold text-ink tnum">{formatMoney(d.spend, cur)} spent</span>
                    )}
                    {d.overnight && (
                      <span className="flex items-center gap-1">
                        <BedDouble className="size-3.5 text-ink-3" /> {d.overnight.name}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {undated.length > 0 && !noDates && (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-white px-4 py-3 text-sm text-ink-2 ring-1 ring-line">
          <MapPin className="mt-0.5 size-4 shrink-0 text-ink-3" />
          <span>
            Not on a day yet: {undated.map((s) => s.name).join(", ")}.{" "}
            <Link href={`/trip/${tripId}/route`} className="font-semibold text-brand-600">
              Add times
            </Link>
          </span>
        </p>
      )}

      <DaySheet day={openDay} onClose={() => setOpenDate(null)} />
    </div>
  );
}
