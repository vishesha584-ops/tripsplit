"use client";
import clsx from "clsx";
import { Check, Minus, Plus } from "lucide-react";
import { isActiveOn } from "@/lib/engine";
import { formatMoney } from "@/lib/money";
import type { Member, SplitType } from "@/lib/types";
import { Avatar, Segmented, formatDay } from "../ui";

const SPLIT_OPTIONS: { value: SplitType; label: string }[] = [
  { value: "equal", label: "Equally" },
  { value: "exact", label: "Exact amounts" },
  { value: "shares", label: "By shares" },
];

interface Props {
  members: Member[];
  date: string;
  paidBy: string;
  splitType: SplitType;
  participants: string[];
  exact: Record<string, string>;
  weights: Record<string, number>;
  /** Computed share per person (trip-currency minor units), when the split is valid. */
  shares: Record<string, number> | null;
  /** Total in trip-currency minor units. */
  amount: number | null;
  /** Sum of the exact amounts typed so far. */
  exactAssigned: number;
  currency: string;
  isAdmin: boolean;
  allSelected: boolean;
  onSplitType: (t: SplitType) => void;
  onToggle: (memberId: string) => void;
  onToggleAll: () => void;
  onExact: (memberId: string, value: string) => void;
  onWeight: (memberId: string, weight: number) => void;
}

/** Who shares the expense and how: equally, exact amounts, or by shares. */
export function SplitEditor(p: Props) {
  const total = p.amount !== null && p.amount > 0 ? p.amount : null;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="label !mb-0" id="split-label">
          Split between
        </span>
        <button type="button" className="text-xs font-semibold text-brand-600" onClick={p.onToggleAll}>
          {p.allSelected ? "Clear" : "Everyone on trip"}
        </button>
      </div>
      <Segmented value={p.splitType} onChange={p.onSplitType} options={SPLIT_OPTIONS} />
      <ul aria-labelledby="split-label" className="mt-3 divide-y divide-line rounded-xl border border-line">
        {p.members.map((m) => (
          <PersonRow key={m.id} member={m} {...p} />
        ))}
      </ul>
      {p.splitType === "exact" && total !== null && (
        <ExactProgress assigned={p.exactAssigned} total={total} currency={p.currency} />
      )}
      {p.splitType === "equal" &&
        total !== null &&
        p.participants.length > 0 &&
        total % p.participants.length !== 0 && (
          <p className="mt-2 text-xs text-ink-3">
            Doesn’t divide evenly: the payer absorbs the extra paisa so the total matches exactly.
          </p>
        )}
    </div>
  );
}

function PersonRow({ member: m, ...p }: Props & { member: Member }) {
  const selected = p.participants.includes(m.id);
  const eligible = isActiveOn(m, p.date);
  const share = p.shares?.[m.id];
  const weight = p.weights[m.id] ?? 1;
  return (
    <li className={clsx("flex items-center gap-3 px-3 py-2.5", !eligible && !selected && "opacity-55")}>
      <button
        type="button"
        onClick={() => p.onToggle(m.id)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
        aria-pressed={selected}
      >
        <span
          aria-hidden
          className={clsx(
            "flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition",
            selected ? "border-brand-600 bg-brand-600 text-white" : "border-line",
          )}
        >
          {selected && <Check className="size-3.5" strokeWidth={3} />}
        </span>
        <Avatar member={m} size={28} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {m.name}
            {m.id === p.paidBy && <span className="ml-1.5 text-xs font-medium text-ink-3">paid</span>}
          </span>
          {!eligible && (
            <span className="block text-[11px] font-medium text-amber-700">
              {p.date < m.joinDate ? `Joined ${formatDay(m.joinDate)}` : `Left after ${formatDay(m.lastDate!)}`}
              {selected ? " · included by admin" : p.isAdmin ? " · tap to include" : ""}
            </span>
          )}
        </span>
      </button>
      {selected && p.splitType === "exact" && (
        <input
          inputMode="decimal"
          className="input h-9 w-28 text-right tnum"
          placeholder="0"
          value={p.exact[m.id] ?? ""}
          onChange={(e) => p.onExact(m.id, e.target.value.replace(/[^\d.]/g, ""))}
          aria-label={`${m.name}'s amount`}
        />
      )}
      {selected && p.splitType === "shares" && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn-outline btn-sm !h-8 !px-2"
            onClick={() => p.onWeight(m.id, Math.max(0, weight - 1))}
            aria-label={`Fewer shares for ${m.name}`}
          >
            <Minus className="size-3.5" />
          </button>
          <span className="w-6 text-center text-sm font-bold tnum" aria-label={`${weight} shares`}>
            {weight}
          </span>
          <button
            type="button"
            className="btn-outline btn-sm !h-8 !px-2"
            onClick={() => p.onWeight(m.id, weight + 1)}
            aria-label={`More shares for ${m.name}`}
          >
            <Plus className="size-3.5" />
          </button>
        </div>
      )}
      {selected && p.splitType !== "exact" && share !== undefined && (
        <span className="w-20 text-right text-sm font-semibold text-ink-2 tnum">{formatMoney(share, p.currency)}</span>
      )}
    </li>
  );
}

function ExactProgress({ assigned, total, currency }: { assigned: number; total: number; currency: string }) {
  const diff = total - assigned;
  return (
    <p
      aria-live="polite"
      className={clsx("mt-2 text-right text-xs font-semibold tnum", diff === 0 ? "text-green-700" : "text-amber-700")}
    >
      {formatMoney(assigned, currency)} of {formatMoney(total, currency)} assigned
      {diff !== 0 && ` · ${formatMoney(Math.abs(diff), currency)} ${diff > 0 ? "left" : "over"}`}
    </p>
  );
}
