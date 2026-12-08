"use client";
// Group: who's going (with their trip dates), polls, admin settings and the activity feed.
import clsx from "clsx";
import { Crown, Lock, LockOpen, Pencil, Settings, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth";
import { useTrip } from "@/components/trip-context";
import { useTripUI } from "@/components/trip-ui";
import { ActivityFeed } from "@/components/activity-feed";
import { AddGuestSheet } from "@/components/people/add-guest-sheet";
import { MemberSheet } from "@/components/people/member-sheet";
import { TripSettingsSheet } from "@/components/people/trip-settings-sheet";
import { PollsSection } from "@/components/polls";
import { Avatar, Spinner } from "@/components/ui";
import { setTripStatus } from "@/lib/db";
import { formatDay, formatTimestamp } from "@/lib/format";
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
    if (
      closing &&
      !confirm("Close the trip? Expenses get locked and the final settlement is generated. You can reopen it later.")
    )
      return;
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
            <button className="btn-primary btn-sm" onClick={openShare}>
              Invite
            </button>
          </div>
        </div>
        <ul className="overflow-hidden rounded-2xl border border-line bg-white">
          {members.map((m, i) => (
            <MemberRow
              key={m.id}
              member={m}
              first={i === 0}
              isMe={m.id === me?.id}
              lateJoiner={m.joinDate > trip!.startDate}
              expenseCount={expenses.filter((e) => e.participants.includes(m.id)).length}
              onEdit={isAdmin || m.id === me?.id ? () => setEdit(m) : null}
            />
          ))}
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
            <button className="btn-outline" onClick={() => setSettings(true)}>
              Edit trip details
            </button>
            <button
              className={trip!.status === "open" ? "btn-primary" : "btn-outline"}
              onClick={toggleClosed}
              disabled={closing}
            >
              {closing ? (
                <Spinner />
              ) : trip!.status === "open" ? (
                <Lock className="size-4" />
              ) : (
                <LockOpen className="size-4" />
              )}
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

interface MemberRowProps {
  member: Member;
  first: boolean;
  isMe: boolean;
  lateJoiner: boolean;
  expenseCount: number;
  /** Null when the viewer can't edit this person. */
  onEdit: (() => void) | null;
}

function MemberRow({ member: m, first, isMe, lateJoiner, expenseCount, onEdit }: MemberRowProps) {
  return (
    <li className={clsx("flex items-center gap-3 p-3.5", !first && "border-t border-line")}>
      <Avatar member={m} size={42} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5 font-semibold">
          {m.name}
          {isMe && <span className="text-sm font-medium text-ink-3">(you)</span>}
          {m.role === "admin" && (
            <span className="chip h-5 bg-marigold-50 px-1.5 text-[10px] text-marigold-700">
              <Crown className="size-3" aria-hidden /> Admin
            </span>
          )}
          {!m.uid && <span className="chip h-5 bg-surface px-1.5 text-[10px] text-ink-2">Not joined yet</span>}
          {m.lastDate && <span className="chip h-5 bg-red-50 px-1.5 text-[10px] text-red-700">Left</span>}
        </p>
        <p className="mt-0.5 text-xs text-ink-2">
          {lateJoiner
            ? `Joined late, charged from ${formatDay(m.joinDate)}`
            : `On the trip from ${formatDay(m.joinDate)}`}
          {m.lastDate ? `, until ${formatDay(m.lastDate)}` : ""}
        </p>
        <p className="text-[11px] text-ink-3">
          In {expenseCount} {expenseCount === 1 ? "expense" : "expenses"}
          {m.uid ? `, joined ${formatTimestamp(m.joinedAt)}` : ""}
          {m.upiId ? `, UPI ${m.upiId}` : ""}
        </p>
      </div>
      {onEdit && (
        <button className="btn-ghost btn-sm !px-2" onClick={onEdit} aria-label={`Edit ${m.name}`}>
          <Pencil className="size-4" />
        </button>
      )}
    </li>
  );
}
