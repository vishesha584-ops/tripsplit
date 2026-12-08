// Shared server-side plumbing for TripSplit's AI suggestions (stop guide, explore along the route).
// Provider: Google Gemini (free tier) when GEMINI_API_KEY is set, otherwise Claude when
// ANTHROPIC_API_KEY is set. Keys stay on the server. Only signed-in TripSplit users can call it
// (Firebase ID token verified), and calls are rate-limited per user. Suggestions only: never money.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ApiError, GoogleGenAI } from "@google/genai";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
// Google's public keys for Firebase Auth ID tokens.
const JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic()); // reads ANTHROPIC_API_KEY
let gemini: GoogleGenAI | null = null;
const google = () => (gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));

// Free-tier Gemini models, best first. If one is rate-limited or overloaded we try the next.
const GEMINI_MODELS = [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.5-flash-lite"];
/** Per-model time limit: a stuck model falls through to the next one instead of hanging the request. */
export const GEMINI_TIMEOUT_MS = 25_000;

export class AIError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export const aiConfigured = () => !!process.env.GEMINI_API_KEY || !!process.env.ANTHROPIC_API_KEY;
export const providerName = () => (process.env.GEMINI_API_KEY ? "Gemini" : "Claude");

/** Returns the caller's uid, or throws AIError(401). */
export async function verifyUser(req: Request): Promise<string> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token || !PROJECT_ID) throw new AIError("Sign in to use AI suggestions.", 401);
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
    });
    return String(payload.sub);
  } catch {
    throw new AIError("Your session expired. Reload the page and try again.", 401);
  }
}

// Best-effort per-instance limiter shared by every AI route: 12 calls per user per 10 minutes.
const WINDOW_MS = 10 * 60_000;
const LIMIT = 12;
const hits = new Map<string, number[]>();
export function checkRateLimit(uid: string) {
  const now = Date.now();
  const recent = (hits.get(uid) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) throw new AIError("That's a lot of suggestions. Try again in a few minutes.", 429);
  recent.push(now);
  hits.set(uid, recent);
}

/** Untrusted text from the client: a trimmed string of at most `n` characters, or null. */
export const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n).trim() || null : null);

/** Most people a trip (or one interest) can have; anything larger is clamped. */
export const MAX_GROUP = 50;
/** Untrusted count from the client, as a whole number between 1 and MAX_GROUP. */
export const clampCount = (v: unknown) => Math.min(Math.max(Math.round(Number(v)) || 1, 1), MAX_GROUP);

/** Asks the configured provider for JSON matching `schema`. */
export async function askAI<T extends z.ZodType>(schema: T, system: string, prompt: string): Promise<z.infer<T>> {
  return process.env.GEMINI_API_KEY ? askGemini(schema, system, prompt) : askClaude(schema, system, prompt);
}

async function askGemini<T extends z.ZodType>(schema: T, system: string, prompt: string): Promise<z.infer<T>> {
  // Gemini takes plain JSON Schema without the $schema key.
  const { $schema: _drop, ...jsonSchema } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _drop;
  let lastStatus = 0;
  for (const model of GEMINI_MODELS) {
    try {
      const res = await google().models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchema,
          abortSignal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
        },
      });
      const text = res.text;
      // Empty text usually means the answer was blocked by a safety filter.
      if (!text) throw new AIError("No suggestions for this. Try different places.", 422);
      const parsed = schema.safeParse(JSON.parse(text));
      if (!parsed.success) throw new AIError("The suggestions came back incomplete. Try again.", 502);
      return parsed.data;
    } catch (error) {
      if (error instanceof AIError) throw error;
      if (error instanceof SyntaxError) throw new AIError("The suggestions came back incomplete. Try again.", 502);
      if (isTimeout(error)) {
        console.warn(`ai: ${model} timed out after ${GEMINI_TIMEOUT_MS / 1000}s`);
        lastStatus = 504;
        continue;
      }
      if (error instanceof ApiError) {
        lastStatus = error.status;
        // Rate-limited, overloaded or model unavailable: try the next free model.
        if (error.status === 429 || error.status === 503 || error.status === 404) continue;
        if (error.status === 400 || error.status === 401 || error.status === 403) {
          console.error(`ai: Gemini rejected the request (${error.status})`, error.message);
          throw new AIError("AI suggestions are misconfigured on the server.", 503);
        }
        console.error(`ai: Gemini error ${error.status}`, error.message);
        throw new AIError("AI suggestions are unavailable right now.", 502);
      }
      throw error;
    }
  }
  if (lastStatus === 429) throw new AIError("The free AI quota is used up for now. Try again in a minute.", 429);
  if (lastStatus === 504) throw new AIError("The AI is taking too long right now. Try again in a minute.", 504);
  throw new AIError("AI suggestions are unavailable right now.", 502);
}

const isTimeout = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

async function askClaude<T extends z.ZodType>(schema: T, system: string, prompt: string): Promise<z.infer<T>> {
  try {
    const response = await anthropic().beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system,
      messages: [{ role: "user", content: prompt }],
      output_config: { effort: "low", format: betaZodOutputFormat(schema) },
      // If the request is declined by a safety classifier, retry on a suitable model automatically.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (response.stop_reason === "refusal") throw new AIError("No suggestions for this. Try different places.", 422);
    if (!response.parsed_output) throw new AIError("The suggestions came back incomplete. Try again.", 502);
    return response.parsed_output as z.infer<T>;
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (error instanceof Anthropic.RateLimitError)
      throw new AIError("AI is busy right now. Try again in a minute.", 429);
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("ai: Anthropic key rejected");
      throw new AIError("AI suggestions are misconfigured on the server.", 503);
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`ai: API error ${error.status}`, error.message);
      throw new AIError("AI suggestions are unavailable right now.", 502);
    }
    throw error;
  }
}

/** Turns any error into the JSON response the client expects. */
export function errorResponse(error: unknown) {
  if (error instanceof AIError) return Response.json({ error: error.message }, { status: error.status });
  console.error("ai: unexpected", error);
  return Response.json({ error: "AI suggestions are unavailable right now." }, { status: 502 });
}
