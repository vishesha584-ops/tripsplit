"use client";
import clsx from "clsx";
import {
  Camera,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Flame,
  Landmark,
  MapPin,
  MountainSnow,
  Music,
  PawPrint,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trees,
  UtensilsCrossed,
  Waves,
} from "lucide-react";
import { onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { addStop, cacheExplore, exploreRef, setMyInterests, updateStop } from "@/lib/db";
import { INTERESTS, exploreKey, groupInterests, interestLabel, type ExploreCache, type ExploreSuggestion, type InterestId } from "@/lib/explore";
import { auth } from "@/lib/firebase";
import { geocodeOne } from "@/lib/geo";
import type { Stop } from "@/lib/types";
import { useAuth } from "./auth";
import { useTrip } from "./trip-context";
import { Skeleton } from "./ui";

const ICONS: Record<InterestId, typeof Trees> = {
  nature: Trees,
  adventure: MountainSnow,
  heritage: Landmark,
  spiritual: Flame,
  food: UtensilsCrossed,
  wildlife: PawPrint,
  relax: Waves,
  nightlife: Music,
  shopping: ShoppingBag,
  photography: Camera,
  offbeat: Compass,
};

const norm = (s: string) => s.trim().toLowerCase();

/**
 * "Explore along the route": everyone picks the kinds of experiences they want; the AI suggests
 * real places on or near the route that fit the group's mix. One shared result per trip.
 */
export function ExplorePanel({ stops }: { stops: Stop[] }) {
  const { trip, members, me, tripId } = useTrip();
  const { actor } = useAuth();
  const [cache, setCache] = useState<ExploreCache | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // Collapsed by default to keep the Plan screen calm; links to #explore open it.
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.location.hash === "#explore");

  useEffect(() => onSnapshot(exploreRef(tripId), (s) => setCache(s.exists() ? (s.data() as ExploreCache) : null), () => {}), [tripId]);

  const mine = (me?.interests ?? []) as string[];
  const mix = groupInterests(members);
  const pickedBy = (id: string) => members.filter((m) => m.interests?.includes(id)).map((m) => m.name);
  // Stops added from these suggestions don't make the list out of date; any other route or pick change does.
  const suggested = new Set((cache?.suggestions ?? []).map((x) => norm(x.name)));
  const routeStops = stops.filter((x) => !suggested.has(norm(x.name)));
  const stale = !!cache && cache.key !== exploreKey(routeStops, mix);
  const showPicker = !!me && (editing || mine.length === 0);

  const toggle = async (id: InterestId) => {
    if (!me) return;
    setEditing(true); // keep the picker open until "Done", even after the first pick
    const next = mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id];
    try {
      await setMyInterests(tripId, me.id, next);
    } catch {
      toast.error("Couldn't save that. Check your connection.");
    }
  };

  const generate = async () => {
    if (!actor || !trip || mix.length === 0) return;
    setBusy(true);
    setError(null);
    const snapshot = stops; // the stops the AI's numbers refer to
    try {
      const token = await auth().currentUser?.getIdToken();
      const res = await fetch("/api/explore", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token ?? ""}` },
        body: JSON.stringify({
          tripName: trip.name,
          groupSize: members.length,
          startDate: trip.startDate,
          endDate: trip.endDate,
          stops: snapshot.map((s) => ({ name: s.name, area: s.placeLabel ?? null, arrival: s.arrival, departure: s.departure, mode: s.modeFromPrev })),
          interests: mix,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { intro?: string; suggestions?: ExploreSuggestion[]; provider?: string; error?: string };
      if (!res.ok || !data.suggestions) throw new Error(data.error ?? "AI suggestions are unavailable right now.");
      await cacheExplore(tripId, {
        intro: data.intro ?? "",
        suggestions: data.suggestions.map((s) => ({ ...s, stopId: snapshot[s.afterStop - 1].id })),
        key: exploreKey(snapshot, mix),
        generatedBy: actor.name,
        provider: data.provider ?? "AI",
      });
    } catch (e) {
      setError((e as Error).message || "AI suggestions are unavailable right now.");
    } finally {
      setBusy(false);
    }
  };

  const isAdded = (s: ExploreCache["suggestions"][number]) => {
    const n = norm(s.name);
    if (stops.some((x) => norm(x.name) === n)) return true;
    const at = stops.find((x) => x.id === s.stopId);
    return s.kind === "near_stop" && !!at && norm(at.notes ?? "").includes(n);
  };

  const add = async (s: ExploreCache["suggestions"][number]) => {
    if (!actor) return;
    const i = stops.findIndex((x) => x.id === s.stopId);
    if (i < 0) return toast.error("That part of the route has changed. Refresh the suggestions.");
    const at = stops[i];
    setAdding(s.name);
    try {
      if (s.kind === "near_stop") {
        const line = `${s.name}: ${s.why}`;
        const notes = at.notes?.trim() ? `${at.notes.trim()}\n• ${line}` : `• ${line}`;
        await updateStop(tripId, at.id, { notes }, actor, `added ${s.name} to ${at.name}`);
        toast.success(`Added to ${at.name}'s notes`);
      } else {
        const next = stops[i + 1] ?? null;
        const near = typeof at.lat === "number" && typeof at.lng === "number" ? { lat: at.lat, lng: at.lng } : null;
        const place = await geocodeOne(`${s.name}, ${s.area}`, near).catch(() => null);
        await addStop(
          tripId,
          at.order,
          next?.order ?? null,
          {
            name: s.name,
            modeFromPrev: next?.modeFromPrev ?? "car",
            notes: s.why,
            stayNote: s.timeNeeded,
            lat: place?.lat ?? null,
            lng: place?.lng ?? null,
            placeLabel: place?.label ?? s.area,
          },
          actor,
        );
        toast.success(`${s.name} added between ${at.name}${next ? ` and ${next.name}` : ""}`);
      }
    } catch {
      toast.error("Couldn't add it. The stop may have been removed.");
    } finally {
      setAdding(null);
    }
  };

  return (
    <section id="explore" className="mb-5 scroll-mt-24 overflow-hidden rounded-2xl bg-white ring-1 ring-line">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-surface/60 sm:px-5"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-marigold-100">
          <Compass className="size-5 text-marigold-700" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Explore along the route</span>
          <span className="block truncate text-sm text-ink-2">
            {open && showPicker
              ? "What kind of experiences do you want on this trip?"
              : cache && !stale
                ? `${cache.suggestions.length} places picked for ${mix.slice(0, 3).map((m) => interestLabel(m.id).toLowerCase()).join(", ")}`
                : mine.length === 0
                  ? "Pick your vibe: nature, adventure, food and more"
                  : "Find places on the way that fit the group"}
          </span>
        </span>
        <ChevronDown className={clsx("size-5 shrink-0 text-ink-3 transition", open && "rotate-180")} />
      </button>

      {open && (
      <div className="border-t border-line p-4 pt-1 sm:px-5 sm:pb-5">
      {/* Ask: what kind of experience do you want? */}
      {showPicker && (
        <div className="mt-3">
          <div className="flex flex-wrap gap-1.5">
            {INTERESTS.map(({ id, label }) => {
              const Icon = ICONS[id];
              const on = mine.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggle(id)}
                  aria-pressed={on}
                  className={clsx(
                    "chip h-9 gap-1.5 px-3 text-[13px] ring-1 transition",
                    on ? "bg-ink text-white ring-ink" : "bg-white text-ink-2 ring-line hover:ring-brand-400",
                  )}
                >
                  {on ? <Check className="size-3.5 text-marigold-300" /> : <Icon className="size-3.5" />}
                  {label}
                </button>
              );
            })}
          </div>
          {mine.length > 0 && (
            <button type="button" onClick={() => setEditing(false)} className="btn-primary mt-3 h-9 px-4 text-sm">
              Done
            </button>
          )}
        </div>
      )}

      {/* The group's mix */}
      {mix.length > 0 && !showPicker && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {mix.map(({ id, count }) => {
            const Icon = ICONS[id];
            return (
              <span key={id} className="chip h-7 gap-1 bg-surface text-[12px] text-ink-2" title={pickedBy(id).join(", ")}>
                <Icon className="size-3.5 text-brand-600" /> {interestLabel(id)}
                {members.length > 1 && <b className="ml-0.5 text-ink tnum">{count}</b>}
              </span>
            );
          })}
          {me && (
            <button type="button" onClick={() => setEditing(true)} className="ml-1 text-[13px] font-semibold text-brand-600">
              Edit mine
            </button>
          )}
        </div>
      )}
      {mix.length > 0 && members.length > 1 && (
        <p className="mt-1.5 text-[11px] text-ink-3">
          {members.filter((m) => m.interests?.length).length} of {members.length} people have picked. Everyone&apos;s picks shape the suggestions.
        </p>
      )}

      {/* Generate / refresh */}
      {!showPicker && mix.length > 0 && (!cache || stale) && !busy && (
        <button type="button" onClick={generate} disabled={stops.length < 1} className="btn-primary mt-3 w-full sm:w-auto">
          <Sparkles className="size-4" /> {cache ? "Update suggestions for the new route and picks" : "Suggest places on our route"}
        </button>
      )}

      {busy && (
        <div className="mt-4 space-y-2" aria-live="polite">
          <p className="text-[13px] font-medium text-ink-3">Finding places for your group…</p>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-4/5" />
        </div>
      )}
      {error && !busy && (
        <p className="mt-3 rounded-xl bg-[#fff0f0] px-3 py-2 text-sm text-[#b42318]" role="alert">
          {error}{" "}
          <button className="font-semibold underline" onClick={generate}>
            Try again
          </button>
        </p>
      )}

      {/* Suggestions */}
      {cache && !busy && !showPicker && (
        <div className={clsx("mt-4", stale && "opacity-60")}>
          {cache.intro && <p className="text-sm text-ink-2">{cache.intro}</p>}
          <ul className="mt-3 space-y-2.5">
            {cache.suggestions.map((s) => {
              const i = stops.findIndex((x) => x.id === s.stopId);
              const at = stops[i];
              const next = routeStops[routeStops.findIndex((x) => x.id === s.stopId) + 1];
              const added = isAdded(s);
              const where = !at ? "Route changed" : s.kind === "on_the_way" ? `On the way: ${at.name} → ${next?.name ?? "end"}` : `Near ${at.name}`;
              return (
                <li key={`${s.stopId}-${s.name}`} className="rounded-2xl p-3 ring-1 ring-line">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-marigold-700">{where}</p>
                      <p className="mt-0.5 font-semibold leading-snug">{s.name}</p>
                      <p className="mt-0.5 text-[13px] text-ink-2">{s.why}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-ink-3">
                        <span className="flex items-center gap-1">
                          <Clock className="size-3.5" /> {s.timeNeeded}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="size-3.5" /> {s.detour}
                        </span>
                        {s.interests.map((id) => {
                          const Icon = ICONS[id];
                          return (
                            <span key={id} className="flex items-center gap-1 text-brand-600">
                              <Icon className="size-3.5" /> {interestLabel(id)}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    {at && (
                      <button
                        type="button"
                        disabled={added || adding === s.name || trip?.status === "closed"}
                        onClick={() => add(s)}
                        className={clsx(
                          "chip h-8 shrink-0 px-3 text-[12px]",
                          added ? "bg-[#e7f8ee] text-[#0a7a3e]" : "bg-brand-50 text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100",
                        )}
                      >
                        {added ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                        {added ? "Added" : s.kind === "on_the_way" ? "Add stop" : "To notes"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 flex items-center gap-2 text-[11px] text-ink-3">
            AI suggestions by {cache.provider} for {cache.generatedBy}. Check details before you go.
            {!stale && (
              <button type="button" onClick={generate} className="ml-auto flex items-center gap-1 font-semibold text-brand-600">
                <RefreshCw className="size-3" /> New ideas
              </button>
            )}
          </p>
        </div>
      )}
      </div>
      )}
    </section>
  );
}
