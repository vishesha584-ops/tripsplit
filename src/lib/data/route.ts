"use client";
// Route
import { doc, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { db } from "../firebase";
import type { ExploreCache } from "../explore";
import type { StopGuide } from "../stop-guide";
import type { Stop, StopLeg, TravelMode } from "../types";
import { type Actor, sub, activity } from "./shared";

export function sortStops(stops: Stop[]): Stop[] {
  // Ties (two people inserting at the same spot at the same moment) are broken by id,
  // so every client shows the identical order.
  return [...stops].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1));
}

export async function addStop(
  tripId: string,
  prevOrder: string | null,
  nextOrder: string | null,
  data: {
    name: string;
    modeFromPrev: TravelMode | null;
    arrival?: string | null;
    departure?: string | null;
    notes?: string;
    stayNote?: string | null;
    lat?: number | null;
    lng?: number | null;
    placeLabel?: string | null;
  },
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

export async function updateStop(
  tripId: string,
  stopId: string,
  patch: Partial<Omit<Stop, "id" | "updatedAt" | "updatedBy">>,
  actor: Actor,
  label?: string,
) {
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
export async function cacheStopPlace(
  tripId: string,
  stopId: string,
  place: { lat: number; lng: number; placeLabel: string | null },
) {
  await updateDoc(doc(sub(db(), tripId, "stops"), stopId), place).catch(() => {});
}

export async function moveStop(
  tripId: string,
  stop: Stop,
  prevOrder: string | null,
  nextOrder: string | null,
  actor: Actor,
) {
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
