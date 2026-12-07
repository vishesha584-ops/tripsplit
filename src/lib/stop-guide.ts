// Shared shape of the AI stop guide (server route <-> client <-> Firestore cache).
// Suggestions only: nothing here ever touches money or the settlement.
import { z } from "zod";

export const StopGuideSchema = z.object({
  summary: z.string().describe("One sentence on why this place is worth the stop, for this group."),
  places: z
    .array(
      z.object({
        name: z.string(),
        why: z.string().describe("One short sentence."),
        timeNeeded: z.string().describe('Rough time to spend, e.g. "2 hours" or "half a day".'),
      }),
    )
    .describe("3 to 5 places to visit, most worthwhile first."),
  food: z
    .array(
      z.object({
        name: z.string().describe("A local dish or food experience."),
        note: z.string().describe("Where or how to try it, one short sentence."),
      }),
    )
    .describe("2 to 4 local foods to try."),
  tips: z.array(z.string()).describe("2 or 3 practical tips: getting around, timing, money, etiquette."),
  bestTime: z.string().describe("Best time of day to explore or a seasonal note, one short sentence."),
});

export type StopGuideContent = z.infer<typeof StopGuideSchema>;

export interface StopGuide extends StopGuideContent {
  key: string; // place this was generated for; a changed stop shows "refresh"
  generatedAt: number;
  generatedBy: string;
  provider?: string; // "Gemini" or "Claude"
}

export interface StopGuideRequest {
  place: string;
  region: string | null;
  tripName: string;
  prev: string | null;
  next: string | null;
  arrival: string | null;
  departure: string | null;
  stay: string | null;
  groupSize: number;
  interests?: string[]; // group's travel style labels, most popular first
}

export function guideKey(s: { name: string; lat?: number | null; lng?: number | null }) {
  const at = typeof s.lat === "number" && typeof s.lng === "number" ? `@${s.lat.toFixed(2)},${s.lng.toFixed(2)}` : "";
  return `${s.name.trim().toLowerCase()}${at}`;
}
