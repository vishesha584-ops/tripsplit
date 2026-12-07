"use client";
import { ArrowRight, BedDouble, Check, UserRoundMinus, UserRoundPlus } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { todayISO } from "@/lib/db";
import { formatDuration } from "@/lib/geo";
import { buildItinerary, type ItineraryEvent } from "@/lib/itinerary";
import { formatMoney } from "@/lib/money";
import { useTrip } from "./trip-context";
import { MODE_META } from "./ui";

const clock = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

function line(e: ItineraryEvent): { icon: React.ReactNode; text: string; time: string } | null {
  switch (e.kind) {
    case "leave":
      return { icon: <span className="size-2.5 rounded-full border-2 border-ink bg-white" />, text: `Leave ${e.stop.name}`, time: clock(e.time) };
    case "arrive":
      return { icon: <span className="size-2.5 rounded-full bg-ink" />, text: `Arrive in ${e.stop.name}`, time: clock(e.time) };
    case "travel": {
      const M = MODE_META[e.mode];
      return { icon: <M.Icon className="size-3.5" style={{ color: M.color }} />, text: `${M.label.split(" /")[0]}${e.minutes ? `, ${formatDuration(e.minutes)}` : ""}`, time: "" };
    }
    case "stay":
      return { icon: <BedDouble className="size-3.5 text-brand-600" />, text: `In ${e.stop.name}`, time: "" };
    case "join":
      return { icon: <UserRoundPlus className="size-3.5 text-pos" />, text: `${e.member.name} joins`, time: "" };
    case "lastDay":
      return { icon: <UserRoundMinus className="size-3.5 text-neg" />, text: `${e.member.name}'s last day`, time: "" };
  }
}

/** What's happening today, during the trip. Hidden before and after it. */
export function TodayCard() {
  const { trip, stops, members, expenses, tripId, plans } = useTrip();
  const today = todayISO();
  const day = useMemo(
    () => buildItinerary(trip!.startDate, trip!.endDate, stops, members, expenses).days.find((d) => d.date === today) ?? null,
    [trip, stops, members, expenses, today],
  );
  if (!day || trip!.status === "closed") return null;
  // Travel from the route plus the group's own plans for today, in time order.
  const items = [
    ...day.events.map((e) => ({ t: e.time ?? (e.kind === "stay" ? "00:00" : "99:99"), it: line(e) })),
    ...plans
      .filter((p) => p.date === today)
      .map((p) => ({
        t: p.time ?? "99:99",
        it: { icon: <Check className={p.done ? "size-3.5 text-pos" : "size-3.5 text-line"} strokeWidth={3} />, text: p.title, time: p.time ? clock(p.time) : "" },
      })),
  ]
    .sort((a, b) => a.t.localeCompare(b.t))
    .map((x) => x.it)
    .filter(Boolean) as NonNullable<ReturnType<typeof line>>[];

  return (
    <section className="rounded-2xl bg-white p-4 ring-1 ring-line sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-bold">
          Today <span className="font-medium text-ink-3">Day {day.dayNo}</span>
        </h2>
        <Link href={`/trip/${tripId}/days`} className="flex items-center gap-1 text-sm font-semibold text-brand-600">
          Day by day <ArrowRight className="size-4" />
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">{day.overnight ? `A free day in ${day.overnight.name}.` : "Nothing planned for today yet."}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.slice(0, 6).map((it, i) => (
            <li key={i} className="flex items-center gap-3 text-sm">
              <span className="flex w-4 shrink-0 justify-center">{it.icon}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{it.text}</span>
              {it.time && <span className="text-xs font-semibold text-ink-2 tnum">{it.time}</span>}
            </li>
          ))}
        </ul>
      )}
      {day.spend > 0 && (
        <p className="mt-3 border-t border-line pt-2.5 text-xs text-ink-2">
          Spent today: <b className="text-ink tnum">{formatMoney(day.spend, trip!.currency)}</b> across {day.expenses.length} {day.expenses.length === 1 ? "expense" : "expenses"}
        </p>
      )}
    </section>
  );
}
