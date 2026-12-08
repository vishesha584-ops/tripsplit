"use client";
// Building blocks for the Insights charts: stat tiles, chart cards and tooltips.
import clsx from "clsx";
import { SLOT_COLORS } from "../ui";

/** Recharts axis and grid styling, matching the app's ink palette. */
export const AXIS = { fontSize: 12, fill: "#5c5a73" };
export const GRID = "#ecebf3";

export function Stat({ label, value, hint, big }: { label: string; value: string; hint?: string; big?: boolean }) {
  return (
    <div className={clsx("rounded-2xl p-4", big ? "bg-ink text-white" : "border border-line bg-white")}>
      <p className={clsx("text-xs font-semibold", big ? "text-white/70" : "text-ink-2")}>{label}</p>
      <p className={clsx("mt-1 truncate font-display text-2xl font-bold tnum", big && "text-marigold-300")}>{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

export function ChartCard({
  title,
  subtitle,
  legend,
  children,
}: {
  title: string;
  subtitle?: string;
  legend?: { label: string; color: string }[];
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-white p-4 sm:p-5 print:break-inside-avoid">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold">{title}</h3>
          {subtitle && <p className="text-xs text-ink-3">{subtitle}</p>}
        </div>
        {legend && (
          <div className="flex gap-3 text-xs font-semibold text-ink-2">
            {legend.map((l) => (
              <span key={l.label} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: l.color }} /> {l.label}
              </span>
            ))}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

export type TipProps = {
  active?: boolean;
  payload?: { payload: { name?: string; label?: string; sub?: string; value: number } }[];
  fmt: (v: number) => string;
  total: number;
};
export function Tip({ active, payload, fmt, total }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-pop">
      <p className="font-semibold">
        {p.name ?? p.label}
        {p.sub && <span className="ml-1 font-normal text-ink-3">{p.sub}</span>}
      </p>
      <p className="tnum">
        {fmt(p.value)} <span className="text-ink-3">({total ? Math.round((p.value / total) * 100) : 0}%)</span>
      </p>
    </div>
  );
}

export function PeopleTip({
  active,
  payload,
  fmt,
}: {
  active?: boolean;
  payload?: { payload: { name: string; paid: number; consumed: number } }[];
  fmt: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-pop">
      <p className="font-semibold">{p.name}</p>
      <p className="flex items-center gap-1.5 tnum">
        <span className="size-2 rounded-sm" style={{ background: SLOT_COLORS[0] }} /> Paid {fmt(p.paid)}
      </p>
      <p className="flex items-center gap-1.5 tnum">
        <span className="size-2 rounded-sm" style={{ background: SLOT_COLORS[1] }} /> Share {fmt(p.consumed)}
      </p>
    </div>
  );
}
