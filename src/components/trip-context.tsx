"use client";
// Real-time trip state. One onSnapshot listener per collection: any change by any member
// streams to every open device within ~100ms. Pending (local, unsynced) writes are flagged.
import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { db } from "@/lib/firebase";
import { sortStops } from "@/lib/db";
import type { Activity, DayPlan, Expense, Member, Payment, Poll, Stop, Trip } from "@/lib/types";
import { useAuth } from "./auth";

export interface TripState {
  tripId: string;
  trip: Trip | null;
  members: Member[];
  stops: Stop[];
  expenses: Expense[];
  payments: Payment[];
  activity: Activity[];
  polls: Poll[];
  plans: DayPlan[];
  loading: boolean;
  error: string | null;
  notMember: boolean;
  notFound: boolean;
  pending: boolean; // local writes not yet confirmed by the server
  me: Member | null;
  isAdmin: boolean;
  memberById: Record<string, Member>;
}

const Ctx = createContext<TripState | null>(null);

export function TripProvider({ tripId, children }: { tripId: string; children: React.ReactNode }) {
  const { user } = useAuth();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [tripLoaded, setTripLoaded] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [stops, setStops] = useState<Stop[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [plans, setPlans] = useState<DayPlan[]>([]);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [pendingMap, setPendingMap] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const isMember = !!(user && trip?.memberUids?.includes(user.uid));

  // Trip header + members: readable by anyone with the link (so they can join).
  useEffect(() => {
    if (!user) return;
    const d = db();
    const unsubs = [
      onSnapshot(
        doc(d, "trips", tripId),
        { includeMetadataChanges: true },
        (s) => {
          setTripLoaded(true);
          if (!s.exists()) {
            setNotFound(true);
            setTrip(null);
            return;
          }
          setNotFound(false);
          setTrip({ id: s.id, ...(s.data() as Omit<Trip, "id">) });
          setPendingMap((p) => ({ ...p, trip: s.metadata.hasPendingWrites }));
        },
        (e) => {
          setTripLoaded(true);
          setError(e.message);
        },
      ),
      onSnapshot(
        collection(d, "trips", tripId, "members"),
        (s) => {
          setMembers(
            s.docs
              .map((x) => ({ id: x.id, ...(x.data() as Omit<Member, "id">) }))
              .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id))
              // Colour by join order so the first 8 people never share a colour.
              .map((m, i) => ({ ...m, colorIdx: i % 8 })),
          );
          setLoaded((l) => ({ ...l, members: true }));
        },
        () => setLoaded((l) => ({ ...l, members: true })),
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [tripId, user]);

  // Member-only collections, subscribed once we know we're in.
  useEffect(() => {
    if (!user || !isMember) return;
    const d = db();
    const sub = <T,>(name: string, q: ReturnType<typeof query>, set: (rows: T[]) => void) =>
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (s) => {
          set(s.docs.map((x) => ({ id: x.id, ...(x.data() as object) }) as T));
          setLoaded((l) => ({ ...l, [name]: true }));
          setPendingMap((p) => ({ ...p, [name]: s.metadata.hasPendingWrites }));
        },
        (e) => {
          setLoaded((l) => ({ ...l, [name]: true }));
          if (e.code !== "permission-denied") setError(e.message);
        },
      );
    const c = (n: string) => collection(d, "trips", tripId, n);
    const unsubs = [
      sub<Stop>("stops", query(c("stops")), (r) => setStops(sortStops(r))),
      sub<Expense>("expenses", query(c("expenses"), orderBy("date", "desc")), (r) =>
        setExpenses(r.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))),
      ),
      sub<Payment>("payments", query(c("payments"), orderBy("createdAt", "desc")), setPayments),
      sub<Activity>("activity", query(c("activity"), orderBy("at", "desc"), limit(60)), setActivity),
      sub<DayPlan>("plans", query(c("plans"), orderBy("date")), (r) =>
        setPlans(
          r.sort(
            (a, b) =>
              a.date.localeCompare(b.date) ||
              (a.time ?? "99").localeCompare(b.time ?? "99") ||
              a.createdAt - b.createdAt,
          ),
        ),
      ),
      sub<Poll>("polls", query(c("polls"), orderBy("createdAt", "desc"), limit(40)), setPolls),
    ];
    return () => unsubs.forEach((u) => u());
  }, [tripId, user, isMember]);

  const value = useMemo<TripState>(() => {
    const memberById = Object.fromEntries(members.map((m) => [m.id, m]));
    const me = members.find((m) => m.uid && m.uid === user?.uid) ?? null;
    const memberDataLoaded = loaded.stops && loaded.expenses && loaded.payments;
    return {
      tripId,
      trip,
      members,
      stops,
      expenses,
      payments,
      activity,
      polls,
      plans,
      loading: !user || !tripLoaded || (!notFound && !loaded.members) || (isMember && !memberDataLoaded),
      error,
      notMember: !!trip && !isMember,
      notFound,
      pending: Object.values(pendingMap).some(Boolean),
      me,
      isAdmin: !!(user && trip?.adminUids?.includes(user.uid)),
      memberById,
    };
  }, [
    tripId,
    trip,
    members,
    stops,
    expenses,
    payments,
    activity,
    polls,
    plans,
    loaded,
    error,
    isMember,
    notFound,
    pendingMap,
    user,
    tripLoaded,
  ]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTrip() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTrip outside TripProvider");
  return c;
}
