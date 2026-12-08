"use client";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { MapPin, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth";
import { ExplorePanel } from "@/components/explore-panel";
import { PLAN_NAV, SubNav } from "@/components/sub-nav";
import { StationRow } from "@/components/route/station-row";
import { StopSheet, type StopSheetState } from "@/components/stop-sheet";
import { useTrip } from "@/components/trip-context";
import { EmptyState, MODE_META, Skeleton } from "@/components/ui";
import { useLegs } from "@/components/use-legs";
import { formatDuration } from "@/lib/geo";
import { deleteStop, moveStop, todayISO, updateStop } from "@/lib/db";
import { currentStopIndex } from "@/lib/itinerary";
import { routeSummary } from "@/lib/route";
import type { Stop, TravelMode } from "@/lib/types";

// Plan → Route: the journey as one line from start to destination, with the map and AI ideas.

/** Drag starts after a small move (mouse) or a short press (touch), so taps and scrolling still work. */
const DRAG_DISTANCE_PX = 6;
const TOUCH_HOLD_MS = 180;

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
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_DISTANCE_PX } }),
    useSensor(TouchSensor, { activationConstraint: { delay: TOUCH_HOLD_MS, tolerance: DRAG_DISTANCE_PX } }),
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
      toast.error(
        (e as { code?: string }).code === "not-found" ? "That stop was deleted by someone else." : (e as Error).message,
      );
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
      await updateStop(
        tripId,
        stop.id,
        { modeFromPrev: mode },
        actor,
        `set ${prevName} → ${stop.name} to ${MODE_META[mode].label.toLowerCase()}`,
      );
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

  return (
    <div className="mx-auto max-w-2xl">
      <SubNav items={PLAN_NAV} />
      <RouteHeader stops={list} />

      {list.length > 0 && <RouteMap stops={list} className="mb-4 h-[240px] overflow-hidden rounded-2xl sm:h-[320px]" />}
      {list.length > 0 && <ExplorePanel stops={list} />}

      {list.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<MapPin className="size-8" />}
            title="No stops yet"
            body="Add where the trip starts."
            action={
              <button className="btn-primary" onClick={() => setSheet({ kind: "insert", prev: null, next: null })}>
                Add starting point
              </button>
            }
          />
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
        <button
          className="btn-outline mt-3 h-12 w-full border-dashed text-ink-2"
          onClick={() => setSheet({ kind: "insert", prev: list[list.length - 1], next: null })}
        >
          <Plus className="size-4" /> Add a stop at the end
        </button>
      )}
      <StopSheet state={sheet} onClose={() => setSheet({ kind: "closed" })} />
    </div>
  );
}

/** "Delhi to Udaipur" with distance, time on the move and how many legs use each mode. */
function RouteHeader({ stops }: { stops: Stop[] }) {
  const { km, minutes, modes } = routeSummary(stops);
  return (
    <div className="mb-4">
      <h2 className="font-display text-2xl font-bold">
        {stops.length > 1 ? `${stops[0].name} to ${stops[stops.length - 1].name}` : "Your route"}
      </h2>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
        <span>{stops.length} stops</span>
        {km > 0 && (
          <span className="tnum">
            {km.toLocaleString("en-IN")} km, {formatDuration(minutes)} on the move
          </span>
        )}
        {(Object.entries(modes) as [TravelMode, number][]).map(([mode, n]) => {
          const M = MODE_META[mode];
          return (
            <span key={mode} className="inline-flex items-center gap-1" title={`${n} by ${M.label}`}>
              <M.Icon className="size-3.5" style={{ color: M.color }} aria-hidden /> {n}
              <span className="sr-only">by {M.label}</span>
            </span>
          );
        })}
      </p>
    </div>
  );
}
