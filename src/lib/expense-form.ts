// The add/edit expense form as plain data and pure functions, so the rules behind the form
// (currency conversion, split maths, validation) are unit-tested without rendering anything.
import type { ExpenseInput } from "./db";
import { defaultParticipants, splitByWeights, splitEqual, validateExact } from "./engine";
import { clampDate } from "./format";
import { ONE_RATE, convertMinor, minorToInput, parseAmount, parseRate, rateToInput } from "./money";
import type { Category, Expense, Member, SplitType } from "./types";

/** What the user has typed, exactly as typed (strings for amounts so "12." stays editable). */
export interface ExpenseFormState {
  amount: string;
  title: string;
  category: Category;
  date: string;
  paidBy: string;
  splitType: SplitType;
  participants: string[];
  exact: Record<string, string>;
  weights: Record<string, number>;
  isFixed: boolean;
  notes: string;
  /** Currency the expense was actually paid in. */
  currency: string;
  /** Trip-currency units per 1 `currency`, as typed. */
  rate: string;
}

export interface ExpenseFormDefaults {
  tripCurrency: string;
  startDate: string;
  endDate: string;
  today: string;
  members: Member[];
  myId: string | null;
  preset?: Partial<Expense>;
}

const equalWeights = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 1]));

/** A new expense: today (inside the trip), split equally among everyone on the trip that day. */
export function emptyForm({
  tripCurrency,
  startDate,
  endDate,
  today,
  members,
  myId,
  preset,
}: ExpenseFormDefaults): ExpenseFormState {
  const date = preset?.date ?? clampDate(today, startDate, endDate);
  const participants = preset?.participants ?? defaultParticipants(members, date);
  return {
    amount: "",
    title: preset?.title ?? "",
    category: preset?.category ?? "food",
    date,
    paidBy: preset?.paidBy ?? myId ?? members[0]?.id ?? "",
    splitType: "equal",
    participants,
    exact: {},
    weights: equalWeights(participants),
    isFixed: !!preset?.isFixed,
    notes: "",
    currency: tripCurrency,
    rate: "1",
  };
}

/** An existing expense, shown in the currency it was paid in. */
export function formFromExpense(e: Expense, tripCurrency: string): ExpenseFormState {
  return {
    amount: minorToInput(e.fx ? e.fx.amount : e.amount),
    currency: e.fx?.currency ?? tripCurrency,
    rate: e.fx ? rateToInput(e.fx.rateMicro) : "1",
    title: e.title,
    category: e.category,
    date: e.date,
    paidBy: e.paidBy,
    splitType: e.splitType,
    participants: e.participants,
    exact: Object.fromEntries(Object.entries(e.shares).map(([id, v]) => [id, minorToInput(v)])),
    weights: e.weights ?? equalWeights(e.participants),
    isFixed: e.isFixed,
    notes: e.notes ?? "",
  };
}

export interface ExpenseTotals {
  /** Amount as typed, in the paid currency's minor units. */
  typed: number | null;
  /** Locked rate (rate × 10⁶) when paid in another currency. */
  rateMicro: number | null;
  /** Amount in the trip currency's minor units: what gets split. */
  amount: number | null;
  foreign: boolean;
}

/** Converts what was typed into the trip currency with the locked integer rate. */
export function expenseTotals(f: ExpenseFormState, tripCurrency: string): ExpenseTotals {
  const foreign = f.currency !== tripCurrency;
  const typed = parseAmount(f.amount || "0");
  const rateMicro = foreign ? parseRate(f.rate) : ONE_RATE;
  const amount = typed === null || rateMicro === null ? null : foreign ? convertMinor(typed, rateMicro) : typed;
  return { typed, rateMicro, amount, foreign };
}

export type SplitResult = { shares: Record<string, number>; error: string | null } | { shares: null; error: string };

/** Each person's share of `amount` for the chosen split, or the reason it can't be saved yet. */
export function computeShares(f: ExpenseFormState, amount: number | null): SplitResult {
  if (amount === null) return { shares: null, error: "Enter a valid amount" };
  if (f.participants.length === 0) return { shares: null, error: "Pick who this is split between" };
  try {
    if (f.splitType === "equal") return { shares: splitEqual(amount, f.participants, f.paidBy), error: null };
    if (f.splitType === "shares") return { shares: splitByWeights(amount, weightsFor(f), f.paidBy), error: null };
    const shares: Record<string, number> = {};
    for (const id of f.participants) {
      const v = parseAmount(f.exact[id] || "0");
      if (v === null) return { shares: null, error: "Check the per-person amounts" };
      shares[id] = v;
    }
    return { shares, error: validateExact(amount, shares) };
  } catch (e) {
    return { shares: null, error: (e as Error).message };
  }
}

/** Sum of the per-person amounts typed so far (for "₹X of ₹Y assigned"). */
export const exactAssigned = (f: ExpenseFormState) =>
  f.participants.reduce((sum, id) => sum + (parseAmount(f.exact[id] || "0") ?? 0), 0);

const weightsFor = (f: ExpenseFormState) => Object.fromEntries(f.participants.map((id) => [id, f.weights[id] ?? 1]));

/** The document to save. People with a zero exact amount are left out of the split. */
export function toExpenseInput(
  f: ExpenseFormState,
  totals: ExpenseTotals,
  shares: Record<string, number>,
  fallbackTitle: string,
): ExpenseInput {
  const kept = Object.fromEntries(Object.entries(shares).filter(([, v]) => v > 0 || f.splitType !== "exact"));
  const { foreign, typed, rateMicro, amount } = totals;
  return {
    title: f.title.trim() || fallbackTitle,
    amount: amount ?? 0,
    category: f.category,
    date: f.date,
    paidBy: f.paidBy,
    splitType: f.splitType,
    participants: Object.keys(kept),
    shares: kept,
    weights: f.splitType === "shares" ? weightsFor(f) : null,
    isFixed: f.isFixed,
    notes: f.notes.trim(),
    fx: foreign && typed !== null && rateMicro !== null ? { currency: f.currency, amount: typed, rateMicro } : null,
  };
}
