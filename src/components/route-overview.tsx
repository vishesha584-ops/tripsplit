"use client";
import clsx from "clsx";
import { ArrowRight, Clock, Compass, MapPin, Moon, Route as RouteIcon } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { stayDuration } from "@/components/stop-sheet";
import { MODE_META, Skeleton, formatDay } from "@/components/ui";
import { useLegs } from "@/components/use-legs";
import { todayISO } from "@/lib/db";
import { formatDuration } from "@/lib/geo";
import type { Stop, TravelMode } from "@/lib/types";

const RouteMap = dynamic(() => import("@/components/route-map").then((m) => m.RouteMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

const dayOf = (local: string | null) => (local ? local.slice(0, 10) : null);

/** Where the group is (or heads next) today, from the stops' arrival/departure dates. */
export function currentStopIndex(stops: Stop[], today: string): { idx: number; label: string } | null {
  // On a travel day two stops overlap (leave one, reach the next): the later stop wins.
  let lastArrived = -1;
  let here = -1;
  for (let i = 0; i < stops.length; i++) {
    const arr = dayOf(stops[i].arrival);
    const dep = dayOf(stops[i].departure);
    if (arr && arr <= today) lastArrived = i;
    if (arr && arr <= today && (!dep || today <= dep)) here = i;
  }
  if (here >= 0 && (here < stops.length - 1 || dayOf(stops[here].departure))) return { idx: here, label: "You're here" };
  if (lastArrived >= 0 && lastArrived < stops.length - 1) {
    const next = stops[lastArrived + 1];
    if (!dayOf(next.arrival) || dayOf(next.arrival)! > today) return { idx: lastArrived + 1, label: "Next up" };
  }
  return null;
}

export function RouteOverview({ tripId, stops, startDate, endDate }: { tripId: string; stops: Stop[]; startDate: string; endDate: string }) {
  useLegs(tripId, stops);
  const base = `/trip/${tripId}`;

  if (stops.length === 0) {
    return (
      <section className="card p-4 sm:p-5">
        <h2 className="font-bold">Route</h2>
        <p className="mt-1 text-sm text-ink-2">No stops yet.</p>
        <Link href={`${base}/route`} className="btn-primary mt-3 inline-flex">Plan the route</Link>
      </section>
    );
  }

  const legs = stops.slice(1).map((s) => s.leg).filter(Boolean);
  const km = legs.reduce((sum, l) => sum + (l?.km ?? 0), 0);
  const minutes = legs.reduce((sum, l) => sum + (l?.minutes ?? 0), 0);
  const nights = Math.max(0, Math.round((new Date(endDate + "T00:00:00Z").getTime() - new Date(startDate + "T00:00:00Z").getTime()) / 86400000));
  const modes = [...new Set(stops.slice(1).map((s) => s.modeFromPrev ?? "car"))] as TravelMode[];
  const now = currentStopIndex(stops, todayISO());
  const allLegsKnown = legs.length === stops.length - 1;

  const stats = [
    { Icon: MapPin, value: `${stops.length}`, label: "stops" },
    { Icon: RouteIcon, value: km ? `${allLegsKnown ? "" : "~"}${km.toLocaleString("en-IN")} km` : "–", label: "distance" },
    { Icon: Clock, value: minutes ? formatDuration(minutes) : "–", label: "on the move" },
    { Icon: Moon, value: `${nights}`, label: nights === 1 ? "night" : "nights" },
  ];

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between p-4 pb-0 sm:px-5 sm:pt-5">
        <div>
          <h2 className="font-bold">Route</h2>
          <p className="text-xs text-ink-3">
            {stops[0].name} to {stops[stops.length - 1].name}
            {modes.length > 0 && (
              <span className="ml-1.5 inline-flex translate-y-0.5 gap-1">
                {modes.map((m) => {
                  const M = MODE_META[m];
                  return <M.Icon key={m} className="size-3.5" style={{ color: M.color }} aria-label={M.label} />;
                })}
              </span>
            )}
          </p>
        </div>
        <Link href={`${base}/route`} className="flex items-center gap-1 text-sm font-semibold text-brand-600">
          Open <ArrowRight className="size-4" />
        </Link>
      </div>

      {/* Four numbers in one quiet row */}
      <dl className="grid grid-cols-4 divide-x divide-line px-1 py-3.5 sm:px-2">
        {stats.map(({ value, label }) => (
          <div key={label} className="min-w-0 px-3">
            <dt className="truncate text-[11px] font-semibold text-ink-3">{label}</dt>
            <dd className="truncate text-[15px] font-extrabold tnum sm:text-lg">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-0 border-t border-line sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <RouteMap stops={stops} className="h-[200px] sm:h-full sm:min-h-[260px]" />

        {/* Compact itinerary */}
        {/* On phones the Today card and Day by day cover this; keep Home short there. */}
        <ol className="hidden max-h-[320px] overflow-y-auto p-4 sm:block sm:px-5">
          {stops.map((s, i) => {
            const M = i > 0 ? MODE_META[s.modeFromPrev ?? "car"] : null;
            const stay = stayDuration(s);
            const here = now?.idx === i;
            const when = s.arrival ? formatDay(s.arrival) : s.departure ? formatDay(s.departure) : "";
            return (
              <li key={s.id}>
                {M && (
                  <div className="flex items-center gap-2 py-1 pl-[3px] text-[11px] font-semibold text-ink-3">
                    <span className="h-5 w-[3px] rounded-full" style={{ background: M.color }} aria-hidden />
                    <M.Icon className="size-3.5" style={{ color: M.color }} />
                    {s.leg ? (
                      <span className="tnum">
                        {s.leg.source === "estimate" ? "~" : ""}
                        {s.leg.km.toLocaleString("en-IN")} km · {formatDuration(s.leg.minutes)}
                      </span>
                    ) : (
                      <span>{M.label}</span>
                    )}
                  </div>
                )}
                <div className={clsx("flex items-center gap-2.5 rounded-lg", here && "-mx-2 bg-marigold-500/15 px-2 py-1")}>
                  <span
                    className={clsx(
                      "shrink-0 rounded-full border-[3px]",
                      i === 0 || i === stops.length - 1 ? "size-[11px] border-ink bg-ink" : "size-[9px] border-ink bg-white",
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{s.name}</span>
                    {(when || stay) && (
                      <span className="block truncate text-[11px] text-ink-3">{[when, stay].filter(Boolean).join(" · ")}</span>
                    )}
                  </span>
                  {here && <span className="chip h-5 shrink-0 bg-marigold-500 px-2 text-[10px] text-ink">{now!.label}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <Link
        href={`${base}/route#explore`}
        className="flex items-center gap-2.5 border-t border-line bg-marigold-50 px-4 py-3 text-sm font-semibold text-ink transition hover:bg-marigold-100 sm:px-5"
      >
        <Compass className="size-4 text-marigold-600" />
        <span className="flex-1">Nature, adventure, food? Pick your vibe and find places on the way</span>
        <ArrowRight className="size-4 text-ink-3" />
      </Link>
    </section>
  );
}
