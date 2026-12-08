import { describe, expect, it } from "vitest";
import { formatClock } from "./format";
import { buildItinerary, currentStopIndex, dayHeadline, daySchedule, mainStop } from "./itinerary";
import type { DayPlan } from "./types";
import type { Member, Stop } from "./types";

const stop = (id: string, name: string, arrival: string | null, departure: string | null): Stop =>
  ({
    id,
    name,
    order: id,
    modeFromPrev: "car",
    arrival,
    departure,
    stayNote: null,
    notes: "",
    updatedAt: 0,
    updatedBy: "",
  }) as Stop;
const member = (id: string, joinDate: string, lastDate: string | null = null): Member =>
  ({ id, name: id, uid: null, role: "member", joinedAt: 0, joinDate, lastDate, colorIdx: 0 }) as Member;

describe("buildItinerary", () => {
  const stops = [
    stop("a", "Delhi", null, "2026-12-03T06:00"),
    stop("b", "Jaipur", "2026-12-03T10:30", "2026-12-05T09:00"),
    stop("c", "Ajmer", "2026-12-05T11:30", "2026-12-05T17:00"),
    stop("d", "Udaipur", "2026-12-06T14:00", null),
    stop("e", "Somewhere", null, null),
  ];
  const { days, undated } = buildItinerary(
    "2026-12-03",
    "2026-12-06",
    stops,
    [member("Neha", "2026-12-05"), member("Riya", "2026-12-03", "2026-12-04")],
    [],
  );

  it("orders a travel day: leave, travel, arrive", () => {
    expect(days[0].events.map((e) => e.kind)).toEqual(["leave", "travel", "arrive"]);
    expect(days[0].overnight?.name).toBe("Jaipur");
  });
  it("marks full days at a stop", () => {
    expect(days[1].events.map((e) => e.kind)).toEqual(["stay", "lastDay"]);
  });
  it("handles a same-day stop and late joiners", () => {
    expect(days[2].events.map((e) => e.kind)).toEqual(["join", "leave", "travel", "arrive", "leave", "travel"]);
    expect(days[3].events.map((e) => e.kind)).toEqual(["arrive"]);
    expect(days[3].overnight?.name).toBe("Udaipur");
  });
  it("lists stops without dates separately", () => {
    expect(undated.map((s) => s.name)).toEqual(["Somewhere"]);
  });
});

describe("currentStopIndex", () => {
  const stops = [
    stop("a", "Delhi", null, "2026-12-03T06:00"),
    stop("b", "Jaipur", "2026-12-03T10:30", "2026-12-05T09:00"),
    stop("c", "Pushkar", "2026-12-05T13:00", "2026-12-06T08:00"),
    stop("d", "Udaipur", "2026-12-08T14:00", null),
  ];
  it("puts you at the stop you're at", () => {
    expect(currentStopIndex(stops, "2026-12-04")).toEqual({ idx: 1, label: "You're here" });
  });
  it("prefers the later stop on a travel day", () => {
    expect(currentStopIndex(stops, "2026-12-05")).toEqual({ idx: 2, label: "You're here" });
  });
  it("points at the next stop on a day between stops", () => {
    expect(currentStopIndex(stops, "2026-12-07")).toEqual({ idx: 3, label: "Next up" });
  });
  it("says nothing before the trip has started", () => {
    expect(currentStopIndex(stops, "2026-12-01")).toBeNull();
  });
});

describe("a day's headline and schedule", () => {
  const stops = [
    stop("a", "Delhi", null, "2026-12-03T06:00"),
    stop("b", "Jaipur", "2026-12-03T10:30", "2026-12-05T09:00"),
    stop("c", "Udaipur", "2026-12-05T15:00", null),
  ];
  const { days } = buildItinerary("2026-12-03", "2026-12-06", stops, [member("Neha", "2026-12-04")], []);
  const plan = (id: string, time: string | null): DayPlan =>
    ({
      id,
      date: "2026-12-04",
      time,
      title: id,
      note: null,
      stopId: null,
      done: false,
      createdBy: "Riya",
      createdAt: 0,
    }) as DayPlan;

  it("names the day by where you go or where you are", () => {
    expect(dayHeadline(days[0])).toBe("Delhi → Jaipur");
    expect(dayHeadline(days[1])).toBe("In Jaipur");
    expect(mainStop(days[0])?.name).toBe("Jaipur");
    expect(mainStop(days[1])?.name).toBe("Jaipur");
  });

  it("puts all-day notes first, then events and plans by time, and untimed plans last", () => {
    const { timed, anytime } = daySchedule(days[1].events, [
      plan("dinner", "20:00"),
      plan("fort", "09:00"),
      plan("shopping", null),
    ]);
    const label = (i: (typeof timed)[number]) => (i.kind === "plan" ? i.plan.id : i.event.kind);
    expect(timed.map(label)).toEqual(["stay", "join", "fort", "dinner"]);
    expect(anytime.map(label)).toEqual(["shopping"]);
  });

  it("formats times on a 12-hour clock", () => {
    expect(formatClock("06:05")).toBe("6:05 am");
    expect(formatClock("12:30")).toBe("12:30 pm");
    expect(formatClock("00:15")).toBe("12:15 am");
    expect(formatClock(null)).toBe("");
  });
});
