"use client";
// Everything about one trip day: the schedule (travel + the group's own plans, live), ideas for
// where you are, what was spent and who's there.
import { Plus, Receipt } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { addDayPlan } from "@/lib/db";
import { isActiveOn } from "@/lib/engine";
import { formatDay } from "@/lib/format";
import { dayHeadline, daySchedule, mainStop, type ItineraryDay, type ScheduleItem } from "@/lib/itinerary";
import { formatMoney } from "@/lib/money";
import type { Expense } from "@/lib/types";
import { useAuth } from "./auth";
import { DayIdeas, type NewPlan } from "./day/day-ideas";
import { PlanLine, RouteLine } from "./day/schedule-lines";
import { useTrip } from "./trip-context";
import { useTripUI } from "./trip-ui";
import { Avatar, CATEGORY_META, Sheet, Spinner } from "./ui";

export function DaySheet({ day, onClose }: { day: ItineraryDay | null; onClose: () => void }) {
  if (!day) return null;
  return <DayContent key={day.date} day={day} onClose={onClose} />;
}

function DayContent({ day, onClose }: { day: ItineraryDay; onClose: () => void }) {
  const { trip, members, plans, stops, tripId } = useTrip();
  const { actor } = useAuth();
  if (!trip) return null;
  const closed = trip.status === "closed";
  const dayPlans = plans.filter((p) => p.date === day.date);
  const here = mainStop(day);
  const hereLive = here ? (stops.find((s) => s.id === here.id) ?? null) : null; // with the latest guide
  const isPlanned = (name: string) => dayPlans.some((p) => p.title.toLowerCase().includes(name.toLowerCase()));

  const addPlan = async (p: NewPlan) => {
    if (!actor || !p.title.trim()) return false;
    try {
      await addDayPlan(tripId, { date: day.date, ...p }, actor);
      return true;
    } catch {
      toast.error("Couldn't add that. Check your connection.");
      return false;
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Day ${day.dayNo}, ${formatDay(day.date, { weekday: "long", day: "numeric", month: "short" })}`}
      wide
    >
      <div className="space-y-6 pb-3">
        <p className="-mt-1 font-display text-xl font-bold text-ink">{dayHeadline(day)}</p>
        <DaySchedule
          planCount={dayPlans.length}
          items={daySchedule(day.events, dayPlans)}
          locked={closed}
          onAdd={addPlan}
        />
        {hereLive && <DayIdeas stop={hereLive} locked={closed} isPlanned={isPlanned} onAdd={addPlan} />}
        <DaySpending
          date={day.date}
          spend={day.spend}
          expenses={day.expenses}
          currency={trip.currency}
          locked={closed}
        />
        <section aria-labelledby="day-people">
          <h3 id="day-people" className="mb-2 font-bold">
            On the trip this day
          </h3>
          <ul className="flex flex-wrap gap-2">
            {members
              .filter((m) => isActiveOn(m, day.date))
              .map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-1.5 rounded-full bg-surface py-1 pr-3 pl-1 text-sm font-semibold"
                >
                  <Avatar member={m} size={24} /> {m.name}
                </li>
              ))}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}

interface ScheduleProps {
  planCount: number;
  items: { timed: ScheduleItem[]; anytime: ScheduleItem[] };
  locked: boolean;
  onAdd: (plan: NewPlan) => Promise<boolean>;
}

function DaySchedule({ planCount, items, locked, onAdd }: ScheduleProps) {
  const [time, setTime] = useState("");
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const empty = items.timed.length + items.anytime.length === 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setAdding(true);
    if (await onAdd({ time: time || null, title })) {
      setTitle("");
      setTime("");
    }
    setAdding(false);
  };

  return (
    <section aria-labelledby="day-schedule">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 id="day-schedule" className="font-bold">
          Schedule
        </h3>
        {planCount > 0 && (
          <span className="text-xs font-semibold text-ink-3">
            {planCount} {planCount === 1 ? "plan" : "plans"}
          </span>
        )}
      </div>
      {empty ? (
        <p className="rounded-xl bg-surface px-3 py-3 text-sm text-ink-2">
          Nothing planned yet. Add the first thing below, or pick from the ideas.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-xl ring-1 ring-line">
          {items.timed.map((item, i) => (
            <ScheduleRow key={itemKey(item, i)} item={item} locked={locked} />
          ))}
          {items.anytime.length > 0 && (
            <>
              <li className="bg-surface/60 px-3 py-1.5 text-[11px] font-semibold text-ink-3">Any time</li>
              {items.anytime.map((item, i) => (
                <ScheduleRow key={itemKey(item, i)} item={item} locked={locked} />
              ))}
            </>
          )}
        </ul>
      )}
      {!locked && (
        <form onSubmit={submit} className="mt-2 flex gap-2">
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="input h-11 w-[116px] shrink-0 px-2.5 text-sm"
            aria-label="Time (optional)"
          />
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            className="input h-11 min-w-0"
            placeholder="Add a plan"
            aria-label="What's the plan?"
          />
          <button
            className="btn-primary h-11 shrink-0 !px-3.5"
            disabled={!title.trim() || adding}
            aria-label="Add plan"
          >
            {adding ? <Spinner /> : <Plus className="size-4" />}
          </button>
        </form>
      )}
    </section>
  );
}

const itemKey = (item: ScheduleItem, i: number) =>
  item.kind === "plan" ? item.plan.id : `route-${i}-${item.event.kind}`;

function ScheduleRow({ item, locked }: { item: ScheduleItem; locked: boolean }) {
  return <li>{item.kind === "plan" ? <PlanLine plan={item.plan} locked={locked} /> : <RouteLine e={item.event} />}</li>;
}

interface SpendingProps {
  date: string;
  spend: number;
  expenses: Expense[];
  currency: string;
  locked: boolean;
}

function DaySpending({ date, spend, expenses, currency, locked }: SpendingProps) {
  const { memberById } = useTrip();
  const { openExpense } = useTripUI();
  return (
    <section aria-labelledby="day-spend">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 id="day-spend" className="font-bold">
          Spent this day
        </h3>
        <span className="text-sm font-bold tnum">{formatMoney(spend, currency)}</span>
      </div>
      {expenses.length > 0 && (
        <ul className="mb-2 divide-y divide-line rounded-xl ring-1 ring-line">
          {expenses.map((e) => {
            const C = CATEGORY_META[e.category];
            return (
              <li key={e.id}>
                <button onClick={() => openExpense(e)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: C.bg }}
                    aria-hidden
                  >
                    <C.Icon className="size-4" style={{ color: C.color }} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{e.title}</span>
                    <span className="block text-xs text-ink-3">{memberById[e.paidBy]?.name ?? "Someone"} paid</span>
                  </span>
                  <span className="text-sm font-bold tnum">{formatMoney(e.amount, currency)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!locked && (
        <button className="btn-outline btn-sm w-full" onClick={() => openExpense(null, { date })}>
          <Receipt className="size-4" /> Add an expense for this day
        </button>
      )}
    </section>
  );
}
