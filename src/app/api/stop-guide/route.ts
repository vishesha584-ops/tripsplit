// POST /api/stop-guide - AI travel suggestions for one stop (places, food, tips).
// Provider: Google Gemini (free tier) when GEMINI_API_KEY is set, otherwise Claude when
// ANTHROPIC_API_KEY is set. Runs on the server so keys never reach the browser. Only signed-in
// TripSplit users can call it (Firebase ID token verified below), inputs are size-capped,
// and calls are rate-limited per user. Suggestions only: never used for money.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ApiError, GoogleGenAI } from "@google/genai";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { StopGuideSchema, type StopGuideContent, type StopGuideRequest } from "@/lib/stop-guide";

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
// Google's public keys for Firebase Auth ID tokens.
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic()); // reads ANTHROPIC_API_KEY
let gemini: GoogleGenAI | null = null;
const google = () => (gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));

// Free-tier Gemini models, best first. If one is rate-limited or overloaded we try the next.
const GEMINI_MODELS = [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.5-flash-lite"];
// Same schema Claude uses, as plain JSON Schema (Gemini doesn't accept the $schema key).
const { $schema: _drop, ...GUIDE_JSON_SCHEMA } = z.toJSONSchema(StopGuideSchema) as Record<string, unknown>;
void _drop;

class GuideError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

// Best-effort per-instance limiter: 12 guides per user per 10 minutes.
const WINDOW_MS = 10 * 60_000;
const LIMIT = 12;
const hits = new Map<string, number[]>();
function rateLimited(uid: string) {
  const now = Date.now();
  const recent = (hits.get(uid) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) return true;
  recent.push(now);
  hits.set(uid, recent);
  return false;
}

const SYSTEM = `You are the travel guide inside TripSplit, a group trip planner used mostly by Indian travellers.
For the stop you're given, suggest what the group should see, eat and know, fitting the time they have there.
Be specific to that exact place (named sights, dishes, areas), practical and concise. Prefer well-known, reliable picks; don't invent places. If you aren't confident a place exists, leave it out.
Don't quote exact prices or opening hours, since they change; give ranges or say to check locally.
Write for someone reading on a phone: short sentences, no marketing language.`;

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n).trim() : null);

export async function POST(req: Request) {
  if (!process.env.GEMINI_API_KEY && !process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "AI suggestions aren't set up on this server yet." }, { status: 503 });
  }

  // 1) Only signed-in TripSplit users.
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token || !PROJECT_ID) return Response.json({ error: "Sign in to use AI suggestions." }, { status: 401 });
  let uid: string;
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
    });
    uid = String(payload.sub);
  } catch {
    return Response.json({ error: "Your session expired. Reload the page and try again." }, { status: 401 });
  }
  if (rateLimited(uid)) {
    return Response.json({ error: "That's a lot of suggestions. Try again in a few minutes." }, { status: 429 });
  }

  // 2) Validate and cap the input.
  let body: Partial<StopGuideRequest>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  const place = clip(body.place, 80);
  if (!place) return Response.json({ error: "Which place?" }, { status: 400 });
  const lines = [
    `Stop: ${place}${clip(body.region, 120) ? ` (${clip(body.region, 120)})` : ""}`,
    `Trip: ${clip(body.tripName, 80) ?? "group trip"}, ${Math.min(Math.max(Number(body.groupSize) || 1, 1), 50)} people`,
    clip(body.prev, 80) && `Coming from: ${clip(body.prev, 80)}`,
    clip(body.next, 80) && `Going next to: ${clip(body.next, 80)}`,
    clip(body.arrival, 20) && `Arriving: ${clip(body.arrival, 20)}`,
    clip(body.departure, 20) && `Leaving: ${clip(body.departure, 20)}`,
    clip(body.stay, 40) && `Time there: ${clip(body.stay, 40)}`,
  ].filter(Boolean);

  // 3) Ask the AI for a structured guide.
  try {
    const useGemini = !!process.env.GEMINI_API_KEY;
    const guide = useGemini ? await askGemini(lines.join("\n")) : await askClaude(lines.join("\n"));
    return Response.json({
      provider: useGemini ? "Gemini" : "Claude",
      guide: {
        summary: guide.summary,
        places: guide.places.slice(0, 5),
        food: guide.food.slice(0, 4),
        tips: guide.tips.slice(0, 3),
        bestTime: guide.bestTime,
      },
    });
  } catch (error) {
    if (error instanceof GuideError) return Response.json({ error: error.message }, { status: error.status });
    console.error("stop-guide: unexpected", error);
    return Response.json({ error: "AI suggestions are unavailable right now." }, { status: 502 });
  }
}

/** Google Gemini (free tier): JSON mode with our schema, validated again with Zod. */
async function askGemini(prompt: string): Promise<StopGuideContent> {
  let lastStatus = 0;
  for (const model of GEMINI_MODELS) {
    try {
      const res = await google().models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: SYSTEM,
          responseMimeType: "application/json",
          responseJsonSchema: GUIDE_JSON_SCHEMA,
        },
      });
      const text = res.text;
      if (!text) {
        // Empty text usually means the answer was blocked by a safety filter.
        throw new GuideError("No suggestions for this place. Try a nearby town name.", 422);
      }
      const parsed = StopGuideSchema.safeParse(JSON.parse(text));
      if (!parsed.success) throw new GuideError("The suggestions came back incomplete. Try again.", 502);
      return parsed.data;
    } catch (error) {
      if (error instanceof GuideError) throw error;
      if (error instanceof SyntaxError) throw new GuideError("The suggestions came back incomplete. Try again.", 502);
      if (error instanceof ApiError) {
        lastStatus = error.status;
        // Rate-limited, overloaded or model unavailable: try the next free model.
        if (error.status === 429 || error.status === 503 || error.status === 404) continue;
        if (error.status === 400 || error.status === 401 || error.status === 403) {
          console.error(`stop-guide: Gemini rejected the request (${error.status})`, error.message);
          throw new GuideError("AI suggestions are misconfigured on the server.", 503);
        }
        console.error(`stop-guide: Gemini error ${error.status}`, error.message);
        throw new GuideError("AI suggestions are unavailable right now.", 502);
      }
      throw error;
    }
  }
  throw lastStatus === 429
    ? new GuideError("The free AI quota is used up for now. Try again in a minute.", 429)
    : new GuideError("AI suggestions are unavailable right now.", 502);
}

/** Claude (optional, used when only ANTHROPIC_API_KEY is configured). */
async function askClaude(prompt: string): Promise<StopGuideContent> {
  try {
    const response = await anthropic().beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
      output_config: { effort: "low", format: betaZodOutputFormat(StopGuideSchema) },
      // If the request is declined by a safety classifier, retry on a suitable model automatically.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (response.stop_reason === "refusal") throw new GuideError("No suggestions for this place. Try a nearby town name.", 422);
    if (!response.parsed_output) throw new GuideError("The suggestions came back incomplete. Try again.", 502);
    return response.parsed_output;
  } catch (error) {
    if (error instanceof GuideError) throw error;
    if (error instanceof Anthropic.RateLimitError) throw new GuideError("AI is busy right now. Try again in a minute.", 429);
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("stop-guide: Anthropic key rejected");
      throw new GuideError("AI suggestions are misconfigured on the server.", 503);
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`stop-guide: API error ${error.status}`, error.message);
      throw new GuideError("AI suggestions are unavailable right now.", 502);
    }
    throw error;
  }
}
