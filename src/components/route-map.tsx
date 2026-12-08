"use client";
import "leaflet/dist/leaflet.css";
import type * as Leaflet from "leaflet";
import { useEffect, useRef, useState } from "react";
import { arcPoints, decodePolyline, formatDuration } from "@/lib/geo";
import type { Stop } from "@/lib/types";
import { MODE_META } from "./ui";

type Located = Stop & { lat: number; lng: number };
const located = (s: Stop): s is Located => typeof s.lat === "number" && typeof s.lng === "number";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Live map of the route. Leaflet is loaded in the browser only. */
export function RouteMap({ stops, className }: { stops: Stop[]; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const fitSig = useRef("");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import("leaflet")
      .then((mod) => {
        if (cancelled || !el.current || map.current) return;
        const lf = (mod.default ?? mod) as typeof Leaflet;
        L.current = lf;
        const m = lf.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
        lf.control.zoom({ position: "bottomright" }).addTo(m);
        // Standard OpenStreetMap tiles (free with attribution, light use). Toned down via CSS so the
        // coloured route lines carry the attention.
        lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 18,
          className: "ts-tiles",
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(m);
        m.setView([23.5, 79], 4);
        layer.current = lf.layerGroup().addTo(m);
        map.current = m;
        setReady(true);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const lf = L.current;
    const m = map.current;
    const g = layer.current;
    if (!ready || !lf || !m || !g) return;
    g.clearLayers();
    const pts = stops.filter(located);

    // Legs first so pins sit on top.
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1];
      const b = stops[i];
      if (!located(a) || !located(b)) continue;
      const mode = b.modeFromPrev ?? "car";
      const meta = MODE_META[mode];
      const leg = b.leg;
      const unrouted = mode === "train" || mode === "flight";
      const path: [number, number][] = leg?.poly
        ? decodePolyline(leg.poly)
        : unrouted
          ? arcPoints(a, b, mode === "flight" ? 0.25 : 0.12)
          : [
              [a.lat, a.lng],
              [b.lat, b.lng],
            ];
      // white casing under the coloured line keeps it readable on any tile
      lf.polyline(path, { color: "#ffffff", weight: 8, opacity: 0.9, lineCap: "round" }).addTo(g);
      const line = lf
        .polyline(path, {
          color: meta.color,
          weight: 4.5,
          opacity: 0.95,
          dashArray: unrouted || !leg?.poly ? "2 9" : undefined,
          lineCap: "round",
        })
        .addTo(g);
      const info = leg
        ? `${leg.source === "estimate" ? "≈ " : ""}${formatDuration(leg.minutes)} · ${leg.km} km`
        : "Working out the route…";
      line.bindTooltip(`<b>${escapeHtml(a.name)} → ${escapeHtml(b.name)}</b><br>${meta.label}<br>${info}`, {
        sticky: true,
      });
    }

    pts.forEach((s) => {
      const idx = stops.indexOf(s);
      const end = idx === 0 || idx === stops.length - 1;
      const icon = lf.divIcon({
        className: "",
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        html: `<span style="display:flex;width:30px;height:30px;align-items:center;justify-content:center;border-radius:999px;background:${end ? "#f59e0b" : "#ffffff"};color:#1d1b4f;border:3px solid #1d1b4f;font:700 12px/1 var(--font-jakarta),sans-serif;box-shadow:0 2px 6px rgb(29 27 79/.3)">${idx + 1}</span>`,
      });
      lf.marker([s.lat, s.lng], { icon, title: s.name, keyboard: true })
        .bindTooltip(
          `<b>${escapeHtml(s.name)}</b>${s.placeLabel ? `<br><span style="color:#55536e">${escapeHtml(s.placeLabel)}</span>` : ""}`,
          { direction: "top", offset: [0, -14] },
        )
        .addTo(g);
    });

    // Re-fit only when the set of pinned places changes, not on every live update.
    const sig = pts.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join("|");
    if (sig !== fitSig.current && pts.length) {
      fitSig.current = sig;
      if (pts.length === 1) m.setView([pts[0].lat, pts[0].lng], 10);
      else m.fitBounds(lf.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number])), { padding: [36, 36] });
    }
  }, [stops, ready]);

  const pinned = stops.filter(located).length;
  return (
    <div className={`relative isolate overflow-hidden rounded-2xl border border-line bg-[#eef0f4] ${className ?? ""}`}>
      <div ref={el} className="absolute inset-0 z-0" role="region" aria-label="Map of the route" />
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-ink-2">
          The map couldn’t load. The route list below still works.
        </p>
      )}
      {ready && pinned === 0 && (
        <p className="absolute inset-x-4 top-4 z-[500] rounded-xl bg-white/95 px-3 py-2 text-center text-sm text-ink-2 shadow-card">
          Pick places from the search suggestions to see them on the map.
        </p>
      )}
    </div>
  );
}
