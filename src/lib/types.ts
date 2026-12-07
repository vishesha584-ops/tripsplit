import type { StopGuide } from "./stop-guide";

// Shared domain types. All money is stored as integer minor units (paise/cents)
// so that arithmetic is exact and splits always add up to the total.

export type Role = "admin" | "member";

export const TRAVEL_MODES = [
  "car",
  "bus",
  "train",
  "flight",
  "bike",
  "walk",
] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

export const CATEGORIES = [
  "stay",
  "food",
  "transport",
  "activities",
  "shopping",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type SplitType = "equal" | "exact" | "shares";

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  currency: string; // ISO 4217, e.g. INR
  joinCode: string;
  status: "open" | "closed";
  memberUids: string[]; // auth uids with access (used by security rules)
  adminUids: string[];
  createdBy: string;
  createdAt: number;
  closedAt: number | null;
  isDemo?: boolean;
}

export interface Member {
  id: string;
  name: string;
  uid: string | null; // null = guest member added by admin, can be claimed
  role: Role;
  joinedAt: number; // exact timestamp the person joined (recorded by system)
  joinDate: string; // YYYY-MM-DD: first trip day they are charged for
  lastDate: string | null; // YYYY-MM-DD: last trip day they are charged for (null = still on trip)
  colorIdx: number;
  upiId?: string | null;
  interests?: string[]; // kinds of experiences this person wants (lib/explore INTERESTS ids)
}

export interface Stop {
  id: string;
  name: string;
  order: string; // fractional index key - lets us insert/reorder by writing ONE doc
  modeFromPrev: TravelMode | null; // travel mode of the leg arriving at this stop
  arrival: string | null; // datetime-local string
  departure: string | null;
  stayNote: string | null; // free-text duration of stay if times unknown
  notes: string;
  lat?: number | null; // set when the place was picked from search or geocoded
  lng?: number | null;
  placeLabel?: string | null; // e.g. "Rajasthan, India"
  leg?: StopLeg | null; // cached route of the leg arriving at this stop (shared by all devices)
  guide?: StopGuide | null; // cached AI suggestions for this stop (shared by all devices)
  updatedAt: number;
  updatedBy: string;
}

export interface StopLeg {
  key: string;
  km: number;
  minutes: number;
  poly: string | null;
  source: "road" | "estimate";
}

export interface Expense {
  id: string;
  title: string;
  amount: number; // minor units
  category: Category;
  date: string; // YYYY-MM-DD
  paidBy: string; // member id
  splitType: SplitType;
  participants: string[]; // member ids
  shares: Record<string, number>; // memberId -> minor units owed (always sums to amount)
  weights?: Record<string, number> | null; // for "shares" split
  isFixed: boolean; // pre-booked / known-in-advance cost
  notes?: string;
  fx?: ExpenseFx | null; // set when paid in another currency; `amount` is already converted

  createdBy: string;
  createdAt: number;
  updatedAt: number;
  updatedBy: string;
  version: number; // optimistic concurrency token
}

/** A foreign-currency expense. The rate is locked when the expense is saved, so balances never drift. */
export interface ExpenseFx {
  currency: string; // what was actually paid, e.g. "USD"
  amount: number; // minor units in that currency
  rateMicro: number; // trip-currency units per 1 unit of `currency`, x 1,000,000 (integer)
}

/** Something the group plans to do on a day ("Amber Fort, 9:00"). Shared and live. */
export interface DayPlan {
  id: string;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM, or null for "any time"
  title: string;
  note: string | null;
  stopId: string | null; // where it happens, if known
  done: boolean;
  createdBy: string; // display name
  createdAt: number;
}

/** A group decision. Votes are keyed by auth uid so each person can only change their own vote. */
export interface Poll {
  id: string;
  question: string;
  options: { id: string; text: string }[];
  votes: Record<string, string>; // uid -> option id
  createdBy: string; // display name
  createdByUid: string;
  createdAt: number;
  closed: boolean;
}

export interface Payment {
  id: string;
  from: string; // member id
  to: string; // member id
  amount: number; // minor units
  createdAt: number;
  createdBy: string;
}

export interface Activity {
  id: string;
  text: string;
  kind: "expense" | "route" | "member" | "trip" | "payment";
  by: string; // display name
  at: number;
}
