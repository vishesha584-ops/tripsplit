import { describe, expect, it } from "vitest";
import { arcPoints, decodePolyline, estimateLeg, formatDuration, haversineKm, legKey } from "./geo";

const delhi = { lat: 28.6139, lng: 77.209 };
const jaipur = { lat: 26.9124, lng: 75.7873 };

describe("geo", () => {
  it("haversine Delhi-Jaipur ≈ 233 km", () => {
    expect(Math.round(haversineKm(delhi, jaipur))).toBeGreaterThan(225);
    expect(Math.round(haversineKm(delhi, jaipur))).toBeLessThan(240);
  });

  it("decodes the reference polyline", () => {
    // Example from Google's encoded polyline spec
    expect(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")).toEqual([
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ]);
  });

  it("estimates are mode-aware and keyed by inputs", () => {
    const train = estimateLeg(delhi, jaipur, "train");
    const flight = estimateLeg(delhi, jaipur, "flight");
    expect(train.source).toBe("estimate");
    expect(flight.minutes).toBeGreaterThan(120); // includes airport time
    expect(train.key).toBe(legKey(delhi, jaipur, "train"));
    expect(train.key).not.toBe(legKey(delhi, jaipur, "car"));
  });

  it("arc starts and ends on the stops", () => {
    const pts = arcPoints(delhi, jaipur);
    expect(pts[0]).toEqual([delhi.lat, delhi.lng]);
    expect(pts[pts.length - 1][0]).toBeCloseTo(jaipur.lat);
  });

  it("formats durations", () => {
    expect(formatDuration(45)).toBe("45m");
    expect(formatDuration(270)).toBe("4h 30m");
    expect(formatDuration(1500)).toBe("1d 1h");
  });
});
