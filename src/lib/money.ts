// Money helpers. Amounts are integer minor units (1 rupee = 100 paise).

/** Parse a user-typed amount ("1,200.5") into minor units without float error. Returns null if invalid. */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[,\s]/g, "").trim();
  if (!/^\d+(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return null;
  const [whole = "0", frac = ""] = s.split(".");
  const minor = Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(minor)) return null;
  return minor;
}

export function minorToInput(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return frac === 0 ? `${sign}${whole}` : `${sign}${whole}.${String(frac).padStart(2, "0")}`;
}

const fmtCache = new Map<string, Intl.NumberFormat>();
export function formatMoney(minor: number, currency = "INR", opts?: { compact?: boolean }): string {
  const key = `${currency}-${opts?.compact ? "c" : "f"}`;
  let fmt = fmtCache.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency,
        minimumFractionDigits: opts?.compact ? 0 : 0,
        maximumFractionDigits: opts?.compact ? 0 : 2,
        notation: opts?.compact ? "compact" : "standard",
      });
    } catch {
      fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
    }
    fmtCache.set(key, fmt);
  }
  return fmt.format(minor / 100);
}

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB", "JPY", "AUD", "CAD", "NPR", "LKR", "MYR", "IDR", "VND", "CHF", "HKD", "SAR", "QAR", "KRW"];

/**
 * Convert a foreign amount to trip-currency minor units with a locked integer rate.
 * Exact integer maths (BigInt), half-up rounding: the same inputs always give the same paise.
 */
export function convertMinor(foreignMinor: number, rateMicro: number): number {
  if (!Number.isSafeInteger(foreignMinor) || !Number.isSafeInteger(rateMicro) || foreignMinor < 0 || rateMicro <= 0) throw new Error("Invalid conversion");
  return Number((BigInt(foreignMinor) * BigInt(rateMicro) + BigInt(500_000)) / BigInt(1_000_000));
}

/** "83.4215" -> 83421500. Up to 6 decimals, no float error. */
export function parseRate(input: string): number | null {
  const s = input.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{0,6})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  const v = Number(w) * 1_000_000 + Number((f + "000000").slice(0, 6));
  return Number.isSafeInteger(v) && v > 0 ? v : null;
}

export function rateToInput(rateMicro: number): string {
  return (rateMicro / 1_000_000).toFixed(6).replace(/\.?0+$/, "");
}

/** Live mid-market rate (free, no key). Returns trip units per 1 `from`, as rateMicro, or null. */
export async function fetchRate(from: string, to: string): Promise<number | null> {
  if (from === to) return 1_000_000;
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`);
    const data = (await res.json()) as { result?: string; rates?: Record<string, number> };
    const r = data.rates?.[to];
    return data.result === "success" && typeof r === "number" && r > 0 ? Math.round(r * 1_000_000) : null;
  } catch {
    return null;
  }
}
