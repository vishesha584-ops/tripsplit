"use client";
import { useState } from "react";
import { toast } from "sonner";
import { updateTrip } from "@/lib/db";
import { CURRENCIES } from "@/lib/money";
import { useAuth } from "../auth";
import { useTrip } from "../trip-context";
import { Sheet, Spinner } from "../ui";

/** Admin-only: rename the trip, change its dates, or (before any expense) its currency. */
export function TripSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <TripSettingsForm open onClose={onClose} /> : null;
}

function TripSettingsForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { trip, tripId, expenses } = useTrip();
  const { actor } = useAuth();
  const [f, setF] = useState(() => ({
    name: trip?.name ?? "",
    startDate: trip?.startDate ?? "",
    endDate: trip?.endDate ?? "",
    currency: trip?.currency ?? "INR",
  }));
  const [busy, setBusy] = useState(false);
  if (!trip) return null;
  return (
    <Sheet open={open} onClose={onClose} title="Trip details">
      <form
        className="space-y-4 pb-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!actor) return;
          if (f.endDate < f.startDate) return toast.error("End date must be after the start date");
          setBusy(true);
          try {
            await updateTrip(
              tripId,
              { name: f.name.trim() || trip.name, startDate: f.startDate, endDate: f.endDate, currency: f.currency },
              actor,
            );
            toast.success("Trip updated");
            onClose();
          } catch (err) {
            toast.error((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <div>
          <label className="label" htmlFor="t-name">
            Trip name
          </label>
          <input
            id="t-name"
            className="input"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
            maxLength={60}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="t-s">
              Start
            </label>
            <input
              id="t-s"
              type="date"
              className="input text-sm"
              value={f.startDate}
              onChange={(e) => setF({ ...f, startDate: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="t-e">
              End
            </label>
            <input
              id="t-e"
              type="date"
              className="input text-sm"
              value={f.endDate}
              onChange={(e) => setF({ ...f, endDate: e.target.value })}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="t-c">
            Base currency
          </label>
          <select
            id="t-c"
            className="input"
            value={f.currency}
            onChange={(e) => setF({ ...f, currency: e.target.value })}
            disabled={expenses.length > 0}
          >
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {expenses.length > 0 && <p className="mt-1 text-xs text-ink-3">The currency is fixed once expenses exist.</p>}
        </div>
        <button className="btn-primary h-12 w-full" disabled={busy}>
          {busy && <Spinner />} Save
        </button>
      </form>
    </Sheet>
  );
}
