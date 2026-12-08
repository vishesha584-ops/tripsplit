"use client";
// Add / edit an expense. The form rules (conversion, split maths, validation) live in
// lib/expense-form.ts; this file wires them to the UI and to the data layer.
import { Trash } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConflictError, addExpense, deleteExpense, todayISO, updateExpense } from "@/lib/db";
import { defaultParticipants, isActiveOn } from "@/lib/engine";
import {
  computeShares,
  emptyForm,
  exactAssigned,
  expenseTotals,
  formFromExpense,
  toExpenseInput,
  type ExpenseFormState,
} from "@/lib/expense-form";
import { fetchRate, formatMoney, rateToInput } from "@/lib/money";
import type { Expense } from "@/lib/types";
import { useAuth } from "./auth";
import { AmountField, type RateStatus } from "./expense/amount-field";
import { CategoryPicker } from "./expense/category-picker";
import { ConflictBanner } from "./expense/conflict-banner";
import { SplitEditor } from "./expense/split-editor";
import { useTrip } from "./trip-context";
import { CATEGORY_META, Sheet, Spinner, formatDay } from "./ui";

/** How long a new expense waits for the server before closing; offline writes sync later. */
const OPTIMISTIC_SAVE_MS = 1200;
/** Lets the sheet's open animation finish before the keyboard appears. */
const FOCUS_DELAY_MS = 250;

interface ExpenseSheetProps {
  open: boolean;
  expense: Expense | null;
  preset?: Partial<Expense>;
  onClose: () => void;
}

export function ExpenseSheet(props: ExpenseSheetProps) {
  const { trip } = useTrip();
  if (!props.open || !trip) return null;
  // Fresh form state every time the sheet opens (keyed remount, no setState-in-effect).
  return <ExpenseForm key={props.expense?.id ?? "new"} {...props} />;
}

function ExpenseForm({ open, expense, preset, onClose }: ExpenseSheetProps) {
  const { trip: maybeTrip, members, me, isAdmin, expenses, memberById, tripId } = useTrip();
  const trip = maybeTrip!; // ExpenseSheet only renders the form once the trip is loaded
  const { actor } = useAuth();
  const [f, setF] = useState<ExpenseFormState>(() =>
    expense
      ? formFromExpense(expense, trip.currency)
      : emptyForm({
          tripCurrency: trip.currency,
          startDate: trip.startDate,
          endDate: trip.endDate,
          today: todayISO(),
          members,
          myId: me?.id ?? null,
          preset,
        }),
  );
  const [baseVersion, setBaseVersion] = useState(expense?.version ?? 0);
  const [touchedPeople, setTouchedPeople] = useState(!!expense);
  const [busy, setBusy] = useState(false);
  const [rateStatus, setRateStatus] = useState<RateStatus>("idle");
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (expense) return;
    const t = setTimeout(() => amountRef.current?.focus(), FOCUS_DELAY_MS);
    return () => clearTimeout(t);
  }, [expense]);

  const cur = trip.currency;
  const closed = trip.status === "closed";
  const totals = expenseTotals(f, cur);
  const { amount } = totals;
  const split = computeShares(f, amount);
  const eligible = defaultParticipants(members, f.date);

  const live = expense ? (expenses.find((e) => e.id === expense.id) ?? null) : null;
  // Someone else saved (or deleted) this expense while we're editing it: warn before overwriting.
  // Derived, not stored; our own in-flight save (busy) is not a conflict.
  const conflict = open && !!expense && !busy && (live ? live.version !== baseVersion : true);

  const set = <K extends keyof ExpenseFormState>(k: K, v: ExpenseFormState[K]) => setF((s) => ({ ...s, [k]: v }));

  const changeCurrency = async (currency: string) => {
    setF((s) => ({ ...s, currency, rate: currency === cur ? "1" : "" }));
    if (currency === cur) return setRateStatus("idle");
    setRateStatus("loading");
    const rate = await fetchRate(currency, cur);
    // Ignore a late answer if the user already picked another currency.
    setF((s) => (s.currency === currency && rate ? { ...s, rate: rateToInput(rate) } : s));
    setRateStatus(rate ? "idle" : "failed");
  };

  // Re-apply the late-joiner / early-leaver default unless the user already hand-picked people.
  const changeDate = (date: string) =>
    setF((s) => ({ ...s, date, participants: touchedPeople ? s.participants : defaultParticipants(members, date) }));

  const togglePerson = (id: string) => {
    const m = memberById[id];
    const selected = f.participants.includes(id);
    if (!selected && !isActiveOn(m, f.date) && !isAdmin) {
      toast.error(`${m.name} wasn't on the trip on ${formatDay(f.date)}. Only an admin can include them.`);
      return;
    }
    setTouchedPeople(true);
    set("participants", selected ? f.participants.filter((p) => p !== id) : [...f.participants, id]);
  };

  const toggleAll = () => {
    setTouchedPeople(true);
    set("participants", f.participants.length === eligible.length ? [] : eligible);
  };

  const save = async (opts?: { force?: boolean }) => {
    if (!actor || amount === null || !split.shares || split.error) return;
    if (amount <= 0) return toast.error("Amount must be more than zero");
    const input = toExpenseInput(f, totals, split.shares, CATEGORY_META[f.category].label);
    setBusy(true);
    try {
      if (expense) {
        const version = opts?.force && live ? live.version : baseVersion;
        await updateExpense(tripId, expense.id, version, input, actor);
        setBaseVersion(version + 1);
        toast.success("Expense updated");
      } else {
        // Don't block on the server: offline-first, Firestore queues the write and syncs later.
        const pending = addExpense(
          tripId,
          input,
          actor,
          memberById[f.paidBy]?.name ?? "someone",
          formatMoney(amount, cur),
        );
        pending.catch((e) => toast.error(`Couldn't save “${input.title}”: ${(e as Error).message}`));
        await Promise.race([pending, new Promise((r) => setTimeout(r, OPTIMISTIC_SAVE_MS))]);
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
    if (!expense || !actor || !confirm(`Delete “${expense.title}”?`)) return;
    try {
      await deleteExpense(tripId, expense, actor);
      toast.success("Expense deleted");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const saveLabel = closed
    ? "Trip is closed"
    : split.error && f.amount
      ? split.error
      : expense
        ? "Save changes"
        : `Add ${amount ? formatMoney(amount, cur) : "expense"}`;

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
          <button
            className="btn-primary h-12 flex-1 text-[15px]"
            disabled={busy || closed || !!split.error || !amount}
            onClick={() => save()}
          >
            {busy && <Spinner />}
            {saveLabel}
          </button>
        </div>
      }
    >
      <div className="space-y-5 pb-2">
        {conflict && (
          <ConflictBanner
            live={live}
            onLoadTheirs={() => {
              if (!live) return;
              setF(formFromExpense(live, cur));
              setBaseVersion(live.version);
            }}
            onKeepMine={() => save({ force: true })}
          />
        )}

        <AmountField
          inputRef={amountRef}
          tripCurrency={cur}
          currency={f.currency}
          amount={f.amount}
          rate={f.rate}
          rateStatus={rateStatus}
          converted={totals.foreign ? amount : null}
          onCurrency={changeCurrency}
          onAmount={(v) => set("amount", v)}
          onRate={(v) => set("rate", v)}
        />
        <input
          className="input"
          placeholder="What was it for? e.g. Dinner at Chokhi Dhani"
          value={f.title}
          onChange={(e) => set("title", e.target.value)}
          maxLength={80}
          aria-label="Title"
        />

        <CategoryPicker value={f.category} onChange={(c) => set("category", c)} />

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="ex-date">
              Date
            </label>
            <input
              id="ex-date"
              type="date"
              className="input"
              value={f.date}
              onChange={(e) => changeDate(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="ex-paid">
              Paid by
            </label>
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
          <input
            type="checkbox"
            className="size-5 accent-brand-600"
            checked={f.isFixed}
            onChange={(e) => set("isFixed", e.target.checked)}
          />
        </label>

        <SplitEditor
          members={members}
          date={f.date}
          paidBy={f.paidBy}
          splitType={f.splitType}
          participants={f.participants}
          exact={f.exact}
          weights={f.weights}
          shares={split.shares}
          amount={amount}
          exactAssigned={exactAssigned(f)}
          currency={cur}
          isAdmin={isAdmin}
          allSelected={f.participants.length === eligible.length}
          onSplitType={(t) => set("splitType", t)}
          onToggle={togglePerson}
          onToggleAll={toggleAll}
          onExact={(id, v) => set("exact", { ...f.exact, [id]: v })}
          onWeight={(id, w) => set("weights", { ...f.weights, [id]: w })}
        />

        <textarea
          className="input h-auto min-h-[72px] py-2.5"
          placeholder="Notes (optional)"
          aria-label="Notes"
          value={f.notes}
          onChange={(e) => set("notes", e.target.value)}
          maxLength={300}
        />
      </div>
    </Sheet>
  );
}
