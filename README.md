# TripSplit

[![CI](https://github.com/vishesha584-ops/tripsplit/actions/workflows/ci.yml/badge.svg)](https://github.com/vishesha584-ops/tripsplit/actions/workflows/ci.yml)

Plan a group trip together and split the costs fairly. TripSplit is a real-time, multi-user web app for multi-stop trips: everyone edits the same route and expense list live, people can join late or leave early, and when the trip closes the app produces a full cost analysis and the **fewest possible payments** to settle up.

Built for **GDG IIT Patna × Hack2Skill: TripSplit**.

- **Live demo:** https://tripsplit-pied.vercel.app
- **Source:** https://github.com/vishesha584-ops/tripsplit
- **Try it:** open the site and tap **Open the Rajasthan demo**. It pre-fills the sample scenario from the problem statement. Open the invite link in a second browser (or on your phone), claim "Neha", and watch changes sync live.

## Chosen vertical
**TripSplit: collaborative group trip planning and fair expense splitting.** The persona is a group of friends on a multi-stop trip, where people join late or leave early, pay for different things and want to settle up with as few payments as possible.

## Approach and logic
TripSplit acts as the group's **trip assistant**: it reads the trip's context (the route, each person's dates, who paid for what, the date and time now, the group's interests) and makes decisions from it, while every number involving money comes from deterministic code.

| Context it reads | Decision it makes |
|---|---|
| Each person's *charged from* day and last day | Who is included by default in each expense (late joiners aren't charged for days before they arrived) |
| Who paid what, and every split | Each person's net balance, and the **provably fewest payments** to settle everyone |
| The route, stop times and the clock | *Up next* with a countdown, where you are now, the day-by-day schedule and where you sleep each night |
| Stop order, distance and travel mode | Real road time and distance per leg, total time on the move |
| The group's interests, the stop and the time spent there | AI suggestions for places on the way and things to do in each town |
| Who has voted, what you owe | What Home shows you: polls waiting for your vote, payments you need to make |

Two rules guided the design: **AI suggests, code decides** (AI output never touches money), and **every change is live for everyone without overwriting anyone** (see [How simultaneous editing stays safe](#how-simultaneous-editing-stays-safe)).

## Assumptions
- One trip has one **base currency** (INR in the demo). Expenses paid in another currency are converted at a rate that is **locked when the expense is saved**, so later rate changes never move balances.
- Money is handled in the smallest unit (paise). When a split can't be exact, the payer absorbs the leftover paise.
- A person's trip days are whole calendar days (`charged from` to `last day`, inclusive). Joining with the link sets *charged from* to the day you join; admins can change it.
- Dates and times are entered and shown in the traveller's local time; the demo trip is set relative to today so it always looks "in progress".
- Settlement only needs to be paid once at the end, so it is computed on net balances. Groups of up to 16 people get the exact minimum; larger groups get a greedy plan with at most n−1 payments.
- Anyone with the invite link or code can join the trip; there is no account or password needed (anonymous sign-in). Admins can remove people and lock the trip.
- Maps, road times, place search and exchange rates come from free public services. If any of them is down, the app falls back (straight-line estimates, plain text places, a typed rate) instead of failing.
- AI is optional. Without an AI key every feature except suggestions still works.

## How it meets the evaluation criteria
- **Code quality:** strict TypeScript throughout, organised in layers so each file has one job:
  - `src/lib/` holds the logic as **pure functions with no UI or database code**: the money engine, the expense form rules, the itinerary, route and analytics maths, formatting. Each has its own unit tests.
  - `src/lib/data/` is the data layer, split by domain (trips, members, route, expenses, payments, polls, plans) behind one import, `@/lib/db`.
  - `src/components/` are small React components grouped by feature (`expense/`, `route/`, `day/`, `people/`, `explore/`, `insights/`, `polls-ui/`); pages only wire them together.
  - **Prettier** formats everything and a **strict ESLint config** (no `any`, no unused code, `===` only, consistent type imports, no stray `console.log`) runs with the type check and `prettier --check` on every push in [CI](.github/workflows/ci.yml).
- **Security:** Firestore security rules enforce membership, roles, per-person poll votes, version checks on expenses and locking of closed trips on the server. AI keys stay server-side; the AI routes verify the Firebase ID token, validate input and output with Zod, cap and clamp every input and rate-limit each user (12 requests per 10 minutes); internal errors never reach the client. A **Content-Security-Policy** allow-lists exactly the services the app uses, alongside HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy` (`next.config.ts`). The CSV export neutralises spreadsheet formulas in expense titles (CSV injection).
- **Efficiency:** field-level writes, one document per item, and live listeners instead of polling. Road routes and AI answers are computed once and cached in Firestore for the whole group. External calls are debounced with timeouts. The service worker caches the app shell.
- **Testing:** 91 unit tests (95% line coverage of the logic) and 11 integration tests, run by GitHub Actions on every push (typecheck, lint, format check, unit tests with coverage, integration tests, build).
  - *Money and planning logic:* splits, rounding, late joiners, circular debts, minimal settlement, the problem statement's scenario, the expense form's rules (all three split types, foreign currency), the itinerary and day schedule, route totals, trip analytics, poll counting and the CSV export (`npm run test:coverage`).
  - *External services with a fake network:* place search, geocoding, road routes and exchange rates, including every fallback when a service is down.
  - *AI routes:* sign-in required, rate limit, input caps, suggestions for stops that don't exist are dropped, Gemini falls back to the next free model, internal errors never leak to the client.
  - *Integration:* two real users hit the Firebase emulator at the same time: simultaneous edits, version conflicts, poll votes, closed trips and the security rules.
- **Accessibility:** a *Skip to content* link and landmarks on every page, labelled controls (icon buttons included), `aria-pressed` on toggles, `aria-current` on navigation, live regions for sync status and AI results, dialogs that take and return focus and close with Escape, keyboard drag-and-drop with up/down buttons as an alternative, visible focus rings, `prefers-reduced-motion` respected, and WCAG AA contrast. An axe-core scan of all ten screens reports zero violations.

## Features

### Core (problem statement §4)
| Area | What you get |
|---|---|
| Trips & groups | Create a trip (name, origin, destination, dates, base currency). Invite people with a **share link, 6-character join code, QR code, WhatsApp or the native share sheet**. The **exact join time is recorded**. Admin and Member roles. |
| Late joiners & leavers | Each person has a *charged from* day and an optional *last day*. They are left out of expenses outside those days by default. An **admin can explicitly include** them; the expense list marks those overrides. |
| Route | Origin, destination and any number of stops. **Add, edit, delete, drag-to-reorder, and insert between any two stops.** Each leg has its own mode (car/cab, bus, train, flight, bike, walk). Each stop has arrival/departure times, a stay length worked out from them, and notes. |
| Expenses | Title, amount, 6 categories, date, payer, split among selected people. **Equal**, **exact amounts** and **by shares** splits. **Pre-booked / fixed costs** can be added before the trip. Rounding to the paisa always adds up to the total. |
| Live balances | Running net balance for everyone (Money → Settle up), plus a **day slider** to see balances *as of any day of the trip*. |
| End-of-trip analysis | Total cost, average per person, biggest day, category chart, day-wise chart, **paid vs. share of costs** chart + table, and a minimised settlement plan. Closing the trip locks expenses (enforced by the database rules). |
| Real-time collaboration | Every screen streams live from Firestore. A sync indicator shows *Live*, *Syncing…* or *Offline*. |

### Extra features
1. **Route map with real road times.** An interactive map of the whole route: numbered stops, legs drawn in their travel-mode colour, real road routes for car, bus, two-wheeler and walking legs, and dashed arcs for train and flight. Every leg chip shows its time and distance (e.g. *Car · 1h 43m, 133 km*), and the route header shows the trip total. Changing a stop or mode updates the map for everyone.
2. **Place search when adding stops.** Type "Pushk…" and pick *Pushkar, Rajasthan*. Suggestions are biased towards the neighbouring stop, so the right Ajmer is found.
3. **AI guide for every stop (Google Gemini, free tier).** Open *Places, food and tips* on any stop for 3–5 sights (with time needed), local food to try and practical tips, tailored to the group's time there and the stops before and after. One tap adds a sight to the stop's notes. The guide is generated once and cached on the stop, so the whole group shares it; it shows *Refresh* if the stop changes. **Suggestions only: the AI never touches expenses or the settlement.**
4. **Explore along the route, matched to the group's vibe (AI).** Each person picks the kinds of experiences they want (nature, adventure, history and heritage, spiritual, food, wildlife, relaxing, nightlife, shopping, photo spots, offbeat). The group's mix, with how many people want each, goes to the AI, which suggests 4–6 real places *on the way* between stops or *near* a stop, each with why it fits, time needed, detour and which interests it serves. One tap adds an on-the-way place as a new stop in the right spot (the map and leg times update for everyone), or adds a nearby place to that stop's notes. Results are shared by the whole group and marked out of date when the route or picks change. The stop guide also leans towards the group's interests.
5. **Home that shows only what matters.** A boarding-pass card with the route line (each leg's travel mode), stops, distance, nights and people, plus *your* balance and the group's spend. Below it: *Up next* (the next departure, arrival or plan, with a live countdown and where you are now), any poll waiting for your vote, what you need to pay, and the latest spending.
6. **Day-by-day itinerary.** Plan → *Day by day* turns the route into a daily plan: leave/arrive times, each leg's mode and travel time, full days at a stop, where you sleep each night, who joins or leaves that day, and what was spent. The route part is derived from the stops, people and expenses, so there's nothing extra to maintain. Tap a day to open its full schedule: add your own plans with a time (shared live with the group), get AI ideas for the town you're in and add them to the day in one tap, and see or add that day's expenses.
7. **Live polls.** *Decide together* in Group: ask a question with 2–6 options and watch votes arrive live, with who voted for what. Polls waiting for your vote appear on Home (vote right there) and as a dot on the Group tab. Each vote is its own field keyed by your account, so simultaneous votes never overwrite each other, and the security rules stop anyone changing someone else's vote; only the asker or an admin can close a poll.
8. **Multi-currency expenses.** Pay in USD, EUR, AED, THB and 16 more: pick the currency, today's rate fills in (free [ExchangeRate-API](https://www.exchangerate-api.com) open endpoint) and stays editable, and the converted amount is what gets split. The rate is **locked into the expense** as an integer (rate × 10⁶) and converted with exact integer maths, so balances never shift when rates move. The list shows both amounts (*₹4,191.99, paid $45*); the CSV includes the original amount and rate.
9. **Settle up on WhatsApp.** Money → *Settle up* shows what you owe or get back in one big number, lets you pay by UPI, and shares the whole plan (who pays whom, amounts, UPI IDs, trip link) to the group's WhatsApp in one tap.
10. **Installable app (PWA).** *Install* in the header (Android/desktop) or *Add to Home Screen* instructions on iPhone. It opens full screen with its own icon, and a service worker keeps the app shell available with no signal; expenses added offline sync through Firestore's offline cache. Money data is never served from the service worker cache.
11. **UPI settle-up.** Add your UPI ID and others get a *Pay via UPI* button with the amount pre-filled (`upi://pay` deep link).
12. **Mark as paid / undo.** Record settlement payments; balances and the plan update for everyone.
13. **Live activity feed.** "Riya added Dinner · ₹2,400", "Aman moved Ajmer in the route", and so on.
14. **Edit-conflict protection.** If someone saves an expense you're editing, you're warned and can *load their version* or *keep yours*. Nothing is overwritten silently.
15. **Guest members and claiming seats.** Admins can add friends who don't use the app. When those friends open the invite link they can claim their name and history.
16. **Balances over time.** A slider replays running balances day by day.
17. **Offline-first.** Firestore's persistent cache lets you add expenses with no signal; they sync when you reconnect.
18. **CSV export and print/PDF** of the summary.
19. **Search and filters** on expenses (category, "involving me"), grouped by trip day with daily totals and *your share* on every row.
20. **Mobile-first UI** with five tabs (Home, Plan, Expenses, Money, Group), bottom sheets and a quick-add expense button; adding an expense is amount → title → done.

## Tech stack
- **Next.js 16** (App Router, React 19, TypeScript) + **Tailwind CSS v4**
- **Firebase**: Cloud Firestore (real-time listeners, transactions, offline cache), Firebase Auth (anonymous; Google sign-in optional), security rules
- **Google Gemini API** (`@google/genai`, free tier) for the AI stop guide, with optional Claude (`@anthropic-ai/sdk`), **Recharts** for charts, **Leaflet** for the map, **dnd-kit** for drag-to-reorder, **fractional-indexing** for conflict-free ordering, lucide icons, sonner toasts, qrcode.react
- **Vitest** for unit tests and emulator-backed integration tests
- Open-source libraries used (declared per hackathon rules): next, react, firebase, @google/genai, @anthropic-ai/sdk, zod, jose, recharts, leaflet, @dnd-kit/*, fractional-indexing, lucide-react, sonner, qrcode.react, clsx, nanoid, vitest, firebase-tools, playwright-core (screenshots only). Started from `create-next-app`.

## External services (free, no API keys) and failure handling
| Service | Used for | If it fails |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) tiles + [Leaflet](https://leafletjs.com) | Route map | A message is shown; the route list keeps working |
| [Photon](https://photon.komoot.io) (OSM data) | Place suggestions when adding stops | The field works as plain text; the stop is saved without a pin and geocoded later |
| [FOSSGIS OSRM](https://routing.openstreetmap.de) | Road route, time and distance per leg | Falls back to a straight-line estimate (marked "≈") |
| [ExchangeRate-API](https://www.exchangerate-api.com) open endpoint (`open.er-api.com`) | Today's rate when an expense is paid in another currency | You type the rate yourself (from your bank or card); saving works either way |
| [Google Gemini API](https://aistudio.google.com) (free tier: `gemini-3.8-flash`, falling back to `gemini-3.5-flash-lite`) | AI guide per stop and *Explore along the route* | Rate-limited or overloaded models fall through to the next free model; otherwise a clear message with *Try again*. The rest of the app is unaffected |
| [Claude API](https://platform.claude.com) (optional) | AI guide per stop, only if `ANTHROPIC_API_KEY` is set and `GEMINI_API_KEY` isn't | Same as above |

**AI guide details:** the calls run in Next.js route handlers (`src/app/api/stop-guide/route.ts`, `src/app/api/explore/route.ts`, shared code in `src/lib/server/ai.ts`) so the key stays on the server. It only answers signed-in TripSplit users (the Firebase ID token is verified against Google's public keys), caps input sizes and rate-limits each user. One Zod schema defines the guide: Gemini gets it as a JSON Schema (`responseJsonSchema`) and the answer is validated again with Zod; the optional Claude path uses structured outputs with the same schema. Results are cached in Firestore (the guide on its stop, route suggestions in `trips/{id}/ai/explore`), so each costs one call for the whole group. Explore suggestions point at a numbered stop; the server drops any that don't match a real stop.

Train and flight legs are always estimated (rail and air aren't routed). Leg results are cached on the stop in Firestore, so each leg is computed once for the whole group (not once per viewer), and the map keeps working if a service is down. Requests use timeouts and are debounced and spaced out to respect the services' fair-use policies.

## How the money logic works
All money logic is plain, deterministic TypeScript in [`src/lib/engine.ts`](src/lib/engine.ts). No LLM is involved. Amounts are stored as **integer paise**, so there is no floating-point drift.

### Late joiner / early leaver rule
- Joining records `joinedAt` (exact timestamp) and `joinDate` (the first trip day they're charged for, i.e. the day they joined). Admins can adjust it, for example for a guest added later.
- Marking someone as left sets `lastDate`, their last day on the trip.
- When an expense is created for a date `d`, the default participants are everyone with `joinDate ≤ d ≤ lastDate` (`defaultParticipants`). Changing the date re-applies the rule.
- Non-admins can't add someone outside their dates. **Admins can explicitly include them**, and those expenses are flagged.
- Each expense stores its final per-person `shares`, so later changes to someone's dates never re-charge them for past expenses.

### Splitting and rounding
- **Equal:** `floor(total / n)` each. The leftover paise (fewer than *n*) go one at a time to the **payer first** (they absorb the rounding, so nobody owes them an extra paisa), then by id. The sum always equals the total.
- **By shares:** largest-remainder method, with the same tie-break.
- **Exact:** the amounts must add up exactly. The form shows what's left to assign and won't save otherwise. The data layer checks again (`assertBalanced`).

### Balances
For each person: `net = paid − share of costs + payments sent − payments received`. If you pay and are part of the split, your own share cancels out, so it's never counted as owed to yourself. Net balances always sum to zero.

### Settlement (debt simplification)
1. Only **net** balances are settled, so circular debts (A→B→C→A) disappear completely.
2. With *n* people holding non-zero balances, the minimum number of payments is **n − g**, where *g* is the largest number of groups whose balances each sum to zero. For up to 16 people we find *g* exactly with a subset dynamic program (O(2ⁿ·n)), so the plan is **provably minimal**. Within each group the largest debtor pays the largest creditor (k−1 payments per group).
3. Above 16 people it falls back to the greedy match (still at most n−1 payments).

## How simultaneous editing stays safe
- **One document per thing.** Each stop, expense, member and payment is its own Firestore document, so two people editing different things never touch the same data.
- **Field-level updates**, never whole-trip overwrites.
- **Route order uses fractional indexing.** Inserting or moving a stop writes *only that stop* with a key between its neighbours. If two people insert at the same spot at the same moment, ties break by id, so every device shows the same order. (Covered by an integration test.)
- **Optimistic concurrency on expenses.** Each expense has a `version`. Edits run in a transaction that checks the version you started from, and the **security rules also require `version == old + 1`**. A racing edit is refused and the user sees *"Someone else changed this…"* with options to load theirs or keep theirs. (Covered by an integration test where two users save at the same instant.)
- **Transactions** for joining, claiming a guest seat, role changes and closing the trip.
- **Server-side rules** ([`firestore.rules`](firestore.rules)): only members read or write trip data, only admins manage members and settings, and expenses lock when the trip is closed.

## Setup

```bash
git clone https://github.com/vishesha584-ops/tripsplit && cd tripsplit
npm install
cp .env.example .env.local   # fill in your Firebase web config
npm run dev
```

### Firebase project (about 5 minutes)
1. Create a project at <https://console.firebase.google.com>.
2. **Build → Firestore Database → Create database** (production mode).
3. **Build → Authentication → Sign-in method:** enable **Anonymous**, and optionally **Google** (or run `npx firebase-tools deploy --only auth`, which enables Anonymous from `firebase.json`).
4. **Project settings → Your apps → Web app:** copy the config values into `.env.local`.
5. Deploy the rules: `npx firebase-tools login && npx firebase-tools deploy --only firestore:rules --project <your-project-id>`.
6. When deployed (e.g. Vercel), add your domain under **Authentication → Settings → Authorized domains**.

### Environment variables
| Variable | Description |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` … `NEXT_PUBLIC_FIREBASE_APP_ID` | Firebase web app config (it's public by design; access is protected by the security rules) |
| `GEMINI_API_KEY` | Server-only, free key for the AI stop guide ([Google AI Studio](https://aistudio.google.com/apikey) → Create API key). Without any AI key the guide shows "not set up" and everything else works. |
| `GEMINI_MODEL` | Optional override of the primary Gemini model (default `gemini-3.8-flash`) |
| `ANTHROPIC_API_KEY` | Optional alternative provider (Claude), used only when `GEMINI_API_KEY` is not set |
| `NEXT_PUBLIC_GOOGLE_SIGNIN` | Set to `1` after enabling the Google provider in Firebase Auth to show *Sign in with Google* |
| `NEXT_PUBLIC_USE_FIREBASE_EMULATOR` | Set to `1` to run against the local emulator, with no Firebase project needed |

### Run locally without a Firebase project
```bash
npm run emulators            # terminal 1 (needs Java)
echo NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 > .env.local
npm run dev                  # terminal 2
```

### Tests
```bash
npm test                     # 91 unit tests: money engine, expense form, itinerary, analytics, geo, AI route guards
npm run test:coverage        # the same, with a coverage report
npm run test:emulator        # starts the Firestore emulator and runs the 11 two-user integration tests (needs Java)
npm run typecheck && npm run lint && npm run format:check
```

### Deploy (Vercel)
Import the repo in Vercel, add the `NEXT_PUBLIC_FIREBASE_*` variables (and `GEMINI_API_KEY` for the AI features), and deploy.

## Screenshots
| Home (desktop) | Route and map |
|---|---|
| ![Home](docs/02-trip-home-desktop.png) | ![Route](docs/03-route-desktop.png) |
| **Settle up** | **Insights** |
| ![Settle up](docs/04-settle-up-desktop.png) | ![Insights](docs/05-insights-desktop.png) |

| Home (phone) | A day's schedule | Add expense | Group and polls |
|---|---|---|---|
| ![Home on phone](docs/06-home-mobile.png) | ![Day detail](docs/08-day-detail-mobile.png) | ![Add expense](docs/09-add-expense-mobile.png) | ![Group and polls](docs/10-group-poll-mobile.png) |

## Project structure
```
src/lib/                   logic as pure, unit-tested functions (no UI, no database)
  engine.ts                deterministic split / balance / settlement engine
  money.ts                 integer paise, formatting, locked-rate currency conversion
  expense-form.ts          the add/edit expense form's rules: conversion, splits, validation
  itinerary.ts             day-by-day plan, day headline and schedule from stops, people, expenses
  route.ts, analytics.ts   route totals and stop timing; end-of-trip analysis and CSV export
  format.ts, polls.ts      date/time formatting; poll counting
  explore.ts, stop-guide.ts  AI request/response schemas and suggestion helpers
  geo.ts                   place search, road routes and estimates (free OpenStreetMap services)
  db.ts + data/            the Firestore data layer, split by domain: transactions, fractional ordering, version checks
  demo-seed.ts             the pre-filled Rajasthan demo trip (the problem statement's scenario)
  ai-client.ts             browser side of the AI features (calls our API, caches the answer for the group)
  server/ai.ts             server-only AI calls: token check, rate limit, Gemini/Claude with a Zod schema
src/components/            React components, grouped by feature (expense/, route/, day/, people/, explore/, insights/, polls-ui/)
src/app/                   routes: /, /new, /join/[code], /trip/[id]/{route,days,expenses,balances,summary,people}
src/app/api/               stop-guide and explore (AI) route handlers
public/sw.js               service worker for the installable app
firestore.rules            server-side security rules
tests/integration.test.ts  multi-user tests against the emulator
.github/workflows/ci.yml   typecheck, lint, format check, tests and build on every push
```

## License
[MIT](LICENSE)
