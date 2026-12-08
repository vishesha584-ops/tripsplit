import { describe, expect, it } from "vitest";
import {
  computeShares,
  emptyForm,
  exactAssigned,
  expenseTotals,
  formFromExpense,
  toExpenseInput,
  type ExpenseFormState,
} from "./expense-form";
import type { Expense, Member } from "./types";

const member = (id: string, joinDate: string, lastDate: string | null = null) =>
  ({ id, name: id, uid: null, role: "member", joinedAt: 0, joinDate, lastDate, colorIdx: 0 }) as Member;
const members = [member("aman", "2026-12-01"), member("riya", "2026-12-01"), member("neha", "2026-12-04")];
const defaults = { tripCurrency: "INR", startDate: "2026-12-01", endDate: "2026-12-06", members, myId: "aman" };
const form = (over: Partial<ExpenseFormState> = {}) => ({
  ...emptyForm({ ...defaults, today: "2026-12-05" }),
  ...over,
});

describe("a new expense", () => {
  it("defaults to today, paid by me, split among everyone on the trip that day", () => {
    expect(form()).toMatchObject({
      date: "2026-12-05",
      paidBy: "aman",
      participants: ["aman", "riya", "neha"],
      currency: "INR",
    });
    // Neha joined on Day 4, so she isn't in a Day 2 expense by default.
    expect(emptyForm({ ...defaults, today: "2026-12-02" }).participants).toEqual(["aman", "riya"]);
  });
  it("keeps the date inside the trip", () => {
    expect(emptyForm({ ...defaults, today: "2026-11-20" }).date).toBe("2026-12-01");
    expect(emptyForm({ ...defaults, today: "2026-12-31" }).date).toBe("2026-12-06");
  });
});

describe("totals", () => {
  it("uses the typed amount in the trip currency", () => {
    expect(expenseTotals(form({ amount: "100" }), "INR")).toMatchObject({ amount: 10000, foreign: false });
  });
  it("converts a foreign amount with the locked rate", () => {
    expect(expenseTotals(form({ amount: "45", currency: "USD", rate: "93.155299" }), "INR")).toMatchObject({
      typed: 4500,
      rateMicro: 93_155_299,
      amount: 419199,
      foreign: true,
    });
  });
  it("has no amount until a valid rate is typed", () => {
    expect(expenseTotals(form({ amount: "45", currency: "USD", rate: "" }), "INR").amount).toBeNull();
  });
});

describe("computeShares", () => {
  it("splits equally to the paisa", () => {
    const r = computeShares(form(), 10000);
    expect(r.error).toBeNull();
    expect(Object.values(r.shares!).reduce((a, b) => a + b, 0)).toBe(10000);
  });
  it("splits by shares", () => {
    const r = computeShares(form({ splitType: "shares", weights: { aman: 2, riya: 1, neha: 1 } }), 10000);
    expect(r.shares).toEqual({ aman: 5000, riya: 2500, neha: 2500 });
  });
  it("needs exact amounts to add up", () => {
    const f = form({ splitType: "exact", exact: { aman: "60", riya: "30", neha: "5" } });
    expect(computeShares(f, 10000).error).toMatch(/./);
    expect(exactAssigned(f)).toBe(9500);
    expect(computeShares({ ...f, exact: { aman: "60", riya: "30", neha: "10" } }, 10000).error).toBeNull();
  });
  it("explains what's missing", () => {
    expect(computeShares(form(), null).error).toBe("Enter a valid amount");
    expect(computeShares(form({ participants: [] }), 100).error).toBe("Pick who this is split between");
    expect(computeShares(form({ splitType: "exact", exact: { aman: "abc" } }), 100).error).toBe(
      "Check the per-person amounts",
    );
  });
});

describe("saving", () => {
  it("drops people with a zero exact amount and records the original currency", () => {
    const f = form({
      amount: "10",
      currency: "USD",
      rate: "90",
      splitType: "exact",
      exact: { aman: "900", riya: "0", neha: "" },
      title: "  ",
    });
    const totals = expenseTotals(f, "INR");
    const { shares } = computeShares(f, totals.amount);
    const input = toExpenseInput(f, totals, shares!, "Food");
    expect(input).toMatchObject({
      title: "Food",
      amount: 90000,
      participants: ["aman"],
      fx: { currency: "USD", amount: 1000, rateMicro: 90_000_000 },
    });
  });
  it("round-trips a saved expense back into the form", () => {
    const saved = {
      id: "e1",
      title: "Dinner",
      amount: 419199,
      category: "food",
      date: "2026-12-05",
      paidBy: "riya",
      splitType: "equal",
      participants: ["aman", "riya"],
      shares: { aman: 209599, riya: 209600 },
      weights: null,
      isFixed: false,
      fx: { currency: "USD", amount: 4500, rateMicro: 93_155_299 },
    } as unknown as Expense;
    expect(formFromExpense(saved, "INR")).toMatchObject({
      amount: "45",
      currency: "USD",
      rate: "93.155299",
      weights: { aman: 1, riya: 1 },
    });
  });
});
