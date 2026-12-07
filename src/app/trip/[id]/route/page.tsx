"use client";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { ChevronDown, ChevronUp, Clock, GripVertical, MapPin, Pencil, Plus, Trash } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth";
import { ExplorePanel } from "@/components/explore-panel";
import { StopGuidePanel } from "@/components/stop-guide-panel";
import { StopSheet, stayDuration, type StopSheetState } from "@/components/stop-sheet";
import { useTrip } from "@/components/trip-context";
import { EmptyState, MODE_META, Skeleton, formatDateTime, timeAgo } from "@/components/ui";
import { useLegs } from "@/components/use-legs";
import { formatDuration } from "@/lib/geo";
import { deleteStop, moveStop, updateStop } from "@/lib/db";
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
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">Route</h2>
          <p className="text-sm text-ink-2">
            {list.length} stops, {Math.max(0, list.length - 1)} legs
            {totalKm > 0 && (
              <>
                , about <b className="text-ink">{totalKm.toLocaleString("en-IN")} km</b> and <b className="text-ink">{formatDuration(totalMin)}</b> of travel
              </>
            )}
            . Drag to reorder, tap a leg to change how you travel.
          </p>
        </div>
      </div>
      {Object.keys(modeCounts).length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {Object.entries(modeCounts).map(([m, n]) => {
            const M = MODE_META[m as TravelMode];
            return (
              <span key={m} className="chip bg-white text-ink-2 ring-1 ring-line">
                <M.Icon className="size-3.5" style={{ color: M.color }} /> {n} by {M.label.split(" /")[0].toLowerCase()}
              </span>
            );
          })}
        </div>
      )}

      {list.length > 0 && <RouteMap stops={list} className="mb-5 h-[260px] sm:h-[340px]" />}
      {list.length > 0 && <ExplorePanel stops={list} />}

      {list.length === 0 ? (
        <div className="card">
          <EmptyState icon={<MapPin className="size-8" />} title="No stops yet" body="Add where the trip starts." action={<button className="btn-primary" onClick={() => setSheet({ kind: "insert", prev: null, next: null })}>Add starting point</button>} />
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={list.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol className="relative">
              {list.map((s, i) => (
                <StationRow
                  key={s.id}
                  stop={s}
                  index={i}
                  total={list.length}
                  prev={list[i - 1] ?? null}
                  next={list[i + 1] ?? null}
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
        <button className="btn-outline mt-2 w-full border-dashed" onClick={() => setSheet({ kind: "insert", prev: list[list.length - 1], next: null })}>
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
  onEdit: () => void;
  onInsertBefore: () => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onMode: (m: TravelMode) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id });
  const [modeOpen, setModeOpen] = useState(false);
  const mode = stop.modeFromPrev ?? "car";
  const M = MODE_META[mode];
  const isEnd = index === total - 1;
  const isStart = index === 0;
  const dur = stayDuration(stop);

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={clsx("relative", isDragging && "z-20 opacity-90")}>
      {/* Leg from previous stop: a coloured track segment with the travel mode */}
      {!isStart && (
        <div className="relative flex min-h-[64px] items-center pl-[52px]">
          <span className="absolute bottom-0 left-[23px] top-0 w-[6px] rounded-full" style={{ background: M.color }} aria-hidden />
          <div className="relative flex flex-wrap items-center gap-2">
            <button
              onClick={() => setModeOpen((o) => !o)}
              className="chip h-8 bg-white pr-2 ring-1 ring-line transition hover:ring-brand-300"
              aria-expanded={modeOpen}
              aria-label={`Travel mode from ${prev?.name}: ${M.label}. Change`}
            >
              <M.Icon className="size-4" style={{ color: M.color }} />
              <span className="text-ink">{M.label}</span>
              <ChevronDown className="size-3.5 text-ink-3" />
            </button>
            {stop.leg && (
              <span className="text-[12px] font-semibold text-ink-2 tnum" title={stop.leg.source === "estimate" ? "Estimated from distance" : "Road route from OpenStreetMap"}>
                {stop.leg.source === "estimate" ? "≈ " : ""}
                {formatDuration(stop.leg.minutes)}, {stop.leg.km.toLocaleString("en-IN")} km
              </span>
            )}
            <button onClick={onInsertBefore} className="chip h-8 bg-transparent text-ink-3 hover:bg-white hover:text-brand-700" aria-label={`Add a stop between ${prev?.name} and ${stop.name}`}>
              <Plus className="size-3.5" /> Stop here
            </button>
            {modeOpen && (
              <div className="absolute left-0 top-10 z-30 grid w-[280px] grid-cols-3 gap-1 rounded-2xl border border-line bg-white p-1.5 shadow-pop animate-in">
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
        </div>
      )}

      {/* Station */}
      <div className="relative flex items-start gap-3">
        <div className="relative z-10 flex w-[52px] shrink-0 justify-center pt-3">
          <span
            className={clsx(
              "flex items-center justify-center rounded-full border-[5px] bg-white",
              isStart || isEnd ? "size-[34px] border-ink" : "size-[26px] border-ink/80",
            )}
            aria-hidden
          >
            {(isStart || isEnd) && <span className="size-2 rounded-full bg-marigold-500" />}
          </span>
        </div>
        <div className={clsx("min-w-0 flex-1 rounded-2xl border bg-white p-3.5 transition", isDragging ? "border-brand-300 shadow-pop" : "border-line")}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-ink-3">{isStart ? "Start" : isEnd ? "Destination" : `Stop ${index}`}</p>
              <h3 className="font-display truncate text-lg font-bold leading-tight">{stop.name}</h3>
            </div>
            <div className="flex shrink-0 items-center">
              <div className="flex flex-col md:hidden">
                <button className="p-0.5 text-ink-3 disabled:opacity-30" disabled={isStart} onClick={() => onMove(-1)} aria-label="Move up">
                  <ChevronUp className="size-4" />
                </button>
                <button className="p-0.5 text-ink-3 disabled:opacity-30" disabled={isEnd} onClick={() => onMove(1)} aria-label="Move down">
                  <ChevronDown className="size-4" />
                </button>
              </div>
              <button className="btn-ghost btn-sm !px-2" onClick={onEdit} aria-label={`Edit ${stop.name}`}>
                <Pencil className="size-4" />
              </button>
              <button className="btn-ghost btn-sm !px-2 hover:!text-red-600" onClick={onDelete} aria-label={`Remove ${stop.name}`}>
                <Trash className="size-4" />
              </button>
              <button className="btn-ghost btn-sm cursor-grab touch-none !px-1.5 active:cursor-grabbing" {...attributes} {...listeners} aria-label={`Drag ${stop.name}`}>
                <GripVertical className="size-4" />
              </button>
            </div>
          </div>
          {(stop.arrival || stop.departure || dur) && (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
              <Clock className="size-3.5 text-ink-3" />
              {stop.arrival && <span>Arrive {formatDateTime(stop.arrival)}</span>}
              {stop.departure && <span>Leave {formatDateTime(stop.departure)}</span>}
              {dur && <span className="chip h-6 bg-marigold-50 text-marigold-700">{dur}</span>}
            </p>
          )}
          {stop.notes && <p className="mt-2 whitespace-pre-line text-sm text-ink-2">{stop.notes}</p>}
          <p className="mt-2 text-[11px] text-ink-3">
            Edited by {stop.updatedBy}, {timeAgo(stop.updatedAt)}
          </p>
          <StopGuidePanel stop={stop} prev={prev} next={next} />
        </div>
      </div>
    </li>
  );
}
