"use client";
import { useEffect, useRef } from "react";
import { cacheStopLeg, cacheStopPlace } from "@/lib/db";
import { computeLeg, geocodeOne, legKey } from "@/lib/geo";
import type { Stop } from "@/lib/types";

/**
 * Keeps every leg's route/time/distance cached on its stop. Whichever device notices a leg is
 * missing or stale (stop moved, mode changed, place changed) computes it once and writes it;
 * everyone else just reads it. Stops typed without picking a suggestion get geocoded once.
 * All network work is best-effort and never blocks editing.
 */
export function useLegs(tripId: string, stops: Stop[], enabled = true) {
  const inflight = useRef(new Set<string>());
  const geoTried = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    // 1) Geocode stops that have a name but no coordinates (one at a time, polite to the free API).
    (async () => {
      for (let i = 0; i < stops.length; i++) {
        const s = stops[i];
        const tryKey = `${s.id}:${s.name}`;
        if (cancelled || typeof s.lat === "number" || geoTried.current.has(tryKey)) continue;
        geoTried.current.add(tryKey);
        const near = stops
          .slice(0, i)
          .reverse()
          .find((x) => typeof x.lat === "number");
        const p = await geocodeOne(s.name, near ? { lat: near.lat!, lng: near.lng! } : null);
        if (p && !cancelled)
          await cacheStopPlace(tripId, s.id, { lat: p.lat, lng: p.lng, placeLabel: p.label || null });
        await new Promise((r) => setTimeout(r, 400));
      }
    })();

    // 2) Compute missing / stale legs.
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1];
      const b = stops[i];
      if (
        typeof a.lat !== "number" ||
        typeof b.lat !== "number" ||
        typeof a.lng !== "number" ||
        typeof b.lng !== "number"
      )
        continue;
      const mode = b.modeFromPrev ?? "car";
      const key = legKey({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }, mode);
      if (b.leg?.key === key || inflight.current.has(key)) continue;
      inflight.current.add(key);
      computeLeg({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }, mode)
        .then((leg) => cacheStopLeg(tripId, b.id, leg))
        .finally(() => inflight.current.delete(key));
    }
    return () => {
      cancelled = true;
    };
  }, [tripId, stops, enabled]);
}
