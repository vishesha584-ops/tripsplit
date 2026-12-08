"use client";
// Members
import { arrayRemove, arrayUnion, doc, getDocs, query, runTransaction, where, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { Member } from "../types";
import { type Actor, tripRef, sub, colorFor, activity } from "./shared";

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
  if (!used.empty || !paid.empty) throw new Error(`${member.name} is part of expenses. Mark them as left instead.`);
  const b = writeBatch(d);
  b.delete(doc(sub(d, tripId, "members"), member.id));
  if (member.uid)
    b.update(tripRef(d, tripId), { memberUids: arrayRemove(member.uid), adminUids: arrayRemove(member.uid) });
  const a = activity(d, tripId, `removed ${member.name}`, "member", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}
