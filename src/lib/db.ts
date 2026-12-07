"use client";
// All Firestore writes live here. Concurrency strategy:
//  * Every entity (stop, expense, member, payment) is its own document, so two people editing
//    different things never touch the same document.
//  * Edits are field-level updates (updateDoc), never whole-document overwrites.
//  * Stop order uses fractional index keys: inserting/reordering writes ONLY the moved stop.
//  * Expense edits run in a transaction with an optimistic `version` check: if someone else saved
//    first, the edit is rejected with a ConflictError instead of silently overwriting their change.
//  * Joining, claiming a guest seat, role changes and closing a trip are transactions.
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { db } from "./firebase";
import { splitEqual } from "./engine";
import type { ExploreCache } from "./explore";
import type { StopGuide } from "./stop-guide";
import type { Activity, Category, DayPlan, Expense, ExpenseFx, Member, Payment, Poll, Stop, StopLeg, TravelMode, Trip } from "./types";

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

const tripRef = (d: Firestore, tripId: string) => doc(d, "trips", tripId);
const sub = (d: Firestore, tripId: string, name: string) => collection(d, "trips", tripId, name);
const newId = (d: Firestore, tripId: string, name: string) => doc(sub(d, tripId, name)).id;

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const addDaysISO = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export function colorFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 8;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I confusion
function makeCode(len = 6) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

function activity(d: Firestore, tripId: string, text: string, kind: Activity["kind"], by: string) {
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

/* ------------------------------------------------------------------ */
/* Trips                                                               */
/* ------------------------------------------------------------------ */

export interface PlaceCoords {
  lat: number | null;
  lng: number | null;
  label: string | null;
}

export interface NewTripInput {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
}

export async function createTrip(input: NewTripInput, actor: Actor, opts?: { demo?: boolean; originPlace?: PlaceCoords; destinationPlace?: PlaceCoords }) {
  const d = db();
  const tRef = doc(collection(d, "trips"));
  const memberId = newId(d, tRef.id, "members");
  let code = "";
  await runTransaction(d, async (tx) => {
    for (let i = 0; i < 5; i++) {
      code = makeCode();
      const snap = await tx.get(doc(d, "joinCodes", code));
      if (!snap.exists()) break;
      code = "";
    }
    if (!code) throw new Error("Could not allocate a join code, please retry");
    const now = Date.now();
    const trip: Omit<Trip, "id"> = {
      ...input,
      joinCode: code,
      status: "open",
      memberUids: [actor.uid],
      adminUids: [actor.uid],
      createdBy: actor.uid,
      createdAt: now,
      closedAt: null,
      isDemo: !!opts?.demo,
    };
    tx.set(tRef, trip);
    tx.set(doc(d, "joinCodes", code), { tripId: tRef.id, createdBy: actor.uid });
    const me: Omit<Member, "id"> = {
      name: actor.name,
      uid: actor.uid,
      role: "admin",
      joinedAt: now,
      joinDate: input.startDate,
      lastDate: null,
      colorIdx: colorFor(memberId),
    };
    tx.set(doc(sub(d, tRef.id, "members"), memberId), me);
    const k1 = generateKeyBetween(null, null);
    const k2 = generateKeyBetween(k1, null);
    const stop = (name: string, order: string, mode: TravelMode | null, place?: PlaceCoords): Omit<Stop, "id"> => ({
      name,
      order,
      modeFromPrev: mode,
      arrival: null,
      departure: null,
      stayNote: null,
      notes: "",
      lat: place?.lat ?? null,
      lng: place?.lng ?? null,
      placeLabel: place?.label ?? null,
      leg: null,
      updatedAt: now,
      updatedBy: actor.name,
    });
    if (!opts?.demo) {
      tx.set(doc(sub(d, tRef.id, "stops")), stop(input.origin, k1, null, opts?.originPlace));
      tx.set(doc(sub(d, tRef.id, "stops")), stop(input.destination, k2, "car", opts?.destinationPlace));
    }
    const a = activity(d, tRef.id, `created the trip “${input.name}”`, "trip", actor.name);
    tx.set(a.ref, a.data);
  });
  return { tripId: tRef.id, memberId, code };
}

export async function updateTrip(tripId: string, patch: Partial<Pick<Trip, "name" | "startDate" | "endDate" | "currency" | "origin" | "destination">>, actor: Actor) {
  await updateDoc(tripRef(db(), tripId), patch);
  logActivity(tripId, "updated trip settings", "trip", actor);
}

export async function setTripStatus(tripId: string, status: Trip["status"], actor: Actor) {
  const d = db();
  await runTransaction(d, async (tx) => {
    const snap = await tx.get(tripRef(d, tripId));
    if (!snap.exists()) throw new Error("Trip not found");
    if (!(snap.data().adminUids as string[]).includes(actor.uid)) throw new Error("Only admins can do this");
    tx.update(tripRef(d, tripId), { status, closedAt: status === "closed" ? Date.now() : null });
    const a = activity(d, tripId, status === "closed" ? "closed the trip and generated the settlement" : "reopened the trip", "trip", actor.name);
    tx.set(a.ref, a.data);
  });
}

export async function resolveJoinCode(code: string): Promise<string | null> {
  const d = db();
  const snap = await runTransaction(d, (tx) => tx.get(doc(d, "joinCodes", code.trim().toUpperCase())));
  return snap.exists() ? (snap.data().tripId as string) : null;
}

/** Join a trip, optionally claiming an unclaimed guest seat. Records the exact join time. */
export async function joinTrip(tripId: string, actor: Actor, claimMemberId?: string) {
  const d = db();
  return runTransaction(d, async (tx) => {
    const tSnap = await tx.get(tripRef(d, tripId));
    if (!tSnap.exists()) throw new Error("This trip no longer exists");
    const trip = tSnap.data() as Trip;
    if ((trip.memberUids ?? []).includes(actor.uid)) return { already: true };
    const now = Date.now();
    if (claimMemberId) {
      const mRef = doc(sub(d, tripId, "members"), claimMemberId);
      const mSnap = await tx.get(mRef);
      if (!mSnap.exists()) throw new Error("That person was removed");
      if (mSnap.data().uid) throw new ConflictError("Someone already claimed this name. Pick another or join as new.");
      tx.update(mRef, { uid: actor.uid });
      const a = activity(d, tripId, "joined the trip", "member", mSnap.data().name);
      tx.set(a.ref, a.data);
    } else {
      const today = todayISO();
      const joinDate = today < trip.startDate ? trip.startDate : today;
      const mRef = doc(sub(d, tripId, "members"));
      const m: Omit<Member, "id"> = {
        name: actor.name,
        uid: actor.uid,
        role: "member",
        joinedAt: now,
        joinDate,
        lastDate: null,
        colorIdx: colorFor(mRef.id),
      };
      tx.set(mRef, m);
      const a = activity(d, tripId, `joined the trip (charged from ${joinDate})`, "member", actor.name);
      tx.set(a.ref, a.data);
    }
    tx.update(tripRef(d, tripId), { memberUids: arrayUnion(actor.uid) });
    return { already: false };
  });
}

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */

export async function addGuestMember(tripId: string, name: string, joinDate: string, actor: Actor) {
  const d = db();
  const ref = doc(sub(d, tripId, "members"));
  const b = writeBatch(d);
  b.set(ref, {
    name,
    uid: null,
    role: "member",
    joinedAt: Date.now(),
    joinDate,
    lastDate: null,
    colorIdx: colorFor(ref.id),
  } satisfies Omit<Member, "id">);
  const a = activity(d, tripId, `added ${name} (from ${joinDate})`, "member", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
  return ref.id;
}

export async function updateMember(
  tripId: string,
  member: Member,
  patch: Partial<Pick<Member, "name" | "joinDate" | "lastDate" | "upiId" | "role">>,
  actor: Actor,
) {
  const d = db();
  await runTransaction(d, async (tx) => {
    const mRef = doc(sub(d, tripId, "members"), member.id);
    const tRef = tripRef(d, tripId);
    const [mSnap, tSnap] = await Promise.all([tx.get(mRef), tx.get(tRef)]);
    if (!mSnap.exists()) throw new Error("Member was removed");
    const current = mSnap.data() as Member;
    if (patch.role && patch.role !== current.role) {
      const admins = (tSnap.data()?.adminUids ?? []) as string[];
      if (patch.role === "member" && current.uid && admins.length <= 1 && admins.includes(current.uid))
        throw new Error("A trip needs at least one admin");
      if (current.uid)
        tx.update(tRef, { adminUids: patch.role === "admin" ? arrayUnion(current.uid) : arrayRemove(current.uid) });
    }
    tx.update(mRef, patch);
    let text = `updated ${current.name}`;
    if (patch.lastDate) text = `marked ${current.name} as left after ${patch.lastDate}`;
    else if (patch.lastDate === null && current.lastDate) text = `marked ${current.name} as back on the trip`;
    else if (patch.role) text = `made ${current.name} ${patch.role}`;
    else if (patch.joinDate) text = `set ${current.name}'s join date to ${patch.joinDate}`;
    const a = activity(d, tripId, text, "member", actor.name);
    tx.set(a.ref, a.data);
  });
}

export async function removeMember(tripId: string, member: Member, actor: Actor) {
  const d = db();
  const used = await getDocs(query(sub(d, tripId, "expenses"), where("participants", "array-contains", member.id)));
  const paid = await getDocs(query(sub(d, tripId, "expenses"), where("paidBy", "==", member.id)));
  if (!used.empty || !paid.empty)
    throw new Error(`${member.name} is part of expenses. Mark them as left instead.`);
  const b = writeBatch(d);
  b.delete(doc(sub(d, tripId, "members"), member.id));
  if (member.uid) b.update(tripRef(d, tripId), { memberUids: arrayRemove(member.uid), adminUids: arrayRemove(member.uid) });
  const a = activity(d, tripId, `removed ${member.name}`, "member", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}

/* ------------------------------------------------------------------ */
/* Route                                                               */
/* ------------------------------------------------------------------ */

export function sortStops(stops: Stop[]): Stop[] {
  // Ties (two people inserting at the same spot at the same moment) are broken by id,
  // so every client shows the identical order.
  return [...stops].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1));
}

export async function addStop(
  tripId: string,
  prevOrder: string | null,
  nextOrder: string | null,
  data: { name: string; modeFromPrev: TravelMode | null; arrival?: string | null; departure?: string | null; notes?: string; stayNote?: string | null; lat?: number | null; lng?: number | null; placeLabel?: string | null },
  actor: Actor,
) {
  const d = db();
  let order: string;
  try {
    order = generateKeyBetween(prevOrder, nextOrder);
  } catch {
    order = generateKeyBetween(prevOrder, null);
  }
  const ref = doc(sub(d, tripId, "stops"));
  const b = writeBatch(d);
  b.set(ref, {
    name: data.name,
    order,
    modeFromPrev: prevOrder === null ? null : data.modeFromPrev,
    arrival: data.arrival ?? null,
    departure: data.departure ?? null,
    stayNote: data.stayNote ?? null,
    notes: data.notes ?? "",
    lat: data.lat ?? null,
    lng: data.lng ?? null,
    placeLabel: data.placeLabel ?? null,
    leg: null,
    updatedAt: Date.now(),
    updatedBy: actor.name,
  } satisfies Omit<Stop, "id">);
  const a = activity(d, tripId, `added stop ${data.name}`, "route", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
  return ref.id;
}

export async function updateStop(tripId: string, stopId: string, patch: Partial<Omit<Stop, "id" | "updatedAt" | "updatedBy">>, actor: Actor, label?: string) {
  const d = db();
  const b = writeBatch(d);
  // update() fails if the stop was deleted meanwhile - surfaced to the user, nothing is resurrected.
  b.update(doc(sub(d, tripId, "stops"), stopId), { ...patch, updatedAt: Date.now(), updatedBy: actor.name });
  if (label) {
    const a = activity(d, tripId, label, "route", actor.name);
    b.set(a.ref, a.data);
  }
  await b.commit();
}

/**
 * Cache a computed leg on its destination stop. Deliberately quiet: no activity entry and no
 * "edited by" change, since it's derived data. Two devices computing the same leg write identical values.
 */
export async function cacheStopLeg(tripId: string, stopId: string, leg: StopLeg) {
  await updateDoc(doc(sub(db(), tripId, "stops"), stopId), { leg }).catch(() => {});
}

/** Save AI suggestions on the stop so the whole group sees them without another AI call. */
export async function cacheStopGuide(tripId: string, stopId: string, guide: StopGuide) {
  await updateDoc(doc(sub(db(), tripId, "stops"), stopId), { guide });
}

/** Save the kinds of experiences I want on this trip (my own member doc only). */
export async function setMyInterests(tripId: string, memberId: string, interests: string[]) {
  await updateDoc(doc(sub(db(), tripId, "members"), memberId), { interests });
}

/** One shared "explore along the route" result per trip, so the group sees the same picks. */
export const exploreRef = (tripId: string) => doc(db(), "trips", tripId, "ai", "explore");
export async function cacheExplore(tripId: string, data: Omit<ExploreCache, "generatedAt">) {
  await setDoc(exploreRef(tripId), { ...data, generatedAt: Date.now() } satisfies ExploreCache);
}

/** Quietly attach coordinates found by geocoding a typed stop name. */
export async function cacheStopPlace(tripId: string, stopId: string, place: { lat: number; lng: number; placeLabel: string | null }) {
  await updateDoc(doc(sub(db(), tripId, "stops"), stopId), place).catch(() => {});
}

export async function moveStop(tripId: string, stop: Stop, prevOrder: string | null, nextOrder: string | null, actor: Actor) {
  let order: string;
  try {
    order = generateKeyBetween(prevOrder, nextOrder);
  } catch {
    order = generateKeyBetween(prevOrder, null);
  }
  await updateStop(tripId, stop.id, { order }, actor, `moved ${stop.name} in the route`);
}

export async function deleteStop(tripId: string, stop: Stop, actor: Actor) {
  const d = db();
  const b = writeBatch(d);
  b.delete(doc(sub(d, tripId, "stops"), stop.id));
  const a = activity(d, tripId, `removed stop ${stop.name}`, "route", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}

/* ------------------------------------------------------------------ */
/* Expenses                                                            */
/* ------------------------------------------------------------------ */

export type ExpenseInput = Pick<
  Expense,
  "title" | "amount" | "category" | "date" | "paidBy" | "splitType" | "participants" | "shares" | "isFixed"
> & { weights?: Record<string, number> | null; notes?: string; fx?: ExpenseFx | null };

function assertBalanced(e: ExpenseInput) {
  const s = Object.values(e.shares).reduce((a, b) => a + b, 0);
  if (s !== e.amount) throw new Error("Split does not add up to the total");
}

export async function addExpense(tripId: string, e: ExpenseInput, actor: Actor, payerName: string, currencyFmt: string) {
  assertBalanced(e);
  const d = db();
  const ref = doc(sub(d, tripId, "expenses"));
  const now = Date.now();
  const b = writeBatch(d);
  b.set(ref, { ...e, fx: e.fx ?? null, createdBy: actor.uid, createdAt: now, updatedAt: now, updatedBy: actor.name, version: 1 } satisfies Omit<Expense, "id">);
  const a = activity(d, tripId, `added “${e.title}” · ${currencyFmt} paid by ${payerName}`, "expense", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
  return ref.id;
}

export async function updateExpense(tripId: string, id: string, expectedVersion: number, e: ExpenseInput, actor: Actor) {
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

async function updateExpenseTx(d: Firestore, tripId: string, ref: ReturnType<typeof doc>, expectedVersion: number, e: ExpenseInput, actor: Actor) {
  await runTransaction(d, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new ConflictError("This expense was deleted by someone else.");
    const cur = snap.data() as Expense;
    if (cur.version !== expectedVersion) throw new ConflictError();
    tx.update(ref, { ...e, weights: e.weights ?? null, fx: e.fx ?? null, updatedAt: Date.now(), updatedBy: actor.name, version: cur.version + 1 });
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

/* ------------------------------------------------------------------ */
/* Settlement payments                                                 */
/* ------------------------------------------------------------------ */

export async function recordPayment(tripId: string, p: Pick<Payment, "from" | "to" | "amount">, actor: Actor, label: string) {
  const d = db();
  const b = writeBatch(d);
  b.set(doc(sub(d, tripId, "payments")), { ...p, createdAt: Date.now(), createdBy: actor.uid } satisfies Omit<Payment, "id">);
  const a = activity(d, tripId, label, "payment", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}

export async function deletePayment(tripId: string, id: string, actor: Actor) {
  await deleteDoc(doc(sub(db(), tripId, "payments"), id));
  logActivity(tripId, "undid a settlement payment", "payment", actor);
}

/* ------------------------------------------------------------------ */
/* Demo trip (the PS sample scenario, pre-filled)                      */
/* ------------------------------------------------------------------ */

export async function createDemoTrip(actor: Actor) {
  const start = addDaysISO(todayISO(), -4); // Day 5 of 6 is today
  const day = (n: number) => addDaysISO(start, n - 1);
  const { tripId, memberId: aman } = await createTrip(
    { name: "Rajasthan Trip", origin: "Delhi", destination: "Udaipur", startDate: day(1), endDate: day(6), currency: "INR" },
    actor,
    { demo: true },
  );
  const d = db();
  const b = writeBatch(d);
  const mk = (name: string, joinDate: string, interests: string[]) => {
    const ref = doc(sub(d, tripId, "members"));
    b.set(ref, { name, uid: null, role: "member", joinedAt: new Date(joinDate + "T10:00:00").getTime(), joinDate, lastDate: null, colorIdx: colorFor(ref.id), interests } satisfies Omit<Member, "id">);
    return ref.id;
  };
  // Their picks for "Explore along the route", so the demo shows a real group mix.
  const riya = mk("Riya", day(1), ["nature", "photography", "food"]);
  const karan = mk("Karan", day(1), ["adventure", "nature", "nightlife"]);
  const neha = mk("Neha", day(4), ["heritage", "food", "shopping"]);

  let prev: string | null = null;
  const stops: [string, TravelMode | null, string | null, string | null, string, number, number][] = [
    ["Delhi", null, null, `${day(1)}T06:00`, "Meet at New Delhi station, Gate 1", 28.6139, 77.209],
    ["Jaipur", "train", `${day(1)}T10:30`, `${day(3)}T09:00`, "Hawa Mahal, Amber Fort, dinner at Chokhi Dhani", 26.9124, 75.7873],
    ["Ajmer", "car", `${day(3)}T11:30`, `${day(3)}T17:00`, "Added on Day 3. Ajmer Sharif Dargah", 26.4499, 74.6399],
    ["Pushkar", "car", `${day(3)}T18:00`, `${day(5)}T08:00`, "Neha joins here. Camel safari, Brahma temple", 26.4877, 74.5578],
    ["Udaipur", "bus", `${day(5)}T14:00`, `${day(6)}T20:00`, "City Palace, Lake Pichola boat ride", 24.5854, 73.7125],
  ];
  for (const [name, mode, arrival, departure, notes, lat, lng] of stops) {
    const order: string = generateKeyBetween(prev, null);
    prev = order;
    b.set(doc(sub(d, tripId, "stops")), {
      name, order, modeFromPrev: mode, arrival, departure, stayNote: null, notes,
      lat, lng, placeLabel: "Rajasthan, India", leg: null, updatedAt: Date.now(), updatedBy: actor.name,
    } satisfies Omit<Stop, "id">);
  }

  const now = Date.now();
  const exp = (title: string, rupees: number, category: Category, date: string, paidBy: string, participants: string[], isFixed = false, exact?: Record<string, number>) => {
    const amount = rupees * 100;
    const shares = exact ? Object.fromEntries(Object.entries(exact).map(([k, v]) => [k, v * 100])) : splitEqual(amount, participants, paidBy);
    b.set(doc(sub(d, tripId, "expenses")), {
      title, amount, category, date, paidBy, splitType: exact ? "exact" : "equal", participants, shares, weights: null, isFixed,
      createdBy: actor.uid, createdAt: now, updatedAt: now, updatedBy: actor.name, version: 1,
    } satisfies Omit<Expense, "id">);
  };
  const trio = [aman, riya, karan];
  const all = [aman, riya, karan, neha];
  exp("Jaipur hotel booking", 9000, "stay", day(1), aman, trio, true);
  exp("Delhi → Jaipur train tickets", 2550, "transport", day(1), aman, trio, true);
  exp("Dinner at Chokhi Dhani", 2400, "food", day(2), riya, trio);
  exp("Amber Fort entry + guide", 1350, "activities", day(2), karan, trio);
  exp("Cab Jaipur → Ajmer → Pushkar", 3200, "transport", day(3), aman, trio, true);
  exp("Scooter rental", 1200, "transport", day(4), karan, all);
  exp("Camel safari", 2000, "activities", day(4), riya, all);
  exp("Pushkar cafe brunch", 1180, "food", day(4), neha, all);
  exp("Bandhani shopping", 1700, "shopping", day(5), riya, [riya, neha], false, { [riya]: 1100, [neha]: 600 });
  exp("Bus to Udaipur", 1600, "transport", day(5), karan, all, true);
  exp("Lake Pichola boat ride", 1400, "activities", day(5), neha, all);

  for (const [by, t, kind, ago] of [
    [actor.name, "added Riya, Karan and Neha", "member", 6],
    [actor.name, "added stop Ajmer between Jaipur and Pushkar", "route", 4],
    ["Neha", "joined the trip (charged from Day 4)", "member", 3],
  ] as const) {
    b.set(doc(sub(d, tripId, "activity")), { text: t, kind, by, at: now - ago * 3600_000 } satisfies Omit<Activity, "id">);
  }
  // A day-by-day plan; days already behind us are ticked off.
  for (const [n, time, title, done] of [
    [1, "12:30", "Lunch at LMB, Johari Bazaar", true],
    [1, "17:30", "Hawa Mahal at sunset", true],
    [1, "20:00", "Dinner at Chokhi Dhani", true],
    [2, "09:00", "Amber Fort (go early, beat the heat)", true],
    [2, "13:30", "City Palace and Jantar Mantar", true],
    [2, null, "Block-print shopping at Bapu Bazaar", true],
    [3, "12:30", "Ajmer Sharif Dargah", true],
    [3, "19:00", "Evening aarti at Pushkar ghats", true],
    [4, "06:30", "Sunrise camel safari", true],
    [4, "16:00", "Savitri Temple hill walk", false],
    [5, "16:30", "Lake Pichola boat ride", false],
    [5, "19:30", "Dinner at Ambrai Ghat", false],
    [6, "10:00", "City Palace, Udaipur", false],
    [6, "19:00", "Dharohar dance show at Bagore ki Haveli", false],
  ] as const) {
    b.set(doc(sub(d, tripId, "plans")), { date: day(n), time, title, note: null, stopId: null, done, createdBy: n % 2 ? "Riya" : actor.name || "Aman", createdAt: now - (7 - n) * 3600_000 } satisfies Omit<DayPlan, "id">);
  }
  // Rename creator for the story while keeping their real account linked.
  b.update(doc(sub(d, tripId, "members"), aman), { name: actor.name || "Aman" });
  await b.commit();
  // An open group decision, so the demo shows live polls.
  await createPoll(tripId, "Dinner tonight in Udaipur?", ["Lakeside at Ambrai Ghat", "Street food near Hathi Pol", "Rooftop at the hotel"], actor).catch(() => {});
  return tripId;
}

/* ------------------------------------------------------------------ */
/* Polls: group decisions, voted live                                  */
/* ------------------------------------------------------------------ */

const optionId = () => Math.random().toString(36).slice(2, 10);

export async function createPoll(tripId: string, question: string, options: string[], actor: Actor) {
  const d = db();
  const ref = doc(sub(d, tripId, "polls"));
  const b = writeBatch(d);
  b.set(ref, {
    question: question.trim(),
    options: options.map((text) => ({ id: optionId(), text: text.trim() })),
    votes: {},
    createdBy: actor.name,
    createdByUid: actor.uid,
    createdAt: Date.now(),
    closed: false,
  } satisfies Omit<Poll, "id">);
  const a = activity(d, tripId, `asked “${question.trim()}”`, "trip", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
  return ref.id;
}

/** Field-level write of MY vote only: two people voting at once never overwrite each other. */
export async function votePoll(tripId: string, pollId: string, optionId: string | null, actor: Actor) {
  await updateDoc(doc(sub(db(), tripId, "polls"), pollId), { [`votes.${actor.uid}`]: optionId ?? deleteField() });
}

export async function setPollClosed(tripId: string, poll: Poll, closed: boolean, actor: Actor, winner?: string) {
  const d = db();
  const b = writeBatch(d);
  b.update(doc(sub(d, tripId, "polls"), poll.id), { closed });
  const text = closed ? `closed the poll “${poll.question}”${winner ? `: ${winner}` : ""}` : `reopened the poll “${poll.question}”`;
  const a = activity(d, tripId, text, "trip", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}

export async function deletePoll(tripId: string, pollId: string) {
  await deleteDoc(doc(sub(db(), tripId, "polls"), pollId));
}

/* ------------------------------------------------------------------ */
/* Day plans: what the group does each day                            */
/* ------------------------------------------------------------------ */

export async function addDayPlan(tripId: string, p: { date: string; time: string | null; title: string; note?: string | null; stopId?: string | null }, actor: Actor) {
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
export async function updateDayPlan(tripId: string, id: string, patch: Partial<Pick<DayPlan, "done" | "time" | "title" | "note">>) {
  await updateDoc(doc(sub(db(), tripId, "plans"), id), patch);
}

export async function deleteDayPlan(tripId: string, id: string) {
  await deleteDoc(doc(sub(db(), tripId, "plans"), id));
}
