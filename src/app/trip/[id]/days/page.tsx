"use client";
import clsx from "clsx";
import { BedDouble, CalendarX, MapPin, MoveRight, UserRoundMinus, UserRoundPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { PLAN_NAV, SubNav } from "@/components/sub-nav";
import { useTrip } from "@/components/trip-context";
import { Avatar, EmptyState, MODE_META, formatDay } from "@/components/ui";
import { todayISO } from "@/lib/db";
import { formatDuration } from "@/lib/geo";
import { buildItinerary, type ItineraryEvent } from "@/lib/itinerary";
import { formatMoney } from "@/lib/money";

const clock = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

export default function DaysPage() {
  const { trip, stops, members, expenses, tripId } = useTrip();
  const { days, undated } = useMemo(() => buildItinerary(trip!.startDate, trip!.endDate, stops, members, expenses), [trip, stops, members, expenses]);
  const today = todayISO();
  const todayRef = useRef<HTMLLIElement>(null);
  const cur = trip!.currency;

  // Open on today during the trip.
  useEffect(() => {
    todayRef.current?.scrollIntoView({ block: "start", behavior: "instant" as ScrollBehavior });
  }, []);

  const noDates = stops.length > 0 && undated.length === stops.length;

  return (
    <div className="mx-auto max-w-2xl">
      <SubNav items={PLAN_NAV} />
      <div className="mb-5">
        <h2 className="font-display text-2xl font-bold">Day by day</h2>
        <p className="mt-0.5 text-sm text-ink-2">
          {days.length} days, {formatDay(trip!.startDate)} to {formatDay(trip!.endDate)}. Built from your route times, who&apos;s on the trip and what was spent.
        </p>
      </div>

      {noDates ? (
        <div className="rounded-2xl bg-white ring-1 ring-line">
          <EmptyState
            icon={<CalendarX className="size-8" />}
            title="Add times to your stops"
            body="Set when you arrive and leave each stop, and each day fills in here."
            action={<Link href={`/trip/${tripId}/route`} className="btn-primary">Go to route</Link>}
          />
        </div>
      ) : (
        <ol className="space-y-3">
          {days.map((d) => {
            const isToday = d.date === today;
            const past = d.date < today;
            return (
              <li
                key={d.date}
                ref={isToday ? todayRef : undefined}
                className={clsx("scroll-mt-32 rounded-2xl bg-white ring-1 transition", isToday ? "ring-2 ring-marigold-400" : "ring-line", past && !isToday && "opacity-75")}
              >
                <div className="flex items-baseline gap-3 px-4 pt-4 sm:px-5">
                  <span className="font-display text-[28px] font-bold leading-none tnum text-ink">{d.dayNo}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">
                      {formatDay(d.date, { weekday: "long", day: "numeric", month: "short" })}
                      {isToday && <span className="chip ml-2 h-5 bg-marigold-500 px-2 text-[10px] text-ink">Today</span>}
                    </span>
                    {d.overnight && <span className="block text-xs text-ink-3">Night in {d.overnight.name}</span>}
                  </span>
                  {d.spend > 0 && <span className="text-sm font-bold tnum">{formatMoney(d.spend, cur)}</span>}
                </div>

                <ul className="mt-3 px-4 pb-1 sm:px-5">
                  {d.events.length === 0 && <li className="pb-3 text-sm text-ink-3">{d.overnight ? `Free day in ${d.overnight.name}` : "Nothing planned yet"}</li>}
                  {d.events.map((e, i) => (
                    <Event key={i} e={e} last={i === d.events.length - 1} />
                  ))}
                </ul>

                {d.expenses.length > 0 && (
                  <Link
                    href={`/trip/${tripId}/expenses`}
                    className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-xs text-ink-2 transition hover:bg-surface/60 sm:px-5"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {d.expenses.length} {d.expenses.length === 1 ? "expense" : "expenses"}: {d.expenses.slice(0, 3).map((x) => x.title).join(", ")}
                      {d.expenses.length > 3 ? " and more" : ""}
                    </span>
                    <MoveRight className="size-3.5 shrink-0 text-ink-3" />
                  </Link>
                )}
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
            <Link href={`/trip/${tripId}/route`} className="font-semibold text-brand-600">Add times</Link>
          </span>
        </p>
      )}
    </div>
  );
}

/** One line of the day: a dot on a thin line, like the route's transit line. */
function Event({ e, last }: { e: ItineraryEvent; last: boolean }) {
  const { memberById } = useTrip();
  if (e.kind === "travel") {
    const M = MODE_META[e.mode];
    return (
      <li className="relative flex items-center gap-3 py-1 pl-[3px]">
        <span className="h-7 w-[5px] shrink-0 rounded-full" style={{ background: M.color }} aria-hidden />
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-2">
          <M.Icon className="size-3.5" style={{ color: M.color }} /> {M.label.split(" /")[0]}
          {e.minutes ? (
            <span className="font-medium text-ink-3 tnum">
              {e.estimate ? "about " : ""}
              {formatDuration(e.minutes)}, {e.km?.toLocaleString("en-IN")} km
            </span>
          ) : null}
        </span>
      </li>
    );
  }
  const row = (icon: React.ReactNode, text: React.ReactNode, time?: string | null, sub?: string | null) => (
    <li className={clsx("flex items-start gap-3", last ? "pb-4" : "pb-2.5")}>
      <span className="mt-0.5 flex size-[11px] shrink-0 items-center justify-center">{icon}</span>
      <span className="min-w-0 flex-1 -mt-1">
        <span className="block text-[15px] font-semibold leading-snug">{text}</span>
        {sub && <span className="block truncate text-xs text-ink-3">{sub}</span>}
      </span>
      {time && <span className="-mt-0.5 text-xs font-semibold text-ink-2 tnum">{clock(time)}</span>}
    </li>
  );
  const dot = (filled: boolean) => <span className={clsx("size-[11px] rounded-full border-[3px] border-ink", filled ? "bg-ink" : "bg-white")} />;
  switch (e.kind) {
    case "arrive":
      return row(dot(true), <>Arrive in {e.stop.name}</>, e.time, e.stop.notes || e.stop.stayNote);
    case "leave":
      return row(dot(false), <>Leave {e.stop.name}</>, e.time);
    case "stay":
      return row(<BedDouble className="size-4 text-brand-600" />, <>In {e.stop.name}</>, null, e.stop.notes || null);
    case "join":
      return row(
        <UserRoundPlus className="size-4 text-pos" />,
        <span className="inline-flex items-center gap-1.5">
          <Avatar member={memberById[e.member.id]} size={18} /> {e.member.name} joins the trip
        </span>,
        null,
        "Charged for expenses from today",
      );
    case "lastDay":
      return row(<UserRoundMinus className="size-4 text-neg" />, <>{e.member.name}&apos;s last day</>, null, "Not charged for expenses after today");
  }
}
