"use client";
// One poll with live results: tap an option to vote, tap it again to take the vote back.
import clsx from "clsx";
import { Check, Lock, Trash } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { deletePoll, setPollClosed, votePoll } from "@/lib/db";
import { tally } from "@/lib/polls";
import type { Member, Poll } from "@/lib/types";
import { useAuth } from "../auth";
import { useTrip } from "../trip-context";
import { Avatar, Spinner, timeAgo } from "../ui";

export function PollCard({ poll, compact }: { poll: Poll; compact?: boolean }) {
  const { members, tripId, isAdmin } = useTrip();
  const { actor } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const { counts, total, leaders } = tally(poll);
  const mine = actor ? poll.votes[actor.uid] : undefined;
  const voters = members.filter((m) => m.uid);
  const byUid = Object.fromEntries(voters.map((m) => [m.uid!, m])) as Record<string, Member>;
  const canManage = !!actor && (poll.createdByUid === actor.uid || isAdmin);
  const decided = poll.closed && leaders.length === 1 ? leaders[0] : null;

  const vote = async (optionId: string) => {
    if (!actor || poll.closed) return;
    setBusy(optionId);
    try {
      await votePoll(tripId, poll.id, mine === optionId ? null : optionId, actor);
    } catch {
      toast.error("Couldn't save your vote. The poll may have closed.");
    } finally {
      setBusy(null);
    }
  };

  const toggleClosed = async () => {
    if (!actor) return;
    try {
      await setPollClosed(
        tripId,
        poll,
        !poll.closed,
        actor,
        !poll.closed && leaders.length === 1 ? leaders[0].text : undefined,
      );
    } catch {
      toast.error("Only the person who asked, or an admin, can close this poll.");
    }
  };

  const remove = async () => {
    if (!confirm(`Delete the poll “${poll.question}”?`)) return;
    await deletePoll(tripId, poll.id).catch(() => toast.error("Couldn't delete the poll."));
  };

  return (
    <article
      className={clsx(
        "rounded-2xl bg-white ring-1",
        poll.closed ? "ring-line" : "ring-brand-200",
        compact ? "p-3.5" : "p-4",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="leading-snug font-bold">{poll.question}</h3>
          <p className="mt-0.5 text-xs text-ink-3">
            {poll.createdBy}, {timeAgo(poll.createdAt)}. {total} of {voters.length} voted
            {poll.closed ? ", closed" : ""}
          </p>
        </div>
        {decided && <span className="chip h-6 shrink-0 bg-marigold-100 text-marigold-700">Decided</span>}
      </div>

      <ul className="mt-3 space-y-1.5">
        {poll.options.map((o) => {
          const n = counts[o.id];
          const pct = total ? Math.round((n / total) * 100) : 0;
          const chosen = mine === o.id;
          const win = poll.closed && leaders.some((l) => l.id === o.id);
          const who = Object.entries(poll.votes)
            .filter(([, v]) => v === o.id)
            .map(([uid]) => byUid[uid])
            .filter(Boolean);
          return (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => vote(o.id)}
                disabled={poll.closed || !actor || busy !== null}
                aria-pressed={chosen}
                className={clsx(
                  "relative flex w-full items-center gap-2 overflow-hidden rounded-xl px-3 py-2.5 text-left text-sm transition",
                  chosen ? "ring-2 ring-ink" : "ring-1 ring-line",
                  !poll.closed && "hover:ring-ink/40",
                )}
              >
                {/* result bar */}
                <span
                  className={clsx(
                    "absolute inset-y-0 left-0 transition-[width] duration-500",
                    win ? "bg-marigold-100" : chosen ? "bg-brand-50" : "bg-surface",
                  )}
                  style={{ width: `${total ? pct : 0}%` }}
                  aria-hidden
                />
                <span className="relative flex size-5 shrink-0 items-center justify-center">
                  {busy === o.id ? (
                    <Spinner className="size-4" />
                  ) : chosen ? (
                    <Check className="size-4" strokeWidth={3} />
                  ) : (
                    <span className="size-4 rounded-full border-2 border-line" />
                  )}
                </span>
                <span className="relative min-w-0 flex-1 font-semibold">{o.text}</span>
                <span className="relative flex -space-x-1.5">
                  {who.slice(0, 4).map((m) => (
                    <Avatar key={m.id} member={m} size={20} ring />
                  ))}
                </span>
                <span className="relative w-9 text-right text-xs font-bold text-ink-2 tnum">
                  {total ? `${pct}%` : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {!compact && (canManage || (!poll.closed && mine)) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          {!poll.closed && mine && <span className="text-ink-3">Tap your choice again to take back your vote.</span>}
          {canManage && (
            <span className="ml-auto flex gap-1">
              <button className="btn-ghost btn-sm !h-8" onClick={toggleClosed}>
                <Lock className="size-3.5" /> {poll.closed ? "Reopen" : "Close poll"}
              </button>
              <button className="btn-ghost btn-sm !h-8 !px-2" onClick={remove} aria-label="Delete poll">
                <Trash className="size-3.5" />
              </button>
            </span>
          )}
        </div>
      )}
    </article>
  );
}
