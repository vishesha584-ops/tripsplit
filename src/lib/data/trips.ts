"use client";
// Trips
import { arrayUnion, collection, doc, runTransaction, updateDoc } from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { db } from "../firebase";
import type { Member, Stop, TravelMode, Trip } from "../types";
import {
  ConflictError,
  type Actor,
  tripRef,
  sub,
  newId,
  todayISO,
  colorFor,
  makeCode,
  activity,
  logActivity,
} from "./shared";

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

export async function createTrip(
  input: NewTripInput,
  actor: Actor,
  opts?: { demo?: boolean; originPlace?: PlaceCoords; destinationPlace?: PlaceCoords },
) {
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

export async function updateTrip(
  tripId: string,
  patch: Partial<Pick<Trip, "name" | "startDate" | "endDate" | "currency" | "origin" | "destination">>,
  actor: Actor,
) {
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
    const a = activity(
      d,
      tripId,
      status === "closed" ? "closed the trip and generated the settlement" : "reopened the trip",
      "trip",
      actor.name,
    );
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
