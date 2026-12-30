# Team Decision Log

Key decisions the team has made, newest at the bottom. To change a decision,
add a new row that supersedes the old one instead of editing it.

Decisions are made in team meetings or by Discord poll (project management
topic, majority vote).

| No. | Date | Topic | Options considered | Decision | Reason |
| :-- | :--- | :---- | :----------------- | :------- | :----- |
| 1 | 2026-11-16 | Tech stack | — | pnpm monorepo: React 19 + Vite (`web/`), Hono + Zod (`server/`), TypeScript | Single repo for front end and back end; shared tooling |
| 2 | 2026-11-12 | Package manager | npm, pnpm | pnpm only (enforced by `only-allow`) | Fast installs and workspace support for the monorepo (#36) |
| 3 | 2026-11-16 | Database | — | Supabase (PostgreSQL). How the server accesses it: see row 12 | Relational data, managed service, free tier (#43) |
| 4 | 2026-11-19 | Server host | Render, Railway, Fly.io, Cloudflare Workers (Vercel excluded: free tier restricts organisation repos) | Cloudflare Workers, deployed from `main` | Free tier, deploy from GitHub Actions (#46, #54) |
| 5 | 2026-11-16 | CI and branch protection | — | CI runs lint, typecheck, test and secrets scan. `main` requires a PR, 1 approval and green checks; squash or rebase merge only | Keep `main` deployable (#51) |
| 6 | 2026-11-23 | Workflow (poll 1) | Yes · Yes, with changes · No | Adopted: issue → assign yourself (max 2 in progress) → branch → PR with `Closes #n` → approval + green checks → author squash-merges. Daily status: done / next / blockers | One shared, predictable way of working. See [INSTRUCTIONS.md](../INSTRUCTIONS.md) |
| 7 | 2026-11-23 | AI use in code (poll 2) | No AI-written code · AI for boilerplate/config/tests/docs/review · AI can generate features | AI for boilerplate, config, tests, docs and review. Feature logic is written by hand. Each PR describes its AI use | Everyone learns from the feature work while saving time on the rest. See [INSTRUCTIONS.md](../INSTRUCTIONS.md) |
| 8 | 2026-11-23 | AI integration (poll 10) | LangGraph · Direct LLM API calls + Zod-validated JSON · Quick test of both | Direct LLM API calls, JSON output validated with Zod. No LangGraph for the MVP | Simpler, fewer dependencies, Zod already in the stack (#48 closed) |
| 9 | 2026-11-23 | Board setup (poll 11) | Yes · Yes, with changes · No | Adopted: columns Backlog → Ready → In Progress → In Review → Done; epics as parent issues with sub-issues; Priority, Area, Sprint and Size fields | Clear view of the MVP scope and sprint load |
| 10 | 2026-11-25 | Front-end host | Cloudflare · Netlify · Render · GitHub Pages | Cloudflare, same account as the server. Owner: Fouad | One account and one deploy workflow for both apps (#46) |
| 11 | 2026-11-25 | Staging database | Second free Supabase project · share production · no staging | No staging database | Keep the setup small for the MVP |
| 12 | 2026-11-25 | Database access (supersedes the 16 Nov "Data API off" note) | A: direct Postgres connection, Data API off · B: supabase-js, Data API on, RLS on every table | B: supabase-js with the Data API on; row-level security on every table. Owner: Rishabh | Matches PR #52 and the data model; Supabase handles guest sessions |
| 13 | 2026-11-25 | Attendee registration | Organiser enters attendees · import from an external form · in-app public registration | The organiser enters attendees in the app; an external registration link is information only | Keeps check-in and figures on one list we control |
| 14 | 2026-11-25 | Check-in | Organiser check-in · public self check-in | Only the organiser checks people in. Self check-in is out of the MVP | Simpler scope; no public page to secure |
| 15 | 2026-11-25 | Promotions | Update in place · a new version per change | One promotion per draft, updated in place (manual edit or AI revision). No version history. The `promo_drafts` table becomes `promotions` | US-10 does not need to restore an earlier version |
| 16 | 2026-11-25 | Analyses | Many per event · one per event | At most one analysis per event; regenerating replaces it | Matches the data model |
| 17 | 2026-11-25 | Promotional source values | `social_media` · `social` | `email`, `social`, `referral`, `other`; an empty answer counts as `unknown` | One set of values in the API, the database and the charts |
| 18 | 2026-11-25 | API conventions | Nested or flat routes; error format | Routes nested under their event everywhere. Zod schemas in `server/` are the contract. Errors return `{ error: { code, message } }`; 429 when the AI usage cap is hit. Endpoints: see below. Owner of the OpenAPI document: Nick | One rule for every resource; one source of truth for shapes |
| 19 | 2026-11-30 | Weekly sprint meeting | — | Every Wednesday at 11:00 UTC | A fixed weekly slot so nobody misses a meeting |
| 20 | 2026-11-30 | Check-in endpoint (Discord poll) | `PATCH` on the registration · `POST`/`DELETE …/check-in` | `POST …/registrations/{registrationId}/check-in` checks in; `DELETE` on the same path undoes it | One explicit action per button; see the endpoint list below (US-05) |
| 21 | 2026-11-30 | OpenAPI document (supersedes the OpenAPI part of row 18) | Write an OpenAPI document · rely on Hono's typed client and Zod schemas | No OpenAPI document; the Zod schemas in `server/` and Hono's typed client are the contract (#73 closed) | Types are already shared between `server` and `web`; a second document would drift |
| 22 | 2026-12-02 | Access key (PR #87) and guest login (US-01) | Guests enter the key, then sign in anonymously · Merge #87, remove the key when guest login lands · Don't merge until guest login | The access key only protects requests sent directly to the back end. The front end has no access key screen | Guests reach the app without a shared secret, and the API stays closed to outside callers |
| 23 | 2026-12-02 | Full-stack stories | Split into back-end and front-end tasks · one owner per story | One owner per story, back end and front end together. Developers pick their next Ready story themselves (row 6) | Sprint 4 meeting |
| 24 | 2026-12-02 | Front-end routing and styling | React Router + plain CSS with variables · React Router + Tailwind CSS | React Router and Tailwind CSS | Sprint 4 meeting. Replaces the plain CSS announced in #70 |
| 25 | 2026-12-02 | Secrets | — | The team's secrets are stored in Infisical. You need an Infisical account to access them | One shared place for the team's secrets |
| 26 | 2026-12-02 | LLM provider (poll 12) | OpenRouter · Google Gemini API free tier · let the #75 owner decide | OpenRouter with free models, called directly and validated with Zod (row 8). Owner: Rishabh (#75, PR #96) | Free models and an easy switch between models; no paid service |
| 27 | 2026-12-05 | API validation errors (extends row 18) | — | Errors may carry `fields`: one message per invalid field | The form can show each error next to its input (#33) |
| 28 | 2026-12-05 | Server access to events | Act as the Organizer (their token, RLS applies) · secret key with checks in code | The server verifies the Supabase access token and queries with the publishable key as that Organizer | The database enforces who sees what; guests need no special case (#33) |
| 29 | 2026-12-05 | Route tests with a database | Local Supabase · mock the client | Events route tests run against a local Supabase, in CI too | Tests row-level security for real (#33) |
| 30 | 2026-12-05 | Publishing and editing events (extends row 18) | — | `PATCH` with `status: upcoming` publishes a draft and needs start, end and location. Published events cannot clear their end. Completed events stay editable | Matches the database rule for leaving draft (#55) |
| 31 | 2026-12-23 | Editing after an event starts (supersedes the editing part of row 30) | Keep completed events editable · lock details once the event starts | Event details cannot be changed once the event has started, or once it is completed. Attendees, check-in, completion and revenue are unchanged. A new or changed start must be later than now | Stops changes after the event is under way. Announcements can come later |
| 32 | 2026-12-23 | Venue for online events | Any text · require a link | The location of an online event must be a valid `http(s)` link with no other text. In-person and hybrid events accept any text | Attendees of an online event need somewhere to join |
| 33 | 2026-12-24 | Event create, update and publish (supersedes the publishing part of row 30) | `PATCH` with `status: upcoming` · `POST /events` that upserts · separate create, update and publish | `POST /events` creates a draft. `PATCH /events/{eventId}` updates an existing id and does not change status. Publish is `POST /events/{eventId}/publish` and never inserts a row. Completed stays a manual organizer action with no scheduled job | A missing id cannot create a duplicate, and an event stays Upcoming until the organizer completes it |

## API endpoints (agreed 2026-11-25)

All paths start with `/api`. Request and response shapes come from the Zod
schemas in `server/`; Nick turns this list into an OpenAPI document.

### Health and access

| Method | Path | Purpose | Story |
| :-- | :--- | :------ | :---- |
| GET | `/health` | Server status | — |
| — | — | Guest login uses Supabase anonymous sign-in; no endpoint of ours | US-01 |

### Events

| Method | Path | Purpose | Story |
| :-- | :--- | :------ | :---- |
| GET | `/events` | List events, including history (`?status=draft\|upcoming\|completed`) | US-02, US-11 |
| POST | `/events` | Create a draft event; only a name is required | US-02 |
| GET | `/events/{eventId}` | View one event | US-02 |
| PATCH | `/events/{eventId}` | Edit an existing event; does not change status | US-03 |
| POST | `/events/{eventId}/publish` | Publish an existing draft; writes the listing fields and sets status to upcoming; never inserts a row | US-03 |
| POST | `/events/{eventId}/complete` | Complete an event and enter its revenue | US-14 |

### Registrations (attendees)

| Method | Path | Purpose | Story |
| :-- | :--- | :------ | :---- |
| GET | `/events/{eventId}/registrations` | List or search attendees (`?name=Ada` or `?registrationId=K7Q2MX`) | US-04 |
| POST | `/events/{eventId}/registrations` | Add an attendee, with an optional `source` and audience `segment`; the server stores the event's local date | US-04, US-12 |
| GET | `/events/{eventId}/registrations/{registrationId}` | View one attendee | US-04 |
| PATCH | `/events/{eventId}/registrations/{registrationId}` | Edit attendee details | US-04 |
| POST | `/events/{eventId}/registrations/{registrationId}/check-in` | Check in an attendee (row 20). Check-in is a field on the registration, not a new table | US-05 |
| DELETE | `/events/{eventId}/registrations/{registrationId}/check-in` | Undo a check-in | US-05 |

### Figures and analysis

| Method | Path | Purpose | Story |
| :-- | :--- | :------ | :---- |
| GET | `/events/{eventId}/figures` | Figures calculated in code, no AI: event name and status, registrations, attendance, rate, vs target, revenue, turnout by source, turnout by audience segment, registrations for the 15 days ending on the event day, the count of registrations before that period, registrations by day of week, and a feedback summary | US-06, US-07, US-13 |
| GET | `/events/{eventId}/analysis` | Read the saved AI analysis | US-06 |
| POST | `/events/{eventId}/analysis` | Generate or regenerate the AI analysis (replaces the old one) | US-06, US-07 |
| POST | `/events/comparisons` | Compare 2 or more completed events, with an AI summary (body: event IDs) | US-11 |

### Promotion

| Method | Path | Purpose | Story |
| :-- | :--- | :------ | :---- |
| GET | `/events/{eventId}/promo-brief` | Read the promo brief | US-08 |
| PUT | `/events/{eventId}/promo-brief` | Save the promo brief | US-08 |
| POST | `/events/{eventId}/promotions` | Generate and store a promotion draft (email subject, body, social caption); body is `{}` | US-09 |
| GET | `/events/{eventId}/promotions` | List the event's promotions, newest first | US-09 |
| GET | `/events/{eventId}/promotions/{promotionId}` | View one promotion | US-09 |
| PATCH | `/events/{eventId}/promotions/{promotionId}` | Edit a promotion by hand | US-10 |
| POST | `/events/{eventId}/promotions/{promotionId}/revisions` | Ask the AI to revise the stored draft ("shorter", "friendlier"); body is `{ revisionInstruction, revisionsRemaining }`; the draft is updated and returned | US-10 |
| POST | `/events/{eventId}/promotions/{promotionId}/send` | Mark the draft as sent now; body is `{}`. No email is delivered | — |

The list, generate, revise, and send routes return the same promotion shape, including `socialCaption` and `sentDate` (null for a draft). Revising or sending a promotion that is already sent returns 409.

No delete endpoints in the MVP.

`/events/comparisons` must be registered before `/events/{eventId}` in Hono, so
"comparisons" is not read as an event ID.
