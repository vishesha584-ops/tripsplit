"use client";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, MapPin, Pencil, Plus, Trash } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth";
import { ExplorePanel } from "@/components/explore-panel";
import { PLAN_NAV, SubNav } from "@/components/sub-nav";
import { StopGuidePanel } from "@/components/stop-guide-panel";
import { StopSheet, stayDuration, type StopSheetState } from "@/components/stop-sheet";
import { useTrip } from "@/components/trip-context";
import { EmptyState, MODE_META, Skeleton, dayNumber, formatDateTime, timeAgo } from "@/components/ui";
import { useLegs } from "@/components/use-legs";
import { currentStopIndex } from "@/components/route-overview";
import { formatDuration } from "@/lib/geo";
import { deleteStop, moveStop, todayISO, updateStop } from "@/lib/db";
import { TRAVEL_MODES, type Stop, type TravelMode } from "@/lib/types";

// Leaflet needs `window`: load the map only in the browser.
const RouteMap = dynamic(() => import("@/components/route-map").then((m) => m.RouteMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

export default function RoutePage() {
  const { stops, tripId } = useTrip();
  const { actor } = useAuth();
  const [sheet, setSheet] = useState<StopSheetState>({ kind: "closed" });
  // One stop open at a time keeps the journey readable.
  const [openId, setOpenId] = useState<string | null>(null);
  const now = currentStopIndex(stops, todayISO());
  // Local order while a move is in flight so the list never jumps back.
  const [optimistic, setOptimistic] = useState<Stop[] | null>(null);
  const list = optimistic ?? stops;
  useLegs(tripId, stops);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const move = async (from: number, to: number) => {
    if (!actor || from === to || to < 0 || to >= list.length) return;
    const next = arrayMove(list, from, to);
    const moved = next[to];
    setOptimistic(next);
    try {
      // Only the moved stop's order key changes: concurrent edits to other stops are untouched.
      await moveStop(tripId, moved, next[to - 1]?.order ?? null, next[to + 1]?.order ?? null, actor);
    } catch (e) {
      toast.error((e as { code?: string }).code === "not-found" ? "That stop was deleted by someone else." : (e as Error).message);
    } finally {
      setOptimistic(null);
    }
  };

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    move(
      list.findIndex((s) => s.id === e.active.id),
      list.findIndex((s) => s.id === e.over!.id),
    );
  };

  const setMode = async (stop: Stop, mode: TravelMode, prevName: string) => {
    if (!actor) return;
    try {
      await updateStop(tripId, stop.id, { modeFromPrev: mode }, actor, `set ${prevName} → ${stop.name} to ${MODE_META[mode].label.toLowerCase()}`);
    } catch {
      toast.error("Couldn't change the travel mode. The stop may have been deleted.");
    }
  };

  const remove = async (s: Stop) => {
    if (!actor) return;
    if (list.length <= 2) return toast.error("A route needs at least a start and an end.");
    if (!confirm(`Remove ${s.name} from the route?`)) return;
    try {
      await deleteStop(tripId, s, actor);
      toast.success(`${s.name} removed`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const legs = list.slice(1).map((s) => s.leg).filter(Boolean);
  const totalKm = legs.reduce((sum, l) => sum + (l?.km ?? 0), 0);
  const totalMin = legs.reduce((sum, l) => sum + (l?.minutes ?? 0), 0);
  const modeCounts = list.slice(1).reduce<Record<string, number>>((acc, s) => {
    if (s.modeFromPrev) acc[s.modeFromPrev] = (acc[s.modeFromPrev] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="mx-auto max-w-2xl">
      <SubNav items={PLAN_NAV} />
      <div className="mb-4">
        <h2 className="font-display text-2xl font-bold">
          {list.length > 1 ? `${list[0].name} to ${list[list.length - 1].name}` : "Your route"}
        </h2>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
          <span>{list.length} stops</span>
          {totalKm > 0 && (
            <span className="tnum">
              {totalKm.toLocaleString("en-IN")} km, {formatDuration(totalMin)} on the move
            </span>
          )}
          {Object.entries(modeCounts).map(([m, n]) => {
            const M = MODE_META[m as TravelMode];
            return (
              <span key={m} className="inline-flex items-center gap-1" title={`${n} by ${M.label}`}>
                <M.Icon className="size-3.5" style={{ color: M.color }} /> {n}
              </span>
            );
          })}
        </p>
      </div>

      {list.length > 0 && <RouteMap stops={list} className="mb-4 h-[240px] overflow-hidden rounded-2xl sm:h-[320px]" />}
      {list.length > 0 && <ExplorePanel stops={list} />}

      {list.length === 0 ? (
        <div className="card">
          <EmptyState icon={<MapPin className="size-8" />} title="No stops yet" body="Add where the trip starts." action={<button className="btn-primary" onClick={() => setSheet({ kind: "insert", prev: null, next: null })}>Add starting point</button>} />
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={list.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            {/* The journey: one line from start to destination */}
            <ol className="rounded-2xl bg-white py-2 ring-1 ring-line">
              {list.map((s, i) => (
                <StationRow
                  key={s.id}
                  stop={s}
                  index={i}
                  total={list.length}
                  prev={list[i - 1] ?? null}
                  next={list[i + 1] ?? null}
                  open={openId === s.id}
                  here={now?.idx === i ? now.label : null}
                  onToggle={() => setOpenId((id) => (id === s.id ? null : s.id))}
                  onEdit={() => setSheet({ kind: "edit", stop: s, isFirst: i === 0 })}
                  onInsertBefore={() => setSheet({ kind: "insert", prev: list[i - 1] ?? null, next: s })}
                  onDelete={() => remove(s)}
                  onMove={(dir) => move(i, i + dir)}
                  onMode={(m) => setMode(s, m, list[i - 1]?.name ?? "")}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}

      {list.length > 0 && (
        <button className="btn-outline mt-3 h-12 w-full border-dashed text-ink-2" onClick={() => setSheet({ kind: "insert", prev: list[list.length - 1], next: null })}>
          <Plus className="size-4" /> Add a stop at the end
        </button>
      )}
      <StopSheet state={sheet} onClose={() => setSheet({ kind: "closed" })} />
    </div>
  );
}

function StationRow({
  stop,
  index,
  total,
  prev,
  next,
  open,
  here,
  onToggle,
  onEdit,
  onInsertBefore,
  onDelete,
  onMove,
  onMode,
}: {
  stop: Stop;
  index: number;
  total: number;
  prev: Stop | null;
  next: Stop | null;
  open: boolean;
  here: string | null;
  onToggle: () => void;
  onEdit: () => void;
  onInsertBefore: () => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onMode: (m: TravelMode) => void;
}) {
  const { trip } = useTrip();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id });
  const [modeOpen, setModeOpen] = useState(false);
  const mode = stop.modeFromPrev ?? "car";
  const M = MODE_META[mode];
  const isEnd = index === total - 1;
  const isStart = index === 0;
  const dur = stayDuration(stop);
  // "Day 1-3, 2 nights" / "Day 3, 6h stop": how people think about a trip.
  const a = stop.arrival?.slice(0, 10);
  const d = stop.departure?.slice(0, 10);
  const dayA = a && trip ? dayNumber(trip.startDate, a) : null;
  const dayD = d && trip ? dayNumber(trip.startDate, d) : null;
  const nights = a && d ? Math.round((Date.parse(d) - Date.parse(a)) / 86_400_000) : null;
  const days = dayA && dayD && dayD !== dayA ? `Day ${dayA}–${dayD}` : dayA ? `Day ${dayA}` : dayD ? `Day ${dayD}` : null;
  const stay = nights && nights > 0 ? `${nights} ${nights === 1 ? "night" : "nights"}` : nights === 0 && dur ? dur.replace(" stay", " stop") : isStart && stop.departure ? `leave ${formatDateTime(stop.departure).split(", ")[1] ?? ""}` : stop.stayNote;
  const when = [days, stay].filter(Boolean).join(", ");

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={clsx("relative", isDragging && "z-20 rounded-2xl bg-white shadow-pop")}>
      {/* The leg arriving here: a coloured stretch of line with how you travel */}
      {!isStart && (
        <div className="relative flex items-center gap-2 py-1 pl-[60px] pr-3">
          <span className="absolute bottom-0 left-[33px] top-0 w-1" style={{ background: M.color }} aria-hidden />
          <button
            onClick={() => setModeOpen((o) => !o)}
            className="flex min-w-0 items-center gap-1.5 rounded-full py-1.5 pl-2 pr-2.5 text-[13px] font-semibold text-ink-2 transition hover:bg-surface"
            aria-expanded={modeOpen}
            aria-label={`Travel from ${prev?.name} by ${M.label}. Change`}
          >
            <M.Icon className="size-4 shrink-0" style={{ color: M.color }} />
            <span>{M.label.split(" /")[0]}</span>
            {stop.leg && (
              <span className="font-medium text-ink-3 tnum" title={stop.leg.source === "estimate" ? "Estimated from distance" : "Road route from OpenStreetMap"}>
                {stop.leg.source === "estimate" ? "about " : ""}
                {formatDuration(stop.leg.minutes)}, {stop.leg.km.toLocaleString("en-IN")} km
              </span>
            )}
            <ChevronDown className="size-3.5 shrink-0 text-ink-3" />
          </button>
          <button
            onClick={onInsertBefore}
            className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-full text-ink-3 ring-1 ring-line transition hover:bg-brand-50 hover:text-brand-700 hover:ring-brand-200"
            aria-label={`Add a stop between ${prev?.name} and ${stop.name}`}
            title="Add a stop here"
          >
            <Plus className="size-4" />
          </button>
          {modeOpen && (
            <div className="absolute left-12 top-11 z-30 grid w-[264px] grid-cols-3 gap-1 rounded-2xl bg-white p-1.5 shadow-pop ring-1 ring-line animate-in">
              {TRAVEL_MODES.map((m) => {
                const MM = MODE_META[m];
                return (
                  <button
                    key={m}
                    onClick={() => {
                      setModeOpen(false);
                      if (m !== mode) onMode(m);
                    }}
                    className={clsx("flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold", m === mode ? "bg-surface text-ink" : "text-ink-2 hover:bg-surface")}
                  >
                    <MM.Icon className="size-5" style={{ color: MM.color }} />
                    {MM.label.split(" /")[0]}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* The stop: one calm row; tap to open */}
      <div className={clsx("relative mx-2 rounded-xl transition", open ? "bg-surface" : here ? "bg-marigold-50" : "hover:bg-surface/70")}>
        {/* the line continues through the pin */}
        {!isStart && <span className="absolute left-[25px] top-0 h-[31px] w-1" style={{ background: M.color }} aria-hidden />}
        {!isEnd && <span className="absolute bottom-0 left-[25px] top-[31px] w-1" style={{ background: MODE_META[next?.modeFromPrev ?? "car"].color }} aria-hidden />}
        <div className="flex items-center">
          <button onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-2 pr-1 text-left">
            {/* Same numbered pin as the map */}
            <span
              className={clsx(
                "relative z-10 flex size-[38px] shrink-0 items-center justify-center rounded-full border-[3px] border-ink text-[13px] font-bold tnum",
                isStart || isEnd ? "bg-marigold-500 text-ink" : "bg-white text-ink",
              )}
              aria-hidden
            >
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="font-display truncate text-[19px] font-bold leading-tight">{stop.name}</span>
                {here && <span className="chip h-5 shrink-0 bg-marigold-500 px-2 text-[10px] text-ink">{here}</span>}
              </span>
              <span className="block truncate text-[13px] text-ink-2">
                {when || (isStart ? "Start" : isEnd ? "Destination" : "Add dates")}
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
          <button onClick={onToggle} className="flex size-9 shrink-0 items-center justify-center text-ink-3" aria-label={open ? `Close ${stop.name}` : `Open ${stop.name}`}>
            <ChevronDown className={clsx("size-5 transition", open && "rotate-180")} />
          </button>
        </div>

        {open && (
          <div className="pb-3 pl-[58px] pr-3 animate-in">
            {(stop.arrival || stop.departure) && (
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {stop.arrival && (
                  <div className="rounded-lg bg-white px-3 py-2">
                    <dt className="text-[11px] font-semibold text-ink-3">Arrive</dt>
                    <dd className="font-semibold">{formatDateTime(stop.arrival)}</dd>
                  </div>
                )}
                {stop.departure && (
                  <div className="rounded-lg bg-white px-3 py-2">
                    <dt className="text-[11px] font-semibold text-ink-3">Leave</dt>
                    <dd className="font-semibold">{formatDateTime(stop.departure)}</dd>
                  </div>
                )}
              </dl>
            )}
            {stop.notes && <p className="mt-2.5 whitespace-pre-line text-sm text-ink-2">{stop.notes}</p>}

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <button className="btn-outline btn-sm bg-white" onClick={onEdit}>
                <Pencil className="size-3.5" /> Edit
              </button>
              <button className="btn-ghost btn-sm !px-2.5" disabled={isStart} onClick={() => onMove(-1)} aria-label={`Move ${stop.name} earlier`}>
                <ArrowUp className="size-4" />
              </button>
              <button className="btn-ghost btn-sm !px-2.5" disabled={isEnd} onClick={() => onMove(1)} aria-label={`Move ${stop.name} later`}>
                <ArrowDown className="size-4" />
              </button>
              <button className="btn-ghost btn-sm ml-auto !px-2.5 hover:!text-red-600" onClick={onDelete} aria-label={`Remove ${stop.name}`}>
                <Trash className="size-4" />
              </button>
            </div>
            <StopGuidePanel stop={stop} prev={prev} next={next} />
            <p className="mt-2 text-[11px] text-ink-3">
              Last edited by {stop.updatedBy}, {timeAgo(stop.updatedAt)}
            </p>
          </div>
        )}
      </div>
    </li>
  );
}
