import { describe, expect, it } from "vitest";
import {
  exploreKey,
  exploreState,
  groupInterests,
  isInterest,
  suggestionAdded,
  suggestionWhere,
  type ExploreCache,
} from "./explore";
import { guideKey } from "./stop-guide";

describe("group interests", () => {
  it("counts each person's picks, most popular first, ignoring unknown ids", () => {
    const mix = groupInterests([
      { interests: ["food", "nature"] },
      { interests: ["nature", "made-up"] },
      { interests: ["nature", "heritage"] },
      { interests: null },
    ]);
    expect(mix).toEqual([
      { id: "nature", count: 3 },
      { id: "heritage", count: 1 },
      { id: "food", count: 1 },
    ]);
  });
  it("recognises only the known interests", () => {
    expect(isInterest("adventure")).toBe(true);
    expect(isInterest("casino")).toBe(false);
    expect(isInterest(3)).toBe(false);
  });
});

describe("cache keys", () => {
  it("change when the route or the picks change, not when the order of picks does", () => {
    const stops = [
      { id: "a", name: "Delhi" },
      { id: "b", name: "Jaipur " },
    ];
    const k = exploreKey(stops, [{ id: "food" }, { id: "nature" }]);
    expect(exploreKey(stops, [{ id: "nature" }, { id: "food" }])).toBe(k);
    expect(exploreKey([...stops, { id: "c", name: "Ajmer" }], [{ id: "food" }, { id: "nature" }])).not.toBe(k);
    expect(exploreKey(stops, [{ id: "food" }])).not.toBe(k);
  });
  it("keys a stop guide by place name and rough location", () => {
    expect(guideKey({ name: " Udaipur " })).toBe("udaipur");
    expect(guideKey({ name: "Udaipur", lat: 24.5854, lng: 73.7125 })).toBe("udaipur@24.59,73.71");
  });
});

describe("explore suggestions on the route", () => {
  const stops = [
    { id: "a", name: "Delhi", notes: "" },
    { id: "b", name: "Jaipur", notes: "• Nahargarh Fort: views" },
    { id: "c", name: "Udaipur", notes: "" },
  ];
  const s = (over: Partial<ExploreCache["suggestions"][number]>) =>
    ({
      name: "X",
      area: "",
      afterStop: 1,
      kind: "near_stop",
      interests: [],
      why: "",
      timeNeeded: "",
      detour: "",
      stopId: "a",
      ...over,
    }) as ExploreCache["suggestions"][number];

  it("says where a place is", () => {
    expect(suggestionWhere(s({ kind: "on_the_way", stopId: "a" }), stops, stops)).toBe("On the way: Delhi → Jaipur");
    expect(suggestionWhere(s({ kind: "near_stop", stopId: "c" }), stops, stops)).toBe("Near Udaipur");
    expect(suggestionWhere(s({ stopId: "gone" }), stops, stops)).toBe("Route changed");
  });

  it("knows when a place is already on the trip", () => {
    expect(suggestionAdded(s({ name: "jaipur", kind: "on_the_way" }), stops)).toBe(true);
    expect(suggestionAdded(s({ name: "Nahargarh Fort", stopId: "b" }), stops)).toBe(true);
    expect(suggestionAdded(s({ name: "Amber Fort", stopId: "b" }), stops)).toBe(false);
  });

  it("goes stale when the route changes, but not when a suggested place is added", () => {
    const mix = [{ id: "nature" }];
    const cache = {
      intro: "",
      suggestions: [s({ name: "Sariska" })],
      key: exploreKey(stops, mix),
      generatedAt: 0,
      generatedBy: "",
      provider: "",
    };
    expect(exploreState(cache, stops, mix).stale).toBe(false);
    expect(exploreState(cache, [...stops, { id: "d", name: "Sariska", notes: "" }], mix).stale).toBe(false);
    expect(exploreState(cache, [...stops, { id: "e", name: "Ajmer", notes: "" }], mix).stale).toBe(true);
    expect(exploreState(cache, stops, [{ id: "food" }]).stale).toBe(true);
  });
});
