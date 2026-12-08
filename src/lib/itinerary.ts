// Day-by-day itinerary, derived from the route (stop arrival/departure times), the people's
// trip dates (late joiners / early leavers) and the expenses. Pure: no new data is stored.
import { dateRange } from "./engine";
import type { DayPlan, Expense, Member, Stop, TravelMode } from "./types";

export type ItineraryEvent =
  | { kind: "stay"; time: null; stop: Stop }
  | { kind: "arrive"; time: string | null; stop: Stop }
  | { kind: "leave"; time: string | null; stop: Stop }
  | {
      kind: "travel";
      time: string | null;
      from: Stop;
      to: Stop;
      mode: TravelMode;
      minutes: number | null;
      km: number | null;
      estimate: boolean;
    }
  | { kind: "join"; time: null; member: Member }
  | { kind: "lastDay"; time: null; member: Member };

export interface ItineraryDay {
  date: string;
  dayNo: number;
  events: ItineraryEvent[];
  spend: number;
  expenses: Expense[];
  /** Where the group sleeps that night (or ends the day). */
  overnight: Stop | null;
}

const dayOf = (local: string | null | undefined) => (local ? local.slice(0, 10) : null);
const timeOf = (local: string | null | undefined) => (local && local.length > 10 ? local.slice(11, 16) : null);

export function buildItinerary(
  startDate: string,
  endDate: string,
  stops: Stop[],
  members: Member[],
  expenses: Expense[],
): { days: ItineraryDay[]; undated: Stop[] } {
  const days = dateRange(startDate, endDate).map((date, i): ItineraryDay => {
    const events: ItineraryEvent[] = [];
    stops.forEach((s, idx) => {
      const a = dayOf(s.arrival);
      const d = dayOf(s.departure);
      const next = stops[idx + 1];
      if (a === date) events.push({ kind: "arrive", time: timeOf(s.arrival), stop: s });
      if (d === date) {
        events.push({ kind: "leave", time: timeOf(s.departure), stop: s });
        if (next)
          events.push({
            kind: "travel",
            time: timeOf(s.departure),
            from: s,
            to: next,
            mode: next.modeFromPrev ?? "car",
            minutes: next.leg?.minutes ?? null,
            km: next.leg?.km ?? null,
            estimate: next.leg?.source === "estimate",
          });
      }
      // A full day spent at a stop (arrived before today, leaves after today).
      if (a && a < date && (!d || d > date) && (d || idx === stops.length - 1))
        events.push({ kind: "stay", time: null, stop: s });
    });
    for (const m of members) {
      if (m.joinDate === date && date > startDate) events.push({ kind: "join", time: null, member: m });
      if (m.lastDate === date && date < endDate) events.push({ kind: "lastDay", time: null, member: m });
    }
    // Whole-day items first, then by time; travel stays right after its "leave".
    const rank = (e: ItineraryEvent) => (e.kind === "stay" ? 0 : e.kind === "join" || e.kind === "lastDay" ? 1 : 2);
    events.sort((x, y) => rank(x) - rank(y) || (x.time ?? "99").localeCompare(y.time ?? "99") || order(x) - order(y));

    const dayExpenses = expenses.filter((e) => e.date === date);
    let overnight: Stop | null = null;
    for (const s of stops) {
      const a = dayOf(s.arrival);
      const d = dayOf(s.departure);
      if (a && a <= date && (!d || d > date)) overnight = s;
    }
    return {
      date,
      dayNo: i + 1,
      events,
      spend: dayExpenses.reduce((t, e) => t + e.amount, 0),
      expenses: dayExpenses,
      overnight,
    };
  });
  const undated = stops.filter((s) => !s.arrival && !s.departure);
  return { days, undated };
}

function order(e: ItineraryEvent) {
  return e.kind === "arrive" ? 0 : e.kind === "leave" ? 1 : e.kind === "travel" ? 2 : 3;
}

/** Where the group is (or heads next) today, from the stops' arrival/departure dates. */
export function currentStopIndex(stops: Stop[], today: string): { idx: number; label: string } | null {
  // On a travel day two stops overlap (leave one, reach the next): the later stop wins.
  let lastArrived = -1;
  let here = -1;
  for (let i = 0; i < stops.length; i++) {
    const arr = dayOf(stops[i].arrival);
    const dep = dayOf(stops[i].departure);
    if (arr && arr <= today) lastArrived = i;
    if (arr && arr <= today && (!dep || today <= dep)) here = i;
  }
  if (here >= 0 && (here < stops.length - 1 || dayOf(stops[here].departure)))
    return { idx: here, label: "You're here" };
  if (lastArrived >= 0 && lastArrived < stops.length - 1) {
    const next = stops[lastArrived + 1];
    if (!dayOf(next.arrival) || dayOf(next.arrival)! > today) return { idx: lastArrived + 1, label: "Next up" };
  }
  return null;
}

/** "Delhi → Jaipur" on travel days, "In Jaipur" otherwise. */
export function dayHeadline(d: ItineraryDay) {
  const leave = d.events.find((e) => e.kind === "leave");
  const arrivals = d.events.filter((e) => e.kind === "arrive");
  if (leave && arrivals.length) return `${leave.stop.name} → ${arrivals[arrivals.length - 1].stop.name}`;
  if (arrivals.length) return `Arrive in ${arrivals[arrivals.length - 1].stop.name}`;
  if (leave) return `Leave ${leave.stop.name}`;
  return d.overnight ? `In ${d.overnight.name}` : "Free day";
}

/** The stop a day is "about": where you end up, else where you are. */
export function mainStop(d: ItineraryDay): Stop | null {
  const arrivals = d.events.filter((e) => e.kind === "arrive");
  if (arrivals.length) return arrivals[arrivals.length - 1].stop;
  const stay = d.events.find((e) => e.kind === "stay");
  return stay ? stay.stop : d.overnight;
}

export type ScheduleItem =
  { kind: "route"; event: ItineraryEvent; time: string | null } | { kind: "plan"; plan: DayPlan; time: string | null };

/**
 * One schedule for a day: the route's events and the group's own plans in time order.
 * All-day notes (staying, joining, last day) come first; plans without a time go in `anytime`.
 */
export function daySchedule(
  events: ItineraryEvent[],
  plans: DayPlan[],
): { timed: ScheduleItem[]; anytime: ScheduleItem[] } {
  const allDay = (i: ScheduleItem) =>
    i.kind === "route" && (i.event.kind === "stay" || i.event.kind === "join" || i.event.kind === "lastDay");
  const LAST = "99:99";
  const items: ScheduleItem[] = [
    ...events.map((event): ScheduleItem => ({ kind: "route", event, time: event.time })),
    ...plans.map((plan): ScheduleItem => ({ kind: "plan", plan, time: plan.time })),
  ].sort((a, b) => Number(allDay(b)) - Number(allDay(a)) || (a.time ?? LAST).localeCompare(b.time ?? LAST));
  return {
    timed: items.filter((i) => allDay(i) || i.time),
    anytime: items.filter((i) => !allDay(i) && !i.time),
  };
}
