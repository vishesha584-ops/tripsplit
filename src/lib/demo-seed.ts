"use client";
// The demo trip: the problem statement's sample scenario, pre-filled so a judge can try every
// feature at once. Dates are set relative to today so the trip is always "in progress" (Day 5 of 6).
import { collection, doc, writeBatch, type Firestore } from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { addDaysISO, colorFor, createPoll, createTrip, todayISO, type Actor } from "./db";
import { splitEqual } from "./engine";
import { db } from "./firebase";
import type { Activity, Category, DayPlan, Expense, Member, Stop, TravelMode } from "./types";

const sub = (d: Firestore, tripId: string, name: string) => collection(d, "trips", tripId, name);

export async function createDemoTrip(actor: Actor) {
  const start = addDaysISO(todayISO(), -4); // Day 5 of 6 is today
  const day = (n: number) => addDaysISO(start, n - 1);
  const { tripId, memberId: aman } = await createTrip(
    {
      name: "Rajasthan Trip",
      origin: "Delhi",
      destination: "Udaipur",
      startDate: day(1),
      endDate: day(6),
      currency: "INR",
    },
    actor,
    { demo: true },
  );
  const d = db();
  const b = writeBatch(d);
  const mk = (name: string, joinDate: string, interests: string[]) => {
    const ref = doc(sub(d, tripId, "members"));
    b.set(ref, {
      name,
      uid: null,
      role: "member",
      joinedAt: new Date(`${joinDate}T10:00:00`).getTime(),
      joinDate,
      lastDate: null,
      colorIdx: colorFor(ref.id),
      interests,
    } satisfies Omit<Member, "id">);
    return ref.id;
  };
  // Their picks for "Explore along the route", so the demo shows a real group mix.
  const riya = mk("Riya", day(1), ["nature", "photography", "food"]);
  const karan = mk("Karan", day(1), ["adventure", "nature", "nightlife"]);
  const neha = mk("Neha", day(4), ["heritage", "food", "shopping"]);

  let prev: string | null = null;
  const stops: [string, TravelMode | null, string | null, string | null, string, number, number][] = [
    ["Delhi", null, null, `${day(1)}T06:00`, "Meet at New Delhi station, Gate 1", 28.6139, 77.209],
    [
      "Jaipur",
      "train",
      `${day(1)}T10:30`,
      `${day(3)}T09:00`,
      "Hawa Mahal, Amber Fort, dinner at Chokhi Dhani",
      26.9124,
      75.7873,
    ],
    ["Ajmer", "car", `${day(3)}T11:30`, `${day(3)}T17:00`, "Added on Day 3. Ajmer Sharif Dargah", 26.4499, 74.6399],
    [
      "Pushkar",
      "car",
      `${day(3)}T18:00`,
      `${day(5)}T08:00`,
      "Neha joins here. Camel safari, Brahma temple",
      26.4877,
      74.5578,
    ],
    ["Udaipur", "bus", `${day(5)}T14:00`, `${day(6)}T20:00`, "City Palace, Lake Pichola boat ride", 24.5854, 73.7125],
  ];
  for (const [name, mode, arrival, departure, notes, lat, lng] of stops) {
    const order: string = generateKeyBetween(prev, null);
    prev = order;
    b.set(doc(sub(d, tripId, "stops")), {
      name,
      order,
      modeFromPrev: mode,
      arrival,
      departure,
      stayNote: null,
      notes,
      lat,
      lng,
      placeLabel: "Rajasthan, India",
      leg: null,
      updatedAt: Date.now(),
      updatedBy: actor.name,
    } satisfies Omit<Stop, "id">);
  }

  const now = Date.now();
  const exp = (
    title: string,
    rupees: number,
    category: Category,
    date: string,
    paidBy: string,
    participants: string[],
    isFixed = false,
    exact?: Record<string, number>,
  ) => {
    const amount = rupees * 100;
    const shares = exact
      ? Object.fromEntries(Object.entries(exact).map(([k, v]) => [k, v * 100]))
      : splitEqual(amount, participants, paidBy);
    b.set(doc(sub(d, tripId, "expenses")), {
      title,
      amount,
      category,
      date,
      paidBy,
      splitType: exact ? "exact" : "equal",
      participants,
      shares,
      weights: null,
      isFixed,
      createdBy: actor.uid,
      createdAt: now,
      updatedAt: now,
      updatedBy: actor.name,
      version: 1,
    } satisfies Omit<Expense, "id">);
  };
  const trio = [aman, riya, karan];
  const all = [aman, riya, karan, neha];
  exp("Jaipur hotel booking", 9000, "stay", day(1), aman, trio, true);
  exp("Delhi → Jaipur train tickets", 2550, "transport", day(1), aman, trio, true);
  exp("Dinner at Chokhi Dhani", 2400, "food", day(2), riya, trio);
  exp("Amber Fort entry + guide", 1350, "activities", day(2), karan, trio);
  exp("Cab Jaipur → Ajmer → Pushkar", 3200, "transport", day(3), aman, trio, true);
  exp("Scooter rental", 1200, "transport", day(4), karan, all);
  exp("Camel safari", 2000, "activities", day(4), riya, all);
  exp("Pushkar cafe brunch", 1180, "food", day(4), neha, all);
  exp("Bandhani shopping", 1700, "shopping", day(5), riya, [riya, neha], false, { [riya]: 1100, [neha]: 600 });
  exp("Bus to Udaipur", 1600, "transport", day(5), karan, all, true);
  exp("Lake Pichola boat ride", 1400, "activities", day(5), neha, all);

  for (const [by, t, kind, ago] of [
    [actor.name, "added Riya, Karan and Neha", "member", 6],
    [actor.name, "added stop Ajmer between Jaipur and Pushkar", "route", 4],
    ["Neha", "joined the trip (charged from Day 4)", "member", 3],
  ] as const) {
    b.set(doc(sub(d, tripId, "activity")), { text: t, kind, by, at: now - ago * 3600_000 } satisfies Omit<
      Activity,
      "id"
    >);
  }
  // A day-by-day plan; days already behind us are ticked off.
  for (const [n, time, title, done] of [
    [1, "12:30", "Lunch at LMB, Johari Bazaar", true],
    [1, "17:30", "Hawa Mahal at sunset", true],
    [1, "20:00", "Dinner at Chokhi Dhani", true],
    [2, "09:00", "Amber Fort (go early, beat the heat)", true],
    [2, "13:30", "City Palace and Jantar Mantar", true],
    [2, null, "Block-print shopping at Bapu Bazaar", true],
    [3, "12:30", "Ajmer Sharif Dargah", true],
    [3, "19:00", "Evening aarti at Pushkar ghats", true],
    [4, "06:30", "Sunrise camel safari", true],
    [4, "16:00", "Savitri Temple hill walk", false],
    [5, "16:30", "Lake Pichola boat ride", false],
    [5, "19:30", "Dinner at Ambrai Ghat", false],
    [6, "10:00", "City Palace, Udaipur", false],
    [6, "19:00", "Dharohar dance show at Bagore ki Haveli", false],
  ] as const) {
    b.set(doc(sub(d, tripId, "plans")), {
      date: day(n),
      time,
      title,
      note: null,
      stopId: null,
      done,
      createdBy: n % 2 ? "Riya" : actor.name || "Aman",
      createdAt: now - (7 - n) * 3600_000,
    } satisfies Omit<DayPlan, "id">);
  }
  // Rename creator for the story while keeping their real account linked.
  b.update(doc(sub(d, tripId, "members"), aman), { name: actor.name || "Aman" });
  await b.commit();
  // An open group decision, so the demo shows live polls.
  await createPoll(
    tripId,
    "Dinner tonight in Udaipur?",
    ["Lakeside at Ambrai Ghat", "Street food near Hathi Pol", "Rooftop at the hotel"],
    actor,
  ).catch(() => {});
  return tripId;
}
