"use client";
import clsx from "clsx";
import { useMemo, useState } from "react";
import { BalanceList, SettlementList, settleUpMessage, upiLink, useLedger, whatsappUrl } from "@/components/balances";
import { MONEY_NAV, SubNav } from "@/components/sub-nav";
import { useTrip } from "@/components/trip-context";
import { Avatar, formatDay } from "@/components/ui";
import { dateRange } from "@/lib/engine";
import { formatMoney } from "@/lib/money";

export default function BalancesPage() {
  const { trip, members, memberById, me, expenses } = useTrip();
  const { ledger, transfers } = useLedger();
  const days = useMemo(() => dateRange(trip!.startDate, trip!.endDate), [trip]);
  const [asOfIdx, setAsOfIdx] = useState<number | null>(null);
  const asOf = asOfIdx === null ? undefined : days[asOfIdx];
  const cur = trip!.currency;
  const myNet = me ? (ledger[me.id]?.net ?? 0) : 0;
  const myPays = me ? transfers.filter((t) => t.from === me.id) : [];
  const myGets = me ? transfers.filter((t) => t.to === me.id) : [];
  const total = expenses.reduce((s, e) => s + e.amount, 0);

  const share = () => {
    const text = settleUpMessage({
      tripName: trip!.name,
      currency: cur,
      total,
      transfers,
      names: memberById,
      link: `${location.origin}/join/${trip!.joinCode}`,
    });
    window.open(whatsappUrl(text), "_blank", "noopener");
  };

  return (
    <div className="mx-auto max-w-2xl">
      <SubNav items={MONEY_NAV} />

      {/* Where I stand: the one number people open this screen for */}
      <section className="mb-6">
        <p className="text-sm font-semibold text-ink-2">
          {myNet > 0 ? "You get back" : myNet < 0 ? "You owe" : "Your balance"}
        </p>
        <p
          className={clsx(
            "font-display text-[44px] leading-tight font-bold tnum",
            myNet > 0 ? "text-pos" : myNet < 0 ? "text-neg" : "text-ink",
          )}
        >
          {myNet === 0 ? "All square" : formatMoney(Math.abs(myNet), cur)}
        </p>
        {myPays.map((t) => {
          const to = memberById[t.to];
          return (
            <div key={t.to} className="mt-2 flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-line">
              <Avatar member={to} size={34} />
              <p className="min-w-0 flex-1 text-sm">
                Pay <b>{to?.name}</b> <span className="font-bold tnum">{formatMoney(t.amount, cur)}</span>
              </p>
              {to?.upiId && cur === "INR" ? (
                <a
                  className="btn-primary btn-sm"
                  href={upiLink(to.upiId, to.name, t.amount, `${trip!.name} settlement`)}
                >
                  Pay via UPI
                </a>
              ) : (
                <span className="text-xs text-ink-3">No UPI ID yet</span>
              )}
            </div>
          );
        })}
        {myGets.length > 0 && (
          <p className="mt-1 text-sm text-ink-2">
            From {myGets.map((t) => `${memberById[t.from]?.name} (${formatMoney(t.amount, cur)})`).join(", ")}.
            {!me?.upiId && " Add your UPI ID in Group so they can pay you in one tap."}
          </p>
        )}
      </section>

      <section className="mb-6">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold">Settle up</h2>
            <p className="text-sm text-ink-2">The fewest payments that clear every balance.</p>
          </div>
          {members.length > 1 && (
            <button onClick={share} className="btn btn-sm shrink-0 bg-[#1a7f45] text-white hover:bg-[#156b3a]">
              <WhatsAppIcon /> Share
            </button>
          )}
        </div>
        <SettlementList />
      </section>

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-xl font-bold">Balances</h2>
          <span className="text-xs font-semibold text-ink-3">
            {asOf ? `End of day ${asOfIdx! + 1}, ${formatDay(asOf)}` : "Right now"}
          </span>
        </div>
        {days.length > 1 && (
          <div className="mt-3">
            <input
              type="range"
              min={0}
              max={days.length}
              value={asOfIdx === null ? days.length : asOfIdx}
              onChange={(e) => setAsOfIdx(Number(e.target.value) >= days.length ? null : Number(e.target.value))}
              className="w-full accent-ink"
              aria-label="Show balances as of trip day"
            />
            <div className="flex justify-between text-[11px] font-medium text-ink-3">
              <span>Day 1</span>
              <span>Slide to replay the trip</span>
              <span>Now</span>
            </div>
          </div>
        )}
        <div className="mt-2">{members.length > 0 && <BalanceList asOfDate={asOf} />}</div>
      </section>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.07.9.92-2.99-.2-.31a8.2 8.2 0 1 1 6.83 3.73Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.55.13-.17.24-.64.8-.78.96-.14.17-.29.19-.53.06a6.7 6.7 0 0 1-3.34-2.92c-.25-.43.25-.4.72-1.34.08-.16.04-.3-.02-.43l-.75-1.82c-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.3 2.73 2.73 0 0 0-.85 2.03 4.74 4.74 0 0 0 1 2.52 10.85 10.85 0 0 0 4.15 3.67c1.54.67 2.15.72 2.92.61.47-.07 1.46-.6 1.66-1.17.2-.58.2-1.07.14-1.17-.06-.1-.22-.17-.47-.29Z" />
    </svg>
  );
}
