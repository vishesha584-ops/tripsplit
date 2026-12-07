"use client";
import { createContext, useContext } from "react";
import type { Expense } from "@/lib/types";

export interface TripUICtx {
  openExpense: (e?: Expense | null, preset?: Partial<Expense>) => void;
  openShare: () => void;
}
export const TripUI = createContext<TripUICtx | null>(null);
export const useTripUI = () => {
  const c = useContext(TripUI);
  if (!c) throw new Error("useTripUI outside trip layout");
  return c;
};
