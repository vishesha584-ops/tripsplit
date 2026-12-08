"use client";
// "Explore along the route": everyone picks the kinds of experiences they want; the AI suggests
// real places on or near the route that fit the group's mix. One shared result per trip.
import clsx from "clsx";
import { ChevronDown, Compass, RefreshCw, Sparkles } from "lucide-react";
import { onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AI_UNAVAILABLE, requestExplore } from "@/lib/ai-client";
import { addStop, exploreRef, setMyInterests, updateStop, type Actor } from "@/lib/db";
import {
  exploreState,
  groupInterests,
  interestLabel,
  suggestionAdded,
  suggestionWhere,
  type ExploreCache,
  type InterestId,
} from "@/lib/explore";
import { geocodeOne } from "@/lib/geo";
import type { Stop } from "@/lib/types";
import { useAuth } from "./auth";
import { GroupMix, InterestPicker } from "./explore/interest-picker";
import { SuggestionCard } from "./explore/suggestion-card";
import { useTrip } from "./trip-context";
import { Skeleton } from "./ui";

type Suggestion = ExploreCache["suggestions"][number];

const ROUTE_CHANGED = "That part of the route has changed. Refresh the suggestions.";

/** The trip's shared suggestions, live. */
function useExploreCache(tripId: string) {
  const [cache, setCache] = useState<ExploreCache | null>(null);
  useEffect(
    () =>
      onSnapshot(
        exploreRef(tripId),
        (s) => setCache(s.exists() ? (s.data() as ExploreCache) : null),
        () => setCache(null),
      ),
    [tripId],
  );
  return cache;
}

/**
 * Puts a suggestion on the trip: a place on the way becomes a new stop after its stop (located on
 * the map when possible); a place near a stop is added to that stop's notes.
 */
async function applySuggestion(tripId: string, s: Suggestion, stops: Stop[], actor: Actor) {
  const i = stops.findIndex((x) => x.id === s.stopId);
  if (i < 0) throw new Error(ROUTE_CHANGED);
  const at = stops[i];
  if (s.kind === "near_stop") {
    const line = `${s.name}: ${s.why}`;
    const notes = at.notes?.trim() ? `${at.notes.trim()}\n• ${line}` : `• ${line}`;
    await updateStop(tripId, at.id, { notes }, actor, `added ${s.name} to ${at.name}`);
    return `Added to ${at.name}'s notes`;
  }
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
  return `${s.name} added between ${at.name}${next ? ` and ${next.name}` : ""}`;
}

export function ExplorePanel({ stops }: { stops: Stop[] }) {
  const { trip, members, me, tripId } = useTrip();
  const { actor } = useAuth();
  const cache = useExploreCache(tripId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // Collapsed by default to keep the Plan screen calm; links to #explore open it.
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.location.hash === "#explore");

  const mine: string[] = me?.interests ?? [];
  const mix = groupInterests(members);
  const { routeStops, stale } = exploreState(cache, stops, mix);
  const showPicker = !!me && (editing || mine.length === 0);
  const pickedCount = members.filter((m) => m.interests?.length).length;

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
    try {
      await requestExplore({ trip, members, tripId, actorName: actor.name, stops });
    } catch (e) {
      setError((e as Error).message || AI_UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  };

  const add = async (s: Suggestion) => {
    if (!actor) return;
    setAdding(s.name);
    try {
      toast.success(await applySuggestion(tripId, s, stops, actor));
    } catch (e) {
      toast.error(
        (e as Error).message === ROUTE_CHANGED ? ROUTE_CHANGED : "Couldn't add it. The stop may have been removed.",
      );
    } finally {
      setAdding(null);
    }
  };

  const summary =
    open && showPicker
      ? "What kind of experiences do you want on this trip?"
      : cache && !stale
        ? `${cache.suggestions.length} places picked for ${mix
            .slice(0, 3)
            .map((m) => interestLabel(m.id).toLowerCase())
            .join(", ")}`
        : mine.length === 0
          ? "Pick your vibe: nature, adventure, food and more"
          : "Find places on the way that fit the group";

  return (
    <section
      id="explore"
      aria-label="Explore along the route"
      className="mb-5 scroll-mt-24 overflow-hidden rounded-2xl bg-white ring-1 ring-line"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="explore-body"
        className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-surface/60 sm:px-5"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-marigold-100" aria-hidden>
          <Compass className="size-5 text-marigold-700" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Explore along the route</span>
          <span className="block truncate text-sm text-ink-2">{summary}</span>
        </span>
        <ChevronDown className={clsx("size-5 shrink-0 text-ink-3 transition", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div id="explore-body" className="border-t border-line p-4 pt-1 sm:px-5 sm:pb-5">
          {showPicker && <InterestPicker mine={mine} onToggle={toggle} onDone={() => setEditing(false)} />}
          {mix.length > 0 && !showPicker && (
            <GroupMix mix={mix} members={members} onEdit={me ? () => setEditing(true) : null} />
          )}
          {mix.length > 0 && members.length > 1 && (
            <p className="mt-1.5 text-[11px] text-ink-3">
              {pickedCount} of {members.length} people have picked. Everyone&apos;s picks shape the suggestions.
            </p>
          )}

          {!showPicker && mix.length > 0 && (!cache || stale) && !busy && (
            <button
              type="button"
              onClick={generate}
              disabled={stops.length < 1}
              className="btn-primary mt-3 w-full sm:w-auto"
            >
              <Sparkles className="size-4" aria-hidden />{" "}
              {cache ? "Update suggestions for the new route and picks" : "Suggest places on our route"}
            </button>
          )}

          {busy && (
            <div className="mt-4 space-y-2" aria-live="polite" aria-busy>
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

          {cache && !busy && !showPicker && (
            <div className={clsx("mt-4", stale && "opacity-60")}>
              {cache.intro && <p className="text-sm text-ink-2">{cache.intro}</p>}
              <ul className="mt-3 space-y-2.5">
                {cache.suggestions.map((s) => (
                  <SuggestionCard
                    key={`${s.stopId}-${s.name}`}
                    suggestion={s}
                    where={suggestionWhere(s, stops, routeStops)}
                    added={suggestionAdded(s, stops)}
                    canAdd={stops.some((x) => x.id === s.stopId)}
                    disabled={adding === s.name || trip?.status === "closed"}
                    onAdd={() => add(s)}
                  />
                ))}
              </ul>
              <p className="mt-3 flex items-center gap-2 text-[11px] text-ink-3">
                AI suggestions by {cache.provider} for {cache.generatedBy}. Check details before you go.
                {!stale && (
                  <button
                    type="button"
                    onClick={generate}
                    className="ml-auto flex items-center gap-1 font-semibold text-brand-600"
                  >
                    <RefreshCw className="size-3" aria-hidden /> New ideas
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
