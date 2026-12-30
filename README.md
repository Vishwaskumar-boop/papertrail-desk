# PaperTrail Desk

A small order-tracking application for the Globeia engineering internship take-home task. It gives operations staff a deadline-aware order list and a ten-item morning worklist, and gives customers a limited status lookup.

## Live demo

[Open PaperTrail Desk — Vishwas](https://papertrail-desk-vishwas.brijesh-1214.chatgpt.site). The public demo uses fictional orders and an isolated browser session; it is not a real customer system. Its Worker/D1 adapter is included below. The original Express/SQLite implementation remains the local development version.

## Run

Prerequisite: Node.js **24.14+** and npm. From the project directory, use:

```sh
npm ci
npm test
npm start
```

Open [Operations](http://localhost:3000/), [Priority queue](http://localhost:3000/queue) or [Customer tracking](http://localhost:3000/track). The startup command type-checks TypeScript and builds the React frontend before launching Express. The first start creates `papertrail.sqlite` and imports the supplied twelve examples. Subsequent starts keep edits and audit records. Tests use isolated databases. To reset the demo, stop the server and move `papertrail.sqlite` elsewhere before restarting.

Set `REFERENCE_DATE` (ISO date, default `2027-01-11`) to change the simulated comparison date; the default lives in `server/config.ts`. Dates are formatted in UTC. `PORT`, `HOST` and `DB_PATH` can optionally be set; localhost is the default host.

## Design and data choices

* The assignment's service targets are 10 working days (police certificate), 7 (apostille) and 3 (fingerprinting). Date of receipt is not counted, Saturdays and Sundays are skipped, public holidays count as normal weekdays.
* Late means due strictly before the comparison date and not delivered. At risk is inclusive from today through the second following working day. Delivery suppresses both warning states. On hold does not stop the clock. Customer requested dates influence prioritization, not the service due date.
* References are unique. Emails are trimmed and lowercased on import and customer lookup. Customer references are normalized to uppercase at lookup. PT-1007 and PT-1008 are retained as separate records and flagged as potential duplicates, not silently merged. The original sample data in `data/orders.json` comes from the supplied assignment sample in the reference ZIP (some columns are clipped in the screenshots).
* PT-1009 has no original hold reason. The app displays that gap, preserves the original held-from stage and permits resume. New holds require a nonblank reason.
* Resume restarts the time in the restored stage. A stage change uses the simulated comparison day as its stage-entry date; the audit timestamp is the real server UTC time. Initial imported states do not create fictitious audit events.
* Delivered is terminal. The API accepts an action, not a client-supplied destination. Version checks prevent stale edits. SQLite stores the state update and audit record in the same transaction.

## Part 2 — Which ten should the operations lead pick?

I recommend a transparent points-based worklist. Service orders past their target receive 100 points; at-risk orders receive 50. A missed customer-needed date adds 70, or a requested date due by the second following working day adds 35. Waiting adds two points per working day in the current stage, capped at 20; stale holds (two or more working days) add 10 for follow-up, and issued orders add five for a possible quick delivery. Sort descending by score, then by service due date, stage-entry date and reference. Exclude delivered orders and take ten. Show the reasons beside every score so the lead can override the recommendation.

This can select both suspected duplicate records or assign several slots to holds waiting on an external response that staff cannot influence. Before building more, I'd ask how often a hold is actionable, how the team verifies duplicates, and whether the ten slots represent orders or individual tasks. Actual time-to-complete would let us improve the worklist rather than assuming every order costs one slot.

## Architecture

```
React / TypeScript
  Operations list | Morning worklist | Customer tracking
                       |
                Express JSON API
                       |
  rules.ts (pure dates, state machine, priority scoring)
                       |
     db.ts (prepared statements, revision and transaction)
                       |
             SQLite: orders + history
```

| File | Purpose |
|---|---|
| `shared/model.ts` | Shared types, stage and service names |
| `server/config.ts` | One source of truth for simulated today |
| `server/rules.ts` | Working-day logic, lifecycle transitions, score |
| `server/db.ts` | Relational schema, seeding, lookup, atomic updates |
| `server/app.ts` | API validation, endpoints and errors |
| `src/main.tsx` | React UI, filtering, order drawer and tracker |
| `tests/` | Pure rule tests and HTTP/SQLite integration tests |

### HTTP API

| Method and path | Input/output |
|---|---|
| GET /api/desk | Date, enriched staff order list, top ten references |
| GET /api/desk/:reference/history | Recorded changes in latest-first order |
| POST /api/desk/:reference/transition | JSON action, actor, revision, optional reason; returns updated desk |
| POST /api/track | JSON reference + email; matched reference, service, stage and stage-entry date only |

Transition requests use 400 for malformed inputs, 404 for unknown order, 409 for stale revision and 422 for invalid moves. Queries are parameterized. The customer lookup gives the same mismatch reply for a wrong reference or email and never sends the customer's email, staff name, hold reason, audit or target dates to the tracker. The tracker does not request the staff list.

## Hosted demonstration adapter

The live demo reuses the same React frontend, sample data and pure business rules, but uses a Cloudflare Worker with a D1 relational database instead of the local Express and SQLite server. `worker/index.ts` implements the same API, with per-browser-session mutation and history isolation. `drizzle/0000_papertrail.sql` is the D1 migration.

From the project directory, after installing dependencies, verify the hosted adapter with:

```sh
node scripts/build-hosted.mjs
node scripts/test-hosted.mjs
```

The production hosting service requires its own project identity and DB binding. The hosting-local manifest is intentionally excluded from this public repository; the Worker expects a D1 binding named `DB`. The included build script also works without the manifest for review. The hosted test uses an in-memory SQLite D1-compatible test double, not the live database.

## Limitations and next steps

The assignment explicitly permits typed staff names and does not require a login. The original local server is a **demonstration with fictional data**. Staff endpoints are not authenticated; the local server is not safe for public deployment with real data. The default server binds to 127.0.0.1. The separate live demonstration uses only fictional data and isolated demo sessions. Before deployment with real data, add staff accounts and authorization, server-side lookup rate limits, stronger customer verification and HTTPS. No email notification, staff assignment, or live cross-tab updates are included. The next product experiment would validate priority weights against real staff work.

## Learning and AI use — complete before submission

**AI disclosure:** ChatGPT generated this separate implementation, tests, design, and documentation in response to the supplied assignment. The sample dataset was recovered from the provided reference ZIP; the application was written separately rather than copying the reference project's source. AI verified all 12 automated tests, the production build, and Chromium browser smoke checks (filtering, hold/resume/advance, history, queue, customer lookup and mobile layout). The initial browser check found page-width overflow on mobile; AI replaced the wide table with stacked mobile order cards and reran the browser check successfully. An environment-provided Chromium launcher was also missing its executable; a temporary test-only Chromium binary was used. Do not claim this was written without AI.

**Repository history:** The four development-stage commits are imports of the original AI-assisted local implementation, not a claim of independent human authorship or a record of personal time spent. The public demo adapter and reviewer link were added separately.

**Your own reflection is required.** Pick a tool that is actually new to you (for example Express or Node's SQLite API, if genuinely new), study its documentation and implement or modify a small feature yourself. Answer:
1. What tool did you learn, how did you learn it, and what confused you?
2. What did you personally test or review? What did you change after AI assistance?
3. What is still unfinished and approximately how long did *you* spend?

The task asks for your own account; the AI cannot truthfully fill those personal answers in. Replace this prompt after completing your review. If shortlisted, be prepared to explain and modify any part of the app.

See `docs/SUBMISSION.md` for a demo plan, GitHub instructions and interview preparation.
