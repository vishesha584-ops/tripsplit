"use client";
import clsx from "clsx";
import { Crown, Lock, LockOpen, Pencil, Settings, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth";
import { useTrip } from "@/components/trip-context";
import { useTripUI } from "@/components/trip-ui";
import { PollsSection } from "@/components/polls";
import { ActivityFeed } from "@/components/activity-feed";
import { Avatar, Sheet, Spinner, formatDay } from "@/components/ui";
import { addGuestMember, removeMember, setTripStatus, todayISO, updateMember, updateTrip } from "@/lib/db";
import { CURRENCIES } from "@/lib/money";
import type { Member } from "@/lib/types";

export default function PeoplePage() {
  const { members, trip, isAdmin, me, tripId, expenses } = useTrip();
  const { openShare } = useTripUI();
  const { actor } = useAuth();
  const router = useRouter();
  const [edit, setEdit] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [closing, setClosing] = useState(false);

  const toggleClosed = async () => {
    if (!actor || !trip) return;
    const closing = trip.status === "open";
    if (closing && !confirm("Close the trip? Expenses get locked and the final settlement is generated. You can reopen it later.")) return;
    setClosing(true);
    try {
      await setTripStatus(tripId, closing ? "closed" : "open", actor);
      toast.success(closing ? "Trip closed. Here’s your settlement." : "Trip reopened");
      if (closing) router.push(`/trip/${tripId}/balances`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setClosing(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section>
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold">Who&apos;s going</h2>
            <p className="text-sm text-ink-2">Everyone pays only for days they&apos;re on the trip.</p>
          </div>
          <div className="flex shrink-0 gap-2">
            {isAdmin && (
              <button className="btn-outline btn-sm" onClick={() => setAdding(true)}>
                <UserPlus className="size-4" /> Add
              </button>
            )}
            <button className="btn-primary btn-sm" onClick={openShare}>Invite</button>
          </div>
        </div>
        <ul className="overflow-hidden rounded-2xl border border-line bg-white">
          {members.map((m, i) => {
            const count = expenses.filter((e) => e.participants.includes(m.id)).length;
            const lateJoiner = m.joinDate > trip!.startDate;
            return (
              <li key={m.id} className={clsx("flex items-center gap-3 p-3.5", i > 0 && "border-t border-line")}>
                <Avatar member={m} size={42} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                    {m.name}
                    {m.id === me?.id && <span className="text-sm font-medium text-ink-3">(you)</span>}
                    {m.role === "admin" && (
                      <span className="chip h-5 bg-marigold-50 px-1.5 text-[10px] text-marigold-700">
                        <Crown className="size-3" /> Admin
                      </span>
                    )}
                    {!m.uid && <span className="chip h-5 bg-surface px-1.5 text-[10px] text-ink-2">Not joined yet</span>}
                    {m.lastDate && <span className="chip h-5 bg-red-50 px-1.5 text-[10px] text-red-700">Left</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-2">
                    {lateJoiner ? `Joined late, charged from ${formatDay(m.joinDate)}` : `On the trip from ${formatDay(m.joinDate)}`}
                    {m.lastDate ? `, until ${formatDay(m.lastDate)}` : ""}
                  </p>
                  <p className="text-[11px] text-ink-3">
                    In {count} {count === 1 ? "expense" : "expenses"}
                    {m.uid ? `, joined ${new Date(m.joinedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}
                    {m.upiId ? `, UPI ${m.upiId}` : ""}
                  </p>
                </div>
                {(isAdmin || m.id === me?.id) && (
                  <button className="btn-ghost btn-sm !px-2" onClick={() => setEdit(m)} aria-label={`Edit ${m.name}`}>
                    <Pencil className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <PollsSection />

      {isAdmin && (
        <section className="rounded-2xl border border-line bg-white p-4">
          <h3 className="flex items-center gap-2 font-bold">
            <Settings className="size-4 text-ink-2" /> Trip settings
          </h3>
          <p className="mt-1 text-sm text-ink-2">Only admins see this.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-outline" onClick={() => setSettings(true)}>Edit trip details</button>
            <button className={trip!.status === "open" ? "btn-primary" : "btn-outline"} onClick={toggleClosed} disabled={closing}>
              {closing ? <Spinner /> : trip!.status === "open" ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
              {trip!.status === "open" ? "Close trip and settle up" : "Reopen trip"}
            </button>
          </div>
        </section>
      )}

      <ActivityFeed />

      <MemberSheet member={edit} onClose={() => setEdit(null)} />
      <AddGuestSheet open={adding} onClose={() => setAdding(false)} />
      <TripSettingsSheet open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}

function MemberSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  return member ? <MemberForm key={member.id} member={member} onClose={onClose} /> : null;
}

function MemberForm({ member, onClose }: { member: Member; onClose: () => void }) {
  const { isAdmin, me, tripId, trip, members } = useTrip();
  const { actor, setName } = useAuth();
  const [f, setF] = useState({ name: member.name, joinDate: member.joinDate, lastDate: member.lastDate ?? "", upiId: member.upiId ?? "", role: member.role });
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
          <label className="label" htmlFor="m-name">Name</label>
          <input id="m-name" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={40} />
        </div>
        <div>
          <label className="label" htmlFor="m-upi">UPI ID</label>
          <input id="m-upi" className="input" value={f.upiId} onChange={(e) => setF({ ...f, upiId: e.target.value })} placeholder="name@okbank" maxLength={60} />
          <p className="mt-1 text-xs text-ink-3">Lets friends pay you straight from the settlement screen.</p>
        </div>
        {isAdmin && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="m-join">Charged from</label>
                <input id="m-join" type="date" className="input text-sm" value={f.joinDate} onChange={(e) => setF({ ...f, joinDate: e.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="m-last">Last day on trip</label>
                <input id="m-last" type="date" className="input text-sm" value={f.lastDate} min={f.joinDate} onChange={(e) => setF({ ...f, lastDate: e.target.value })} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!f.lastDate ? (
                <button type="button" className="btn-outline btn-sm" onClick={() => setF({ ...f, lastDate: todayISO() < f.joinDate ? f.joinDate : todayISO() })}>
                  Mark as leaving today
                </button>
              ) : (
                <button type="button" className="btn-outline btn-sm" onClick={() => setF({ ...f, lastDate: "" })}>
                  Still on the trip
                </button>
              )}
            </div>
            <p className="text-xs text-ink-3">
              New expenses dated outside these days won’t include {self ? "you" : member.name} by default. Existing expenses keep their split.
            </p>
            <div>
              <span className="label">Role</span>
              <div className="flex gap-2">
                {(["member", "admin"] as const).map((r) => (
                  <button
                    type="button"
                    key={r}
                    disabled={!member.uid && r === "admin"}
                    onClick={() => setF({ ...f, role: r })}
                    className={clsx("btn-sm btn flex-1 border", f.role === r ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line bg-white text-ink-2")}
                  >
                    {r === "admin" ? "Admin" : "Member"}
                  </button>
                ))}
              </div>
              {!member.uid && <p className="mt-1 text-xs text-ink-3">Guests can become admin once they join with the invite link.</p>}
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

function AddGuestSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <AddGuestForm open onClose={onClose} /> : null;
}

function AddGuestForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tripId, trip } = useTrip();
  const { actor } = useAuth();
  const [name, setName] = useState("");
  const [date, setDate] = useState(() => {
    const t = todayISO();
    return !trip || t < trip.startDate || t > trip.endDate ? trip?.startDate ?? t : t;
  });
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
        <p className="text-sm text-ink-2">For friends who don’t use the app. They can claim this spot later through the invite link.</p>
        <div>
          <label className="label" htmlFor="g-name">Name</label>
          <input id="g-name" autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </div>
        <div>
          <label className="label" htmlFor="g-date">Charged from</label>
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

function TripSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <TripSettingsForm open onClose={onClose} /> : null;
}

function TripSettingsForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { trip, tripId, expenses } = useTrip();
  const { actor } = useAuth();
  const [f, setF] = useState(() => ({ name: trip?.name ?? "", startDate: trip?.startDate ?? "", endDate: trip?.endDate ?? "", currency: trip?.currency ?? "INR" }));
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
            await updateTrip(tripId, { name: f.name.trim() || trip.name, startDate: f.startDate, endDate: f.endDate, currency: f.currency }, actor);
            toast.success("Trip updated");
            onClose();
          } catch (err) {
            toast.error((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <div>
          <label className="label" htmlFor="t-name">Trip name</label>
          <input id="t-name" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="t-s">Start</label>
            <input id="t-s" type="date" className="input text-sm" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="t-e">End</label>
            <input id="t-e" type="date" className="input text-sm" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="t-c">Base currency</label>
          <select id="t-c" className="input" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} disabled={expenses.length > 0}>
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
