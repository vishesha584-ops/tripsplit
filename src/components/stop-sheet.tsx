"use client";
import clsx from "clsx";
import { useState } from "react";
import { toast } from "sonner";
import { addStop, updateStop } from "@/lib/db";
import { TRAVEL_MODES, type Stop, type TravelMode } from "@/lib/types";
import { useAuth } from "./auth";
import { useTrip } from "./trip-context";
import { MODE_META, Sheet, Spinner } from "./ui";

export type StopSheetState =
  | { kind: "closed" }
  | { kind: "edit"; stop: Stop; isFirst: boolean }
  | { kind: "insert"; prev: Stop | null; next: Stop | null };

export function StopSheet({ state, onClose }: { state: StopSheetState; onClose: () => void }) {
  if (state.kind === "closed") return null;
  const key = state.kind === "edit" ? `e-${state.stop.id}` : `i-${state.prev?.id}-${state.next?.id}`;
  return <StopForm key={key} state={state} onClose={onClose} />;
}

function StopForm({ state, onClose }: { state: Exclude<StopSheetState, { kind: "closed" }>; onClose: () => void }) {
  const { tripId } = useTrip();
  const { actor } = useAuth();
  const [f, setF] = useState(() => {
    if (state.kind === "edit") {
      const s = state.stop;
      return { name: s.name, mode: (s.modeFromPrev ?? "car") as TravelMode, arrival: s.arrival ?? "", departure: s.departure ?? "", stayNote: s.stayNote ?? "", notes: s.notes ?? "" };
    }
    return { name: "", mode: (state.next?.modeFromPrev ?? "car") as TravelMode, arrival: "", departure: "", stayNote: "", notes: "" };
  });
  const [busy, setBusy] = useState(false);

  const showMode = state.kind === "edit" ? !state.isFirst : state.prev !== null;
  const title =
    state.kind === "edit"
      ? `Edit ${state.stop.name}`
      : state.prev && state.next
        ? `Add a stop between ${state.prev.name} and ${state.next.name}`
        : state.prev
          ? `Add a stop after ${state.prev.name}`
          : "Add a starting point";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !f.name.trim()) return;
    if (f.arrival && f.departure && f.departure < f.arrival) return toast.error("Departure must be after arrival");
    setBusy(true);
    const data = {
      name: f.name.trim(),
      modeFromPrev: showMode ? f.mode : null,
      arrival: f.arrival || null,
      departure: f.departure || null,
      stayNote: f.stayNote.trim() || null,
      notes: f.notes.trim(),
    };
    try {
      if (state.kind === "edit") await updateStop(tripId, state.stop.id, data, actor, `updated stop ${data.name}`);
      else await addStop(tripId, state.prev?.order ?? null, state.next?.order ?? null, data, actor);
      toast.success(state.kind === "edit" ? "Stop updated" : `${data.name} added to the route`);
      onClose();
    } catch (err) {
      const code = (err as { code?: string }).code;
      toast.error(code === "not-found" ? "Someone deleted this stop meanwhile." : (err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Sheet open onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-4 pb-2">
        <div>
          <label className="label" htmlFor="st-name">Place</label>
          <input id="st-name" autoFocus className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Ajmer" maxLength={60} />
        </div>
        {showMode && (
          <div>
            <span className="label">How do you get here?</span>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {TRAVEL_MODES.map((m) => {
                const M = MODE_META[m];
                const on = f.mode === m;
                return (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setF({ ...f, mode: m })}
                    aria-pressed={on}
                    className={clsx("flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-semibold transition", on ? "border-transparent text-white" : "border-line text-ink-2 hover:bg-surface")}
                    style={on ? { background: M.color } : undefined}
                  >
                    <M.Icon className="size-5" />
                    {M.label.split(" /")[0]}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="st-arr">Arrive</label>
            <input id="st-arr" type="datetime-local" className="input text-sm" value={f.arrival} onChange={(e) => setF({ ...f, arrival: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="st-dep">Leave</label>
            <input id="st-dep" type="datetime-local" className="input text-sm" value={f.departure} onChange={(e) => setF({ ...f, departure: e.target.value })} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="st-stay">Length of stay</label>
          <input id="st-stay" className="input" value={f.stayNote} onChange={(e) => setF({ ...f, stayNote: e.target.value })} placeholder="Worked out from the times, or type it, e.g. 2 nights" maxLength={40} />
        </div>
        <div>
          <label className="label" htmlFor="st-notes">Notes</label>
          <textarea id="st-notes" className="input h-auto min-h-[80px] py-2.5" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Hotel address, things to see, meeting point…" maxLength={500} />
        </div>
        <button className="btn-primary h-12 w-full" disabled={busy || !f.name.trim()}>
          {busy && <Spinner />} {state.kind === "edit" ? "Save stop" : "Add stop"}
        </button>
      </form>
    </Sheet>
  );
}

export function stayDuration(s: Pick<Stop, "arrival" | "departure" | "stayNote">) {
  if (s.arrival && s.departure) {
    const ms = new Date(s.departure).getTime() - new Date(s.arrival).getTime();
    if (ms > 0) {
      const h = Math.round(ms / 3600000);
      const d = Math.floor(h / 24);
      const rh = h % 24;
      if (d === 0) return `${h}h stay`;
      return `${d}d${rh ? ` ${rh}h` : ""} stay`;
    }
  }
  return s.stayNote || "";
}
