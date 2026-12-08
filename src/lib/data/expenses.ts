"use client";
// Expenses
import { doc, getDoc, runTransaction, writeBatch, type Firestore } from "firebase/firestore";
import { db } from "../firebase";
import type { Expense, ExpenseFx } from "../types";
import { ConflictError, type Actor, sub, activity } from "./shared";

export type ExpenseInput = Pick<
  Expense,
  "title" | "amount" | "category" | "date" | "paidBy" | "splitType" | "participants" | "shares" | "isFixed"
> & { weights?: Record<string, number> | null; notes?: string; fx?: ExpenseFx | null };

function assertBalanced(e: ExpenseInput) {
  const s = Object.values(e.shares).reduce((a, b) => a + b, 0);
  if (s !== e.amount) throw new Error("Split does not add up to the total");
}

export async function addExpense(
  tripId: string,
  e: ExpenseInput,
  actor: Actor,
  payerName: string,
  currencyFmt: string,
) {
  assertBalanced(e);
  const d = db();
  const ref = doc(sub(d, tripId, "expenses"));
  const now = Date.now();
  const b = writeBatch(d);
  b.set(ref, {
    ...e,
    fx: e.fx ?? null,
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
    updatedBy: actor.name,
    version: 1,
  } satisfies Omit<Expense, "id">);
  const a = activity(d, tripId, `added “${e.title}” · ${currencyFmt} paid by ${payerName}`, "expense", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
  return ref.id;
}

export async function updateExpense(
  tripId: string,
  id: string,
  expectedVersion: number,
  e: ExpenseInput,
  actor: Actor,
) {
  assertBalanced(e);
  const d = db();
  const ref = doc(sub(d, tripId, "expenses"), id);
  try {
    await updateExpenseTx(d, tripId, ref, expectedVersion, e, actor);
  } catch (err) {
    // The security rules also enforce `version == old + 1`, so a racing write can be refused
    // server-side before the transaction retries. Re-check and report it as the conflict it is.
    if ((err as { code?: string }).code === "permission-denied") {
      const snap = await getDoc(ref).catch(() => null);
      if (!snap?.exists()) throw new ConflictError("This expense was deleted by someone else.");
      if ((snap.data() as Expense).version !== expectedVersion) throw new ConflictError();
    }
    throw err;
  }
}

async function updateExpenseTx(
  d: Firestore,
  tripId: string,
  ref: ReturnType<typeof doc>,
  expectedVersion: number,
  e: ExpenseInput,
  actor: Actor,
) {
  await runTransaction(d, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new ConflictError("This expense was deleted by someone else.");
    const cur = snap.data() as Expense;
    if (cur.version !== expectedVersion) throw new ConflictError();
    tx.update(ref, {
      ...e,
      weights: e.weights ?? null,
      fx: e.fx ?? null,
      updatedAt: Date.now(),
      updatedBy: actor.name,
      version: cur.version + 1,
    });
    const a = activity(d, tripId, `edited “${e.title}”`, "expense", actor.name);
    tx.set(a.ref, a.data);
  });
}

export async function deleteExpense(tripId: string, e: Expense, actor: Actor) {
  const d = db();
  const b = writeBatch(d);
  b.delete(doc(sub(d, tripId, "expenses"), e.id));
  const a = activity(d, tripId, `deleted “${e.title}”`, "expense", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}
