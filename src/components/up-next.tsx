"use client";
// "Up next": the single most useful thing on a trip, like a travel app's lock-screen widget.
// The next timed item from the route (leave / arrive) or the group's day plans, with a countdown.
import { ArrowRight, MapPin } from "lucide-react";
import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { buildItinerary, currentStopIndex } from "@/lib/itinerary";
import { formatClock } from "@/lib/format";
import { useTrip } from "./trip-context";
import { MODE_META, formatDay } from "./ui";

// A clock that ticks once a minute (stable value within the minute, so renders stay pure).
const subscribe = (cb: () => void) => {
  const id = setInterval(cb, 30_000);
  return () => clearInterval(id);
};
const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000;
function useNow() {
  return useSyncExternalStore(subscribe, minuteNow, () => 0);
}

const localISO = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    time: `${p(d.getHours())}:${p(d.getMinutes())}`,
  };
};

function countdown(fromMs: number, date: string, time: string) {
  const at = new Date(`${date}T${time}:00`).getTime();
  const mins = Math.round((at - fromMs) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `in ${mins} min`;
  if (mins < 24 * 60) return `in ${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m` : ""}`.trim();
  const days = Math.round(mins / (24 * 60));
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

interface Item {
  date: string;
  time: string;
  title: string;
  sub?: string;
}

export function UpNext() {
  const { trip, stops, members, expenses, plans, tripId } = useTrip();
  const now = useNow();
  const { days } = useMemo(
    () => buildItinerary(trip!.startDate, trip!.endDate, stops, members, expenses),
    [trip, stops, members, expenses],
  );

  // Every timed thing on the trip, in order.
  const items = useMemo(() => {
    const out: Item[] = [];
    for (const d of days)
      for (const e of d.events) {
        if (!e.time) continue;
        if (e.kind === "leave") {
          const travel = d.events.find((x) => x.kind === "travel" && x.from.id === e.stop.id);
          const M = travel && travel.kind === "travel" ? MODE_META[travel.mode] : null;
          out.push({
            date: d.date,
            time: e.time,
            title: `Leave ${e.stop.name}`,
            sub: travel && travel.kind === "travel" && M ? `${M.label.split(" /")[0]} to ${travel.to.name}` : undefined,
          });
        }
        if (e.kind === "arrive") out.push({ date: d.date, time: e.time, title: `Arrive in ${e.stop.name}` });
      }
    for (const p of plans)
      if (p.time) out.push({ date: p.date, time: p.time, title: p.title, sub: p.note ?? undefined });
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }, [days, plans]);

  if (!now || !trip || trip.status === "closed") return null;
  const { date: today, time: nowTime } = localISO(now);
  if (today > trip.endDate) return null;
  const upcoming = items.filter((i) => i.date + i.time >= today + nowTime);
  const next = upcoming[0];
  const then = upcoming[1];
  const here = currentStopIndex(stops, today);
  if (!next && !here) return null;

  return (
    <section className="rounded-2xl bg-white p-4 ring-1 ring-line sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink-2">
          Up next{next ? <span className="text-marigold-700">, {countdown(now, next.date, next.time)}</span> : null}
        </h2>
        {here && (
          <span className="flex items-center gap-1 text-xs font-semibold text-ink-2">
            <MapPin className="size-3.5 text-marigold-600" /> {here.label === "Next up" ? "Heading to" : "In"}{" "}
            {stops[here.idx].name}
          </span>
        )}
      </div>
      {next ? (
        <Link href={`/trip/${tripId}/days`} className="group mt-2 flex items-start gap-4">
          <span className="shrink-0 pt-1 text-right">
            <span className="block font-display text-2xl leading-none font-bold tnum">
              {formatClock(next.time).replace(/ (am|pm)/, "")}
            </span>
            <span className="text-[11px] font-semibold text-ink-3">
              {formatClock(next.time).slice(-2)}
              {next.date !== today ? `, ${formatDay(next.date)}` : ""}
            </span>
          </span>
          <span className="min-w-0 flex-1 border-l-2 border-marigold-400 pl-4">
            <span className="block font-display text-xl leading-snug font-bold">{next.title}</span>
            {next.sub && <span className="block truncate text-sm text-ink-2">{next.sub}</span>}
            {then && (
              <span className="mt-1.5 block truncate text-xs text-ink-3">
                Then {formatClock(then.time)}
                {then.date !== next.date ? ` ${formatDay(then.date)}` : ""}: {then.title}
              </span>
            )}
          </span>
          <ArrowRight className="mt-2 size-4 shrink-0 text-ink-3 transition group-hover:translate-x-0.5" />
        </Link>
      ) : (
        <p className="mt-2 text-sm text-ink-2">
          Nothing else planned with a time.{" "}
          <Link href={`/trip/${tripId}/days`} className="font-semibold text-brand-600">
            Plan the day
          </Link>
        </p>
      )}
    </section>
  );
}
