"use client";
import { ShieldAlert } from "lucide-react";
import type { Expense } from "@/lib/types";

/** Shown when someone else saved or deleted the expense being edited. */
export function ConflictBanner({
  live,
  onLoadTheirs,
  onKeepMine,
}: {
  live: Expense | null;
  onLoadTheirs: () => void;
  onKeepMine: () => void;
}) {
  return (
    <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <p className="flex items-center gap-2 font-semibold">
        <ShieldAlert className="size-4" aria-hidden />
        {live ? `${live.updatedBy} just changed this expense` : "This expense was deleted"}
      </p>
      {live && (
        <div className="mt-2 flex gap-2">
          <button className="btn btn-sm bg-white text-amber-900 ring-1 ring-amber-300" onClick={onLoadTheirs}>
            Load their version
          </button>
          <button className="btn btn-sm bg-amber-600 text-white" onClick={onKeepMine}>
            Keep mine
          </button>
        </div>
      )}
    </div>
  );
}
