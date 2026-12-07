"use client";
// Polls: quick group decisions ("Sambhar Lake or sleep in?"). Live for everyone; each person's vote
// is its own field (votes.<uid>), so simultaneous votes never overwrite each other.
import clsx from "clsx";
import { Check, Lock, Plus, Trash, Vote, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { createPoll, deletePoll, setPollClosed, votePoll } from "@/lib/db";
import type { Member, Poll } from "@/lib/types";
import { useAuth } from "./auth";
import { useTrip } from "./trip-context";
import { Avatar, EmptyState, Sheet, Spinner, timeAgo } from "./ui";

export function tally(poll: Poll) {
  const counts: Record<string, number> = Object.fromEntries(poll.options.map((o) => [o.id, 0]));
  for (const opt of Object.values(poll.votes)) if (opt in counts) counts[opt]++;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const top = Math.max(0, ...Object.values(counts));
  const leaders = top > 0 ? poll.options.filter((o) => counts[o.id] === top) : [];
  return { counts, total, leaders };
}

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
      await setPollClosed(tripId, poll, !poll.closed, actor, !poll.closed && leaders.length === 1 ? leaders[0].text : undefined);
    } catch {
      toast.error("Only the person who asked, or an admin, can close this poll.");
    }
  };

  const remove = async () => {
    if (!confirm(`Delete the poll “${poll.question}”?`)) return;
    await deletePoll(tripId, poll.id).catch(() => toast.error("Couldn't delete the poll."));
  };

  return (
    <article className={clsx("rounded-2xl bg-white ring-1", poll.closed ? "ring-line" : "ring-brand-200", compact ? "p-3.5" : "p-4")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-bold leading-snug">{poll.question}</h3>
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
          const who = Object.entries(poll.votes).filter(([, v]) => v === o.id).map(([uid]) => byUid[uid]).filter(Boolean);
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
                  className={clsx("absolute inset-y-0 left-0 transition-[width] duration-500", win ? "bg-marigold-100" : chosen ? "bg-brand-50" : "bg-surface")}
                  style={{ width: `${total ? pct : 0}%` }}
                  aria-hidden
                />
                <span className="relative flex size-5 shrink-0 items-center justify-center">
                  {busy === o.id ? <Spinner className="size-4" /> : chosen ? <Check className="size-4" strokeWidth={3} /> : <span className="size-4 rounded-full border-2 border-line" />}
                </span>
                <span className="relative min-w-0 flex-1 font-semibold">{o.text}</span>
                <span className="relative flex -space-x-1.5">
                  {who.slice(0, 4).map((m) => (
                    <Avatar key={m.id} member={m} size={20} ring />
                  ))}
                </span>
                <span className="relative w-9 text-right text-xs font-bold tnum text-ink-2">{total ? `${pct}%` : ""}</span>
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

export function PollsSection() {
  const { polls, trip } = useTrip();
  const [creating, setCreating] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const open = polls.filter((p) => !p.closed);
  const closed = polls.filter((p) => p.closed);

  return (
    <section id="polls" className="scroll-mt-28">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Decide together</h2>
          <p className="text-sm text-ink-2">Ask the group and see votes come in live.</p>
        </div>
        {trip?.status === "open" && (
          <button className="btn-primary btn-sm shrink-0" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New poll
          </button>
        )}
      </div>
      {polls.length === 0 ? (
        <div className="rounded-2xl bg-white ring-1 ring-line">
          <EmptyState icon={<Vote className="size-8" />} title="No polls yet" body="Where to eat tonight, which fort first, cab or bus: put it to a vote." />
        </div>
      ) : (
        <div className="space-y-3">
          {open.map((p) => (
            <PollCard key={p.id} poll={p} />
          ))}
          {closed.length > 0 && (
            <>
              <button className="text-sm font-semibold text-brand-600" onClick={() => setShowClosed((v) => !v)}>
                {showClosed ? "Hide" : "Show"} {closed.length} closed {closed.length === 1 ? "poll" : "polls"}
              </button>
              {showClosed && closed.map((p) => <PollCard key={p.id} poll={p} />)}
            </>
          )}
        </div>
      )}
      <NewPollSheet open={creating} onClose={() => setCreating(false)} />
    </section>
  );
}

export function NewPollSheet({ open, onClose, preset }: { open: boolean; onClose: () => void; preset?: { question: string; options: string[] } }) {
  return open ? <NewPollForm onClose={onClose} preset={preset} /> : null;
}

function NewPollForm({ onClose, preset }: { onClose: () => void; preset?: { question: string; options: string[] } }) {
  const { tripId } = useTrip();
  const { actor } = useAuth();
  const [question, setQuestion] = useState(preset?.question ?? "");
  const [options, setOptions] = useState<string[]>(preset?.options ?? ["", ""]);
  const [busy, setBusy] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const dupes = new Set(filled.map((o) => o.toLowerCase())).size !== filled.length;
  const valid = question.trim().length > 0 && filled.length >= 2 && !dupes;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !valid) return;
    setBusy(true);
    try {
      await createPoll(tripId, question, filled, actor);
      toast.success("Poll posted. Votes show up live.");
      onClose();
    } catch {
      toast.error("Couldn't post the poll. Check your connection.");
      setBusy(false);
    }
  };

  return (
    <Sheet open onClose={onClose} title="New poll">
      <form onSubmit={submit} className="space-y-4 pb-2">
        <div>
          <label className="label" htmlFor="poll-q">Question</label>
          <input id="poll-q" autoFocus className="input" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={120} placeholder="Where should we have dinner tonight?" />
        </div>
        <div>
          <span className="label">Options</span>
          <ul className="space-y-2">
            {options.map((o, i) => (
              <li key={i} className="flex gap-2">
                <input
                  className="input"
                  value={o}
                  maxLength={60}
                  placeholder={`Option ${i + 1}`}
                  aria-label={`Option ${i + 1}`}
                  onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
                />
                {options.length > 2 && (
                  <button type="button" className="btn-ghost !px-2.5" onClick={() => setOptions(options.filter((_, j) => j !== i))} aria-label={`Remove option ${i + 1}`}>
                    <X className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {options.length < 6 && (
            <button type="button" className="mt-2 text-sm font-semibold text-brand-600" onClick={() => setOptions([...options, ""])}>
              + Add an option
            </button>
          )}
          {dupes && <p className="mt-1 text-xs text-neg">Two options are the same.</p>}
        </div>
        <button className="btn-primary h-12 w-full" disabled={!valid || busy}>
          {busy && <Spinner />} Post poll
        </button>
      </form>
    </Sheet>
  );
}
