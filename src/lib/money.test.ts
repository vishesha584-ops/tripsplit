import { describe, expect, it } from "vitest";
import { convertMinor, parseRate, rateToInput } from "./money";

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
