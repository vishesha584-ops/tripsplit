import { describe, expect, it } from "vitest";
import {
  computeBalances,
  defaultParticipants,
  isActiveOn,
  simplifyDebts,
  splitByWeights,
  splitEqual,
  validateExact,
} from "./engine";
import { parseAmount } from "./money";

const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

describe("parseAmount", () => {
  it("parses without float error", () => {
    expect(parseAmount("1.005")).toBeNull();
    expect(parseAmount("1.10")).toBe(110);
    expect(parseAmount("1,200.5")).toBe(120050);
    expect(parseAmount("0.07")).toBe(7);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
  });
});

describe("splitEqual", () => {
  it("always sums to the total", () => {
    for (let total = 0; total < 500; total += 7)
      for (let n = 1; n <= 7; n++) {
        const ids = Array.from({ length: n }, (_, i) => `m${i}`);
        expect(sum(splitEqual(total, ids))).toBe(total);
      }
  });
  it("gives leftover paise to the payer first", () => {
    const s = splitEqual(100, ["a", "b", "c"], "c");
    expect(s).toEqual({ c: 34, a: 33, b: 33 });
  });
  it("rejects empty participants", () => {
    expect(() => splitEqual(100, [])).toThrow();
  });
});

describe("splitByWeights", () => {
  it("sums exactly and respects weights", () => {
    const s = splitByWeights(1000, { a: 2, b: 1, c: 0 });
    expect(sum(s)).toBe(1000);
    expect(s.a).toBe(667);
    expect(s.b).toBe(333);
    expect(s.c).toBeUndefined();
  });
});

describe("validateExact", () => {
  it("requires exact sum", () => {
    expect(validateExact(1000, { a: 500, b: 500 })).toBeNull();
    expect(validateExact(1000, { a: 500, b: 400 })).toMatch(/unassigned/);
    expect(validateExact(1000, { a: 500, b: 600 })).toMatch(/over/);
  });
});

describe("late joiner / early leaver", () => {
  const members = [
    { id: "aman", joinDate: "2026-01-01", lastDate: null },
    { id: "neha", joinDate: "2026-01-04", lastDate: null },
    { id: "karan", joinDate: "2026-01-01", lastDate: "2026-01-03" },
  ] as never[];
  it("excludes people outside their dates", () => {
    expect(defaultParticipants(members, "2026-01-02")).toEqual(["aman", "karan"]);
    expect(defaultParticipants(members, "2026-01-04")).toEqual(["aman", "neha"]);
    expect(isActiveOn({ joinDate: "2026-01-04", lastDate: null }, "2026-01-04")).toBe(true);
  });
});

describe("balances + settlement", () => {
  it("payer's own share is not owed to themselves", () => {
    const L = computeBalances(
      [{ id: "a" }, { id: "b" }],
      [{ amount: 1000, paidBy: "a", shares: { a: 500, b: 500 }, date: "2026-01-01" }],
    );
    expect(L.a.net).toBe(500);
    expect(L.b.net).toBe(-500);
  });

  it("removes circular debts entirely", () => {
    const L = computeBalances(
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      [
        { amount: 100, paidBy: "b", shares: { a: 100 }, date: "d" },
        { amount: 100, paidBy: "c", shares: { b: 100 }, date: "d" },
        { amount: 100, paidBy: "a", shares: { c: 100 }, date: "d" },
      ],
    );
    const nets = Object.fromEntries(Object.entries(L).map(([k, v]) => [k, v.net]));
    expect(simplifyDebts(nets)).toEqual([]);
  });

  it("finds the true minimum number of transfers", () => {
    // Two independent zero-sum pairs + greedy would use 3 transfers; optimal is 2.
    const t = simplifyDebts({ a: 500, b: -500, c: 300, d: -300 });
    expect(t).toHaveLength(2);
    const t2 = simplifyDebts({ a: 4, b: 3, c: -6, d: -1 });
    expect(t2).toHaveLength(3);
    const t3 = simplifyDebts({ a: 10, b: 6, c: -6, d: -10, e: 5, f: -5 });
    expect(t3).toHaveLength(3);
  });

  it("settlement transfers zero out every balance", () => {
    const nets = { a: 1234, b: -500, c: -734, d: 0, e: 300, f: -300 };
    const t = simplifyDebts(nets);
    const after: Record<string, number> = { ...nets };
    for (const x of t) {
      after[x.from] += x.amount;
      after[x.to] -= x.amount;
    }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });

  it("recorded payments reduce balances", () => {
    const L = computeBalances(
      [{ id: "a" }, { id: "b" }],
      [{ amount: 1000, paidBy: "a", shares: { a: 500, b: 500 }, date: "d" }],
      [{ from: "b", to: "a", amount: 500 }],
    );
    expect(L.a.net).toBe(0);
    expect(L.b.net).toBe(0);
  });

  it("matches the PS Rajasthan scenario", () => {
    // Hotel 9000 by Aman (A,R,K) ; Dinner 2400 by Riya (A,R,K) ; Scooter 1200 by Karan (A,R,K,N)
    const e = [
      {
        amount: 900000,
        paidBy: "aman",
        shares: splitEqual(900000, ["aman", "riya", "karan"], "aman"),
        date: "2026-01-01",
      },
      {
        amount: 240000,
        paidBy: "riya",
        shares: splitEqual(240000, ["aman", "riya", "karan"], "riya"),
        date: "2026-01-02",
      },
      {
        amount: 120000,
        paidBy: "karan",
        shares: splitEqual(120000, ["aman", "riya", "karan", "neha"], "karan"),
        date: "2026-01-04",
      },
    ];
    const L = computeBalances([{ id: "aman" }, { id: "riya" }, { id: "karan" }, { id: "neha" }], e);
    expect(L.neha.consumed).toBe(30000); // only the scooter
    const nets = Object.fromEntries(Object.entries(L).map(([k, v]) => [k, v.net]));
    expect(Object.values(nets).reduce((a, b) => a + b, 0)).toBe(0);
    const t = simplifyDebts(nets);
    expect(t.length).toBeLessThanOrEqual(3);
  });
});
