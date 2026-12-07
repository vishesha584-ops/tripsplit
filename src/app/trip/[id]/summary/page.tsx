"use client";
import clsx from "clsx";
import { Download, Lock, Printer } from "lucide-react";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SettlementList, useLedger } from "@/components/balances";
import { MONEY_NAV, SubNav } from "@/components/sub-nav";
import { useTrip } from "@/components/trip-context";
import { Avatar, CATEGORY_META, EmptyState, SLOT_COLORS, dayNumber, formatDay } from "@/components/ui";
import { dateRange, sumBy } from "@/lib/engine";
import { formatMoney } from "@/lib/money";
import { CATEGORIES } from "@/lib/types";

const AXIS = { fontSize: 12, fill: "#5c5a73" };
const GRID = "#ecebf3";

export default function SummaryPage() {
  const { trip, members, expenses, isAdmin, memberById } = useTrip();
  const { ledger } = useLedger();
  const cur = trip!.currency;
  const closed = trip!.status === "closed";
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const fmt = (v: number) => formatMoney(v, cur);
  const fmtC = (v: number) => formatMoney(v, cur, { compact: true });

  const byCat = useMemo(() => {
    const s = sumBy(expenses, (e) => e.category, (e) => e.amount);
    return CATEGORIES.map((c) => ({ key: c, name: CATEGORY_META[c].label, value: s[c] ?? 0, color: CATEGORY_META[c].color }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [expenses]);

  const byDay = useMemo(() => {
    const s = sumBy(expenses, (e) => e.date, (e) => e.amount);
    const dates = dateRange(trip!.startDate, trip!.endDate);
    const extra = Object.keys(s).filter((d) => d < trip!.startDate || d > trip!.endDate);
    return [...new Set([...extra.filter((d) => d < trip!.startDate), ...dates, ...extra.filter((d) => d > trip!.endDate)])].map((d) => {
      const n = dayNumber(trip!.startDate, d);
      return { date: d, label: n >= 1 && d <= trip!.endDate ? `Day ${n}` : formatDay(d), sub: formatDay(d), value: s[d] ?? 0 };
    });
  }, [expenses, trip]);

  const people = useMemo(
    () =>
      members
        .map((m) => ({ id: m.id, name: m.name, paid: ledger[m.id]?.paid ?? 0, consumed: ledger[m.id]?.consumed ?? 0, net: (ledger[m.id]?.paid ?? 0) - (ledger[m.id]?.consumed ?? 0) }))
        .sort((a, b) => b.consumed - a.consumed),
    [members, ledger],
  );

  const peak = byDay.reduce((m, d) => (d.value > m.value ? d : m), { value: 0, label: "–", sub: "" } as (typeof byDay)[number]);
  const topSpender = people.reduce((m, p) => (p.paid > m.paid ? p : m), people[0]);

  const exportCsv = () => {
    const rows = [
      ["Date", "Title", "Category", `Amount (${cur})`, "Paid in", "Original amount", "Rate", "Paid by", "Split", ...members.map((m) => `${m.name} share`)],
      ...[...expenses].reverse().map((e) => [
        e.date,
        e.title,
        e.category,
        (e.amount / 100).toFixed(2),
        e.fx?.currency ?? cur,
        e.fx ? (e.fx.amount / 100).toFixed(2) : "",
        e.fx ? (e.fx.rateMicro / 1e6).toString() : "",
        memberById[e.paidBy]?.name ?? "",
        e.splitType,
        ...members.map((m) => ((e.shares[m.id] ?? 0) / 100).toFixed(2)),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${trip!.name.replace(/\W+/g, "-")}-expenses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (expenses.length === 0)
    return (
      <div className="mx-auto max-w-2xl">
      <SubNav items={MONEY_NAV} />
      <div className="card">
        <EmptyState icon={<Lock className="size-8" />} title="Nothing to analyse yet" body="Once the group adds expenses, the breakdown and settlement plan appear here." />
      </div>
      </div>
    );

  return (
    <div className="space-y-4 print:space-y-3">
      <div className="print:hidden">
        <SubNav items={MONEY_NAV} />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">{closed ? "Final trip report" : "Insights"}</h2>
          <p className="text-sm text-ink-2">
            {closed
              ? `Closed on ${new Date(trip!.closedAt!).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}. Expenses are locked.`
              : isAdmin
                ? "Live while the trip is open. Close the trip from Group to lock expenses and finalise it."
                : "This is a live preview until an admin closes the trip."}
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <button className="btn-outline btn-sm" onClick={exportCsv}>
            <Download className="size-4" /> CSV
          </button>
          <button className="btn-outline btn-sm" onClick={() => window.print()}>
            <Printer className="size-4" /> Print / PDF
          </button>
        </div>
      </div>

      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total trip cost" value={fmt(total)} big />
        <Stat label="Average per person" value={fmt(Math.round(total / Math.max(1, members.length)))} />
        <Stat label="Biggest day" value={peak.value ? fmt(peak.value) : "–"} hint={peak.value ? `${peak.label}, ${peak.sub}` : undefined} />
        <Stat label="Paid the most" value={topSpender ? topSpender.name : "–"} hint={topSpender ? fmt(topSpender.paid) : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Category breakdown: horizontal bars sorted by magnitude, labelled directly */}
        <ChartCard title="Spending by category" subtitle={`${byCat.length} categories`}>
          <div style={{ height: Math.max(160, byCat.length * 44) }}>
            <ResponsiveContainer>
              <BarChart data={byCat} layout="vertical" margin={{ left: 4, right: 64, top: 4, bottom: 4 }} barCategoryGap={8}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={84} tick={AXIS} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "#f3f3f8" }} content={<Tip fmt={fmt} total={total} />} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]} label={{ position: "right", formatter: (v: unknown) => fmtC(Number(v)), fill: "#16142b", fontSize: 12, fontWeight: 600 }}>
                  {byCat.map((c) => (
                    <Cell key={c.key} fill={c.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {/* Day-wise trend: one series, one axis */}
        <ChartCard title="Spending by day" subtitle={`Peak: ${peak.label}`}>
          <div className="h-[220px]">
            <ResponsiveContainer>
              <BarChart data={byDay} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} width={52} tickFormatter={(v) => fmtC(Number(v))} />
                <Tooltip cursor={{ fill: "#f3f3f8" }} content={<Tip fmt={fmt} total={total} />} />
                <Bar dataKey="value" fill={SLOT_COLORS[0]} radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Paid vs consumed */}
      <ChartCard
        title="Paid vs. share of costs"
        subtitle="What each person paid, against the value of what they took part in"
        legend={[
          { label: "Paid", color: SLOT_COLORS[0] },
          { label: "Share of costs", color: SLOT_COLORS[1] },
        ]}
      >
        <div style={{ height: Math.max(180, people.length * 56) }}>
          <ResponsiveContainer>
            <BarChart data={people} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 4 }} barGap={2} barCategoryGap={14}>
              <CartesianGrid horizontal={false} stroke={GRID} />
              <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => fmtC(Number(v))} />
              <YAxis type="category" dataKey="name" width={72} tick={AXIS} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "#f3f3f8" }} content={<PeopleTip fmt={fmt} />} />
              <Bar dataKey="paid" name="Paid" fill={SLOT_COLORS[0]} radius={[0, 4, 4, 0]} maxBarSize={16} />
              <Bar dataKey="consumed" name="Share of costs" fill={SLOT_COLORS[1]} radius={[0, 4, 4, 0]} maxBarSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-3">
                <th className="py-2 font-semibold">Person</th>
                <th className="py-2 text-right font-semibold">Paid</th>
                <th className="py-2 text-right font-semibold">Share</th>
                <th className="py-2 text-right font-semibold">Difference</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <td className="py-2">
                    <span className="flex items-center gap-2 font-semibold">
                      <Avatar member={memberById[p.id]} size={24} /> {p.name}
                    </span>
                  </td>
                  <td className="py-2 text-right tnum">{fmt(p.paid)}</td>
                  <td className="py-2 text-right tnum">{fmt(p.consumed)}</td>
                  <td className={clsx("py-2 text-right font-semibold tnum", p.net > 0 ? "text-pos" : p.net < 0 ? "text-neg" : "text-ink-3")}>
                    {p.net === 0 ? "even" : `${p.net > 0 ? "+" : "−"}${fmt(Math.abs(p.net))}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>

      <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <h3 className="font-display text-lg font-bold">Settlement plan</h3>
        <p className="mb-4 text-sm text-ink-2">The fewest payments that settle every balance, after any payments already recorded. Pay and mark as paid from Settle up.</p>
        <SettlementList compact />
      </section>
    </div>
  );
}

function Stat({ label, value, hint, big }: { label: string; value: string; hint?: string; big?: boolean }) {
  return (
    <div className={clsx("rounded-2xl p-4", big ? "bg-ink text-white" : "border border-line bg-white")}>
      <p className={clsx("text-xs font-semibold", big ? "text-white/70" : "text-ink-2")}>{label}</p>
      <p className={clsx("font-display mt-1 truncate text-2xl font-bold tnum", big && "text-marigold-300")}>{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

function ChartCard({ title, subtitle, legend, children }: { title: string; subtitle?: string; legend?: { label: string; color: string }[]; children: React.ReactNode }) {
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

type TipProps = { active?: boolean; payload?: { payload: { name?: string; label?: string; sub?: string; value: number } }[]; fmt: (v: number) => string; total: number };
function Tip({ active, payload, fmt, total }: TipProps) {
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

function PeopleTip({ active, payload, fmt }: { active?: boolean; payload?: { payload: { name: string; paid: number; consumed: number } }[]; fmt: (v: number) => string }) {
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
