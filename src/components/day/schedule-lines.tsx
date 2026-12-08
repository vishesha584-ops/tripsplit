"use client";
// The rows of a day's schedule: route events (leave, travel, arrive...) and the group's own plans.
import clsx from "clsx";
import { BedDouble, Trash, UserRoundMinus, UserRoundPlus } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { deleteDayPlan } from "@/lib/db";
import { formatClock } from "@/lib/format";
import { formatDuration } from "@/lib/geo";
import type { ItineraryEvent } from "@/lib/itinerary";
import type { DayPlan } from "@/lib/types";
import { modeName } from "../route/leg-row";
import { useTrip } from "../trip-context";
import { MODE_META } from "../ui";

function Line({
  icon,
  text,
  time,
  sub,
}: {
  icon: ReactNode;
  text: ReactNode;
  time?: string | null;
  sub?: string | null;
}) {
  return (
    <div className="flex items-start gap-3 bg-surface/40 px-3 py-2.5">
      <span className="flex w-[62px] shrink-0 justify-end pt-0.5 text-xs font-semibold text-ink-2 tnum">
        {formatClock(time ?? null)}
      </span>
      <span className="flex size-5 shrink-0 items-center justify-center pt-0.5" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{text}</span>
        {sub && <span className="block text-xs text-ink-3">{sub}</span>}
      </span>
    </div>
  );
}

const Dot = ({ filled }: { filled: boolean }) => (
  <span className={clsx("size-2.5 rounded-full border-2 border-ink", filled ? "bg-ink" : "bg-white")} />
);

export function RouteLine({ e }: { e: ItineraryEvent }) {
  switch (e.kind) {
    case "leave":
      return <Line icon={<Dot filled={false} />} text={`Leave ${e.stop.name}`} time={e.time} />;
    case "arrive":
      return <Line icon={<Dot filled />} text={`Arrive in ${e.stop.name}`} time={e.time} />;
    case "travel": {
      const M = MODE_META[e.mode];
      const sub = e.minutes
        ? `${e.estimate ? "About " : ""}${formatDuration(e.minutes)}, ${e.km?.toLocaleString("en-IN")} km`
        : null;
      return (
        <Line
          icon={<M.Icon className="size-4" style={{ color: M.color }} />}
          text={`${modeName(e.mode)} to ${e.to.name}`}
          sub={sub}
        />
      );
    }
    case "stay":
      return <Line icon={<BedDouble className="size-4 text-brand-600" />} text={`In ${e.stop.name}`} />;
    case "join":
      return (
        <Line
          icon={<UserRoundPlus className="size-4 text-pos" />}
          text={`${e.member.name} joins the trip`}
          sub="Charged for expenses from today"
        />
      );
    case "lastDay":
      return <Line icon={<UserRoundMinus className="size-4 text-neg" />} text={`${e.member.name}'s last day`} />;
  }
}

export function PlanLine({ plan, locked }: { plan: DayPlan; locked: boolean }) {
  const { tripId } = useTrip();
  const remove = () => deleteDayPlan(tripId, plan.id).catch(() => toast.error("Couldn't remove it."));
  return (
    <div className="group flex items-start gap-3 px-3 py-2.5">
      <span className="w-[62px] shrink-0 pt-0.5 text-right text-xs font-semibold text-ink-2 tnum">
        {formatClock(plan.time)}
      </span>
      {/* A plan: a marigold stop on the day's line */}
      <span className="flex size-5 shrink-0 items-center justify-center pt-0.5" aria-hidden>
        <span className="size-2.5 rounded-full bg-marigold-500" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{plan.title}</span>
        <span className="block truncate text-xs text-ink-3">
          {plan.note ? plan.note : `Added by ${plan.createdBy}`}
        </span>
      </span>
      {!locked && (
        <button
          onClick={remove}
          className="shrink-0 p-1 text-ink-3 opacity-60 transition group-hover:opacity-100 hover:text-neg focus-visible:opacity-100"
          aria-label={`Remove ${plan.title}`}
        >
          <Trash className="size-3.5" />
        </button>
      )}
    </div>
  );
}
