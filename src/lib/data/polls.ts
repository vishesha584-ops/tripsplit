"use client";
// Polls: group decisions, voted live
import { deleteField, doc, updateDoc, deleteDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { Poll } from "../types";
import { type Actor, sub, activity } from "./shared";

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
  const text = closed
    ? `closed the poll “${poll.question}”${winner ? `: ${winner}` : ""}`
    : `reopened the poll “${poll.question}”`;
  const a = activity(d, tripId, text, "trip", actor.name);
  b.set(a.ref, a.data);
  await b.commit();
}

export async function deletePoll(tripId: string, pollId: string) {
  await deleteDoc(doc(sub(db(), tripId, "polls"), pollId));
}
