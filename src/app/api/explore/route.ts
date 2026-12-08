// POST /api/explore - AI picks of real places on or near the trip's route that match the
// group's chosen kinds of experiences (nature, adventure, heritage...). Same auth, rate limit and
// provider handling as the stop guide (lib/server/ai.ts). Suggestions only: never used for money.
import {
  AIError,
  aiConfigured,
  askAI,
  checkRateLimit,
  clampCount,
  clip,
  errorResponse,
  providerName,
  verifyUser,
} from "@/lib/server/ai";
import { ExploreSchema, interestLabel, isInterest, type ExploreRequest } from "@/lib/explore";

const SYSTEM = `You are the trip planner inside TripSplit, a group trip planner used mostly by Indian travellers.
You get the group's route (numbered stops in order, with travel modes and dates) and the kinds of experiences the group wants, with how many people want each.
Suggest real places that fit those interests and the route:
- "on_the_way": a place roughly between two consecutive stops that is worth breaking the journey for. Keep detours reasonable for the travel mode (none for flights; trains only if there's a sensible station).
- "near_stop": a place inside or a short trip from one of the stops that the group might otherwise miss.
Weigh interests by how many people want them, but give everyone something. Mix the two kinds and spread picks along the route.
Don't suggest the route's own stops again or their most obvious landmark only. Prefer well-known, reliable places; never invent places. If you aren't confident a place exists, leave it out.
Don't quote prices or opening hours. Short sentences, no marketing language.`;

/** Two Gemini attempts of up to 25 s each, plus sign-in checks. */
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!aiConfigured())
    return Response.json({ error: "AI suggestions aren't set up on this server yet." }, { status: 503 });
  try {
    checkRateLimit(await verifyUser(req));

    const body = (await req.json().catch(() => null)) as Partial<ExploreRequest> | null;
    if (!body || !Array.isArray(body.stops)) throw new AIError("Bad request", 400);
    const stops = body.stops.slice(0, 20).map((s) => ({
      name: clip(s?.name, 80),
      area: clip(s?.area, 120),
      arrival: clip(s?.arrival, 20),
      departure: clip(s?.departure, 20),
      mode: clip(s?.mode, 12),
    }));
    if (stops.length < 1 || stops.some((s) => !s.name)) throw new AIError("Add the route's stops first.", 400);
    const wanted = (Array.isArray(body.interests) ? body.interests : []).filter((i) => isInterest(i?.id)).slice(0, 11);
    const wantedIds = new Set<string>(wanted.map((i) => i.id));
    const interests = wanted.map((i) => `${interestLabel(i.id)} (${clampCount(i.count)})`);
    if (interests.length === 0) throw new AIError("Pick at least one kind of experience.", 400);

    const prompt = [
      `Trip: ${clip(body.tripName, 80) ?? "group trip"}, ${clampCount(body.groupSize)} people, ${clip(body.startDate, 10) ?? "?"} to ${clip(body.endDate, 10) ?? "?"}`,
      `Interests (people who want it): ${interests.join(", ")}`,
      "Route:",
      ...stops.map((s, i) => {
        const when = [s.arrival && `arrive ${s.arrival}`, s.departure && `leave ${s.departure}`]
          .filter(Boolean)
          .join(", ");
        return `${i + 1}. ${s.name}${s.area ? ` (${s.area})` : ""}${i > 0 && s.mode ? ` - reached by ${s.mode}` : ""}${when ? ` - ${when}` : ""}`;
      }),
    ].join("\n");

    const out = await askAI(ExploreSchema, SYSTEM, prompt);
    // Keep only suggestions that point at a real stop; on_the_way after the last stop makes no sense.
    const suggestions = out.suggestions
      // Only tag the interests the group actually asked for.
      .map((s) => ({
        ...s,
        afterStop: Math.round(s.afterStop),
        interests: s.interests.filter((i) => wantedIds.has(i)).slice(0, 3),
      }))
      .filter((s) => s.afterStop >= 1 && s.afterStop <= stops.length && s.name.trim())
      .map((s) => (s.kind === "on_the_way" && s.afterStop === stops.length ? { ...s, kind: "near_stop" as const } : s))
      .slice(0, 6);
    return Response.json({ provider: providerName(), intro: out.intro, suggestions });
  } catch (error) {
    return errorResponse(error);
  }
}
