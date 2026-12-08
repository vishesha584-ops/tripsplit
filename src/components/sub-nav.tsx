"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTrip } from "./trip-context";

/** Two-way switch between sibling views of one tab (Plan: Route / Days, Money: Balances / Insights). */
export function SubNav({ items }: { items: { href: string; label: string }[] }) {
  const { tripId } = useTrip();
  const path = usePathname();
  const base = `/trip/${tripId}`;
  return (
    <nav className="mb-5 inline-flex rounded-full bg-white p-1 ring-1 ring-line" aria-label="View">
      {items.map((it) => {
        const on = path === base + it.href;
        return (
          <Link
            key={it.href}
            href={base + it.href}
            aria-current={on ? "page" : undefined}
            className={clsx(
              "rounded-full px-4 py-1.5 text-sm font-semibold transition",
              on ? "bg-ink text-white" : "text-ink-2 hover:text-ink",
            )}
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}

export const PLAN_NAV = [
  { href: "/route", label: "Route" },
  { href: "/days", label: "Day by day" },
];
export const MONEY_NAV = [
  { href: "/balances", label: "Settle up" },
  { href: "/summary", label: "Insights" },
];
