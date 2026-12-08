"use client";
import clsx from "clsx";
import { ArrowRight, Check, HandCoins, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { deletePayment, recordPayment } from "@/lib/db";
import { computeBalances, simplifyDebts, type Transfer } from "@/lib/engine";
import { formatMoney } from "@/lib/money";
import { useAuth } from "./auth";
import { useTrip } from "./trip-context";
import { Avatar, EmptyState, Spinner, timeAgo } from "./ui";

export function useLedger(asOfDate?: string) {
  const { members, expenses, payments } = useTrip();
  return useMemo(() => {
    const ledger = computeBalances(members, expenses, payments, asOfDate);
    const net = Object.fromEntries(Object.entries(ledger).map(([k, v]) => [k, v.net]));
    let transfers: Transfer[] = [];
    try {
      transfers = simplifyDebts(net);
    } catch {
      transfers = [];
    }
    return { ledger, transfers };
  }, [members, expenses, payments, asOfDate]);
}

export function BalanceList({ asOfDate }: { asOfDate?: string }) {
  const { members, trip, me } = useTrip();
  const { ledger } = useLedger(asOfDate);
  const cur = trip!.currency;
  const max = Math.max(1, ...Object.values(ledger).map((l) => Math.abs(l.net)));
  return (
    <ul className="space-y-1">
      {members.map((m) => {
        const l = ledger[m.id];
        const pct = (Math.abs(l.net) / max) * 50;
        return (
          <li key={m.id} className="flex items-center gap-3 rounded-xl px-1 py-2">
            <Avatar member={m} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {m.name}
                {m.id === me?.id && <span className="text-ink-3"> (you)</span>}
                {m.lastDate && <span className="ml-1.5 text-[11px] font-medium text-ink-3">left</span>}
              </p>
              {/* diverging bar: owes to the left (red), is owed to the right (green) */}
              <div className="relative mt-1.5 h-1.5 rounded-full bg-surface" aria-hidden>
                <span className="absolute top-[-2px] left-1/2 h-[10px] w-px bg-line" />
                <span
                  className={clsx(
                    "absolute top-0 h-full rounded-full",
                    l.net >= 0 ? "left-1/2 bg-pos" : "right-1/2 bg-neg",
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
            <div className="w-28 text-right">
              <p
                className={clsx(
                  "text-sm font-bold tnum",
                  l.net > 0 ? "text-pos" : l.net < 0 ? "text-neg" : "text-ink-3",
                )}
              >
                {l.net === 0 ? "settled" : `${l.net > 0 ? "+" : "−"}${formatMoney(Math.abs(l.net), cur)}`}
              </p>
              <p className="text-[11px] text-ink-3">{l.net > 0 ? "gets back" : l.net < 0 ? "owes" : ""}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function upiLink(pa: string, pn: string, amountMinor: number, note: string, cur = "INR") {
  const p = new URLSearchParams({ pa, pn, am: (amountMinor / 100).toFixed(2), cu: cur, tn: note.slice(0, 40) });
  return `upi://pay?${p.toString()}`;
}

/** Plain-text settle-up for WhatsApp: who pays whom, UPI IDs, and the trip link. */
export function settleUpMessage(opts: {
  tripName: string;
  currency: string;
  total: number;
  transfers: Transfer[];
  names: Record<string, { name: string; upiId?: string | null }>;
  link: string;
}) {
  const { tripName, currency, total, transfers, names, link } = opts;
  const lines = [`*${tripName}: settle up*`, ""];
  if (transfers.length === 0) lines.push("Everyone is settled up. Nobody owes anything.");
  for (const t of transfers) {
    const to = names[t.to];
    lines.push(
      `${names[t.from]?.name ?? "Someone"} pays ${to?.name ?? "someone"} *${formatMoney(t.amount, currency)}*${to?.upiId ? ` (UPI: ${to.upiId})` : ""}`,
    );
  }
  lines.push(
    "",
    `Trip total ${formatMoney(total, currency)}. ${transfers.length ? `${transfers.length} payment${transfers.length > 1 ? "s" : ""} settle everything.` : ""}`.trim(),
  );
  lines.push(`Details: ${link}`);
  return lines.join("\n");
}

export function whatsappUrl(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function SettlementList({ compact }: { compact?: boolean }) {
  const { members, memberById, trip, payments, tripId, me } = useTrip();
  const { actor } = useAuth();
  const { transfers } = useLedger();
  const [busy, setBusy] = useState<string | null>(null);
  const cur = trip!.currency;

  const markPaid = async (t: Transfer) => {
    if (!actor) return;
    const key = `${t.from}-${t.to}`;
    setBusy(key);
    try {
      await recordPayment(
        tripId,
        t,
        actor,
        `recorded ${memberById[t.from]?.name} paid ${memberById[t.to]?.name} ${formatMoney(t.amount, cur)}`,
      );
      toast.success("Marked as paid");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (members.length < 2)
    return (
      <EmptyState
        icon={<HandCoins className="size-8" />}
        title="Invite your group"
        body="Settlements appear once there are at least two people."
      />
    );

  return (
    <div className="space-y-4">
      {transfers.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl bg-green-50 p-4 text-green-800">
          <span className="flex size-10 items-center justify-center rounded-full bg-green-100">
            <Check className="size-5" />
          </span>
          <div>
            <p className="font-bold">All settled up</p>
            <p className="text-sm">Nobody owes anybody anything.</p>
          </div>
        </div>
      ) : (
        <ul className="space-y-2">
          {transfers.map((t) => {
            const from = memberById[t.from];
            const to = memberById[t.to];
            const key = `${t.from}-${t.to}`;
            const involvesMe = me && (t.from === me.id || t.to === me.id);
            return (
              <li
                key={key}
                className={clsx(
                  "rounded-2xl border p-3",
                  involvesMe ? "border-brand-200 bg-brand-50/50" : "border-line bg-white",
                )}
              >
                <div className="flex items-center gap-2">
                  <Avatar member={from} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <b>{from?.name}</b> <span className="text-ink-3">pays</span> <b>{to?.name}</b>
                    </p>
                  </div>
                  <ArrowRight className="size-4 text-ink-3" />
                  <Avatar member={to} size={32} />
                  <p className="w-24 text-right text-base font-extrabold tnum">{formatMoney(t.amount, cur)}</p>
                </div>
                {!compact && (
                  <div className="mt-3 flex flex-wrap justify-end gap-2 sm:-mt-1 sm:mb-0">
                    {to?.upiId && cur === "INR" && (
                      <a
                        className="btn-outline btn-sm"
                        href={upiLink(to.upiId, to.name, t.amount, `${trip!.name} settlement`)}
                      >
                        Pay via UPI
                      </a>
                    )}
                    <button className="btn-soft btn-sm" onClick={() => markPaid(t)} disabled={busy === key}>
                      {busy === key ? <Spinner className="size-4" /> : <Check className="size-4" />} Mark as paid
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!compact && transfers.length > 0 && (
        <p className="text-xs text-ink-3">
          {transfers.length} payment{transfers.length > 1 ? "s" : ""} settle everything. This is the provable minimum:
          debts are netted first (so circular debts cancel), then split into the most independent groups possible.
        </p>
      )}
      {!compact && payments.length > 0 && (
        <div>
          <h4 className="mt-2 mb-2 text-sm font-bold text-ink-2">Recorded payments</h4>
          <ul className="space-y-1">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2 text-sm">
                <Check className="size-4 text-green-600" />
                <span className="flex-1">
                  <b>{memberById[p.from]?.name}</b> paid <b>{memberById[p.to]?.name}</b>{" "}
                  <span className="text-ink-3">· {timeAgo(p.createdAt)}</span>
                </span>
                <span className="font-semibold tnum">{formatMoney(p.amount, cur)}</span>
                <button
                  className="btn-ghost btn-sm !h-7 !px-1.5"
                  aria-label="Undo payment"
                  onClick={() => actor && deletePayment(tripId, p.id, actor).catch((e) => toast.error(e.message))}
                >
                  <Undo2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
