// The server-side guard around the AI routes: who may call them, how often, and how errors reach the client.
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AIError, askAI, checkRateLimit, clampCount, clip, errorResponse, verifyUser } from "./ai";

// A fake Gemini SDK: each test decides what generateContent does.
const generateContent = vi.fn();
vi.mock("@google/genai", () => {
  class ApiError extends Error {
    status: number;
    constructor({ message, status }: { message: string; status: number }) {
      super(message);
      this.status = status;
    }
  }
  class GoogleGenAI {
    models = { generateContent: (...args: unknown[]) => generateContent(...args) };
  }
  return { ApiError, GoogleGenAI };
});
const { ApiError } = await import("@google/genai");

const req = (headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", headers });

describe("verifyUser", () => {
  it("rejects a request with no token", async () => {
    await expect(verifyUser(req())).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a token that isn't a valid Firebase ID token", async () => {
    await expect(verifyUser(req({ authorization: "Bearer not-a-jwt" }))).rejects.toMatchObject({ status: 401 });
  });
});

describe("checkRateLimit", () => {
  afterEach(() => vi.useRealTimers());

  it("allows 12 calls per user per 10 minutes, then refuses with 429", () => {
    vi.useFakeTimers();
    const uid = "rate-limit-user";
    for (let i = 0; i < 12; i++) checkRateLimit(uid);
    expect(() => checkRateLimit(uid)).toThrow(AIError);
    try {
      checkRateLimit(uid);
    } catch (e) {
      expect((e as AIError).status).toBe(429);
    }
    // Another user is unaffected.
    expect(() => checkRateLimit("someone-else")).not.toThrow();
    // After the window passes the user can call again.
    vi.advanceTimersByTime(10 * 60_000 + 1);
    expect(() => checkRateLimit(uid)).not.toThrow();
  });
});

describe("clip", () => {
  it("caps length, trims, and turns empty or non-strings into null", () => {
    expect(clip("Udaipur", 3)).toBe("Uda");
    expect(clip("  Pushkar  ", 80)).toBe("Pushkar");
    expect(clip("   ", 80)).toBeNull();
    expect(clip(42, 80)).toBeNull();
    expect(clip(undefined, 80)).toBeNull();
  });
});

describe("clampCount", () => {
  it("turns any input into a whole number from 1 to 50", () => {
    expect(clampCount(4)).toBe(4);
    expect(clampCount("7")).toBe(7);
    expect(clampCount(2.6)).toBe(3);
    expect(clampCount(0)).toBe(1);
    expect(clampCount(-3)).toBe(1);
    expect(clampCount(10_000)).toBe(50);
    expect(clampCount("lots")).toBe(1);
  });
});

describe("errorResponse", () => {
  it("passes an AIError's message and status to the client", async () => {
    const res = errorResponse(new AIError("Pick at least one kind of experience.", 400));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Pick at least one kind of experience." });
  });

  it("hides unexpected errors behind a generic 502", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = errorResponse(new Error("secret stack details"));
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });
});

describe("askAI with Gemini", () => {
  const Schema = z.object({ summary: z.string() });
  afterEach(() => {
    generateContent.mockReset();
    vi.unstubAllEnvs();
  });

  it("falls through to the next free model when one is rate-limited", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent
      .mockRejectedValueOnce(new ApiError({ message: "quota", status: 429 }))
      .mockResolvedValueOnce({ text: JSON.stringify({ summary: "Lakes and palaces" }) });
    await expect(askAI(Schema, "sys", "Udaipur")).resolves.toEqual({ summary: "Lakes and palaces" });
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(generateContent.mock.calls[0][0].model).not.toBe(generateContent.mock.calls[1][0].model);
  });

  it("says the free quota is used up when every model is rate-limited", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent.mockRejectedValue(new ApiError({ message: "quota", status: 429 }));
    await expect(askAI(Schema, "sys", "x")).rejects.toMatchObject({ status: 429 });
  });

  it("rejects an answer that doesn't match the schema", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent.mockResolvedValue({ text: JSON.stringify({ wrong: true }) });
    await expect(askAI(Schema, "sys", "x")).rejects.toMatchObject({ status: 502 });
    generateContent.mockResolvedValue({ text: "not json" });
    await expect(askAI(Schema, "sys", "x")).rejects.toMatchObject({ status: 502 });
  });

  it("reports a bad key as a server misconfiguration, without retrying", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    generateContent.mockRejectedValue(new ApiError({ message: "bad key", status: 403 }));
    await expect(askAI(Schema, "sys", "x")).rejects.toMatchObject({ status: 503 });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("moves on to the next model when one is too slow, and says so if all are", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const timeout = Object.assign(new Error("The operation timed out."), { name: "TimeoutError" });
    generateContent
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce({ text: JSON.stringify({ summary: "Quick" }) });
    await expect(askAI(Schema, "sys", "x")).resolves.toEqual({ summary: "Quick" });
    expect(generateContent.mock.calls[0][0].config.abortSignal).toBeInstanceOf(AbortSignal);
    generateContent.mockRejectedValue(timeout);
    await expect(askAI(Schema, "sys", "x")).rejects.toMatchObject({ status: 504 });
  });

  it("treats an empty (blocked) answer as no suggestions", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent.mockResolvedValue({ text: "" });
    await expect(askAI(Schema, "sys", "x")).rejects.toMatchObject({ status: 422 });
  });
});
