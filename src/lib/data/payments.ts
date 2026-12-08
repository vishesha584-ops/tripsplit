"use client";
// Settlement payments
import { doc, deleteDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { Payment } from "../types";
import { type Actor, sub, activity, logActivity } from "./shared";

export async function recordPayment(
  tripId: string,
  p: Pick<Payment, "from" | "to" | "amount">,
  actor: Actor,
  label: string,
) {
  const d = db();
  const b = writeBatch(d);
  b.set(doc(sub(d, tripId, "payments")), { ...p, createdAt: Date.now(), createdBy: actor.uid } satisfies Omit<
    Payment,
    "id"
  >);
  const a = activity(d, tripId, label, "payment", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}

export async function deletePayment(tripId: string, id: string, actor: Actor) {
  await deleteDoc(doc(sub(db(), tripId, "payments"), id));
  logActivity(tripId, "undid a settlement payment", "payment", actor);
}
