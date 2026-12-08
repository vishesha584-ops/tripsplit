import { describe, expect, it } from "vitest";
import { csvCell, expensesCsv, peakDay, personTotals, spendByCategory, spendByDay } from "./analytics";
import { tally } from "./polls";
import type { Expense, Member, Poll } from "./types";

const member = (id: string) =>
  ({ id, name: id[0].toUpperCase() + id.slice(1), joinDate: "2026-12-01", lastDate: null }) as Member;
const members = [member("aman"), member("riya")];
let n = 0;
const expense = (over: Partial<Expense>) =>
  ({
    id: `e${n}`,
    title: "Thing",
    amount: 1000,
    category: "food",
    date: "2026-12-02",
    paidBy: "aman",
    splitType: "equal",
    participants: ["aman", "riya"],
    shares: { aman: 500, riya: 500 },
    createdAt: n++,
    ...over,
  }) as Expense;

const expenses = [
  expense({ category: "stay", amount: 9000, date: "2026-11-28", shares: { aman: 4500, riya: 4500 } }),
  expense({ category: "food", amount: 2400, date: "2026-12-02", paidBy: "riya", shares: { aman: 1200, riya: 1200 } }),
  expense({ category: "food", amount: 600, date: "2026-12-03", shares: { aman: 300, riya: 300 } }),
];

describe("trip analysis", () => {
  it("totals by category, biggest first, leaving out empty categories", () => {
    expect(spendByCategory(expenses)).toEqual([
      { category: "stay", value: 9000 },
      { category: "food", value: 3000 },
    ]);
  });

  it("lists every trip day plus bookings made before the trip", () => {
    const days = spendByDay(expenses, "2026-12-01", "2026-12-03");
    expect(days).toEqual([
      { date: "2026-11-28", dayNo: null, value: 9000 },
      { date: "2026-12-01", dayNo: 1, value: 0 },
      { date: "2026-12-02", dayNo: 2, value: 2400 },
      { date: "2026-12-03", dayNo: 3, value: 600 },
    ]);
    expect(peakDay(days)?.date).toBe("2026-11-28");
    expect(peakDay([{ value: 0 }])).toBeNull();
  });

  it("compares what each person paid with their share", () => {
    const totals = personTotals(members, {
      aman: { paid: 9600, consumed: 6000 },
      riya: { paid: 2400, consumed: 6000 },
    });
    expect(totals.map((t) => [t.name, t.net])).toEqual([
      ["Aman", 3600],
      ["Riya", -3600],
    ]);
  });
});

describe("CSV export", () => {
  it("quotes cells and neutralises spreadsheet formulas in titles", () => {
    expect(csvCell('Dinner "at" Ambrai')).toBe('"Dinner ""at"" Ambrai"');
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell("+91 cab")).toBe('"\'+91 cab"');
    expect(csvCell(42)).toBe('"42"');
  });

  it("writes one row per expense, oldest first, with each person's share", () => {
    const csv = expensesCsv(
      [
        expense({ title: "Later", date: "2026-12-03" }),
        expense({ title: "Earlier", date: "2026-12-01", fx: { currency: "USD", amount: 1200, rateMicro: 83_000_000 } }),
      ],
      members,
      "INR",
    ).split("\n");
    expect(csv[0]).toContain('"Amount (INR)"');
    expect(csv[0]).toContain('"Riya share"');
    expect(csv[1]).toContain('"Earlier"');
    expect(csv[1]).toContain('"USD","12.00","83"');
    expect(csv[2]).toContain('"Later"');
    expect(csv).toHaveLength(3);
  });
});

describe("poll tally", () => {
  const poll = (votes: Record<string, string>) =>
    ({
      id: "p",
      question: "Dinner?",
      options: [
        { id: "a", text: "Lake" },
        { id: "b", text: "Street food" },
        { id: "c", text: "Hotel" },
      ],
      votes,
    }) as Poll;
  it("counts one vote per person and finds the leader", () => {
    const t = tally(poll({ u1: "a", u2: "b", u3: "a", u4: "gone" }));
    expect(t.counts).toEqual({ a: 2, b: 1, c: 0 });
    expect(t.total).toBe(3);
    expect(t.leaders.map((o) => o.id)).toEqual(["a"]);
  });
  it("reports a tie, and no leader before anyone votes", () => {
    expect(tally(poll({ u1: "a", u2: "b" })).leaders.map((o) => o.id)).toEqual(["a", "b"]);
    expect(tally(poll({})).leaders).toEqual([]);
  });
});
