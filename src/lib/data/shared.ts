"use client";
// Shared by every data module: document refs, the acting user, dates, colours, activity log.
import { collection, doc, writeBatch, type Firestore } from "firebase/firestore";
import { db } from "../firebase";
import type { Activity } from "../types";

export class ConflictError extends Error {
  constructor(msg = "Someone else changed this while you were editing. Review their version and try again.") {
    super(msg);
    this.name = "ConflictError";
  }
}

export interface Actor {
  uid: string;
  name: string;
}

export const tripRef = (d: Firestore, tripId: string) => doc(d, "trips", tripId);
export const sub = (d: Firestore, tripId: string, name: string) => collection(d, "trips", tripId, name);
export const newId = (d: Firestore, tripId: string, name: string) => doc(sub(d, tripId, name)).id;

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const addDaysISO = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export function colorFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 8;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I confusion
export function makeCode(len = 6) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function activity(d: Firestore, tripId: string, text: string, kind: Activity["kind"], by: string) {
  const ref = doc(sub(d, tripId, "activity"));
  return { ref, data: { text, kind, by, at: Date.now() } satisfies Omit<Activity, "id"> };
}

export async function logActivity(tripId: string, text: string, kind: Activity["kind"], actor: Actor) {
  const d = db();
  const a = activity(d, tripId, text, kind, actor.name);
  const b = writeBatch(d);
  b.set(a.ref, a.data);
  await b.commit().catch(() => {}); // activity is best-effort, never blocks the real change
}
