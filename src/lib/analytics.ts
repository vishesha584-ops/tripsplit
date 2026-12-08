// End-of-trip analysis: where the money went, by category, day and person, plus the CSV export.
// Pure functions over expenses (amounts in minor units), so they're unit-tested.
import { dateRange, sumBy } from "./engine";
import { dayNumber } from "./format";
import { CATEGORIES, type Category, type Expense, type Member } from "./types";

export function spendByCategory(expenses: Expense[]): { category: Category; value: number }[] {
  const totals = sumBy(
    expenses,
    (e) => e.category,
    (e) => e.amount,
  );
  return CATEGORIES.map((category) => ({ category, value: totals[category] ?? 0 }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
}

export interface DaySpend {
  date: string;
  /** Trip day number, or null for a date outside the trip (e.g. a booking made before it). */
  dayNo: number | null;
  value: number;
}

/** Every trip day (even with no spending), plus any dates outside the trip that have expenses. */
export function spendByDay(expenses: Expense[], start: string, end: string): DaySpend[] {
  const totals = sumBy(
    expenses,
    (e) => e.date,
    (e) => e.amount,
  );
  const outside = Object.keys(totals).filter((d) => d < start || d > end);
  const dates = [
    ...new Set([...outside.filter((d) => d < start), ...dateRange(start, end), ...outside.filter((d) => d > end)]),
  ];
  return dates.map((date) => ({
    date,
    dayNo: date >= start && date <= end ? dayNumber(start, date) : null,
    value: totals[date] ?? 0,
  }));
}

/** The day with the most spending, or null if nothing was spent. */
export const peakDay = <T extends { value: number }>(days: T[]) =>
  days.reduce<T | null>((top, d) => (d.value > (top?.value ?? 0) ? d : top), null);

export interface PersonTotals {
  id: string;
  name: string;
  /** What they paid for. */
  paid: number;
  /** Their share of the costs. */
  consumed: number;
  net: number;
}

/** Paid vs. share of costs per person, biggest share first. */
export function personTotals(
  members: Member[],
  ledger: Record<string, { paid: number; consumed: number } | undefined>,
): PersonTotals[] {
  return members
    .map((m) => {
      const paid = ledger[m.id]?.paid ?? 0;
      const consumed = ledger[m.id]?.consumed ?? 0;
      return { id: m.id, name: m.name, paid, consumed, net: paid - consumed };
    })
    .sort((a, b) => b.consumed - a.consumed);
}

const toUnits = (minor: number) => (minor / 100).toFixed(2);

/**
 * A spreadsheet-safe cell: quoted, with quotes doubled, and text that a spreadsheet would run as a
 * formula (=, +, -, @ at the start) prefixed with ' so an expense title can't inject a formula.
 */
export function csvCell(value: string | number) {
  const text = String(value);
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** All expenses, oldest first, with each person's share as a column. */
export function expensesCsv(expenses: Expense[], members: Member[], currency: string): string {
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "";
  const header = [
    "Date",
    "Title",
    "Category",
    `Amount (${currency})`,
    "Paid in",
    "Original amount",
    "Rate",
    "Paid by",
    "Split",
    ...members.map((m) => `${m.name} share`),
  ];
  const rows = [...expenses]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((e) => [
      e.date,
      e.title,
      e.category,
      toUnits(e.amount),
      e.fx?.currency ?? currency,
      e.fx ? toUnits(e.fx.amount) : "",
      e.fx ? String(e.fx.rateMicro / 1e6) : "",
      name(e.paidBy),
      e.splitType,
      ...members.map((m) => toUnits(e.shares[m.id] ?? 0)),
    ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}
