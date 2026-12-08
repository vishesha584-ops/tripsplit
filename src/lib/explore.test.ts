import { describe, expect, it } from "vitest";
import { exploreKey, groupInterests, isInterest } from "./explore";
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
    const stops = [{ id: "a", name: "Delhi" }, { id: "b", name: "Jaipur " }];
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
