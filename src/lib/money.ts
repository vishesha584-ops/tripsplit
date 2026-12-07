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

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB", "JPY", "AUD", "CAD"];
