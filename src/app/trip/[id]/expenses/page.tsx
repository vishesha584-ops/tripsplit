"use client";
import clsx from "clsx";
import { Lock, Receipt, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useTrip } from "@/components/trip-context";
import { useTripUI } from "@/components/trip-ui";
import { AvatarStack, CATEGORY_META, EmptyState, dayNumber, formatDay } from "@/components/ui";
import { isActiveOn } from "@/lib/engine";
import { formatMoney } from "@/lib/money";
import { CATEGORIES, type Category } from "@/lib/types";

export default function ExpensesPage() {
  const { trip, expenses, memberById, me } = useTrip();
  const { openExpense } = useTripUI();
  const [cat, setCat] = useState<Category | "all">("all");
  const [q, setQ] = useState("");
  const [mine, setMine] = useState(false);
  const cur = trip!.currency;

  const filtered = useMemo(
    () =>
      expenses.filter(
        (e) =>
          (cat === "all" || e.category === cat) &&
          (!q || e.title.toLowerCase().includes(q.toLowerCase())) &&
          (!mine || (me && (e.paidBy === me.id || e.participants.includes(me.id)))),
      ),
    [expenses, cat, q, mine, me],
  );

  const groups = useMemo(() => {
    const g: { date: string; items: typeof filtered; total: number }[] = [];
    for (const e of filtered) {
      const last = g[g.length - 1];
      if (last && last.date === e.date) {
        last.items.push(e);
        last.total += e.amount;
      } else g.push({ date: e.date, items: [e], total: e.amount });
    }
    return g;
  }, [filtered]);

  const total = filtered.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">Expenses</h2>
          <p className="text-sm text-ink-2">
            {filtered.length} {filtered.length === 1 ? "expense" : "expenses"},{" "}
            <span className="font-semibold text-ink tnum">{formatMoney(total, cur)}</span> in total
          </p>
        </div>
        {trip!.status === "closed" && (
          <span className="chip bg-ink/5 text-ink-2">
            <Lock className="size-3.5" /> Locked
          </span>
        )}
      </div>

      <div className="sticky top-16 z-20 -mx-3 mb-3 space-y-2 bg-surface/90 px-3 py-2 backdrop-blur md:top-[6.5rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
          <input
            className="input h-10 pl-9"
            placeholder="Search expenses"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search expenses"
          />
        </div>
        <div className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto pb-0.5">
          <FilterChip
            on={cat === "all" && !mine}
            onClick={() => {
              setCat("all");
              setMine(false);
            }}
          >
            All
          </FilterChip>
          <FilterChip on={mine} onClick={() => setMine((m) => !m)}>
            Involving me
          </FilterChip>
          {CATEGORIES.map((c) => {
            const C = CATEGORY_META[c];
            return (
              <FilterChip key={c} on={cat === c} onClick={() => setCat(cat === c ? "all" : c)}>
                <C.Icon className="size-3.5" style={{ color: cat === c ? undefined : C.color }} /> {C.label}
              </FilterChip>
            );
          })}
        </div>
      </div>

      {expenses.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Receipt className="size-8" />}
            title="Nothing spent yet"
            body="Add the hotel, tickets or first chai. Pre-booked costs can be entered before the trip starts."
            action={
              trip!.status === "open" && (
                <button className="btn-primary" onClick={() => openExpense()}>
                  Add the first expense
                </button>
              )
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-ink-3">No expenses match these filters.</p>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => {
            const dn = dayNumber(trip!.startDate, g.date);
            return (
              <section key={g.date}>
                <div className="mb-1.5 flex items-baseline justify-between px-1">
                  <h3 className="text-sm font-bold">
                    {dn >= 1 && g.date <= trip!.endDate ? `Day ${dn}` : dn < 1 ? "Before the trip" : "After the trip"}
                    <span className="ml-2 font-medium text-ink-3">
                      {formatDay(g.date, { weekday: "short", day: "numeric", month: "short" })}
                    </span>
                  </h3>
                  <span className="text-sm font-semibold text-ink-2 tnum">{formatMoney(g.total, cur)}</span>
                </div>
                <ul className="overflow-hidden rounded-2xl border border-line bg-white">
                  {g.items.map((e, i) => {
                    const C = CATEGORY_META[e.category];
                    const payer = memberById[e.paidBy];
                    const people = e.participants.map((p) => memberById[p]).filter(Boolean);
                    const override = people.some((m) => !isActiveOn(m, e.date));
                    const myShare = me ? (e.shares[me.id] ?? 0) : 0;
                    return (
                      <li key={e.id} className={clsx(i > 0 && "border-t border-line")}>
                        <button
                          onClick={() => openExpense(e)}
                          className="flex w-full items-center gap-3 p-3 text-left transition hover:bg-surface/60"
                        >
                          <span
                            className="flex size-11 shrink-0 items-center justify-center rounded-xl"
                            style={{ background: C.bg }}
                          >
                            <C.Icon className="size-5" style={{ color: C.color }} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate font-semibold">{e.title}</span>
                              {e.isFixed && (
                                <span className="chip h-5 shrink-0 bg-brand-50 px-1.5 text-[10px] text-brand-700">
                                  Pre-booked
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 flex items-center gap-2 text-xs text-ink-2">
                              <span className="truncate">
                                {payer?.id === me?.id ? "You" : (payer?.name ?? "Someone")} paid, split{" "}
                                {e.splitType === "equal"
                                  ? "equally"
                                  : e.splitType === "exact"
                                    ? "by amount"
                                    : "by shares"}
                              </span>
                              {override && (
                                <span
                                  className="inline-flex shrink-0 items-center gap-0.5 text-amber-700"
                                  title="Includes someone outside their trip dates (added by admin)"
                                >
                                  <ShieldCheck className="size-3.5" /> admin
                                </span>
                              )}
                            </span>
                            <span className="mt-1.5 block">
                              <AvatarStack members={people} max={5} size={20} />
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-bold tnum">{formatMoney(e.amount, cur)}</span>
                            {e.fx && (
                              <span
                                className="block text-[11px] font-semibold text-brand-700 tnum"
                                title={`1 ${e.fx.currency} = ${e.fx.rateMicro / 1e6} ${cur}, locked`}
                              >
                                paid {formatMoney(e.fx.amount, e.fx.currency)}
                              </span>
                            )}
                            {me && (
                              <span className={clsx("block text-[11px] tnum", myShare ? "text-ink-2" : "text-ink-3")}>
                                {myShare ? `your share ${formatMoney(myShare, cur)}` : "not involved"}
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function FilterChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "chip h-8 shrink-0 px-3 transition",
        on ? "bg-ink text-white" : "bg-white text-ink-2 ring-1 ring-line hover:text-ink",
      )}
      aria-pressed={on}
    >
      {children}
    </button>
  );
}
