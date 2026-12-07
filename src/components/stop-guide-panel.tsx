"use client";
import clsx from "clsx";
import { Check, ChevronDown, Clock, Lightbulb, MapPin, Plus, RefreshCw, Sparkles, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cacheStopGuide, updateStop } from "@/lib/db";
import { groupInterests } from "@/lib/explore";
import { auth } from "@/lib/firebase";
import { guideKey, type StopGuide, type StopGuideContent } from "@/lib/stop-guide";
import type { Member, Stop, Trip } from "@/lib/types";
import { useAuth } from "./auth";
import { stayDuration } from "./stop-sheet";
import { useTrip } from "./trip-context";
import { Skeleton } from "./ui";

/**
 * AI suggestions for one stop: places, food, tips. Generated once on request and cached on the
 * stop, so the whole group reads the same guide without paying for another call.
 */
/** Ask the AI for a stop's guide and cache it on the stop for the whole group. */
export async function requestStopGuide(o: { trip: Trip; members: Member[]; tripId: string; actorName: string; stop: Stop; prev: Stop | null; next: Stop | null }) {
  const { trip, members, tripId, actorName, stop, prev, next } = o;
  const token = await auth().currentUser?.getIdToken();
  const res = await fetch("/api/stop-guide", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token ?? ""}` },
    body: JSON.stringify({
      place: stop.name,
      region: stop.placeLabel ?? null,
      tripName: trip.name,
      prev: prev?.name ?? null,
      next: next?.name ?? null,
      arrival: stop.arrival,
      departure: stop.departure,
      stay: stayDuration(stop) || null,
      groupSize: members.length,
      interests: groupInterests(members).map((i) => i.id),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { guide?: StopGuideContent; provider?: string; error?: string };
  if (!res.ok || !data.guide) throw new Error(data.error ?? "AI suggestions are unavailable right now.");
  const saved: StopGuide = { ...data.guide, key: guideKey(stop), generatedAt: Date.now(), generatedBy: actorName, provider: data.provider ?? "AI" };
  await cacheStopGuide(tripId, stop.id, saved);
  return saved;
}

export function StopGuidePanel({ stop, prev, next }: { stop: Stop; prev: Stop | null; next: Stop | null }) {
  const { trip, members, tripId } = useTrip();
  const { actor } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guide = stop.guide ?? null;
  const stale = !!guide && guide.key !== guideKey(stop);

  const generate = async () => {
    if (!actor || !trip) return;
    setBusy(true);
    setError(null);
    try {
      await requestStopGuide({ trip, members, tripId, actorName: actor.name, stop, prev, next });
    } catch (e) {
      setError((e as Error).message || "AI suggestions are unavailable right now.");
    } finally {
      setBusy(false);
    }
  };

  const addToNotes = async (line: string) => {
    if (!actor) return;
    const notes = stop.notes?.trim() ? `${stop.notes.trim()}\n• ${line}` : `• ${line}`;
    try {
      await updateStop(tripId, stop.id, { notes }, actor, `added ${line} to ${stop.name}`);
      toast.success(`Added to ${stop.name}`);
    } catch {
      toast.error("Couldn't update the notes. The stop may have been removed.");
    }
  };
  const inNotes = (name: string) => (stop.notes ?? "").toLowerCase().includes(name.toLowerCase());

  return (
    <div className="mt-3 border-t border-line pt-2.5">
      <button
        type="button"
        onClick={() => {
          const willOpen = !open;
          setOpen(willOpen);
          if (willOpen && !guide && !busy) generate();
        }}
        className="flex w-full items-center gap-2 text-left text-[13px] font-semibold text-brand-700"
        aria-expanded={open}
      >
        <Sparkles className="size-4 text-marigold-500" />
        Places, food and tips
        {guide && !stale && <span className="font-medium text-ink-3">· ready</span>}
        <ChevronDown className={clsx("ml-auto size-4 text-ink-3 transition", open && "rotate-180")} />
      </button>

      {open && (
        <div className="mt-3 space-y-4 animate-in">
          {busy && !guide && (
            <div className="space-y-2" aria-busy="true" aria-label={`Finding things to do in ${stop.name}`}>
              <p className="text-xs text-ink-3">Finding the best of {stop.name} for your group…</p>
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
              <Skeleton className="h-10" />
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              {error}
              <button className="ml-2 font-semibold underline" onClick={generate}>
                Try again
              </button>
            </div>
          )}

          {guide && (
            <>
              {stale && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-marigold-50 px-3 py-2 text-[13px] text-marigold-700">
                  These suggestions were for an earlier version of this stop.
                  <button className="font-semibold underline" onClick={generate} disabled={busy}>
                    Refresh
                  </button>
                </div>
              )}
              <p className="text-sm text-ink">{guide.summary}</p>

              <section>
                <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-ink-2">
                  <MapPin className="size-3.5" /> See
                </h4>
                <ul className="space-y-1.5">
                  {guide.places.map((p) => (
                    <li key={p.name} className="flex items-start gap-2 rounded-xl bg-surface px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{p.name}</p>
                        <p className="text-xs text-ink-2">{p.why}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-3">
                          <Clock className="size-3" /> {p.timeNeeded}
                        </p>
                      </div>
                      {inNotes(p.name) ? (
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-green-700">
                          <Check className="size-3.5" /> In notes
                        </span>
                      ) : (
                        <button className="btn-ghost btn-sm !h-7 shrink-0 !px-2 text-[12px]" onClick={() => addToNotes(p.name)} aria-label={`Add ${p.name} to notes`}>
                          <Plus className="size-3.5" /> Add
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-ink-2">
                  <UtensilsCrossed className="size-3.5" /> Eat
                </h4>
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {guide.food.map((f) => (
                    <li key={f.name} className="rounded-xl bg-surface px-3 py-2">
                      <p className="text-sm font-semibold">{f.name}</p>
                      <p className="text-xs text-ink-2">{f.note}</p>
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-ink-2">
                  <Lightbulb className="size-3.5" /> Good to know
                </h4>
                <ul className="space-y-1 text-[13px] text-ink-2">
                  {[...guide.tips, guide.bestTime].map((t) => (
                    <li key={t} className="flex gap-2">
                      <span className="mt-2 size-1 shrink-0 rounded-full bg-ink-3" />
                      {t}
                    </li>
                  ))}
                </ul>
              </section>

              <div className="flex items-center justify-between gap-2 text-[11px] text-ink-3">
                <span>
                  AI suggestions{guide.provider ? ` by ${guide.provider}` : ""}, asked by {guide.generatedBy}. Check opening hours and prices locally.
                </span>
                {!stale && (
                  <button className="flex shrink-0 items-center gap-1 font-semibold text-brand-600" onClick={generate} disabled={busy}>
                    <RefreshCw className={clsx("size-3", busy && "animate-spin")} /> {busy ? "Refreshing" : "Refresh"}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
