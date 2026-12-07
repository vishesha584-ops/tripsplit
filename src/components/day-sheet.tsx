"use client";
// Everything about one trip day: the schedule (travel + the group's own plans, live), ideas for
// where you are, what was spent and who's there.
import clsx from "clsx";
import { BedDouble, Check, Lightbulb, Plus, Receipt, RefreshCw, Sparkles, Trash, UserRoundMinus, UserRoundPlus, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { addDayPlan, deleteDayPlan, updateDayPlan } from "@/lib/db";
import { isActiveOn } from "@/lib/engine";
import { formatDuration } from "@/lib/geo";
import type { ItineraryDay, ItineraryEvent } from "@/lib/itinerary";
import { formatMoney } from "@/lib/money";
import type { DayPlan, Stop } from "@/lib/types";
import { useAuth } from "./auth";
import { requestStopGuide } from "./stop-guide-panel";
import { useTrip } from "./trip-context";
import { useTripUI } from "./trip-ui";
import { Avatar, CATEGORY_META, MODE_META, Sheet, Skeleton, Spinner, formatDay } from "./ui";

export const clock = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

/** "Delhi → Jaipur" on travel days, "In Jaipur" otherwise. */
export function dayHeadline(d: ItineraryDay) {
  const leave = d.events.find((e) => e.kind === "leave");
  const arrivals = d.events.filter((e) => e.kind === "arrive");
  if (leave && arrivals.length) return `${leave.stop.name} → ${arrivals[arrivals.length - 1].stop.name}`;
  if (arrivals.length) return `Arrive in ${arrivals[arrivals.length - 1].stop.name}`;
  if (leave) return `Leave ${leave.stop.name}`;
  return d.overnight ? `In ${d.overnight.name}` : "Free day";
}

/** The stop the day is "about": where you end up, else where you are. */
function mainStop(d: ItineraryDay): Stop | null {
  const arrivals = d.events.filter((e) => e.kind === "arrive");
  if (arrivals.length) return arrivals[arrivals.length - 1].stop;
  const stay = d.events.find((e) => e.kind === "stay");
  return stay ? stay.stop : d.overnight;
}

type Row = { key: string; time: string | null; rank: number; node: React.ReactNode };

export function DaySheet({ day, onClose }: { day: ItineraryDay | null; onClose: () => void }) {
  if (!day) return null;
  return <DayContent key={day.date} day={day} onClose={onClose} />;
}

function DayContent({ day, onClose }: { day: ItineraryDay; onClose: () => void }) {
  const { trip, members, plans, stops, tripId, memberById } = useTrip();
  const { openExpense } = useTripUI();
  const { actor } = useAuth();
  const [time, setTime] = useState("");
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [ideasError, setIdeasError] = useState<string | null>(null);
  if (!trip) return null;
  const cur = trip.currency;
  const closed = trip.status === "closed";
  const dayPlans = plans.filter((p) => p.date === day.date);
  const here = mainStop(day);
  const hereLive = here ? stops.find((s) => s.id === here.id) ?? null : null; // latest guide
  const people = members.filter((m) => isActiveOn(m, day.date));
  const planned = (name: string) => dayPlans.some((p) => p.title.toLowerCase().includes(name.toLowerCase()));

  const add = async (p: { time: string | null; title: string; note?: string | null; stopId?: string | null }) => {
    if (!actor || !p.title.trim()) return;
    try {
      await addDayPlan(tripId, { date: day.date, ...p }, actor);
      return true;
    } catch {
      toast.error("Couldn't add that. Check your connection.");
      return false;
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    if (await add({ time: time || null, title })) {
      setTitle("");
      setTime("");
    }
    setAdding(false);
  };

  const getIdeas = async () => {
    if (!actor || !hereLive) return;
    const i = stops.findIndex((s) => s.id === hereLive.id);
    setIdeasBusy(true);
    setIdeasError(null);
    try {
      await requestStopGuide({ trip, members, tripId, actorName: actor.name, stop: hereLive, prev: stops[i - 1] ?? null, next: stops[i + 1] ?? null });
    } catch (e) {
      setIdeasError((e as Error).message);
    } finally {
      setIdeasBusy(false);
    }
  };

  // One schedule: travel from the route + the group's plans, in time order.
  const rows: Row[] = [
    ...day.events.map((e, i): Row => ({ key: `e${i}`, time: e.time, rank: e.kind === "stay" || e.kind === "join" || e.kind === "lastDay" ? 0 : 1, node: <RouteLine e={e} /> })),
    ...dayPlans.map((p): Row => ({ key: p.id, time: p.time, rank: 1, node: <PlanLine plan={p} locked={closed} /> })),
  ].sort((a, b) => a.rank - b.rank || (a.time ?? "99:99").localeCompare(b.time ?? "99:99"));
  const timed = rows.filter((r) => r.rank === 0 || r.time);
  const anytime = rows.filter((r) => r.rank === 1 && !r.time);
  const done = dayPlans.filter((p) => p.done).length;

  return (
    <Sheet open onClose={onClose} title={`Day ${day.dayNo}, ${formatDay(day.date, { weekday: "long", day: "numeric", month: "short" })}`} wide>
      <div className="space-y-6 pb-3">
        <p className="-mt-1 font-display text-xl font-bold text-ink">{dayHeadline(day)}</p>

        {/* Schedule */}
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="font-bold">Schedule</h3>
            {dayPlans.length > 0 && <span className="text-xs font-semibold text-ink-3">{done} of {dayPlans.length} done</span>}
          </div>
          {rows.length === 0 ? (
            <p className="rounded-xl bg-surface px-3 py-3 text-sm text-ink-2">Nothing planned yet. Add the first thing below, or pick from the ideas.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl ring-1 ring-line">
              {timed.map((r) => (
                <li key={r.key}>{r.node}</li>
              ))}
              {anytime.length > 0 && (
                <>
                  <li className="bg-surface/60 px-3 py-1.5 text-[11px] font-semibold text-ink-3">Any time</li>
                  {anytime.map((r) => (
                    <li key={r.key}>{r.node}</li>
                  ))}
                </>
              )}
            </ul>
          )}
          {!closed && (
            <form onSubmit={submit} className="mt-2 flex gap-2">
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="input h-11 w-[116px] shrink-0 px-2.5 text-sm" aria-label="Time (optional)" />
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="input h-11 min-w-0" placeholder="Add a plan" aria-label="What's the plan?" />
              <button className="btn-primary h-11 shrink-0 !px-3.5" disabled={!title.trim() || adding} aria-label="Add to day">
                {adding ? <Spinner /> : <Plus className="size-4" />}
              </button>
            </form>
          )}
        </section>

        {/* Ideas */}
        {hereLive && (
          <section>
            <h3 className="mb-2 flex items-center gap-2 font-bold">
              <Sparkles className="size-4 text-marigold-500" /> Ideas in {hereLive.name}
            </h3>
            {hereLive.guide ? (
              <div className="space-y-3">
                <ul className="space-y-1.5">
                  {hereLive.guide.places.map((pl) => (
                    <IdeaRow key={pl.name} title={pl.name} sub={`${pl.why} ${pl.timeNeeded}.`} added={planned(pl.name)} disabled={closed} onAdd={() => add({ time: null, title: pl.name, note: pl.why, stopId: hereLive.id })} />
                  ))}
                  {hereLive.guide.food.slice(0, 2).map((f) => (
                    <IdeaRow key={f.name} food title={`Try ${f.name}`} sub={f.note} added={planned(f.name)} disabled={closed} onAdd={() => add({ time: null, title: `Try ${f.name}`, note: f.note, stopId: hereLive.id })} />
                  ))}
                </ul>
                {hereLive.guide.tips[0] && (
                  <p className="flex gap-2 rounded-xl bg-marigold-50 px-3 py-2.5 text-[13px] text-ink-2">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-marigold-700" /> {hereLive.guide.tips[0]}
                  </p>
                )}
              </div>
            ) : ideasBusy ? (
              <div className="space-y-2" aria-live="polite">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : (
              <button className="btn-soft w-full" onClick={getIdeas}>
                <Sparkles className="size-4" /> Suggest things to do in {hereLive.name}
              </button>
            )}
            {ideasError && (
              <p className="mt-2 flex items-center gap-2 text-sm text-neg" role="alert">
                {ideasError}
                <button className="flex items-center gap-1 font-semibold underline" onClick={getIdeas}>
                  <RefreshCw className="size-3" /> Try again
                </button>
              </p>
            )}
          </section>
        )}

        {/* Spending */}
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="font-bold">Spent this day</h3>
            <span className="text-sm font-bold tnum">{formatMoney(day.spend, cur)}</span>
          </div>
          {day.expenses.length > 0 && (
            <ul className="mb-2 divide-y divide-line rounded-xl ring-1 ring-line">
              {day.expenses.map((e) => {
                const C = CATEGORY_META[e.category];
                return (
                  <li key={e.id}>
                    <button onClick={() => openExpense(e)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ background: C.bg }}>
                        <C.Icon className="size-4" style={{ color: C.color }} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{e.title}</span>
                        <span className="block text-xs text-ink-3">{memberById[e.paidBy]?.name ?? "Someone"} paid</span>
                      </span>
                      <span className="text-sm font-bold tnum">{formatMoney(e.amount, cur)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {!closed && (
            <button className="btn-outline btn-sm w-full" onClick={() => openExpense(null, { date: day.date })}>
              <Receipt className="size-4" /> Add an expense for this day
            </button>
          )}
        </section>

        {/* People */}
        <section>
          <h3 className="mb-2 font-bold">On the trip this day</h3>
          <div className="flex flex-wrap gap-2">
            {people.map((m) => (
              <span key={m.id} className="flex items-center gap-1.5 rounded-full bg-surface py-1 pl-1 pr-3 text-sm font-semibold">
                <Avatar member={m} size={24} /> {m.name}
              </span>
            ))}
          </div>
        </section>
      </div>
    </Sheet>
  );
}

function RouteLine({ e }: { e: ItineraryEvent }) {
  const line = (icon: React.ReactNode, text: React.ReactNode, time?: string | null, sub?: string | null) => (
    <div className="flex items-start gap-3 bg-surface/40 px-3 py-2.5">
      <span className="flex w-[62px] shrink-0 justify-end pt-0.5 text-xs font-semibold text-ink-2 tnum">{time ? clock(time) : ""}</span>
      <span className="flex size-5 shrink-0 items-center justify-center pt-0.5">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{text}</span>
        {sub && <span className="block text-xs text-ink-3">{sub}</span>}
      </span>
    </div>
  );
  const dot = (filled: boolean) => <span className={clsx("size-2.5 rounded-full border-2 border-ink", filled ? "bg-ink" : "bg-white")} />;
  switch (e.kind) {
    case "leave":
      return line(dot(false), `Leave ${e.stop.name}`, e.time);
    case "arrive":
      return line(dot(true), `Arrive in ${e.stop.name}`, e.time);
    case "travel": {
      const M = MODE_META[e.mode];
      return line(<M.Icon className="size-4" style={{ color: M.color }} />, `${M.label.split(" /")[0]} to ${e.to.name}`, null, e.minutes ? `${e.estimate ? "About " : ""}${formatDuration(e.minutes)}, ${e.km?.toLocaleString("en-IN")} km` : null);
    }
    case "stay":
      return line(<BedDouble className="size-4 text-brand-600" />, `In ${e.stop.name}`);
    case "join":
      return line(<UserRoundPlus className="size-4 text-pos" />, `${e.member.name} joins the trip`, null, "Charged for expenses from today");
    case "lastDay":
      return line(<UserRoundMinus className="size-4 text-neg" />, `${e.member.name}'s last day`);
  }
}

function PlanLine({ plan, locked }: { plan: DayPlan; locked: boolean }) {
  const { tripId } = useTrip();
  const toggle = () => updateDayPlan(tripId, plan.id, { done: !plan.done }).catch(() => toast.error("Couldn't update. Check your connection."));
  const remove = () => deleteDayPlan(tripId, plan.id).catch(() => toast.error("Couldn't remove it."));
  return (
    <div className="group flex items-start gap-3 px-3 py-2.5">
      <span className="w-[62px] shrink-0 pt-0.5 text-right text-xs font-semibold text-ink-2 tnum">{clock(plan.time)}</span>
      <button
        onClick={toggle}
        disabled={locked}
        aria-pressed={plan.done}
        aria-label={plan.done ? `Mark ${plan.title} as not done` : `Mark ${plan.title} as done`}
        className={clsx("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition", plan.done ? "border-pos bg-pos text-white" : "border-line hover:border-ink-3")}
      >
        {plan.done && <Check className="size-3.5" strokeWidth={3} />}
      </button>
      <span className="min-w-0 flex-1">
        <span className={clsx("block text-sm font-semibold", plan.done && "text-ink-3 line-through")}>{plan.title}</span>
        <span className="block truncate text-xs text-ink-3">{plan.note ? plan.note : `Added by ${plan.createdBy}`}</span>
      </span>
      {!locked && (
        <button onClick={remove} className="shrink-0 p-1 text-ink-3 opacity-60 transition hover:text-neg group-hover:opacity-100" aria-label={`Remove ${plan.title}`}>
          <Trash className="size-3.5" />
        </button>
      )}
    </div>
  );
}

function IdeaRow({ title, sub, added, disabled, food, onAdd }: { title: string; sub: string; added: boolean; disabled: boolean; food?: boolean; onAdd: () => void }) {
  return (
    <li className="flex items-center gap-3 rounded-xl px-3 py-2 ring-1 ring-line">
      {food && <UtensilsCrossed className="size-4 shrink-0 text-marigold-700" />}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-ink-3">{sub}</span>
      </span>
      <button
        onClick={onAdd}
        disabled={added || disabled}
        className={clsx("chip h-8 shrink-0 px-3", added ? "bg-[#e7f8ee] text-[#0a7a3e]" : "bg-brand-50 text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100")}
      >
        {added ? <Check className="size-3.5" /> : <Plus className="size-3.5" />} {added ? "Planned" : "Add to day"}
      </button>
    </li>
  );
}
