"use client";
import { Activity as ActivityIcon } from "lucide-react";
import { useState } from "react";
import { useTrip } from "./trip-context";
import { timeAgo } from "./ui";

/** Live log of who changed what. */
export function ActivityFeed() {
  const { activity } = useTrip();
  const [all, setAll] = useState(false);
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold">
        <ActivityIcon className="size-5 text-brand-600" /> Activity
      </h2>
      <div className="rounded-2xl bg-white p-4 ring-1 ring-line">
        {activity.length === 0 ? (
          <p className="py-2 text-center text-sm text-ink-3">Changes by anyone in the group show up here live.</p>
        ) : (
          <ul className="space-y-2.5">
            {activity.slice(0, all ? 60 : 8).map((a) => (
              <li key={a.id} className="flex gap-2 text-sm animate-in">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-400" />
                <span className="min-w-0">
                  <b>{a.by}</b> <span className="text-ink-2">{a.text}</span>
                  <span className="block text-[11px] text-ink-3">{timeAgo(a.at)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {activity.length > 8 && (
          <button className="mt-3 text-sm font-semibold text-brand-600" onClick={() => setAll((v) => !v)}>
            {all ? "Show less" : "Show more"}
          </button>
        )}
      </div>
    </section>
  );
}
