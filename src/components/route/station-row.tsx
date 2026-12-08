"use client";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Pencil, Trash } from "lucide-react";
import { formatDateTime, timeAgo } from "@/lib/format";
import { stopSchedule } from "@/lib/route";
import type { Stop, TravelMode } from "@/lib/types";
import { StopGuidePanel } from "../stop-guide-panel";
import { useTrip } from "../trip-context";
import { MODE_META } from "../ui";
import { LegRow } from "./leg-row";

/** Where the line through the pins changes colour: the pin's vertical centre. */
const PIN_CENTRE = "31px";

interface Props {
  stop: Stop;
  index: number;
  total: number;
  prev: Stop | null;
  next: Stop | null;
  open: boolean;
  /** "You're here" / "Next up", or null. */
  here: string | null;
  onToggle: () => void;
  onEdit: () => void;
  onInsertBefore: () => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onMode: (m: TravelMode) => void;
}

/** One stop on the journey line: a calm row that opens to show times, notes, actions and the AI guide. */
export function StationRow(p: Props) {
  const { stop, index, total, open, here } = p;
  const { trip } = useTrip();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id });
  const isStart = index === 0;
  const isEnd = index === total - 1;
  const lineIn = MODE_META[stop.modeFromPrev ?? "car"].color;
  const lineOut = MODE_META[p.next?.modeFromPrev ?? "car"].color;
  const schedule = trip ? stopSchedule(stop, trip.startDate, isStart) : "";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx("relative", isDragging && "z-20 rounded-2xl bg-white shadow-pop")}
    >
      {!isStart && (
        <LegRow stop={stop} prevName={p.prev?.name ?? ""} onMode={p.onMode} onInsertBefore={p.onInsertBefore} />
      )}

      <div
        className={clsx(
          "relative mx-2 rounded-xl transition",
          open ? "bg-surface" : here ? "bg-marigold-50" : "hover:bg-surface/70",
        )}
      >
        {/* The line continues through the pin. */}
        {!isStart && (
          <span
            className="absolute top-0 left-[25px] w-1"
            style={{ height: PIN_CENTRE, background: lineIn }}
            aria-hidden
          />
        )}
        {!isEnd && (
          <span
            className="absolute bottom-0 left-[25px] w-1"
            style={{ top: PIN_CENTRE, background: lineOut }}
            aria-hidden
          />
        )}
        <div className="flex items-center">
          <button
            onClick={p.onToggle}
            aria-expanded={open}
            className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-1 pl-2 text-left"
          >
            {/* Same numbered pin as the map */}
            <span
              aria-hidden
              className={clsx(
                "relative z-10 flex size-[38px] shrink-0 items-center justify-center rounded-full border-[3px] border-ink text-[13px] font-bold tnum",
                isStart || isEnd ? "bg-marigold-500 text-ink" : "bg-white text-ink",
              )}
            >
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate font-display text-[19px] leading-tight font-bold">{stop.name}</span>
                {here && <span className="chip h-5 shrink-0 bg-marigold-500 px-2 text-[10px] text-ink">{here}</span>}
              </span>
              <span className="block truncate text-[13px] text-ink-2">
                {schedule || (isStart ? "Start" : isEnd ? "Destination" : "Add dates")}
                {!open && stop.notes ? <span className="text-ink-3"> · {stop.notes.split("\n")[0]}</span> : null}
              </span>
            </span>
          </button>
          <button
            className="hidden size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-ink-3 hover:bg-white active:cursor-grabbing md:flex"
            {...attributes}
            {...listeners}
            aria-label={`Drag ${stop.name} to reorder`}
          >
            <GripVertical className="size-4" />
          </button>
          <button
            onClick={p.onToggle}
            className="flex size-9 shrink-0 items-center justify-center text-ink-3"
            aria-label={open ? `Close ${stop.name}` : `Open ${stop.name}`}
          >
            <ChevronDown className={clsx("size-5 transition", open && "rotate-180")} />
          </button>
        </div>

        {open && <StopDetails {...p} isStart={isStart} isEnd={isEnd} />}
      </div>
    </li>
  );
}

function StopDetails({
  stop,
  prev,
  next,
  isStart,
  isEnd,
  onEdit,
  onMove,
  onDelete,
}: Props & { isStart: boolean; isEnd: boolean }) {
  return (
    <div className="animate-in pr-3 pb-3 pl-[58px]">
      {(stop.arrival || stop.departure) && (
        <dl className="grid grid-cols-2 gap-2 text-sm">
          {stop.arrival && <TimeTile label="Arrive" value={stop.arrival} />}
          {stop.departure && <TimeTile label="Leave" value={stop.departure} />}
        </dl>
      )}
      {stop.notes && <p className="mt-2.5 text-sm whitespace-pre-line text-ink-2">{stop.notes}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <button className="btn-outline btn-sm bg-white" onClick={onEdit}>
          <Pencil className="size-3.5" /> Edit
        </button>
        <button
          className="btn-ghost btn-sm !px-2.5"
          disabled={isStart}
          onClick={() => onMove(-1)}
          aria-label={`Move ${stop.name} earlier`}
        >
          <ArrowUp className="size-4" />
        </button>
        <button
          className="btn-ghost btn-sm !px-2.5"
          disabled={isEnd}
          onClick={() => onMove(1)}
          aria-label={`Move ${stop.name} later`}
        >
          <ArrowDown className="size-4" />
        </button>
        <button
          className="btn-ghost ml-auto btn-sm !px-2.5 hover:!text-red-600"
          onClick={onDelete}
          aria-label={`Remove ${stop.name}`}
        >
          <Trash className="size-4" />
        </button>
      </div>
      <StopGuidePanel stop={stop} prev={prev} next={next} />
      <p className="mt-2 text-[11px] text-ink-3">
        Last edited by {stop.updatedBy}, {timeAgo(stop.updatedAt)}
      </p>
    </div>
  );
}

function TimeTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white px-3 py-2">
      <dt className="text-[11px] font-semibold text-ink-3">{label}</dt>
      <dd className="font-semibold">{formatDateTime(value)}</dd>
    </div>
  );
}
