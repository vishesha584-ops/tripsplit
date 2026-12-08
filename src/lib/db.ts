"use client";
// All Firestore writes live here. Concurrency strategy:
//  * Every entity (stop, expense, member, payment) is its own document, so two people editing
//    different things never touch the same document.
//  * Edits are field-level updates (updateDoc), never whole-document overwrites.
//  * Stop order uses fractional index keys: inserting/reordering writes ONLY the moved stop.
//  * Expense edits run in a transaction with an optimistic `version` check: if someone else saved
//    first, the edit is rejected with a ConflictError instead of silently overwriting their change.
//  * Joining, claiming a guest seat, role changes and closing a trip are transactions.
//
// The data layer is split by domain in lib/data/; import everything from here.
export { ConflictError, addDaysISO, colorFor, logActivity, todayISO, type Actor } from "./data/shared";
export * from "./data/trips";
export * from "./data/members";
export * from "./data/route";
export * from "./data/expenses";
export * from "./data/payments";
export * from "./data/polls";
export * from "./data/plans";
