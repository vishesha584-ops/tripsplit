"use client";
import clsx from "clsx";
import { CATEGORIES, type Category } from "@/lib/types";
import { CATEGORY_META } from "../ui";

export function CategoryPicker({ value, onChange }: { value: Category; onChange: (c: Category) => void }) {
  return (
    <div role="group" aria-label="Category" className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
      {CATEGORIES.map((c) => {
        const { Icon, label, color, bg } = CATEGORY_META[c];
        const on = value === c;
        return (
          <button
            type="button"
            key={c}
            onClick={() => onChange(c)}
            aria-pressed={on}
            className={clsx(
              "flex min-w-0 flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition",
              on ? "border-transparent ring-2" : "border-line text-ink-2 hover:bg-surface",
            )}
            style={on ? { background: bg, color: "#16142b", ["--tw-ring-color" as string]: color } : undefined}
          >
            <Icon className="size-5" style={{ color }} aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
