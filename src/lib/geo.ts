// Free, key-less geo services. Everything here is best-effort: if a service is slow, rate-limited
// or down, callers fall back to straight lines + estimates, and the trip keeps working.
//  - Place search / autocomplete: Photon (photon.komoot.io), built for search-as-you-type.
//  - Road routing: OSRM servers run by FOSSGIS (routing.openstreetmap.de), car + foot profiles.
//  - Map tiles: CARTO light basemap of OpenStreetMap data (see route-map.tsx).
import type { TravelMode } from "./types";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Place extends LatLng {
  name: string; // short name, e.g. "Pushkar"
  label: string; // context, e.g. "Rajasthan, India"
}

export interface Leg {
  key: string; // identifies the inputs (coords + mode) this result was computed for
  km: number;
  minutes: number;
  poly: string | null; // encoded polyline (precision 5) of the road route; null = draw an arc
  source: "road" | "estimate";
}

const TIMEOUT_MS = 6000;

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener("abort", onAbort);
  }
}

/* ------------------------------------------------------------------ */
/* Places                                                              */
/* ------------------------------------------------------------------ */

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; city?: string; county?: string; state?: string; country?: string; osm_value?: string };
}

const INDIA_CENTER: LatLng = { lat: 22.5, lng: 79 };

export async function searchPlaces(q: string, near?: LatLng | null, signal?: AbortSignal): Promise<Place[]> {
  const query = q.trim();
  if (query.length < 2) return [];
  const bias = near ?? INDIA_CENTER;
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6&lang=en&lat=${bias.lat}&lon=${bias.lng}`;
  const data = await fetchJson<{ features: PhotonFeature[] }>(url, signal);
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const f of data.features ?? []) {
    const p = f.properties;
    const name = p.name ?? p.city;
    if (!name) continue;
    const label = [p.city !== name ? p.city : null, p.state, p.country].filter(Boolean).join(", ");
    const k = `${name}|${label}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name, label, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] });
  }
  return out;
}

/** Best guess for a typed place name. Returns null on any failure. */
export async function geocodeOne(q: string, near?: LatLng | null): Promise<Place | null> {
  try {
    return (await searchPlaces(q, near))[0] ?? null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Legs                                                                */
/* ------------------------------------------------------------------ */

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function legKey(from: LatLng, to: LatLng, mode: TravelMode): string {
  const r = (n: number) => n.toFixed(4);
  return `${r(from.lat)},${r(from.lng)}>${r(to.lat)},${r(to.lng)}:${mode}`;
}

// Rough planning speeds (km/h) applied to the road distance (or straight-line distance x detour).
const SPEED: Record<TravelMode, number> = { car: 0, bus: 0, bike: 0, walk: 4.5, train: 55, flight: 650 };

/** Estimate without any network call: straight-line distance with a detour factor. */
export function estimateLeg(from: LatLng, to: LatLng, mode: TravelMode): Leg {
  const crow = haversineKm(from, to);
  let km = crow;
  let minutes: number;
  switch (mode) {
    case "flight":
      minutes = (crow / SPEED.flight) * 60 + 120; // + airport time
      break;
    case "train":
      km = crow * 1.25;
      minutes = (km / SPEED.train) * 60;
      break;
    case "walk":
      km = crow * 1.3;
      minutes = (km / SPEED.walk) * 60;
      break;
    default: {
      km = crow * 1.3;
      const kmh = mode === "bus" ? 40 : mode === "bike" ? 45 : 50;
      minutes = (km / kmh) * 60;
    }
  }
  return {
    key: legKey(from, to, mode),
    km: Math.round(km),
    minutes: Math.round(minutes),
    poly: null,
    source: "estimate",
  };
}

interface OsrmResponse {
  code: string;
  routes?: { distance: number; duration: number; geometry: string }[];
}

/** Road route for car / bus / 2-wheeler / walking legs; estimate for train & flight. Never throws. */
export async function computeLeg(from: LatLng, to: LatLng, mode: TravelMode): Promise<Leg> {
  const fallback = estimateLeg(from, to, mode);
  if (mode === "train" || mode === "flight") return fallback;
  if (haversineKm(from, to) < 0.05) return { ...fallback, km: 0, minutes: 0 };
  const profile = mode === "walk" ? "routed-foot" : "routed-car";
  const url = `https://routing.openstreetmap.de/${profile}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=simplified&geometries=polyline`;
  try {
    const data = await fetchJson<OsrmResponse>(url);
    const r = data.routes?.[0];
    if (data.code !== "Ok" || !r) return fallback;
    // OSRM times are for a car; buses and two-wheelers in India are usually slower on the same road.
    const factor = mode === "bus" ? 1.3 : mode === "bike" ? 1.1 : 1;
    return {
      key: fallback.key,
      km: Math.round(r.distance / 1000),
      minutes: Math.round((r.duration / 60) * factor),
      poly: r.geometry,
      source: "road",
    };
  } catch {
    return fallback;
  }
}

/** Decode a Google/OSRM encoded polyline (precision 5). */
export function decodePolyline(str: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0;
      let result = 0;
      let b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d;
      else lng += d;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

/** Gentle curved arc between two points (for train / flight legs, which we don't route). */
export function arcPoints(a: LatLng, b: LatLng, bend = 0.18, steps = 32): [number, number][] {
  const mx = (a.lat + b.lat) / 2;
  const my = (a.lng + b.lng) / 2;
  const dx = b.lat - a.lat;
  const dy = b.lng - a.lng;
  const cx = mx - dy * bend;
  const cy = my + dx * bend;
  const pts: [number, number][] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const u = 1 - t;
    pts.push([u * u * a.lat + 2 * u * t * cx + t * t * b.lat, u * u * a.lng + 2 * u * t * cy + t * t * b.lng]);
  }
  return pts;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d}d ${h % 24}h`;
  }
  return m ? `${h}h ${m}m` : `${h}h`;
}
