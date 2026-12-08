"use client";
import type { Ref } from "react";
import { CURRENCIES, formatMoney } from "@/lib/money";

export type RateStatus = "idle" | "loading" | "failed";

const RATE_HELP: Record<RateStatus, string> = {
  loading: "Getting today's rate…",
  failed: "Couldn't get a live rate. Type the rate from your bank or card.",
  idle: "Today's rate, editable. It's locked when you save, so balances never shift later.",
};

const onlyDecimal = (v: string) => v.replace(/[^\d.,]/g, "");

interface Props {
  inputRef: Ref<HTMLInputElement>;
  tripCurrency: string;
  currency: string;
  amount: string;
  rate: string;
  rateStatus: RateStatus;
  /** Converted amount in trip-currency minor units, when paid in another currency. */
  converted: number | null;
  onCurrency: (currency: string) => void;
  onAmount: (amount: string) => void;
  onRate: (rate: string) => void;
}

/** The big amount input, with the currency it was paid in and (if foreign) the locked rate. */
export function AmountField({
  inputRef,
  tripCurrency,
  currency,
  amount,
  rate,
  rateStatus,
  converted,
  onCurrency,
  onAmount,
  onRate,
}: Props) {
  const foreign = currency !== tripCurrency;
  const options = [...new Set([tripCurrency, ...CURRENCIES])];
  return (
    <div className="rounded-2xl bg-surface p-4">
      <div className="flex items-center gap-3">
        <label className="relative shrink-0">
          <span className="sr-only">Currency paid in</span>
          <select
            value={currency}
            onChange={(e) => onCurrency(e.target.value)}
            className="h-11 appearance-none rounded-xl bg-white pr-7 pl-3 text-sm font-bold text-ink ring-1 ring-line outline-none focus:ring-2 focus:ring-brand-400"
          >
            {options.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[10px] text-ink-3"
          >
            ▼
          </span>
        </label>
        <input
          ref={inputRef}
          inputMode="decimal"
          className="w-full bg-transparent text-4xl font-extrabold tracking-tight tnum outline-none placeholder:text-ink-3/60"
          placeholder="0"
          value={amount}
          onChange={(e) => onAmount(onlyDecimal(e.target.value))}
          aria-label="Amount"
        />
      </div>
      {foreign && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-3 text-sm">
          <span className="text-ink-2">1 {currency} =</span>
          <input
            inputMode="decimal"
            className="h-8 w-28 rounded-lg bg-white px-2 text-right font-semibold tnum ring-1 ring-line outline-none focus:ring-2 focus:ring-brand-400"
            value={rate}
            placeholder={rateStatus === "loading" ? "…" : "rate"}
            onChange={(e) => onRate(e.target.value.replace(/[^\d.]/g, ""))}
            aria-label={`Exchange rate, ${tripCurrency} per ${currency}`}
            aria-describedby="rate-help"
          />
          <span className="text-ink-2">{tripCurrency}</span>
          {converted !== null && converted > 0 && (
            <span className="ml-auto font-bold tnum">= {formatMoney(converted, tripCurrency)}</span>
          )}
          <span id="rate-help" className="w-full text-xs text-ink-3" aria-live="polite">
            {RATE_HELP[rateStatus]}
          </span>
        </div>
      )}
    </div>
  );
}
