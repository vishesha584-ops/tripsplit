// The AI route handlers, with the sign-in check and the model call replaced by fakes.
// What's under test is our own logic: input validation and capping, and filtering the AI's answer.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as AIModule from "@/lib/server/ai";

const askAI = vi.fn();
vi.mock("@/lib/server/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof AIModule>()),
  verifyUser: vi.fn(async () => `user-${Math.random()}`), // a fresh uid per call keeps the rate limit out of the way
  askAI: (...args: unknown[]) => askAI(...args),
}));

const { POST: explore } = await import("./explore/route");
const { POST: stopGuide } = await import("./stop-guide/route");

const post = (body: unknown) =>
  new Request("http://localhost/api/x", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { authorization: "Bearer t" },
  });

const route = {
  tripName: "Rajasthan Trip",
  groupSize: 4,
  startDate: "2026-12-04",
  endDate: "2026-12-09",
  stops: ["Delhi", "Jaipur", "Udaipur"].map((name) => ({
    name,
    area: "India",
    arrival: null,
    departure: null,
    mode: "car",
  })),
  interests: [
    { id: "nature", count: 3 },
    { id: "food", count: 1 },
  ],
};

const suggestion = (over: Record<string, unknown>) => ({
  name: "Place",
  area: "Rajasthan",
  afterStop: 1,
  kind: "near_stop",
  interests: ["nature"],
  why: "Nice",
  timeNeeded: "2 hours",
  detour: "+20 min",
  ...over,
});

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  askAI.mockReset();
});

describe("POST /api/explore", () => {
  it("returns 503 when no AI key is configured", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const res = await explore(post(route));
    expect(res.status).toBe(503);
    expect(askAI).not.toHaveBeenCalled();
  });

  it("refuses a request without stops or without a known interest", async () => {
    expect((await explore(post({ ...route, stops: [] }))).status).toBe(400);
    expect((await explore(post({ ...route, interests: [{ id: "casino", count: 2 }] }))).status).toBe(400);
    expect((await explore(post("nonsense"))).status).toBe(400);
    expect(askAI).not.toHaveBeenCalled();
  });

  it("numbers the stops in the prompt and caps what the client sends", async () => {
    askAI.mockResolvedValue({ intro: "Hi", suggestions: [] });
    await explore(post({ ...route, stops: [{ ...route.stops[0], name: "D".repeat(500) }, ...route.stops.slice(1)] }));
    const prompt: string = askAI.mock.calls[0][2];
    expect(prompt).toContain("2. Jaipur");
    expect(prompt).toContain("3. Udaipur");
    expect(prompt).toContain("Nature (3)");
    expect(prompt).not.toContain("D".repeat(81));
  });

  it("drops suggestions for stops that don't exist and tags only the interests asked for", async () => {
    askAI.mockResolvedValue({
      intro: "Picks",
      suggestions: [
        suggestion({ name: "Sariska", afterStop: 1, kind: "on_the_way", interests: ["nature", "nightlife"] }),
        suggestion({ name: "Nowhere", afterStop: 9 }),
        suggestion({ name: "Before the start", afterStop: 0 }),
        suggestion({ name: "Past the end", afterStop: 3, kind: "on_the_way" }),
      ],
    });
    const res = await explore(post(route));
    expect(res.status).toBe(200);
    const { suggestions } = await res.json();
    expect(suggestions.map((s: { name: string }) => s.name)).toEqual(["Sariska", "Past the end"]);
    expect(suggestions[0].interests).toEqual(["nature"]);
    // "On the way" after the last stop can't be inserted, so it becomes "near" that stop.
    expect(suggestions[1].kind).toBe("near_stop");
  });
});

describe("POST /api/stop-guide", () => {
  it("needs a place name", async () => {
    expect((await stopGuide(post({ tripName: "Trip" }))).status).toBe(400);
    expect(askAI).not.toHaveBeenCalled();
  });

  it("caps the guide at 5 places, 4 foods and 3 tips", async () => {
    const many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
    askAI.mockResolvedValue({
      summary: "Lakes",
      places: many(8, (i) => ({ name: `P${i}`, why: "", timeNeeded: "" })),
      food: many(8, (i) => ({ name: `F${i}`, note: "" })),
      tips: many(8, (i) => `T${i}`),
      bestTime: "Evening",
    });
    const res = await stopGuide(post({ place: "Udaipur", interests: ["food", "not-a-real-interest"] }));
    const { guide } = await res.json();
    expect([guide.places.length, guide.food.length, guide.tips.length]).toEqual([5, 4, 3]);
    expect(askAI.mock.calls[0][2]).toContain("Group interests: Food");
    expect(askAI.mock.calls[0][2]).not.toContain("not-a-real-interest");
  });
});
