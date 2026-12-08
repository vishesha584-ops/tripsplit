"use client";
import clsx from "clsx";
import { CalendarDays, Check, MapPin, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { joinTrip } from "@/lib/db";
import { useAuth } from "./auth";
import { Logo } from "./brand";
import { useTrip } from "./trip-context";
import { Avatar, AvatarStack, Spinner, formatDay } from "./ui";

export function JoinGate() {
  const { trip, members } = useTrip();
  const { user, name, setName } = useAuth();
  const guests = members.filter((m) => !m.uid);
  const [claim, setClaim] = useState<string | "new">(guests.length ? "" : "new");
  const [val, setVal] = useState(name);
  const [busy, setBusy] = useState(false);
  if (!trip) return null;

  const go = async () => {
    if (!user) return;
    const display = claim === "new" ? val.trim() : (members.find((m) => m.id === claim)?.name ?? val);
    if (!display) return toast.error("Enter your name");
    setBusy(true);
    try {
      await setName(display);
      await joinTrip(trip.id, { uid: user.uid, name: display }, claim === "new" ? undefined : claim);
      toast.success(`Welcome to ${trip.name}!`);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-md px-4 py-8 outline-none">
      <Logo />
      <div className="mt-6 overflow-hidden card">
        <div className="bg-ink p-6 text-white">
          <p className="text-sm font-medium text-white/65">You’re invited to</p>
          <h1 className="mt-1 font-display text-3xl font-bold">{trip.name}</h1>
          <p className="mt-3 flex items-center gap-1.5 text-sm text-white/80">
            <MapPin className="size-4" /> {trip.origin} → {trip.destination}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-white/80">
            <CalendarDays className="size-4" /> {formatDay(trip.startDate)} – {formatDay(trip.endDate)}
          </p>
          <div className="mt-4">
            <AvatarStack members={members} max={6} />
          </div>
        </div>
        <div className="space-y-4 p-5">
          {trip.status === "closed" && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              This trip is closed. You can join to view the settlement.
            </p>
          )}
          {guests.length > 0 && (
            <div>
              <p className="label">Are you one of these people?</p>
              <div className="space-y-2">
                {guests.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setClaim(g.id)}
                    className={clsx(
                      "flex w-full items-center gap-3 rounded-xl border p-3 text-left transition",
                      claim === g.id ? "border-brand-500 bg-brand-50" : "border-line hover:bg-surface",
                    )}
                  >
                    <Avatar member={g} size={32} />
                    <span className="flex-1 font-semibold">{g.name}</span>
                    {claim === g.id && <Check className="size-5 text-brand-600" />}
                  </button>
                ))}
                <button
                  onClick={() => setClaim("new")}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-xl border p-3 text-left transition",
                    claim === "new" ? "border-brand-500 bg-brand-50" : "border-line hover:bg-surface",
                  )}
                >
                  <span className="flex size-8 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                    <UserPlus className="size-4" />
                  </span>
                  <span className="flex-1 font-semibold">I’m new to this trip</span>
                  {claim === "new" && <Check className="size-5 text-brand-600" />}
                </button>
              </div>
            </div>
          )}
          {claim === "new" && (
            <div>
              <label className="label" htmlFor="jn">
                Your name
              </label>
              <input
                id="jn"
                className="input"
                value={val}
                onChange={(e) => setVal(e.target.value)}
                placeholder="e.g. Neha"
                maxLength={40}
              />
              <p className="mt-2 text-xs text-ink-3">
                Your join time is recorded. You won’t be charged for expenses from before you joined.
              </p>
            </div>
          )}
          <button
            className="btn-primary h-12 w-full text-[15px]"
            disabled={busy || !claim || (claim === "new" && !val.trim())}
            onClick={go}
          >
            {busy && <Spinner />} Join trip
          </button>
          <Link href="/" className="btn-ghost w-full">
            Not now
          </Link>
        </div>
      </div>
    </main>
  );
}
