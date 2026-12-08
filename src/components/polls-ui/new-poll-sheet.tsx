"use client";
// Ask the group a question with 2 to 6 options.
import { X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { createPoll } from "@/lib/db";
import { useAuth } from "../auth";
import { useTrip } from "../trip-context";
import { Sheet, Spinner } from "../ui";

export function NewPollSheet({
  open,
  onClose,
  preset,
}: {
  open: boolean;
  onClose: () => void;
  preset?: { question: string; options: string[] };
}) {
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
          <label className="label" htmlFor="poll-q">
            Question
          </label>
          <input
            id="poll-q"
            autoFocus
            className="input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={120}
            placeholder="Where should we have dinner tonight?"
          />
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
                  <button
                    type="button"
                    className="btn-ghost !px-2.5"
                    onClick={() => setOptions(options.filter((_, j) => j !== i))}
                    aria-label={`Remove option ${i + 1}`}
                  >
                    <X className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {options.length < 6 && (
            <button
              type="button"
              className="mt-2 text-sm font-semibold text-brand-600"
              onClick={() => setOptions([...options, ""])}
            >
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
