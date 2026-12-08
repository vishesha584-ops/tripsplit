"use client";
// Day plans: what the group does each day
import { doc, updateDoc, deleteDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { DayPlan } from "../types";
import { type Actor, sub, activity } from "./shared";

export async function addDayPlan(
  tripId: string,
  p: { date: string; time: string | null; title: string; note?: string | null; stopId?: string | null },
  actor: Actor,
) {
  const d = db();
  const ref = doc(sub(d, tripId, "plans"));
  const b = writeBatch(d);
  b.set(ref, {
    date: p.date,
    time: p.time || null,
    title: p.title.trim(),
    note: p.note?.trim() || null,
    stopId: p.stopId ?? null,
    done: false,
    createdBy: actor.name,
    createdAt: Date.now(),
  } satisfies Omit<DayPlan, "id">);
  const a = activity(d, tripId, `planned ${p.title.trim()}${p.time ? ` at ${p.time}` : ""}`, "route", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}

/** Field-level updates, so ticking one item never clobbers someone editing another. */
export async function updateDayPlan(
  tripId: string,
  id: string,
  patch: Partial<Pick<DayPlan, "done" | "time" | "title" | "note">>,
) {
  await updateDoc(doc(sub(db(), tripId, "plans"), id), patch);
}

export async function deleteDayPlan(tripId: string, id: string) {
  await deleteDoc(doc(sub(db(), tripId, "plans"), id));
}
