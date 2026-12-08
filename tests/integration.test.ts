// Runs the real data layer (src/lib/db.ts) as two users against the Firebase emulator + security rules.
// Start the emulator first:  npx firebase-tools emulators:start --only firestore,auth --project demo-tripsplit
// Then:                      npm run test:integration
import { beforeAll, describe, expect, it, vi } from "vitest";
import type * as DbMod from "../src/lib/db";
import type * as DemoMod from "../src/lib/demo-seed";
import type * as FbMod from "../src/lib/firebase";

process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR = "1";

type Client = { db: typeof DbMod; demo: typeof DemoMod; fb: typeof FbMod; uid: string; name: string };

async function client(name: string): Promise<Client> {
  vi.resetModules();
  (globalThis as { __tripsplitAppName?: string }).__tripsplitAppName = `user-${name}-${Math.random()}`;
  const fb = await import("../src/lib/firebase");
  const db = await import("../src/lib/db");
  const demo = await import("../src/lib/demo-seed");
  const { signInAnonymously } = await import("firebase/auth");
  const cred = await signInAnonymously(fb.auth());
  return { db, demo, fb, uid: cred.user.uid, name };
}

const actor = (c: Client) => ({ uid: c.uid, name: c.name });

describe("TripSplit against the emulator", () => {
  let aman: Client, riya: Client, neha: Client, stranger: Client;
  let tripId: string;

  beforeAll(async () => {
    aman = await client("Aman");
    riya = await client("Riya");
    neha = await client("Neha");
    stranger = await client("Stranger");
  }, 30000);

  it("creates a trip and lets others join by code", async () => {
    const r = await aman.db.createTrip(
      {
        name: "Rajasthan",
        origin: "Delhi",
        destination: "Udaipur",
        startDate: "2026-01-01",
        endDate: "2026-01-06",
        currency: "INR",
      },
      actor(aman),
    );
    tripId = r.tripId;
    expect(r.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(await riya.db.resolveJoinCode(r.code)).toBe(tripId);
    await riya.db.joinTrip(tripId, actor(riya));
    await neha.db.joinTrip(tripId, actor(neha));
    // joining twice is a no-op
    expect((await riya.db.joinTrip(tripId, actor(riya))).already).toBe(true);
  });

  it("blocks non-members from reading expenses and from adding them", async () => {
    const { collection, getDocs, doc, setDoc } = await import("firebase/firestore");
    await expect(getDocs(collection(stranger.fb.db(), "trips", tripId, "expenses"))).rejects.toThrow();
    await expect(
      setDoc(doc(collection(stranger.fb.db(), "trips", tripId, "expenses")), { title: "hack", amount: 1, version: 1 }),
    ).rejects.toThrow();
  });

  it("blocks non-admins from admin actions", async () => {
    await expect(riya.db.setTripStatus(tripId, "closed", actor(riya))).rejects.toThrow();
    const { doc, updateDoc } = await import("firebase/firestore");
    await expect(updateDoc(doc(riya.fb.db(), "trips", tripId), { name: "Riya's trip" })).rejects.toThrow();
  });

  it("detects a concurrent edit instead of silently overwriting it", async () => {
    const { collection, getDocs } = await import("firebase/firestore");
    const members = (await getDocs(collection(aman.fb.db(), "trips", tripId, "members"))).docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));
    const a = members.find((m) => (m as { uid?: string }).uid === aman.uid)!.id;
    const r = members.find((m) => (m as { uid?: string }).uid === riya.uid)!.id;
    const base = {
      title: "Dinner",
      amount: 240000,
      category: "food" as const,
      date: "2026-01-02",
      paidBy: r,
      splitType: "equal" as const,
      participants: [a, r],
      shares: { [a]: 120000, [r]: 120000 },
      isFixed: false,
    };
    const id = await riya.db.addExpense(tripId, base, actor(riya), "Riya", "₹2,400");
    // Both open the expense at version 1 and save different changes at the same time.
    const results = await Promise.allSettled([
      aman.db.updateExpense(tripId, id, 1, { ...base, title: "Dinner (Aman)" }, actor(aman)),
      riya.db.updateExpense(tripId, id, 1, { ...base, title: "Dinner (Riya)" }, actor(riya)),
    ]);
    const ok = results.filter((x) => x.status === "fulfilled").length;
    const conflicts = results.filter(
      (x) => x.status === "rejected" && (x.reason as Error).name === "ConflictError",
    ).length;
    expect(ok).toBe(1);
    expect(conflicts).toBe(1);
  });

  it("rejects splits that don't add up", async () => {
    await expect(
      aman.db.addExpense(
        tripId,
        {
          title: "Bad",
          amount: 1000,
          category: "food",
          date: "2026-01-02",
          paidBy: "x",
          splitType: "exact",
          participants: ["x"],
          shares: { x: 999 },
          isFixed: false,
        },
        actor(aman),
        "x",
        "₹10",
      ),
    ).rejects.toThrow(/add up/);
  });

  it("inserts a stop between two others with a single write, same order for everyone", async () => {
    const { collection, getDocs } = await import("firebase/firestore");
    const load = async (c: Client) =>
      c.db.sortStops(
        (await getDocs(collection(c.fb.db(), "trips", tripId, "stops"))).docs.map(
          (d) => ({ id: d.id, ...d.data() }) as never,
        ),
      );
    let stops = await load(aman);
    await aman.db.addStop(
      tripId,
      stops[0].order,
      stops[1].order,
      { name: "Jaipur", modeFromPrev: "train" },
      actor(aman),
    );
    stops = await load(riya);
    // Two people insert between Delhi and Jaipur at the same moment
    await Promise.all([
      riya.db.addStop(tripId, stops[0].order, stops[1].order, { name: "Neemrana", modeFromPrev: "car" }, actor(riya)),
      neha.db.addStop(tripId, stops[1].order, stops[2].order, { name: "Ajmer", modeFromPrev: "car" }, actor(neha)),
    ]);
    const a = (await load(aman)).map((s) => s.name);
    const n = (await load(neha)).map((s) => s.name);
    expect(a).toEqual(n);
    expect(a).toEqual(["Delhi", "Neemrana", "Jaipur", "Ajmer", "Udaipur"]);
  });

  it("polls: simultaneous votes all count, and nobody can change someone else's vote", async () => {
    const { doc, getDoc, updateDoc } = await import("firebase/firestore");
    const pollId = await riya.db.createPoll(tripId, "Dinner?", ["Lake", "Street food"], actor(riya));
    const snap = await getDoc(doc(aman.fb.db(), "trips", tripId, "polls", pollId));
    const [lake, street] = (snap.data() as { options: { id: string }[] }).options.map((o) => o.id);
    // Three people vote at the same moment: field-level writes, none lost.
    await Promise.all([
      aman.db.votePoll(tripId, pollId, lake, actor(aman)),
      riya.db.votePoll(tripId, pollId, street, actor(riya)),
      neha.db.votePoll(tripId, pollId, lake, actor(neha)),
    ]);
    const votes = (await getDoc(doc(aman.fb.db(), "trips", tripId, "polls", pollId))).data()!.votes as Record<
      string,
      string
    >;
    expect(votes).toEqual({ [aman.uid]: lake, [riya.uid]: street, [neha.uid]: lake });
    // Aman can't change Riya's vote, and a stranger can't vote at all.
    await expect(
      updateDoc(doc(aman.fb.db(), "trips", tripId, "polls", pollId), { [`votes.${riya.uid}`]: lake }),
    ).rejects.toThrow();
    await expect(stranger.db.votePoll(tripId, pollId, lake, actor(stranger))).rejects.toThrow();
    // Only the asker (or an admin) closes it; then votes are frozen.
    await expect(
      neha.db.setPollClosed(tripId, { id: pollId, question: "Dinner?" } as never, true, actor(neha)),
    ).rejects.toThrow();
    await riya.db.setPollClosed(tripId, { id: pollId, question: "Dinner?" } as never, true, actor(riya));
    await expect(neha.db.votePoll(tripId, pollId, street, actor(neha))).rejects.toThrow();
  });

  it("stores a foreign-currency expense with its locked rate", async () => {
    const { collection, getDocs, doc, getDoc } = await import("firebase/firestore");
    const members = (await getDocs(collection(aman.fb.db(), "trips", tripId, "members"))).docs.map((d) => ({
      id: d.id,
      ...(d.data() as { uid?: string }),
    }));
    const a = members.find((m) => m.uid === aman.uid)!.id;
    const r = members.find((m) => m.uid === riya.uid)!.id;
    const { convertMinor } = await import("../src/lib/money");
    const amount = convertMinor(4500, 93_155_299); // $45.00
    const id = await aman.db.addExpense(
      tripId,
      {
        title: "Museum",
        amount,
        category: "activities",
        date: "2026-01-03",
        paidBy: a,
        splitType: "equal",
        participants: [a, r],
        shares: { [a]: amount - Math.floor(amount / 2), [r]: Math.floor(amount / 2) },
        isFixed: false,
        fx: { currency: "USD", amount: 4500, rateMicro: 93_155_299 },
      },
      actor(aman),
      "Aman",
      "₹4,191.99",
    );
    const saved = (await getDoc(doc(riya.fb.db(), "trips", tripId, "expenses", id))).data()!;
    expect(saved.amount).toBe(419199);
    expect(saved.fx).toEqual({ currency: "USD", amount: 4500, rateMicro: 93_155_299 });
  });

  it("day plans: members add and tick off together; outsiders can't", async () => {
    const { collection, getDocs, doc, updateDoc } = await import("firebase/firestore");
    await riya.db.addDayPlan(tripId, { date: "2026-01-02", time: "09:00", title: "Amber Fort" }, actor(riya));
    await neha.db.addDayPlan(tripId, { date: "2026-01-02", time: null, title: "Bapu Bazaar" }, actor(neha));
    const rows = (await getDocs(collection(aman.fb.db(), "trips", tripId, "plans"))).docs;
    expect(rows.map((d) => d.data().title).sort()).toEqual(["Amber Fort", "Bapu Bazaar"]);
    // Two people tick different items at the same time: both stick.
    await Promise.all(rows.map((d, i) => (i ? aman : riya).db.updateDayPlan(tripId, d.id, { done: true })));
    const after = (await getDocs(collection(neha.fb.db(), "trips", tripId, "plans"))).docs.map((d) => d.data().done);
    expect(after).toEqual([true, true]);
    await expect(
      stranger.db.addDayPlan(tripId, { date: "2026-01-02", time: null, title: "spam" }, actor(stranger)),
    ).rejects.toThrow();
    // Only the plan fields can change (no rewriting who added it).
    await expect(
      updateDoc(doc(riya.fb.db(), "trips", tripId, "plans", rows[0].id), { createdBy: "someone else" }),
    ).rejects.toThrow();
  });

  it("locks expenses once the admin closes the trip", async () => {
    await aman.db.setTripStatus(tripId, "closed", actor(aman));
    await expect(
      riya.db.addExpense(
        tripId,
        {
          title: "Late",
          amount: 100,
          category: "food",
          date: "2026-01-03",
          paidBy: "x",
          splitType: "equal",
          participants: ["x"],
          shares: { x: 100 },
          isFixed: false,
        },
        actor(riya),
        "x",
        "₹1",
      ),
    ).rejects.toThrow();
  });

  it("seeds the demo trip", async () => {
    const id = await aman.demo.createDemoTrip(actor(aman));
    const { collection, getDocs } = await import("firebase/firestore");
    const ex = await getDocs(collection(aman.fb.db(), "trips", id, "expenses"));
    expect(ex.size).toBe(11);
  });
});
