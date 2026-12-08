import { describe, expect, it } from "vitest";
import { dayNumber, formatDay, initials, timeAgo } from "./format";
import { routeSummary, stayDuration, stopSchedule } from "./route";
import type { Stop, StopLeg } from "./types";

const leg = (km: number, minutes: number, source: StopLeg["source"]): StopLeg => ({
  key: "k",
  km,
  minutes,
  poly: null,
  source,
});

const stop = (over: Partial<Stop>) =>
  ({
    id: "s",
    name: "Jaipur",
    order: "a",
    modeFromPrev: "car",
    arrival: null,
    departure: null,
    stayNote: null,
    notes: "",
    leg: null,
    ...over,
  }) as Stop;

describe("routeSummary", () => {
  it("adds up the legs and counts travel modes, ignoring the first stop", () => {
    const stops = [
      stop({ modeFromPrev: null }),
      stop({ modeFromPrev: "train", leg: leg(294, 321, "estimate") }),
      stop({ modeFromPrev: "car", leg: leg(133, 103, "road") }),
      stop({ modeFromPrev: "car" }),
    ];
    expect(routeSummary(stops)).toEqual({ km: 427, minutes: 424, modes: { train: 1, car: 2 } });
  });
});

describe("stop timing", () => {
  it("describes how long you stay", () => {
    expect(stayDuration({ arrival: "2026-12-03T11:30", departure: "2026-12-03T17:00", stayNote: null })).toBe(
      "6h stay",
    );
    expect(stayDuration({ arrival: "2026-12-03T10:00", departure: "2026-12-05T13:00", stayNote: null })).toBe(
      "2d 3h stay",
    );
    expect(stayDuration({ arrival: null, departure: null, stayNote: "2 nights" })).toBe("2 nights");
  });
  it("labels a stop by trip day and nights", () => {
    const start = "2026-12-01";
    expect(stopSchedule(stop({ arrival: "2026-12-01T10:30", departure: "2026-12-03T09:00" }), start, false)).toBe(
      "Day 1–3, 2 nights",
    );
    expect(stopSchedule(stop({ arrival: "2026-12-03T11:30", departure: "2026-12-03T17:00" }), start, false)).toBe(
      "Day 3, 6h stop",
    );
    expect(stopSchedule(stop({ departure: "2026-12-01T06:00" }), start, true)).toMatch(/^Day 1, leave 6:00/);
    expect(stopSchedule(stop({}), start, false)).toBe("");
  });
});

describe("format", () => {
  it("numbers trip days from 1", () => {
    expect(dayNumber("2026-12-01", "2026-12-01")).toBe(1);
    expect(dayNumber("2026-12-01", "2026-12-06")).toBe(6);
  });
  it("formats dates and names", () => {
    expect(formatDay("2026-12-05")).toBe("5 Dec");
    expect(formatDay("")).toBe("");
    expect(initials("Aman Gupta")).toBe("AG");
    expect(initials("neha")).toBe("N");
  });
  it("says how long ago something happened", () => {
    const now = 1_000_000_000;
    expect(timeAgo(now - 10_000, now)).toBe("just now");
    expect(timeAgo(now - 5 * 60_000, now)).toBe("5m ago");
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe("3h ago");
    expect(timeAgo(now - 2 * 86_400_000, now)).toBe("2d ago");
  });
});
