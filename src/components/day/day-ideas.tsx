"use client";
// "Ideas in {town}": the AI stop guide's places and food, each one tap away from the day's plan.
import clsx from "clsx";
import { Check, Lightbulb, Plus, RefreshCw, Sparkles, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { requestStopGuide } from "@/lib/ai-client";
import type { Stop } from "@/lib/types";
import { useAuth } from "../auth";
import { useTrip } from "../trip-context";
import { Skeleton } from "../ui";

/** Foods shown alongside the places; the full list is on the stop's guide. */
const FOODS_SHOWN = 2;

export interface NewPlan {
  time: string | null;
  title: string;
  note?: string | null;
  stopId?: string | null;
}

interface Props {
  stop: Stop;
  locked: boolean;
  /** Whether a plan with this name is already on the day. */
  isPlanned: (name: string) => boolean;
  onAdd: (plan: NewPlan) => void;
}

export function DayIdeas({ stop, locked, isPlanned, onAdd }: Props) {
  const { trip, members, stops, tripId } = useTrip();
  const { actor } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guide = stop.guide;

  const getIdeas = async () => {
    if (!actor || !trip) return;
    const i = stops.findIndex((s) => s.id === stop.id);
    setBusy(true);
    setError(null);
    try {
      await requestStopGuide({
        trip,
        members,
        tripId,
        actorName: actor.name,
        stop,
        prev: stops[i - 1] ?? null,
        next: stops[i + 1] ?? null,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="day-ideas">
      <h3 id="day-ideas" className="mb-2 flex items-center gap-2 font-bold">
        <Sparkles className="size-4 text-marigold-500" aria-hidden /> Ideas in {stop.name}
      </h3>
      {guide ? (
        <div className="space-y-3">
          <ul className="space-y-1.5">
            {guide.places.map((pl) => (
              <IdeaRow
                key={pl.name}
                title={pl.name}
                sub={`${pl.why} ${pl.timeNeeded}.`}
                added={isPlanned(pl.name)}
                disabled={locked}
                onAdd={() => onAdd({ time: null, title: pl.name, note: pl.why, stopId: stop.id })}
              />
            ))}
            {guide.food.slice(0, FOODS_SHOWN).map((f) => (
              <IdeaRow
                key={f.name}
                food
                title={`Try ${f.name}`}
                sub={f.note}
                added={isPlanned(f.name)}
                disabled={locked}
                onAdd={() => onAdd({ time: null, title: `Try ${f.name}`, note: f.note, stopId: stop.id })}
              />
            ))}
          </ul>
          {guide.tips[0] && (
            <p className="flex gap-2 rounded-xl bg-marigold-50 px-3 py-2.5 text-[13px] text-ink-2">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-marigold-700" aria-hidden /> {guide.tips[0]}
            </p>
          )}
        </div>
      ) : busy ? (
        <div className="space-y-2" aria-live="polite" aria-busy>
          <span className="sr-only">Finding ideas…</span>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : (
        <button className="btn-soft w-full" onClick={getIdeas}>
          <Sparkles className="size-4" aria-hidden /> Suggest things to do in {stop.name}
        </button>
      )}
      {error && (
        <p className="mt-2 flex items-center gap-2 text-sm text-neg" role="alert">
          {error}
          <button className="flex items-center gap-1 font-semibold underline" onClick={getIdeas}>
            <RefreshCw className="size-3" aria-hidden /> Try again
          </button>
        </p>
      )}
    </section>
  );
}

interface IdeaRowProps {
  title: string;
  sub: string;
  added: boolean;
  disabled: boolean;
  food?: boolean;
  onAdd: () => void;
}

function IdeaRow({ title, sub, added, disabled, food, onAdd }: IdeaRowProps) {
  return (
    <li className="flex items-center gap-3 rounded-xl px-3 py-2 ring-1 ring-line">
      {food && <UtensilsCrossed className="size-4 shrink-0 text-marigold-700" aria-hidden />}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-ink-3">{sub}</span>
      </span>
      <button
        onClick={onAdd}
        disabled={added || disabled}
        aria-label={added ? `Planned: ${title}` : `Add to day: ${title}`}
        className={clsx(
          "chip h-8 shrink-0 px-3",
          added ? "bg-[#e7f8ee] text-[#0a7a3e]" : "bg-brand-50 text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100",
        )}
      >
        {added ? <Check className="size-3.5" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}{" "}
        {added ? "Planned" : "Add to day"}
      </button>
    </li>
  );
}
