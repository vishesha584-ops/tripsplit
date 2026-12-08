// "Explore along the route": each member picks the kind of experiences they want, and the AI
// suggests real places on or near the route that fit the group's mix. Shared by server and client.
// Suggestions only: nothing here ever touches money.
import { z } from "zod";

export const INTERESTS = [
  { id: "nature", label: "Nature" },
  { id: "adventure", label: "Adventure" },
  { id: "heritage", label: "History & heritage" },
  { id: "spiritual", label: "Spiritual" },
  { id: "food", label: "Food" },
  { id: "wildlife", label: "Wildlife" },
  { id: "relax", label: "Relaxing" },
  { id: "nightlife", label: "Nightlife" },
  { id: "shopping", label: "Shopping & crafts" },
  { id: "photography", label: "Photo spots" },
  { id: "offbeat", label: "Offbeat" },
] as const;

export type InterestId = (typeof INTERESTS)[number]["id"];
export const INTEREST_IDS = INTERESTS.map((i) => i.id) as [InterestId, ...InterestId[]];
export const interestLabel = (id: string) => INTERESTS.find((i) => i.id === id)?.label ?? id;
export const isInterest = (v: unknown): v is InterestId =>
  typeof v === "string" && (INTEREST_IDS as string[]).includes(v);

/** Group mix, most popular first: [{ id, count }] */
export function groupInterests(members: { interests?: string[] | null; lastDate?: string | null }[]) {
  const counts = new Map<InterestId, number>();
  for (const m of members)
    for (const i of m.interests ?? []) if (isInterest(i)) counts.set(i, (counts.get(i) ?? 0) + 1);
  return [...counts.entries()]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count || INTEREST_IDS.indexOf(a.id) - INTEREST_IDS.indexOf(b.id));
}

export const ExploreSchema = z.object({
  intro: z.string().describe("One sentence on how these picks fit the group's mix of interests."),
  suggestions: z
    .array(
      z.object({
        name: z.string().describe("The place's common name, e.g. 'Ranthambore National Park'."),
        area: z
          .string()
          .describe("Town/district and state, for finding it on a map, e.g. 'Sawai Madhopur, Rajasthan'."),
        afterStop: z.number().describe("Number of the route stop this place comes right after (or is in/near)."),
        kind: z
          .enum(["on_the_way", "near_stop"])
          .describe(
            "on_the_way: a new stop between two route stops. near_stop: inside or a short trip from the numbered stop.",
          ),
        interests: z
          .array(z.enum(INTEREST_IDS))
          .describe("Which of the requested interests this place serves (1 to 3)."),
        why: z.string().describe("One short sentence on why this group would enjoy it."),
        timeNeeded: z.string().describe('Rough time to spend, e.g. "2 hours" or "half a day".'),
        detour: z
          .string()
          .describe(
            'on_the_way: extra travel vs the planned route, e.g. "+30 min". near_stop: distance from that stop, e.g. "20 min from Jaipur".',
          ),
      }),
    )
    .describe("4 to 6 suggestions spread along the route, in route order."),
});

export type ExploreContent = z.infer<typeof ExploreSchema>;
export type ExploreSuggestion = ExploreContent["suggestions"][number];

export interface ExploreRequest {
  tripName: string;
  groupSize: number;
  startDate: string;
  endDate: string;
  stops: { name: string; area: string | null; arrival: string | null; departure: string | null; mode: string | null }[];
  interests: { id: string; count: number }[];
}

/** Cached once per trip (trips/{id}/ai/explore) so the whole group sees the same list. */
export interface ExploreCache {
  intro: string;
  suggestions: (ExploreSuggestion & { stopId: string })[]; // afterStop resolved to a stop id
  key: string;
  generatedAt: number;
  generatedBy: string;
  provider: string;
}

export function exploreKey(stops: { id: string; name: string }[], interests: { id: string }[]) {
  return `${stops.map((s) => `${s.id}:${s.name.trim().toLowerCase()}`).join("|")}#${interests
    .map((i) => i.id)
    .sort()
    .join(",")}`;
}

type CachedSuggestion = ExploreCache["suggestions"][number];
type RouteStop = { id: string; name: string; notes?: string | null };

const norm = (s: string) => s.trim().toLowerCase();

/**
 * The cached picks are out of date when the route or the group's interests changed since they
 * were made. Stops the group added from the picks themselves don't count as a change.
 */
export function exploreState<S extends RouteStop>(cache: ExploreCache | null, stops: S[], mix: { id: string }[]) {
  const suggested = new Set((cache?.suggestions ?? []).map((x) => norm(x.name)));
  const routeStops = stops.filter((x) => !suggested.has(norm(x.name)));
  return { routeStops, stale: !!cache && cache.key !== exploreKey(routeStops, mix) };
}

/** Already on the route as a stop, or (for a nearby place) already in that stop's notes. */
export function suggestionAdded(s: CachedSuggestion, stops: RouteStop[]) {
  const name = norm(s.name);
  if (stops.some((x) => norm(x.name) === name)) return true;
  const at = stops.find((x) => x.id === s.stopId);
  return s.kind === "near_stop" && !!at && norm(at.notes ?? "").includes(name);
}

/** "On the way: Jaipur → Ajmer", "Near Udaipur", or "Route changed" if its stop is gone. */
export function suggestionWhere(s: CachedSuggestion, stops: RouteStop[], routeStops: RouteStop[]) {
  const at = stops.find((x) => x.id === s.stopId);
  if (!at) return "Route changed";
  if (s.kind === "near_stop") return `Near ${at.name}`;
  const next = routeStops[routeStops.findIndex((x) => x.id === s.stopId) + 1];
  return `On the way: ${at.name} → ${next?.name ?? "end"}`;
}
