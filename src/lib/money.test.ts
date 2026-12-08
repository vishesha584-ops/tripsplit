import { afterEach, describe, expect, it, vi } from "vitest";
import { convertMinor, fetchRate, formatMoney, minorToInput, parseAmount, parseRate, rateToInput } from "./money";

describe("currency conversion", () => {
  it("parses rates exactly, up to 6 decimals", () => {
    expect(parseRate("93.155299")).toBe(93_155_299);
    expect(parseRate("1")).toBe(1_000_000);
    expect(parseRate("0.0107")).toBe(10_700);
    expect(parseRate("1.1234567")).toBeNull();
    expect(parseRate("0")).toBeNull();
    expect(parseRate("abc")).toBeNull();
    expect(rateToInput(93_155_299)).toBe("93.155299");
    expect(rateToInput(1_000_000)).toBe("1");
  });

  it("converts with integer maths and half-up rounding", () => {
    // $45.00 at 93.155299 = ₹4,191.988455 -> ₹4,191.99
    expect(convertMinor(4500, 93_155_299)).toBe(419199);
    // exactly half a paisa rounds up
    expect(convertMinor(1, 500_000)).toBe(1);
    expect(convertMinor(1, 499_999)).toBe(0);
    // huge amounts don't lose precision
    expect(convertMinor(900_000_000_000, 99_999_999)).toBe(89_999_999_100_000);
    expect(() => convertMinor(-1, 1_000_000)).toThrow();
  });

  it("is deterministic: same inputs, same paise, every time", () => {
    const a = Array.from({ length: 50 }, (_, i) => convertMinor(12345 + i, 3_672_500));
    const b = Array.from({ length: 50 }, (_, i) => convertMinor(12345 + i, 3_672_500));
    expect(a).toEqual(b);
  });
});

describe("typed amounts", () => {
  it("parses rupees into paise without float error", () => {
    expect(parseAmount("1,200.5")).toBe(120050);
    expect(parseAmount("0.1")).toBe(10);
    expect(parseAmount(".05")).toBe(5);
    expect(parseAmount("33.33")).toBe(3333);
    expect(parseAmount("1.234")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
  });
  it("round-trips paise back into an input value", () => {
    expect(minorToInput(120050)).toBe("1200.50");
    expect(minorToInput(5000)).toBe("50");
    expect(minorToInput(-3333)).toBe("-33.33");
  });
  it("formats with the Indian grouping and the trip currency", () => {
    expect(formatMoney(673833)).toBe("₹6,738.33");
    expect(formatMoney(275800000)).toBe("₹27,58,000");
    expect(formatMoney(4500, "USD")).toBe("$45");
  });
});

describe("fetchRate", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("is exactly 1 for the same currency, without a network call", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await fetchRate("INR", "INR")).toBe(1_000_000);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("turns the service's rate into a locked integer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ result: "success", rates: { INR: 92.816764 } })),
    );
    expect(await fetchRate("USD", "INR")).toBe(92_816_764);
  });
  it("returns null when the service fails, so the user can type a rate", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ result: "error" })),
    );
    expect(await fetchRate("USD", "INR")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    expect(await fetchRate("USD", "INR")).toBeNull();
  });
});
