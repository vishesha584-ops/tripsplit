// Deterministic expense + settlement engine. No LLM, no floats: integer minor units only.
import type { Expense, Member, Payment } from "./types";

/* ------------------------------------------------------------------ */
/* Participation (late joiner / early leaver rule)                     */
/* ------------------------------------------------------------------ */

/** Is the member on the trip on a given day (YYYY-MM-DD)? Inclusive on both ends. */
export function isActiveOn(member: Pick<Member, "joinDate" | "lastDate">, date: string): boolean {
  if (member.joinDate && date < member.joinDate) return false;
  if (member.lastDate && date > member.lastDate) return false;
  return true;
}

/** Default participants for a new expense on `date`: everyone who is on the trip that day. */
export function defaultParticipants(members: Member[], date: string): string[] {
  return members.filter((m) => isActiveOn(m, date)).map((m) => m.id);
}

/* ------------------------------------------------------------------ */
/* Splitting with exact rounding                                       */
/* ------------------------------------------------------------------ */

/**
 * Order used to hand out leftover paise: the payer first (they absorb rounding,
 * so nobody "owes" an extra paisa to someone else), then by id for determinism.
 */
function remainderOrder(ids: string[], payerId?: string): string[] {
  const sorted = [...ids].sort();
  if (payerId && sorted.includes(payerId)) {
    return [payerId, ...sorted.filter((id) => id !== payerId)];
  }
  return sorted;
}

/** Equal split. Result always sums exactly to `total`. */
export function splitEqual(total: number, ids: string[], payerId?: string): Record<string, number> {
  const uniq = Array.from(new Set(ids));
  if (uniq.length === 0) throw new Error("Select at least one person to split with");
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Invalid amount");
  const base = Math.floor(total / uniq.length);
  let rem = total - base * uniq.length;
  const out: Record<string, number> = {};
  for (const id of remainderOrder(uniq, payerId)) {
    out[id] = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
  }
  return out;
}

/** Weighted split (e.g. nights stayed) using the largest-remainder method. Sums exactly to `total`. */
export function splitByWeights(
  total: number,
  weights: Record<string, number>,
  payerId?: string,
): Record<string, number> {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const W = entries.reduce((s, [, w]) => s + w, 0);
  if (entries.length === 0 || W <= 0) throw new Error("Give at least one person a share");
  const out: Record<string, number> = {};
  const fracs: { id: string; frac: number }[] = [];
  let assigned = 0;
  for (const [id, w] of entries) {
    const exact = (total * w) / W;
    const fl = Math.floor(exact);
    out[id] = fl;
    assigned += fl;
    fracs.push({ id, frac: exact - fl });
  }
  let rem = total - assigned;
  const order = remainderOrder(
    entries.map(([id]) => id),
    payerId,
  );
  fracs.sort((a, b) => b.frac - a.frac || order.indexOf(a.id) - order.indexOf(b.id));
  for (let i = 0; rem > 0; i = (i + 1) % fracs.length, rem--) out[fracs[i].id] += 1;
  return out;
}

/** Validate exact amounts per person. Returns an error message or null. */
export function validateExact(total: number, shares: Record<string, number>): string | null {
  const vals = Object.values(shares);
  if (vals.some((v) => !Number.isSafeInteger(v) || v < 0)) return "Amounts must be positive";
  const sum = vals.reduce((s, v) => s + v, 0);
  if (sum !== total) {
    const diff = total - sum;
    return diff > 0
      ? `${(diff / 100).toFixed(2)} still unassigned`
      : `${(-diff / 100).toFixed(2)} over the total`;
  }
  if (!vals.some((v) => v > 0)) return "Assign the amount to at least one person";
  return null;
}

/* ------------------------------------------------------------------ */
/* Balances                                                            */
/* ------------------------------------------------------------------ */

export interface Ledger {
  paid: number; // total this person paid for expenses
  consumed: number; // their share of expenses
  sent: number; // settlement payments they made
  received: number; // settlement payments they received
  net: number; // + = is owed money, - = owes money
}

export function computeBalances(
  members: Pick<Member, "id">[],
  expenses: Pick<Expense, "amount" | "paidBy" | "shares" | "date">[],
  payments: Pick<Payment, "from" | "to" | "amount">[] = [],
  asOfDate?: string,
): Record<string, Ledger> {
  const L: Record<string, Ledger> = {};
  const get = (id: string) => (L[id] ??= { paid: 0, consumed: 0, sent: 0, received: 0, net: 0 });
  members.forEach((m) => get(m.id));
  for (const e of expenses) {
    if (asOfDate && e.date > asOfDate) continue;
    get(e.paidBy).paid += e.amount;
    for (const [id, share] of Object.entries(e.shares)) get(id).consumed += share;
  }
  if (!asOfDate) {
    for (const p of payments) {
      get(p.from).sent += p.amount;
      get(p.to).received += p.amount;
    }
  }
  // The payer's own share cancels out: paid - consumed only counts what OTHERS owe them.
  for (const l of Object.values(L)) l.net = l.paid - l.consumed + l.sent - l.received;
  return L;
}

/* ------------------------------------------------------------------ */
/* Debt simplification                                                 */
/* ------------------------------------------------------------------ */

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

/** Greedy settle within one group: largest debtor pays largest creditor. Produces <= k-1 transfers. */
function greedySettle(entries: [string, number][]): Transfer[] {
  const cred = entries.filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
  const debt = entries.filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
  const byAmt = (a: { id: string; v: number }, b: { id: string; v: number }) =>
    b.v - a.v || (a.id < b.id ? -1 : 1);
  const out: Transfer[] = [];
  while (cred.length && debt.length) {
    cred.sort(byAmt);
    debt.sort(byAmt);
    const c = cred[0];
    const d = debt[0];
    const amt = Math.min(c.v, d.v);
    out.push({ from: d.id, to: c.id, amount: amt });
    c.v -= amt;
    d.v -= amt;
    if (c.v === 0) cred.shift();
    if (d.v === 0) debt.shift();
  }
  return out;
}

/**
 * Minimise the number of settlement transfers.
 *
 * With n people holding non-zero balances, the minimum number of transfers is
 * n - g, where g is the maximum number of disjoint groups whose balances sum to
 * zero. For up to MAX_EXACT people we find g exactly with a subset DP
 * (O(2^n * n)); each zero-sum group is then settled with k-1 transfers.
 * Larger groups fall back to the greedy algorithm (still <= n-1 transfers).
 * Circular debts (A->B->C->A) disappear because we only ever settle NET balances.
 */
export const MAX_EXACT = 16;

export function simplifyDebts(net: Record<string, number>): Transfer[] {
  const items = Object.entries(net)
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const total = items.reduce((s, [, v]) => s + v, 0);
  if (total !== 0) throw new Error(`Balances do not sum to zero (${total})`);
  const n = items.length;
  if (n === 0) return [];
  if (n > MAX_EXACT) return greedySettle(items);

  const size = 1 << n;
  const sum = new Float64Array(size);
  const dp = new Int16Array(size);
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    const i = 31 - Math.clz32(low);
    sum[mask] = sum[mask ^ low] + items[i][1];
    let best = 0;
    for (let m = mask; m; m &= m - 1) {
      const bit = m & -m;
      const v = dp[mask ^ bit];
      if (v > best) best = v;
    }
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
  }

  // Reconstruct an element order whose zero-sum prefixes mark group boundaries.
  const seq: number[] = [];
  let mask = size - 1;
  while (mask) {
    const z = sum[mask] === 0 ? 1 : 0;
    let pick = -1;
    for (let m = mask; m; m &= m - 1) {
      const bit = m & -m;
      if (dp[mask ^ bit] + z === dp[mask]) {
        pick = 31 - Math.clz32(bit);
        break;
      }
    }
    seq.push(pick);
    mask ^= 1 << pick;
  }
  seq.reverse();

  const out: Transfer[] = [];
  let group: [string, number][] = [];
  let running = 0;
  for (const i of seq) {
    group.push(items[i]);
    running += items[i][1];
    if (running === 0) {
      out.push(...greedySettle(group));
      group = [];
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Analytics                                                           */
/* ------------------------------------------------------------------ */

export function sumBy<T>(rows: T[], key: (r: T) => string, val: (r: T) => number) {
  const out: Record<string, number> = {};
  for (const r of rows) out[key(r)] = (out[key(r)] ?? 0) + val(r);
  return out;
}

/** List of YYYY-MM-DD dates from start to end inclusive. */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(start + "T00:00:00Z");
  const e = new Date(end + "T00:00:00Z");
  if (isNaN(d.getTime()) || isNaN(e.getTime())) return out;
  for (let i = 0; d <= e && i < 400; i++) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
