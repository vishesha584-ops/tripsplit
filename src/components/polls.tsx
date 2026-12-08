"use client";
// Polls: quick group decisions ("Sambhar Lake or sleep in?"). Live for everyone; each person's vote
// is its own field (votes.<uid>), so simultaneous votes never overwrite each other.
import { Plus, Vote } from "lucide-react";
import { useState } from "react";
import { useTrip } from "./trip-context";
import { EmptyState } from "./ui";
import { NewPollSheet } from "./polls-ui/new-poll-sheet";
import { PollCard } from "./polls-ui/poll-card";

export { PollCard } from "./polls-ui/poll-card";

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
          <EmptyState
            icon={<Vote className="size-8" />}
            title="No polls yet"
            body="Where to eat tonight, which fort first, cab or bus: put it to a vote."
          />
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
