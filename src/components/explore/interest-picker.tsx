"use client";
import clsx from "clsx";
import { Check } from "lucide-react";
import { INTERESTS, interestLabel, type InterestId } from "@/lib/explore";
import type { Member } from "@/lib/types";
import { INTEREST_ICONS } from "./interest-icons";

/** "What kind of experiences do you want?": each person's own picks. */
export function InterestPicker({
  mine,
  onToggle,
  onDone,
}: {
  mine: string[];
  onToggle: (id: InterestId) => void;
  onDone: () => void;
}) {
  return (
    <div className="mt-3">
      <div role="group" aria-label="Kinds of experiences you want" className="flex flex-wrap gap-1.5">
        {INTERESTS.map(({ id, label }) => {
          const Icon = INTEREST_ICONS[id];
          const on = mine.includes(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => onToggle(id)}
              aria-pressed={on}
              className={clsx(
                "chip h-9 gap-1.5 px-3 text-[13px] ring-1 transition",
                on ? "bg-ink text-white ring-ink" : "bg-white text-ink-2 ring-line hover:ring-brand-400",
              )}
            >
              {on ? (
                <Check className="size-3.5 text-marigold-300" aria-hidden />
              ) : (
                <Icon className="size-3.5" aria-hidden />
              )}
              {label}
            </button>
          );
        })}
      </div>
      {mine.length > 0 && (
        <button type="button" onClick={onDone} className="btn-primary mt-3 h-9 px-4 text-sm">
          Done
        </button>
      )}
    </div>
  );
}

/** The group's mix: each interest with how many people picked it. */
export function GroupMix({
  mix,
  members,
  onEdit,
}: {
  mix: { id: InterestId; count: number }[];
  members: Member[];
  onEdit: (() => void) | null;
}) {
  const pickedBy = (id: string) =>
    members
      .filter((m) => m.interests?.includes(id))
      .map((m) => m.name)
      .join(", ");
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {mix.map(({ id, count }) => {
        const Icon = INTEREST_ICONS[id];
        return (
          <span key={id} className="chip h-7 gap-1 bg-surface text-[12px] text-ink-2" title={pickedBy(id)}>
            <Icon className="size-3.5 text-brand-600" aria-hidden /> {interestLabel(id)}
            {members.length > 1 && (
              <b className="ml-0.5 text-ink tnum" aria-label={`${count} ${count === 1 ? "person" : "people"}`}>
                {count}
              </b>
            )}
          </span>
        );
      })}
      {onEdit && (
        <button type="button" onClick={onEdit} className="ml-1 text-[13px] font-semibold text-brand-600">
          Edit mine
        </button>
      )}
    </div>
  );
}
