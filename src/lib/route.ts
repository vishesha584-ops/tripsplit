// Pure helpers for showing a route: trip totals and how long the group is at each stop.
import { dayNumber, formatDateTime } from "./format";
import type { Stop, TravelMode } from "./types";

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export interface RouteSummary {
  km: number;
  minutes: number;
  /** How many legs use each travel mode. */
  modes: Partial<Record<TravelMode, number>>;
}

/** Totals over the legs between stops (the first stop has no leg). */
export function routeSummary(stops: Stop[]): RouteSummary {
  const summary: RouteSummary = { km: 0, minutes: 0, modes: {} };
  for (const s of stops.slice(1)) {
    summary.km += s.leg?.km ?? 0;
    summary.minutes += s.leg?.minutes ?? 0;
    if (s.modeFromPrev) summary.modes[s.modeFromPrev] = (summary.modes[s.modeFromPrev] ?? 0) + 1;
  }
  return summary;
}

/** "5h stay", "2d 3h stay", or the free-text stay note. */
export function stayDuration(s: Pick<Stop, "arrival" | "departure" | "stayNote">) {
  if (s.arrival && s.departure) {
    const ms = new Date(s.departure).getTime() - new Date(s.arrival).getTime();
    if (ms > 0) {
      const h = Math.round(ms / MS_PER_HOUR);
      const d = Math.floor(h / 24);
      const rh = h % 24;
      if (d === 0) return `${h}h stay`;
      return `${d}d${rh ? ` ${rh}h` : ""} stay`;
    }
  }
  return s.stayNote || "";
}

/**
 * How people think about a stop: "Day 1–3, 2 nights", "Day 3, 6h stop", "Day 1, leave 6:00 am".
 * Empty when the stop has no dates.
 */
export function stopSchedule(stop: Stop, tripStart: string, isStart: boolean): string {
  const arrive = stop.arrival?.slice(0, 10);
  const leave = stop.departure?.slice(0, 10);
  const dayA = arrive ? dayNumber(tripStart, arrive) : null;
  const dayD = leave ? dayNumber(tripStart, leave) : null;
  const days = dayA && dayD && dayD !== dayA ? `Day ${dayA}–${dayD}` : dayA || dayD ? `Day ${dayA ?? dayD}` : null;

  const nights = arrive && leave ? Math.round((Date.parse(leave) - Date.parse(arrive)) / MS_PER_DAY) : null;
  const short = stayDuration(stop);
  let stay: string | null;
  if (nights && nights > 0) stay = `${nights} ${nights === 1 ? "night" : "nights"}`;
  else if (nights === 0 && short) stay = short.replace(" stay", " stop");
  else if (isStart && stop.departure) stay = `leave ${formatDateTime(stop.departure).split(", ")[1] ?? ""}`;
  else stay = stop.stayNote;

  return [days, stay].filter(Boolean).join(", ");
}
