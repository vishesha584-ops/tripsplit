"use client";
import { useState } from "react";
import { toast } from "sonner";
import { addGuestMember, todayISO } from "@/lib/db";
import { clampDate } from "@/lib/format";
import { useAuth } from "../auth";
import { useTrip } from "../trip-context";
import { Sheet, Spinner } from "../ui";

/** Add a friend who doesn't use the app; they can claim the seat later with the invite link. */
export function AddGuestSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <AddGuestForm open onClose={onClose} /> : null;
}

function AddGuestForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tripId, trip } = useTrip();
  const { actor } = useAuth();
  const [name, setName] = useState("");
  const [date, setDate] = useState(() => (trip ? clampDate(todayISO(), trip.startDate, trip.endDate) : todayISO()));
  const [busy, setBusy] = useState(false);
  if (!trip) return null;
  return (
    <Sheet open={open} onClose={onClose} title="Add a person">
      <form
        className="space-y-4 pb-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!actor || !name.trim()) return;
          setBusy(true);
          try {
            await addGuestMember(tripId, name.trim(), date, actor);
            toast.success(`${name.trim()} added`);
            onClose();
          } catch (err) {
            toast.error((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-ink-2">
          For friends who don’t use the app. They can claim this spot later through the invite link.
        </p>
        <div>
          <label className="label" htmlFor="g-name">
            Name
          </label>
          <input
            id="g-name"
            autoFocus
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
          />
        </div>
        <div>
          <label className="label" htmlFor="g-date">
            Charged from
          </label>
          <input id="g-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          <p className="mt-1 text-xs text-ink-3">Set a later day for someone joining mid-trip.</p>
        </div>
        <button className="btn-primary h-12 w-full" disabled={busy || !name.trim()}>
          {busy && <Spinner />} Add person
        </button>
      </form>
    </Sheet>
  );
}
