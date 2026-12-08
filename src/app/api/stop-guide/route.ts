// POST /api/stop-guide - AI travel suggestions for one stop (places, food, tips).
// Auth, rate limit and provider choice (Gemini free tier, or Claude) live in lib/server/ai.ts.
// Suggestions only: never used for money.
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
import { interestLabel, isInterest } from "@/lib/explore";
import { StopGuideSchema, type StopGuideRequest } from "@/lib/stop-guide";

const SYSTEM = `You are the travel guide inside TripSplit, a group trip planner used mostly by Indian travellers.
For the stop you're given, suggest what the group should see, eat and know, fitting the time they have there.
If the group's interests are given, lean the picks towards them, but keep the must-sees.
Be specific to that exact place (named sights, dishes, areas), practical and concise. Prefer well-known, reliable picks; don't invent places. If you aren't confident a place exists, leave it out.
Don't quote exact prices or opening hours, since they change; give ranges or say to check locally.
Write for someone reading on a phone: short sentences, no marketing language.`;

/** Two Gemini attempts of up to 25 s each, plus sign-in checks. */
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!aiConfigured())
    return Response.json({ error: "AI suggestions aren't set up on this server yet." }, { status: 503 });
  try {
    // 1) Only signed-in TripSplit users, rate-limited.
    checkRateLimit(await verifyUser(req));

    // 2) Validate and cap the input.
    const body = (await req.json().catch(() => null)) as Partial<StopGuideRequest> | null;
    if (!body) throw new AIError("Bad request", 400);
    const place = clip(body.place, 80);
    if (!place) throw new AIError("Which place?", 400);
    const region = clip(body.region, 120);
    const interests = (Array.isArray(body.interests) ? body.interests : [])
      .filter(isInterest)
      .slice(0, 6)
      .map(interestLabel);
    const lines = [
      `Stop: ${place}${region ? ` (${region})` : ""}`,
      `Trip: ${clip(body.tripName, 80) ?? "group trip"}, ${clampCount(body.groupSize)} people`,
      clip(body.prev, 80) && `Coming from: ${clip(body.prev, 80)}`,
      clip(body.next, 80) && `Going next to: ${clip(body.next, 80)}`,
      clip(body.arrival, 20) && `Arriving: ${clip(body.arrival, 20)}`,
      clip(body.departure, 20) && `Leaving: ${clip(body.departure, 20)}`,
      clip(body.stay, 40) && `Time there: ${clip(body.stay, 40)}`,
      interests.length > 0 && `Group interests: ${interests.join(", ")}`,
    ].filter(Boolean);

    // 3) Ask the AI for a structured guide.
    const guide = await askAI(StopGuideSchema, SYSTEM, lines.join("\n"));
    return Response.json({
      provider: providerName(),
      guide: {
        summary: guide.summary,
        places: guide.places.slice(0, 5),
        food: guide.food.slice(0, 4),
        tips: guide.tips.slice(0, 3),
        bestTime: guide.bestTime,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
