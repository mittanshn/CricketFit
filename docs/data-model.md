# Data model

CricketFit persists everything as JSON files in `server/data/` (git-ignored, created on first use). Each entity below maps to one file and one TypeScript module in `server/src/`. The TypeScript types in those modules are the source of truth.

| Entity | File | Shape | Module |
| --- | --- | --- | --- |
| Practice session | `sessions.json` | array | `store.ts` |
| Game | `games.json` | array | `gameStore.ts` |
| Day plan | `plans.json` | object keyed by `YYYY-MM-DD` | `planStore.ts` |
| Player profile | `profile.json` | single object | `profileStore.ts` |
| Readiness check-in | `readiness.json` | object keyed by `YYYY-MM-DD` | `readinessStore.ts` |
| Session templates | (static, in code) | array | `templates.ts` |

## Practice session

A logged training session. Created from the Add Practice form, a Today's Plan **Start** button, or sample data.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | UUID |
| `date` | string | ISO 8601 timestamp, set by the server when logged |
| `sessionType` | `Batting` \| `Bowling` \| `Fielding` \| `Fitness` \| `Rest` | |
| `duration` | number | Minutes |
| `intensity` | `Low` \| `Medium` \| `High` | |
| `performanceRating` | number | 0 to 10 |
| `fatigueLevel` | number | 0 to 10 |
| `notes` | string | Free-text reflection |
| `drills` | string | Free text, for example "Yorkers, cover drives" |
| `balls` | number | Balls faced (batting) or bowled (bowling); 0 otherwise |
| `videoUrl` | string | Optional link |

## Game

A logged match, including the player's batting, bowling, and fielding contribution.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | UUID |
| `date` | string | ISO 8601 timestamp |
| `opponent`, `matchType` | string | Required. `matchType` is free text (T20, club match, ...) |
| `battingRuns`, `battingBalls`, `fours`, `sixes` | number | |
| `dismissal` | `Not Out` \| `Bowled` \| `Caught` \| `LBW` \| `Run Out` \| `Stumped` \| `Other` | |
| `oversBowled`, `runsConceded`, `wickets` | number | |
| `catches`, `runOuts` | number | |
| `notes` | string | Free-text reflection |

Career stats (average, strike rate, economy, highest score) are derived from these rows at read time and are not stored.

## Day plan

One planned day, keyed by its date. Written from the Planner page.

| Field | Type | Notes |
| --- | --- | --- |
| `date` | string | `YYYY-MM-DD` (also the key) |
| `sessionType` | `Batting` \| `Bowling` \| `Fielding` \| `Fitness` \| `Stretching & Mobility` \| `Rest` | Planner types are a superset of logged session types |
| `exercises` | array of `{ id, name, detail }` | The Planner UI hides and clears exercises for `Rest` days |

For `Batting` and `Bowling` days, an exercise's `name` is one of `Drills`, `Nets`, or `Match Scenario` and `detail` describes the drill or the focus. For other types, `name` is free text and `detail` holds sets, reps, or notes.

## Player profile

A single object created by onboarding. `onboarded: false` makes the client redirect to onboarding.

| Field | Type | Notes |
| --- | --- | --- |
| `onboarded` | boolean | |
| `role` | `batsman` \| `bowler` \| `battingAllrounder` \| `bowlingAllrounder` \| `wicketkeeper` | |
| `skillLevel` | `beginner` \| `intermediate` \| `advanced` \| `elite` | |
| `focus` | string | The player's goals in their own words |
| `weeklyAvailability` | number | Sessions per week the player can commit to |
| `upcomingMatchDate` | string \| null | `YYYY-MM-DD` |
| `weeklyTargets` | `{ sessions, minutes, balls, fitnessSessions }` | Derived on save: `sessions` = availability, `minutes` = sessions x 60, `balls` = sessions x 50, `fitnessSessions` = max(1, round(sessions / 2)) |

## Readiness check-in

One per day, keyed by date. Drives the fitness recommendation in Today's Plan.

| Field | Type | Notes |
| --- | --- | --- |
| `date` | string | `YYYY-MM-DD` (also the key) |
| `soreness`, `energy`, `sleep`, `pain` | number | 0 to 10. `sleep` is sleep quality, `energy` is higher-is-better, `soreness` and `pain` are higher-is-worse |

## Session template

A static preset in `templates.ts`, served by `GET /templates` and used by the recommender.

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `title`, `description` | string | |
| `category` | `Batting` \| `Bowling` \| `Fielding` \| `Wicketkeeping` \| `Strength` \| `Conditioning` \| `Recovery` | |
| `durationMinutes` | number | |
| `intensity` | `Low` \| `Medium` \| `High` | |

## Relationships

```mermaid
erDiagram
    PLAYER_PROFILE ||--o{ PRACTICE_SESSION : "trains (single user)"
    PLAYER_PROFILE ||--o{ GAME : "plays"
    PLAYER_PROFILE ||--o{ DAY_PLAN : "plans"
    PLAYER_PROFILE ||--o{ READINESS_CHECKIN : "reports"
```

There are no foreign keys: the app is single-user, so everything implicitly belongs to the one profile. Day plans and readiness check-ins are looked up by calendar date, and Today's Plan combines the profile, that day's readiness check-in, that day's plan, and the static session templates at request time.
