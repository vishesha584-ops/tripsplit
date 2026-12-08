// Counting a poll's votes. Votes are one field per voter (uid -> option id).
import type { Poll } from "./types";

/** Votes per option, the total, and the leading option(s) (several on a tie, none before any vote). */
export function tally(poll: Poll) {
  const counts: Record<string, number> = Object.fromEntries(poll.options.map((o) => [o.id, 0]));
  for (const opt of Object.values(poll.votes)) if (opt in counts) counts[opt]++;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const top = Math.max(0, ...Object.values(counts));
  const leaders = top > 0 ? poll.options.filter((o) => counts[o.id] === top) : [];
  return { counts, total, leaders };
}
