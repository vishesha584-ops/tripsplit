"use client";
// Browser side of the AI features: calls our own API routes with the user's Firebase ID token
// and caches each answer in Firestore so the whole group shares it (one AI call per group).
import { cacheExplore, cacheStopGuide } from "./db";
import { exploreKey, groupInterests, type ExploreSuggestion } from "./explore";
import { auth } from "./firebase";
import { stayDuration } from "./route";
import { guideKey, type StopGuide, type StopGuideContent } from "./stop-guide";
import type { Member, Stop, Trip } from "./types";

export const AI_UNAVAILABLE = "AI suggestions are unavailable right now.";

/** POSTs to one of our AI routes as the signed-in user; throws the server's message on failure. */
async function postAI<T extends object>(
  path: "/api/stop-guide" | "/api/explore",
  body: unknown,
): Promise<T & { provider?: string }> {
  const token = await auth().currentUser?.getIdToken();
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token ?? ""}` },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<T> & { provider?: string; error?: string };
  if (!res.ok) throw new Error(data.error ?? AI_UNAVAILABLE);
  return data as T & { provider?: string };
}

interface StopGuideRequestInput {
  trip: Trip;
  members: Member[];
  tripId: string;
  actorName: string;
  stop: Stop;
  prev: Stop | null;
  next: Stop | null;
}

/** Ask the AI for a stop's places, food and tips, and cache the guide on the stop. */
export async function requestStopGuide({ trip, members, tripId, actorName, stop, prev, next }: StopGuideRequestInput) {
  const data = await postAI<{ guide?: StopGuideContent }>("/api/stop-guide", {
    place: stop.name,
    region: stop.placeLabel ?? null,
    tripName: trip.name,
    prev: prev?.name ?? null,
    next: next?.name ?? null,
    arrival: stop.arrival,
    departure: stop.departure,
    stay: stayDuration(stop) || null,
    groupSize: members.length,
    interests: groupInterests(members).map((i) => i.id),
  });
  if (!data.guide) throw new Error(AI_UNAVAILABLE);
  const saved: StopGuide = {
    ...data.guide,
    key: guideKey(stop),
    generatedAt: Date.now(),
    generatedBy: actorName,
    provider: data.provider ?? "AI",
  };
  await cacheStopGuide(tripId, stop.id, saved);
  return saved;
}

interface ExploreRequestInput {
  trip: Trip;
  members: Member[];
  tripId: string;
  actorName: string;
  /** The route as it is now; the AI's stop numbers refer to this list. */
  stops: Stop[];
}

/** Ask the AI for places along the route that fit the group's interests, and cache them for the trip. */
export async function requestExplore({ trip, members, tripId, actorName, stops }: ExploreRequestInput) {
  const mix = groupInterests(members);
  const data = await postAI<{ intro?: string; suggestions?: ExploreSuggestion[] }>("/api/explore", {
    tripName: trip.name,
    groupSize: members.length,
    startDate: trip.startDate,
    endDate: trip.endDate,
    stops: stops.map((s) => ({
      name: s.name,
      area: s.placeLabel ?? null,
      arrival: s.arrival,
      departure: s.departure,
      mode: s.modeFromPrev,
    })),
    interests: mix,
  });
  if (!data.suggestions) throw new Error(AI_UNAVAILABLE);
  await cacheExplore(tripId, {
    intro: data.intro ?? "",
    suggestions: data.suggestions.map((s) => ({ ...s, stopId: stops[s.afterStop - 1].id })),
    key: exploreKey(stops, mix),
    generatedBy: actorName,
    provider: data.provider ?? "AI",
  });
}
