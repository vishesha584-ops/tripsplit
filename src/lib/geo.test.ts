import { afterEach, describe, expect, it, vi } from "vitest";
import {
  arcPoints,
  computeLeg,
  decodePolyline,
  estimateLeg,
  formatDuration,
  geocodeOne,
  haversineKm,
  legKey,
  searchPlaces,
} from "./geo";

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

describe("network lookups (with a fake fetch)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (body: unknown, ok = true) =>
    vi.fn(async () => ({ ok, status: ok ? 200 : 503, json: async () => body }) as Response);
  const feature = (name: string, state: string, lng: number, lat: number, city?: string) => ({
    geometry: { coordinates: [lng, lat] },
    properties: { name, city, state, country: "India" },
  });

  it("turns place search results into labelled places, without duplicates", async () => {
    vi.stubGlobal(
      "fetch",
      reply({
        features: [
          feature("Pushkar", "Rajasthan", 74.55, 26.49),
          feature("Pushkar", "Rajasthan", 74.55, 26.49),
          feature("Ajmer", "Rajasthan", 74.63, 26.45),
        ],
      }),
    );
    const places = await searchPlaces("Push", jaipur);
    expect(places).toEqual([
      { name: "Pushkar", label: "Rajasthan, India", lat: 26.49, lng: 74.55 },
      { name: "Ajmer", label: "Rajasthan, India", lat: 26.45, lng: 74.63 },
    ]);
    expect(await searchPlaces("P")).toEqual([]); // too short to search
  });

  it("geocodes to the best match, or null when the service fails", async () => {
    vi.stubGlobal("fetch", reply({ features: [feature("Udaipur", "Rajasthan", 73.71, 24.58)] }));
    expect((await geocodeOne("Udaipur"))?.lat).toBe(24.58);
    vi.stubGlobal("fetch", reply({}, false));
    expect(await geocodeOne("Udaipur")).toBeNull();
  });

  it("uses the road route for cars, slower for buses, and falls back to an estimate", async () => {
    vi.stubGlobal("fetch", reply({ code: "Ok", routes: [{ distance: 280_000, duration: 4 * 3600, geometry: "abc" }] }));
    expect(await computeLeg(delhi, jaipur, "car")).toMatchObject({
      km: 280,
      minutes: 240,
      poly: "abc",
      source: "road",
    });
    expect((await computeLeg(delhi, jaipur, "bus")).minutes).toBe(312);
    vi.stubGlobal("fetch", reply({ code: "NoRoute" }));
    expect((await computeLeg(delhi, jaipur, "car")).source).toBe("estimate");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    expect((await computeLeg(delhi, jaipur, "walk")).source).toBe("estimate");
  });

  it("never routes trains or flights over roads", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect((await computeLeg(delhi, jaipur, "train")).source).toBe("estimate");
    expect((await computeLeg(delhi, jaipur, "flight")).source).toBe("estimate");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
