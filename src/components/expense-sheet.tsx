"use client";
import clsx from "clsx";
import { Check, Minus, Plus, ShieldAlert, Trash } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConflictError, addExpense, deleteExpense, todayISO, updateExpense, type ExpenseInput } from "@/lib/db";
import { defaultParticipants, isActiveOn, splitByWeights, splitEqual, validateExact } from "@/lib/engine";
import { CURRENCIES, convertMinor, fetchRate, formatMoney, minorToInput, parseAmount, parseRate, rateToInput } from "@/lib/money";
import { CATEGORIES, type Category, type Expense, type SplitType } from "@/lib/types";
import { useAuth } from "./auth";
import { useTrip } from "./trip-context";
import { Avatar, CATEGORY_META, Segmented, Sheet, Spinner, formatDay } from "./ui";

interface FormState {
  amount: string;
  title: string;
  category: Category;
  date: string;
  paidBy: string;
  splitType: SplitType;
  participants: string[];
  exact: Record<string, string>;
  weights: Record<string, number>;
  isFixed: boolean;
  notes: string;
  currency: string; // currency actually paid in
  rate: string; // trip units per 1 `currency`, as typed
}

const fromExpense = (e: Expense, tripCurrency: string): FormState => ({
    amount: minorToInput(e.fx ? e.fx.amount : e.amount),
    currency: e.fx?.currency ?? tripCurrency,
    rate: e.fx ? rateToInput(e.fx.rateMicro) : "1",
    title: e.title,
    category: e.category,
    date: e.date,
    paidBy: e.paidBy,
    splitType: e.splitType,
    participants: e.participants,
    exact: Object.fromEntries(Object.entries(e.shares).map(([k, v]) => [k, minorToInput(v)])),
    weights: e.weights ?? Object.fromEntries(e.participants.map((p) => [p, 1])),
    isFixed: e.isFixed,
    notes: e.notes ?? "",
  });

export function ExpenseSheet(props: { open: boolean; expense: Expense | null; preset?: Partial<Expense>; onClose: () => void }) {
  const { trip } = useTrip();
  if (!props.open || !trip) return null;
  // Fresh form state every time the sheet opens (keyed remount, no setState-in-effect).
  return <ExpenseForm key={props.expense?.id ?? "new"} {...props} />;
}

function ExpenseForm({ open, expense, preset, onClose }: { open: boolean; expense: Expense | null; preset?: Partial<Expense>; onClose: () => void }) {
  const { trip, members, me, isAdmin, expenses, memberById, tripId } = useTrip();
  const { actor } = useAuth();
  const [f, setF] = useState<FormState>(() => {
    if (expense) return fromExpense(expense, trip!.currency);
    const t = todayISO();
    const date = preset?.date ?? (t < trip!.startDate ? trip!.startDate : t > trip!.endDate ? trip!.endDate : t);
    const parts = preset?.participants ?? defaultParticipants(members, date);
    return {
        amount: "",
        title: preset?.title ?? "",
        category: preset?.category ?? "food",
        date,
        paidBy: preset?.paidBy ?? me?.id ?? members[0]?.id ?? "",
        splitType: "equal",
        participants: parts,
        exact: {},
        weights: Object.fromEntries(parts.map((p) => [p, 1])),
        isFixed: !!preset?.isFixed,
        notes: "",
        currency: trip!.currency,
        rate: "1",
    };
  });
  const [baseVersion, setBaseVersion] = useState(expense?.version ?? 0);
  const [touchedPeople, setTouchedPeople] = useState(!!expense);
  const [busy, setBusy] = useState(false);
  const [rateState, setRateState] = useState<"idle" | "loading" | "failed">("idle");
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!expense) {
      const t = setTimeout(() => amountRef.current?.focus(), 250);
      return () => clearTimeout(t);
    }
  }, [expense]);

  const live = expense ? expenses.find((e) => e.id === expense.id) : null;
  // Someone else saved (or deleted) this expense while we're editing it: warn before overwriting.
  // Derived, not stored; our own in-flight save (busy) is not a conflict.
  const conflict = open && !!expense && !busy && (live ? live.version !== baseVersion : true);

  // Paid in another currency? Convert with the (locked) rate; everything below works in trip currency.
  const foreign = !!trip && f.currency !== trip.currency;
  const typed = parseAmount(f.amount || "0");
  const rateMicro = foreign ? parseRate(f.rate) : 1_000_000;
  const amount = typed === null || rateMicro === null ? null : foreign ? convertMinor(typed, rateMicro) : typed;

  const changeCurrency = async (currency: string) => {
    if (!trip) return;
    setF((s) => ({ ...s, currency, rate: currency === trip.currency ? "1" : "" }));
    if (currency === trip.currency) return setRateState("idle");
    setRateState("loading");
    const r = await fetchRate(currency, trip.currency);
    // Ignore a late answer if the user already picked another currency.
    setF((s) => (s.currency === currency && r ? { ...s, rate: rateToInput(r) } : s));
    setRateState(r ? "idle" : "failed");
  };

  const computed = ((): { shares: Record<string, number> | null; error: string | null } => {
    if (amount === null) return { shares: null as Record<string, number> | null, error: amount === null ? "Enter a valid amount" : null };
    try {
      if (f.participants.length === 0) return { shares: null, error: "Pick who this is split between" };
      if (f.splitType === "equal") return { shares: splitEqual(amount, f.participants, f.paidBy), error: null };
      if (f.splitType === "shares") {
        const w = Object.fromEntries(f.participants.map((p) => [p, f.weights[p] ?? 1]));
        return { shares: splitByWeights(amount, w, f.paidBy), error: null };
      }
      const shares: Record<string, number> = {};
      for (const p of f.participants) {
        const v = parseAmount(f.exact[p] || "0");
        if (v === null) return { shares: null, error: "Check the per-person amounts" };
        shares[p] = v;
      }
      return { shares, error: validateExact(amount, shares) };
    } catch (e) {
      return { shares: null, error: (e as Error).message };
    }
  })();

  if (!trip) return null;
  const cur = trip.currency;
  const closed = trip.status === "closed";

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  const changeDate = (date: string) => {
    setF((s) => {
      // Re-apply the late-joiner / early-leaver default unless the user already hand-picked people.
      const participants = touchedPeople ? s.participants : defaultParticipants(members, date);
      return { ...s, date, participants };
    });
  };

  const togglePerson = (id: string) => {
    const m = memberById[id];
    const eligible = isActiveOn(m, f.date);
    const selected = f.participants.includes(id);
    if (!selected && !eligible && !isAdmin) {
      toast.error(`${m.name} wasn't on the trip on ${formatDay(f.date)}. Only an admin can include them.`);
      return;
    }
    setTouchedPeople(true);
    set("participants", selected ? f.participants.filter((p) => p !== id) : [...f.participants, id]);
  };

  const save = async (opts?: { force?: boolean }) => {
    if (!actor || amount === null || !computed.shares || computed.error) return;
    if (amount <= 0) return toast.error("Amount must be more than zero");
    const shares = Object.fromEntries(Object.entries(computed.shares).filter(([, v]) => v > 0 || f.splitType !== "exact"));
    const input: ExpenseInput = {
      title: f.title.trim() || CATEGORY_META[f.category].label,
      amount,
      category: f.category,
      date: f.date,
      paidBy: f.paidBy,
      splitType: f.splitType,
      participants: Object.keys(shares),
      shares,
      weights: f.splitType === "shares" ? Object.fromEntries(f.participants.map((p) => [p, f.weights[p] ?? 1])) : null,
      isFixed: f.isFixed,
      notes: f.notes.trim(),
      fx: foreign && typed !== null && rateMicro !== null ? { currency: f.currency, amount: typed, rateMicro } : null,
    };
    setBusy(true);
    try {
      if (expense) {
        const v = opts?.force && live ? live.version : baseVersion;
        await updateExpense(tripId, expense.id, v, input, actor);
        setBaseVersion(v + 1);
        toast.success("Expense updated");
      } else {
        // Don't block on the server: offline-first, Firestore queues the write and syncs later.
        const p = addExpense(tripId, input, actor, memberById[f.paidBy]?.name ?? "someone", formatMoney(amount, cur));
        p.catch((e) => toast.error(`Couldn't save “${input.title}”: ${(e as Error).message}`));
        await Promise.race([p, new Promise((r) => setTimeout(r, 1200))]);
        toast.success(`Added ${formatMoney(amount, cur)} · ${input.title}`);
      }
      onClose();
    } catch (e) {
      if (!(e instanceof ConflictError)) console.error(e);
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!expense || !actor) return;
    if (!confirm(`Delete “${expense.title}”?`)) return;
    try {
      await deleteExpense(tripId, expense, actor);
      toast.success("Expense deleted");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const exactSum = f.participants.reduce((s, p) => s + (parseAmount(f.exact[p] || "0") ?? 0), 0);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={expense ? "Edit expense" : "Add expense"}
      footer={
        <div className="flex gap-2">
          {expense && !closed && (
            <button className="btn-danger !px-3" onClick={remove} aria-label="Delete expense">
              <Trash className="size-4" />
            </button>
          )}
          <button className="btn-primary h-12 flex-1 text-[15px]" disabled={busy || closed || !!computed.error || !amount} onClick={() => save()}>
            {busy && <Spinner />}
            {closed ? "Trip is closed" : computed.error && f.amount ? computed.error : expense ? "Save changes" : `Add ${amount ? formatMoney(amount, cur) : "expense"}`}
          </button>
        </div>
      }
    >
      <div className="space-y-5 pb-2">
        {conflict && expense && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="size-4" /> {live ? `${live.updatedBy} just changed this expense` : "This expense was deleted"}
            </p>
            {live && (
              <div className="mt-2 flex gap-2">
                <button
                  className="btn-sm btn bg-white text-amber-900 ring-1 ring-amber-300"
                  onClick={() => {
                    setF(fromExpense(live, trip.currency));
                    setBaseVersion(live.version);
                  }}
                >
                  Load their version
                </button>
                <button className="btn-sm btn bg-amber-600 text-white" onClick={() => save({ force: true })}>
                  Keep mine
                </button>
              </div>
            )}
          </div>
        )}

        {/* Amount + title */}
        <div className="rounded-2xl bg-surface p-4">
        <div className="flex items-center gap-3">
          <label className="relative shrink-0">
            <span className="sr-only">Currency paid in</span>
            <select
              value={f.currency}
              onChange={(e) => changeCurrency(e.target.value)}
              className="h-11 appearance-none rounded-xl bg-white pl-3 pr-7 text-sm font-bold text-ink ring-1 ring-line outline-none focus:ring-2 focus:ring-brand-400"
            >
              {[...new Set([trip.currency, ...CURRENCIES])].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-ink-3">▼</span>
          </label>
          <input
            ref={amountRef}
            inputMode="decimal"
            className="w-full bg-transparent text-4xl font-extrabold tracking-tight outline-none placeholder:text-ink-3/60 tnum"
            placeholder="0"
            value={f.amount}
            onChange={(e) => set("amount", e.target.value.replace(/[^\d.,]/g, ""))}
            aria-label="Amount"
          />
        </div>
        {foreign && (
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-3 text-sm">
            <span className="text-ink-2">1 {f.currency} =</span>
            <input
              inputMode="decimal"
              className="h-8 w-28 rounded-lg bg-white px-2 text-right font-semibold tnum ring-1 ring-line outline-none focus:ring-2 focus:ring-brand-400"
              value={f.rate}
              placeholder={rateState === "loading" ? "…" : "rate"}
              onChange={(e) => set("rate", e.target.value.replace(/[^\d.]/g, ""))}
              aria-label={`Exchange rate, ${trip.currency} per ${f.currency}`}
            />
            <span className="text-ink-2">{trip.currency}</span>
            {amount !== null && amount > 0 && <span className="ml-auto font-bold tnum">= {formatMoney(amount, cur)}</span>}
            <span className="w-full text-xs text-ink-3">
              {rateState === "loading"
                ? "Getting today's rate…"
                : rateState === "failed"
                  ? "Couldn't get a live rate. Type the rate from your bank or card."
                  : "Today's rate, editable. It's locked when you save, so balances never shift later."}
            </span>
          </div>
        )}
        </div>
        <input className="input" placeholder="What was it for? e.g. Dinner at Chokhi Dhani" value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={80} aria-label="Title" />

        {/* Category */}
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {CATEGORIES.map((c) => {
            const { Icon, label, color, bg } = CATEGORY_META[c];
            const on = f.category === c;
            return (
              <button
                type="button"
                key={c}
                onClick={() => set("category", c)}
                className={clsx("flex min-w-0 flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition", on ? "border-transparent ring-2" : "border-line text-ink-2 hover:bg-surface")}
                style={on ? { background: bg, color: "#16142b", ["--tw-ring-color" as string]: color } : undefined}
                aria-pressed={on}
              >
                <Icon className="size-5" style={{ color }} />
                {label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="ex-date">Date</label>
            <input id="ex-date" type="date" className="input" value={f.date} onChange={(e) => changeDate(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ex-paid">Paid by</label>
            <select id="ex-paid" className="input" value={f.paidBy} onChange={(e) => set("paidBy", e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.id === me?.id ? " (you)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span>
            <span className="block text-sm font-semibold">Fixed / pre-booked cost</span>
            <span className="block text-xs text-ink-3">Hotel, tickets, rentals known in advance</span>
          </span>
          <input type="checkbox" className="size-5 accent-brand-600" checked={f.isFixed} onChange={(e) => set("isFixed", e.target.checked)} />
        </label>

        {/* Split */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="label !mb-0">Split between</span>
            <button
              type="button"
              className="text-xs font-semibold text-brand-600"
              onClick={() => {
                setTouchedPeople(true);
                const eligible = defaultParticipants(members, f.date);
                set("participants", f.participants.length === eligible.length ? [] : eligible);
              }}
            >
              {f.participants.length === defaultParticipants(members, f.date).length ? "Clear" : "Everyone on trip"}
            </button>
          </div>
          <Segmented
            value={f.splitType}
            onChange={(v) => set("splitType", v)}
            options={[
              { value: "equal", label: "Equally" },
              { value: "exact", label: "Exact amounts" },
              { value: "shares", label: "By shares" },
            ]}
          />
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
            {members.map((m) => {
              const sel = f.participants.includes(m.id);
              const eligible = isActiveOn(m, f.date);
              const share = computed.shares?.[m.id];
              return (
                <li key={m.id} className={clsx("flex items-center gap-3 px-3 py-2.5", !eligible && !sel && "opacity-55")}>
                  <button type="button" onClick={() => togglePerson(m.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-pressed={sel}>
                    <span className={clsx("flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition", sel ? "border-brand-600 bg-brand-600 text-white" : "border-line")}>
                      {sel && <Check className="size-3.5" strokeWidth={3} />}
                    </span>
                    <Avatar member={m} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">
                        {m.name}
                        {m.id === f.paidBy && <span className="ml-1.5 text-xs font-medium text-ink-3">paid</span>}
                      </span>
                      {!eligible && (
                        <span className="block text-[11px] font-medium text-amber-700">
                          {f.date < m.joinDate ? `Joined ${formatDay(m.joinDate)}` : `Left after ${formatDay(m.lastDate!)}`}
                          {sel ? " · included by admin" : isAdmin ? " · tap to include" : ""}
                        </span>
                      )}
                    </span>
                  </button>
                  {sel && f.splitType === "exact" && (
                    <input
                      inputMode="decimal"
                      className="input h-9 w-28 text-right tnum"
                      placeholder="0"
                      value={f.exact[m.id] ?? ""}
                      onChange={(e) => set("exact", { ...f.exact, [m.id]: e.target.value.replace(/[^\d.]/g, "") })}
                      aria-label={`${m.name}'s amount`}
                    />
                  )}
                  {sel && f.splitType === "shares" && (
                    <div className="flex items-center gap-1">
                      <button type="button" className="btn-outline btn-sm !h-8 !px-2" onClick={() => set("weights", { ...f.weights, [m.id]: Math.max(0, (f.weights[m.id] ?? 1) - 1) })} aria-label="Fewer shares">
                        <Minus className="size-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold tnum">{f.weights[m.id] ?? 1}</span>
                      <button type="button" className="btn-outline btn-sm !h-8 !px-2" onClick={() => set("weights", { ...f.weights, [m.id]: (f.weights[m.id] ?? 1) + 1 })} aria-label="More shares">
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                  )}
                  {sel && f.splitType !== "exact" && share !== undefined && (
                    <span className="w-20 text-right text-sm font-semibold text-ink-2 tnum">{formatMoney(share, cur)}</span>
                  )}
                </li>
              );
            })}
          </ul>
          {f.splitType === "exact" && amount !== null && amount > 0 && (
            <p className={clsx("mt-2 text-right text-xs font-semibold tnum", exactSum === amount ? "text-green-700" : "text-amber-700")}>
              {formatMoney(exactSum, cur)} of {formatMoney(amount, cur)} assigned
              {exactSum !== amount && ` · ${formatMoney(Math.abs(amount - exactSum), cur)} ${exactSum < amount ? "left" : "over"}`}
            </p>
          )}
          {f.splitType === "equal" && amount !== null && amount > 0 && f.participants.length > 0 && amount % f.participants.length !== 0 && (
            <p className="mt-2 text-xs text-ink-3">Doesn’t divide evenly: the payer absorbs the extra paisa so the total matches exactly.</p>
          )}
        </div>

        <textarea className="input h-auto min-h-[72px] py-2.5" placeholder="Notes (optional)" value={f.notes} onChange={(e) => set("notes", e.target.value)} maxLength={300} />
      </div>
    </Sheet>
  );
}
