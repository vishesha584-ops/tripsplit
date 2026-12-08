"use client";
import clsx from "clsx";
import { useState } from "react";
import { toast } from "sonner";
import { removeMember, todayISO, updateMember } from "@/lib/db";
import { maxDate } from "@/lib/format";
import type { Member } from "@/lib/types";
import { useAuth } from "../auth";
import { useTrip } from "../trip-context";
import { Sheet, Spinner } from "../ui";

/** Edit a person: name and UPI for anyone editing themselves; dates and role for admins. */
export function MemberSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  return member ? <MemberForm key={member.id} member={member} onClose={onClose} /> : null;
}

function MemberForm({ member, onClose }: { member: Member; onClose: () => void }) {
  const { isAdmin, me, tripId, trip, members } = useTrip();
  const { actor, setName } = useAuth();
  const [f, setF] = useState({
    name: member.name,
    joinDate: member.joinDate,
    lastDate: member.lastDate ?? "",
    upiId: member.upiId ?? "",
    role: member.role,
  });
  const [busy, setBusy] = useState(false);
  if (!trip) return null;
  const self = member.id === me?.id;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    if (f.lastDate && f.lastDate < f.joinDate) return toast.error("The last day can't be before the join date");
    setBusy(true);
    try {
      const patch: Parameters<typeof updateMember>[2] = {};
      if (f.name.trim() && f.name.trim() !== member.name) patch.name = f.name.trim();
      if ((f.upiId.trim() || null) !== (member.upiId ?? null)) patch.upiId = f.upiId.trim() || null;
      if (isAdmin) {
        if (f.joinDate !== member.joinDate) patch.joinDate = f.joinDate;
        if ((f.lastDate || null) !== member.lastDate) patch.lastDate = f.lastDate || null;
        if (f.role !== member.role) patch.role = f.role;
      }
      if (Object.keys(patch).length) await updateMember(tripId, member, patch, actor);
      if (self && patch.name) await setName(patch.name);
      toast.success("Saved");
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!actor || !confirm(`Remove ${member.name} from the trip?`)) return;
    try {
      await removeMember(tripId, member, actor);
      toast.success(`${member.name} removed`);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <Sheet open onClose={onClose} title={self ? "Your details" : member.name}>
      <form onSubmit={save} className="space-y-4 pb-2">
        <div>
          <label className="label" htmlFor="m-name">
            Name
          </label>
          <input
            id="m-name"
            className="input"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
            maxLength={40}
          />
        </div>
        <div>
          <label className="label" htmlFor="m-upi">
            UPI ID
          </label>
          <input
            id="m-upi"
            className="input"
            value={f.upiId}
            onChange={(e) => setF({ ...f, upiId: e.target.value })}
            placeholder="name@okbank"
            maxLength={60}
          />
          <p className="mt-1 text-xs text-ink-3">Lets friends pay you straight from the settlement screen.</p>
        </div>
        {isAdmin && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="m-join">
                  Charged from
                </label>
                <input
                  id="m-join"
                  type="date"
                  className="input text-sm"
                  value={f.joinDate}
                  onChange={(e) => setF({ ...f, joinDate: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="m-last">
                  Last day on trip
                </label>
                <input
                  id="m-last"
                  type="date"
                  className="input text-sm"
                  value={f.lastDate}
                  min={f.joinDate}
                  onChange={(e) => setF({ ...f, lastDate: e.target.value })}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!f.lastDate ? (
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => setF({ ...f, lastDate: maxDate(todayISO(), f.joinDate) })}
                >
                  Mark as leaving today
                </button>
              ) : (
                <button type="button" className="btn-outline btn-sm" onClick={() => setF({ ...f, lastDate: "" })}>
                  Still on the trip
                </button>
              )}
            </div>
            <p className="text-xs text-ink-3">
              New expenses dated outside these days won’t include {self ? "you" : member.name} by default. Existing
              expenses keep their split.
            </p>
            <div>
              <span className="label" id="m-role">
                Role
              </span>
              <div className="flex gap-2" role="group" aria-labelledby="m-role">
                {(["member", "admin"] as const).map((r) => (
                  <button
                    type="button"
                    key={r}
                    disabled={!member.uid && r === "admin"}
                    onClick={() => setF({ ...f, role: r })}
                    aria-pressed={f.role === r}
                    className={clsx(
                      "btn btn-sm flex-1 border",
                      f.role === r ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line bg-white text-ink-2",
                    )}
                  >
                    {r === "admin" ? "Admin" : "Member"}
                  </button>
                ))}
              </div>
              {!member.uid && (
                <p className="mt-1 text-xs text-ink-3">Guests can become admin once they join with the invite link.</p>
              )}
            </div>
          </>
        )}
        <button className="btn-primary h-12 w-full" disabled={busy}>
          {busy && <Spinner />} Save
        </button>
        {isAdmin && !self && members.length > 1 && (
          <button type="button" className="btn-danger w-full" onClick={remove}>
            Remove from trip
          </button>
        )}
      </form>
    </Sheet>
  );
}
