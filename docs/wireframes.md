# Wireframes

Low-fidelity layouts for the six MVP screens. They show what each screen
contains, which stories it serves and which API calls it makes. Colours, fonts
and spacing come later.

API paths follow the list agreed on 2026-11-25 in
[team_decision_log.md](team_decision_log.md#api-endpoints-agreed-2026-11-25).
All paths start with `/api`.

## Shared shell (US-15, #70)

Every screen uses the same header and footer.

```
┌────────────────────────────────────────────────────────────┐
│ Event Planner                              Home   Results  │  header
├────────────────────────────────────────────────────────────┤
│                                                            │
│                     screen content                         │
│                                                            │
├────────────────────────────────────────────────────────────┤
│ GitHub repo · Chingu V63 team 32                           │  footer
└────────────────────────────────────────────────────────────┘
```

- **Home** goes to the events list once logged in, the landing page otherwise.
- **Results** goes to the past-events screen (compare).
- Phone width: the navigation stays on one line; columns stack.
- Every action is reachable by keyboard, with a visible focus ring.

## Screen map

| # | Screen | Route | Stories |
| :-- | :----- | :---- | :------ |
| 1 | Landing | `/` | US-15, US-01 |
| 2 | Events | `/events` | US-02, US-03 |
| 3 | Event and attendees | `/events/:eventId` | US-04, US-05, US-12, US-14 |
| 4 | Results | `/events/:eventId/results` | US-06, US-07, US-13 |
| 5 | Promotion | `/events/:eventId/promote` | US-08, US-09, US-10 |
| 6 | Compare | `/results` | US-11, US-13 |

```
Landing ──Try as guest──▶ Events ──open──▶ Event and attendees ──Complete──▶ Results
                            │                   │
                            │                   └──Promote──▶ Promotion
                            └──(nav) Results──▶ Compare ──open──▶ Results
```

## 1. Landing

Explain the app in one screen and get the visitor in with one click.

```
┌────────────────────────────────────────────────────────────┐
│ Event Planner                              Home   Results  │
├────────────────────────────────────────────────────────────┤
│           Plan events. Know what worked.                   │
│      Track attendees, check them in, get an AI summary.    │
│                   [ Try as guest ]                         │
│                                                            │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────────────┐ │
│ │Track         │ │Check in at   │ │AI insights and       │ │
│ │attendees     │ │the door      │ │promotion drafts      │ │
│ └──────────────┘ └──────────────┘ └──────────────────────┘ │
│ How it works: create → promote → check in → analyse        │
├────────────────────────────────────────────────────────────┤
│ GitHub repo · Chingu V63 team 32                           │
└────────────────────────────────────────────────────────────┘
```

| Calls | Purpose |
| :---- | :------ |
| Supabase anonymous sign-in | Guest login (US-01); no endpoint of ours |
| `GET /health` | Server status |

## 2. Events

All events by status, and the form to create or edit one.

```
┌────────────────────────────────────────────────────────────┐
│ My events                                  [ + New event ] │
│ ( Upcoming ) ( Drafts ) ( Completed )                      │
│ ┌────────────────────────────────────────────────────────┐ │
│ │ Community Tech Meetup · Thu 4 Dec         48 / 60      │ │
│ │ Design Workshop · Fri 12 Dec              12 / 25      │ │
│ │ Book club launch · draft                  —            │ │
│ └────────────────────────────────────────────────────────┘ │
│                                                            │
│ New event                                                  │
│ Name *              [                    ]                 │
│ Starts *            [ date ] [ time ]  Ends * [ date/time ]│
│ Location *          [                    ]                 │
│ Format              [ in person ▾ ]   Category [ tech ▾ ]  │
│ Expected attendance *  [   ]   Ticket price [   ]          │
│ Registration link   [                    ]                 │
│ Description         [                    ]                 │
│ [ Save ]  [ Cancel ]                                       │
└────────────────────────────────────────────────────────────┘
```

- A draft can be saved with only a name. Date, end and location are required
  before it moves to "upcoming" (the server checks; data model invariant).
- Errors show next to the field, with a plain message.
- Empty state: "No events yet" and the **New event** button.

| Calls | Purpose |
| :---- | :------ |
| `GET /events?status=…` | List events by status |
| `POST /events` | Create an event (US-02) |
| `GET /events/{eventId}` | Load an event into the form |
| `PATCH /events/{eventId}` | Edit, or move from draft to upcoming (US-03) |

## 3. Event and attendees

The organiser's working screen on event day.

```
┌────────────────────────────────────────────────────────────┐
│ Community Tech Meetup     [ Edit ] [ Promote ] [ Complete ]│
│ Thu 4 Dec · 18:30 · Library hall, room 2                   │
│ ┌────────────┐ ┌────────────┐ ┌────────────┐               │
│ │Registered  │ │Checked in  │ │Target      │               │
│ │48          │ │37          │ │60          │               │
│ └────────────┘ └────────────┘ └────────────┘               │
│ [ Search name or registration ID…        ] [ + Attendee ]  │
│ ┌────────────────────────────────────────────────────────┐ │
│ │ Ana Lopes   K7Q2MX  social     [ Check in ]            │ │
│ │ Sam Okoro   P4W9TC  email      ✓ 18:42  [ Undo ]       │ │
│ │ Lee Chen    H2N8RV  unknown    [ Check in ]            │ │
│ └────────────────────────────────────────────────────────┘ │
│                                                            │
│ Complete event (dialog)                                    │
│ Revenue * [ 0.00 ]  → locks the list, opens Results        │
└────────────────────────────────────────────────────────────┘
```

- Add / edit attendee form: name *, email, "How did you hear about this
  event?" (email, social, referral, other, or empty = unknown).
- A checked-in person shows the time and an **Undo** button; no double check-in.
- **Complete** is enabled after the event date. Revenue is required
  (0 allowed) and can be corrected later. After that, the list is read-only.

| Calls | Purpose |
| :---- | :------ |
| `GET /events/{eventId}` | Event header |
| `GET /events/{eventId}/registrations?name=…` | List and search (US-04) |
| `POST /events/{eventId}/registrations` | Add an attendee, with optional source (US-04, US-12) |
| `PATCH /events/{eventId}/registrations/{registrationId}` | Edit an attendee |
| `POST /events/{eventId}/registrations/{registrationId}/check-in` | Check in (US-05) |
| `DELETE /events/{eventId}/registrations/{registrationId}/check-in` | Undo a check-in (US-05) |
| `POST /events/{eventId}/complete` | Complete and enter revenue (US-14) |

## 4. Results

What happened at one completed event. Figures come from code; the AI only
writes the text around them.

```
┌────────────────────────────────────────────────────────────┐
│ Results · Community Tech Meetup (completed)                │
│ ┌────────────┐┌────────────┐┌────────────┐┌────────────┐   │
│ │Registered  ││Attended    ││Rate        ││vs target   │   │
│ │48          ││37          ││77%         ││62%         │   │
│ └────────────┘└────────────┘└────────────┘└────────────┘   │
│ Revenue: 240.00                                            │
│                                                            │
│ Turnout by source                                          │
│  email    ████████░░  12 / 15                              │
│  social   █████████░  14 / 18                              │
│  referral ████░░░░░░   4 / 6                               │
│  other    ██░░░░░░░░   2 / 3                               │
│  unknown  ███░░░░░░░   5 / 6                               │
│                                                            │
│ AI summary                       (Out of date) [Regenerate]│
│ ───────────────────────────────────────────                │
│ ───────────────────────────────────                        │
└────────────────────────────────────────────────────────────┘
```

- "unknown" is always shown, even at 0.
- A rate with no registrations, or vs target with a target of 0, shows "—".
- AI summary states: none yet (**Generate**), loading, error with retry,
  out of date (event edited after generation), up to date.

| Calls | Purpose |
| :---- | :------ |
| `GET /events/{eventId}/figures` | Figures (US-06, US-07, US-13) |
| `GET /events/{eventId}/analysis` | Saved AI analysis |
| `POST /events/{eventId}/analysis` | Generate or regenerate it |

## 5. Promotion

Write the brief, get three texts, refine them. Confirmed facts are copied
exactly; missing facts are asked for, never invented.

```
┌────────────────────────────────────────────────────────────┐
│ Promote · Community Tech Meetup                            │
│ ┌──────────────────────────┐ ┌───────────────────────────┐ │
│ │ Brief                    │ │ Promotion                 │ │
│ │ Audience *  [         ]  │ │ Email subject  [        ] │ │
│ │ Purpose *   [         ]  │ │ Email body     [        ] │ │
│ │ Tone        [friendly ▾] │ │                [        ] │ │
│ │ Call to action * [     ] │ │ Social caption [        ] │ │
│ │ Facts (read only):       │ │ (Shorter) (Friendlier)    │ │
│ │ date, time, place, link  │ │ [ Edit by hand ] [ Copy ] │ │
│ │ [ Save brief ][Generate] │ │                           │ │
│ └──────────────────────────┘ └───────────────────────────┘ │
│ ! Missing: registration link. Add it before generating.    │
└────────────────────────────────────────────────────────────┘
```

- **Generate** is disabled while required facts are missing; the message
  links to the event form.
- One promotion per draft, updated in place (decision log row 15): AI revision
  and manual edit both overwrite it.

| Calls | Purpose |
| :---- | :------ |
| `GET /events/{eventId}/promo-brief` | Load the brief (US-08) |
| `PUT /events/{eventId}/promo-brief` | Save the brief (US-08) |
| `POST /events/{eventId}/promotions` | Generate a promotion (US-09) |
| `GET /events/{eventId}/promotions` | List promotions |
| `PATCH /events/{eventId}/promotions/{promotionId}` | Edit by hand (US-10) |
| `POST /events/{eventId}/promotions/{promotionId}/revisions` | AI revision: "shorter", "friendlier" (US-10) |

## 6. Compare

Learn across events. The comparison is not stored; it is rebuilt on request.

```
┌────────────────────────────────────────────────────────────┐
│ Past events · pick 2 to 5                    [ Compare ]   │
│ ☑ Tech Meetup · Oct      77% attended · 62% of target      │
│ ☑ Tech Meetup · Nov      81% attended · 90% of target      │
│ ☐ Design Workshop · Sep  64% attended · 70% of target      │
│                                                            │
│ Side by side         Oct     Nov                           │
│  Registered          48      52                            │
│  Attended            37      42                            │
│  Rate                77%     81%                           │
│  vs target           62%     90%                           │
│  Revenue             240     310                           │
│                                                            │
│ AI comparison summary                                      │
│ ───────────────────────────────────────────                │
└────────────────────────────────────────────────────────────┘
```

- **Compare** is enabled with 2 to 5 completed events selected.
- Empty state: "Complete an event to see it here."

| Calls | Purpose |
| :---- | :------ |
| `GET /events?status=completed` | Past events (US-11) |
| `GET /events/{eventId}/figures` | Figures per row |
| `POST /events/comparisons` | Side-by-side figures and AI summary (US-11, US-13) |

## Open points

- **Access key (PR #87):** if it merges, an access-key prompt comes before the
  landing page on the deployed app. How it fits with guest login (US-01) is
  still to be decided.
