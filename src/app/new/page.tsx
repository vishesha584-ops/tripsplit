"use client";
import { ArrowLeft, Flag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth";
import { Logo } from "@/components/brand";
import { SetupNotice } from "@/components/setup-notice";
import { PlaceInput, type PlaceValue } from "@/components/place-input";
import { Spinner } from "@/components/ui";
import { addDaysISO, createTrip, todayISO } from "@/lib/db";
import { firebaseConfigured } from "@/lib/firebase";
import { CURRENCIES } from "@/lib/money";

export default function NewTripPage() {
  if (!firebaseConfigured) return <SetupNotice />;
  return <NewTripGate />;
}

// Default dates depend on "today", so the form only renders in the browser once signed in.
function NewTripGate() {
  const { user } = useAuth();
  if (!user)
    return (
      <div className="flex flex-1 items-center justify-center py-24 text-brand-600">
        <Spinner className="size-7" />
      </div>
    );
  return <NewTrip />;
}

function NewTrip() {
  const router = useRouter();
  const { user, name, setName } = useAuth();
  const [f, setF] = useState({
    you: name,
    name: "",
    startDate: todayISO(),
    endDate: addDaysISO(todayISO(), 4),
    currency: "INR",
  });
  const [origin, setOrigin] = useState<PlaceValue>({ name: "", lat: null, lng: null, label: null });
  const [dest, setDest] = useState<PlaceValue>({ name: "", lat: null, lng: null, label: null });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return toast.error("Still signing you in, try again in a second");
    if (f.endDate < f.startDate) return toast.error("End date must be after the start date");
    setBusy(true);
    try {
      const you = (f.you || name).trim();
      if (you !== name) await setName(you);
      const { tripId } = await createTrip(
        {
          name: f.name.trim(),
          origin: origin.name.trim(),
          destination: dest.name.trim(),
          startDate: f.startDate,
          endDate: f.endDate,
          currency: f.currency,
        },
        { uid: user.uid, name: you },
        { originPlace: origin, destinationPlace: dest },
      );
      toast.success("Trip created! Share the invite link with your group.");
      router.push(`/trip/${tripId}?invite=1`);
    } catch (err) {
      toast.error((err as Error).message || "Could not create trip");
      setBusy(false);
    }
  };

  return (
    <div className="flex-1">
      <header className="mx-auto flex h-16 max-w-2xl items-center gap-3 px-4">
        <Link href="/" className="btn-ghost btn-sm !px-2" aria-label="Back">
          <ArrowLeft className="size-5" />
        </Link>
        <Logo small />
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-4 pb-16 outline-none">
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight">Create a trip</h1>
        <p className="mt-1 text-ink-2">You’ll be the trip admin. Add stops, people and expenses next.</p>
        <form onSubmit={submit} className="mt-6 space-y-5 card p-5 sm:p-6">
          <div>
            <label className="label" htmlFor="you">
              Your name
            </label>
            <input
              id="you"
              className="input"
              required
              placeholder="e.g. Aman"
              value={f.you}
              onChange={set("you")}
              maxLength={40}
            />
          </div>
          <div>
            <label className="label" htmlFor="name">
              Trip name
            </label>
            <input
              id="name"
              className="input"
              required
              placeholder="Rajasthan Trip"
              value={f.name}
              onChange={set("name")}
              maxLength={60}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="origin">
                Origin
              </label>
              <PlaceInput id="origin" required value={origin} onChange={setOrigin} placeholder="Delhi" />
            </div>
            <div>
              <label className="label" htmlFor="dest">
                Destination
              </label>
              <PlaceInput
                id="dest"
                required
                value={dest}
                onChange={setDest}
                near={origin.lat !== null ? { lat: origin.lat, lng: origin.lng! } : null}
                placeholder="Udaipur"
                icon={<Flag className="size-4" />}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="start">
                Start date
              </label>
              <input
                id="start"
                type="date"
                className="input"
                required
                value={f.startDate}
                onChange={set("startDate")}
              />
            </div>
            <div>
              <label className="label" htmlFor="end">
                End date
              </label>
              <input
                id="end"
                type="date"
                className="input"
                required
                min={f.startDate}
                value={f.endDate}
                onChange={set("endDate")}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="cur">
              Base currency
            </label>
            <select id="cur" className="input" value={f.currency} onChange={set("currency")}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <button className="btn-primary h-12 w-full text-[15px]" disabled={busy}>
            {busy && <Spinner />} Create trip
          </button>
        </form>
      </main>
    </div>
  );
}
