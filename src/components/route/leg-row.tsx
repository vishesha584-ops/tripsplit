"use client";
import clsx from "clsx";
import { ChevronDown, Plus } from "lucide-react";
import { useState } from "react";
import { formatDuration } from "@/lib/geo";
import { TRAVEL_MODES, type Stop, type TravelMode } from "@/lib/types";
import { MODE_META } from "../ui";

/** Short label for a mode: "Car / cab" -> "Car". */
export const modeName = (mode: TravelMode) => MODE_META[mode].label.split(" /")[0];

interface Props {
  stop: Stop;
  prevName: string;
  onMode: (mode: TravelMode) => void;
  onInsertBefore: () => void;
}

/** The leg arriving at a stop: a coloured stretch of line with how you travel, time and distance. */
export function LegRow({ stop, prevName, onMode, onInsertBefore }: Props) {
  const [picking, setPicking] = useState(false);
  const mode = stop.modeFromPrev ?? "car";
  const M = MODE_META[mode];
  const leg = stop.leg;

  const choose = (m: TravelMode) => {
    setPicking(false);
    if (m !== mode) onMode(m);
  };

  return (
    <div className="relative flex items-center gap-2 py-1 pr-3 pl-[60px]">
      <span className="absolute top-0 bottom-0 left-[33px] w-1" style={{ background: M.color }} aria-hidden />
      <button
        onClick={() => setPicking((o) => !o)}
        className="flex min-w-0 items-center gap-1.5 rounded-full py-1.5 pr-2.5 pl-2 text-[13px] font-semibold text-ink-2 transition hover:bg-surface"
        aria-expanded={picking}
        aria-label={`Travel from ${prevName} by ${M.label}. Change`}
      >
        <M.Icon className="size-4 shrink-0" style={{ color: M.color }} aria-hidden />
        <span>{modeName(mode)}</span>
        {leg && (
          <span
            className="font-medium text-ink-3 tnum"
            title={leg.source === "estimate" ? "Estimated from distance" : "Road route from OpenStreetMap"}
          >
            {leg.source === "estimate" ? "about " : ""}
            {formatDuration(leg.minutes)}, {leg.km.toLocaleString("en-IN")} km
          </span>
        )}
        <ChevronDown className="size-3.5 shrink-0 text-ink-3" aria-hidden />
      </button>
      <button
        onClick={onInsertBefore}
        className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-full text-ink-3 ring-1 ring-line transition hover:bg-brand-50 hover:text-brand-700 hover:ring-brand-200"
        aria-label={`Add a stop between ${prevName} and ${stop.name}`}
        title="Add a stop here"
      >
        <Plus className="size-4" />
      </button>
      {picking && (
        <div
          role="group"
          aria-label="Travel mode"
          onKeyDown={(e) => e.key === "Escape" && setPicking(false)}
          className="absolute top-11 left-12 z-30 grid w-[264px] animate-in grid-cols-3 gap-1 rounded-2xl bg-white p-1.5 shadow-pop ring-1 ring-line"
        >
          {TRAVEL_MODES.map((m) => {
            const meta = MODE_META[m];
            return (
              <button
                key={m}
                onClick={() => choose(m)}
                aria-pressed={m === mode}
                className={clsx(
                  "flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold",
                  m === mode ? "bg-surface text-ink" : "text-ink-2 hover:bg-surface",
                )}
              >
                <meta.Icon className="size-5" style={{ color: meta.color }} aria-hidden />
                {modeName(m)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
