"use client";
import clsx from "clsx";
import { Check, Clock, MapPin, Plus } from "lucide-react";
import { interestLabel, type ExploreCache } from "@/lib/explore";
import { INTEREST_ICONS } from "./interest-icons";

interface Props {
  suggestion: ExploreCache["suggestions"][number];
  /** "On the way: Jaipur → Ajmer" / "Near Udaipur" / "Route changed". */
  where: string;
  added: boolean;
  /** False when its stop was removed from the route. */
  canAdd: boolean;
  disabled: boolean;
  onAdd: () => void;
}

export function SuggestionCard({ suggestion: s, where, added, canAdd, disabled, onAdd }: Props) {
  const action = s.kind === "on_the_way" ? "Add stop" : "To notes";
  return (
    <li className="rounded-2xl p-3 ring-1 ring-line">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-marigold-700">{where}</p>
          <p className="mt-0.5 leading-snug font-semibold">{s.name}</p>
          <p className="mt-0.5 text-[13px] text-ink-2">{s.why}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-ink-3">
            <span className="flex items-center gap-1">
              <Clock className="size-3.5" aria-label="Time needed" /> {s.timeNeeded}
            </span>
            <span className="flex items-center gap-1">
              <MapPin className="size-3.5" aria-label="Detour" /> {s.detour}
            </span>
            {s.interests.map((id) => {
              const Icon = INTEREST_ICONS[id];
              return (
                <span key={id} className="flex items-center gap-1 text-brand-600">
                  <Icon className="size-3.5" aria-hidden /> {interestLabel(id)}
                </span>
              );
            })}
          </div>
        </div>
        {canAdd && (
          <button
            type="button"
            disabled={added || disabled}
            onClick={onAdd}
            aria-label={added ? `Added: ${s.name}` : `${action}: ${s.name}`}
            className={clsx(
              "chip h-8 shrink-0 px-3 text-[12px]",
              added
                ? "bg-[#e7f8ee] text-[#0a7a3e]"
                : "bg-brand-50 text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100",
            )}
          >
            {added ? <Check className="size-3.5" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}
            {added ? "Added" : action}
          </button>
        )}
      </div>
    </li>
  );
}
