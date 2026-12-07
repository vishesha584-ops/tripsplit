import { describe, expect, it } from "vitest";
import { buildItinerary } from "./itinerary";
import type { Member, Stop } from "./types";

const stop = (id: string, name: string, arrival: string | null, departure: string | null): Stop =>
  ({ id, name, order: id, modeFromPrev: "car", arrival, departure, stayNote: null, notes: "", updatedAt: 0, updatedBy: "" }) as Stop;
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
  const { days, undated } = buildItinerary("2026-12-03", "2026-12-06", stops, [member("Neha", "2026-12-05"), member("Riya", "2026-12-03", "2026-12-04")], []);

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
