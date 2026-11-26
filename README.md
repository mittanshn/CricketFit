# CricketFit

A full-stack cricket practice and fitness tracker. It plans your week, recommends today's session based on how you feel, logs practices and matches, turns the history into insights, and has an AI coach that answers questions about your own data.

[![CI](https://github.com/mittanshn/CricketFit/actions/workflows/ci.yml/badge.svg)](https://github.com/mittanshn/CricketFit/actions/workflows/ci.yml)

![CricketFit dashboard showing Today's Plan, weekly goals, and streak](docs/dashboard.png)

## Features

- **Guided onboarding**: role, skill level, goals, weekly availability, and upcoming match date. Weekly targets are derived from your availability.
- **Today's Plan**: a daily readiness check-in (soreness, energy, sleep, pain) produces one recommended cricket session and one fitness workout, each with a **Start** button that pre-fills the practice form. A session you've planned for today takes priority over the role-based default.
- **Weekly planner**: plan a week ahead. Each day gets a type (batting, bowling, fielding, fitness, stretching & mobility, rest) and a list of exercises. Batting and bowling exercises are structured as drills, nets, or match scenarios with a description.
- **Practice logging**: duration, intensity, drills, balls faced/bowled, performance, fatigue, notes, and an optional video link.
- **Game logging and career stats**: log batting, bowling, and fielding for each match with notes. The stats page computes average, strike rate, economy, highest score, and more.
- **Progress goals, streaks, milestones**: weekly progress bars for sessions, minutes, balls, and fitness work. The streak counts consecutive weeks that hit your session goal, so it rewards consistency without rewarding daily overtraining.
- **Trends and insights**: for example "Your bowling workload increased 50% this week" or "You haven't trained fielding in 11 days".
- **Match linkage**: compares the week of training before your latest game with how the game went and suggests what to work on.
- **AI Coach**: a chat that answers questions using only your profile, sessions, games, notes, and plans. Runs free and locally on Ollama by default; can use Claude via the Anthropic API instead.
- **Empty states and demo mode**: every empty screen offers a first action or one click to load realistic sample data.

## Tech stack

| Layer | Technology |
| --- | --- |
| Client | React 19, TypeScript, Vite, React Router, Axios |
| Server | Node.js, Express 5, TypeScript |
| Persistence | JSON files on disk (`server/data/`, git-ignored) |
| AI | Ollama (local, default) or the Anthropic SDK (`claude-opus-5-5`), selectable per `.env` |
| Tests | Vitest |
| CI | GitHub Actions |
| Prototype analytics | Python and pandas (`data_models/`) |

## Architecture

```mermaid
flowchart LR
    subgraph Client["client/ (React + Vite, :5173)"]
        Pages["Pages: Dashboard, Planner, Add Practice,<br/>Log Game, Analytics, Stats, AI Coach"]
    end

    subgraph Server["server/ (Express, :5001)"]
        API["REST API (index.ts)"]
        Logic["analytics.ts<br/>todaysPlan.ts<br/>coach.ts"]
        Stores["JSON stores<br/>store / gameStore / planStore /<br/>profileStore / readinessStore"]
    end

    Disk[("server/data/*.json")]
    Claude["Ollama or Anthropic API"]

    Pages -- "HTTP / JSON" --> API
    API --> Logic
    API --> Stores
    Logic --> Stores
    Stores --> Disk
    Logic -- "AI Coach only" --> Claude
```

The server owns the weekly analytics, the Today's Plan recommender, and the AI coach's context building. The client computes simpler derived views directly from the raw data: career stats, weekly goal progress, streaks, and match linkage.

## Getting started

Requires Node.js 22.12+ (developed on 24).

```bash
git clone https://github.com/mittanshn/CricketFit.git
cd CricketFit
```

Start the API (port 5001):

```bash
cd server
npm install
npm run dev
```

In a second terminal, start the client (port 5173):

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173. The first visit takes you through onboarding. On any empty screen, click **Load Sample Data** to explore with realistic data.

### AI Coach setup (optional)

The rest of the app works without this. The coach has two interchangeable providers, chosen with `COACH_PROVIDER` in `server/.env`.

**Ollama (default): free, local, no account or API key.** Your data never leaves your machine.

1. Install Ollama from https://ollama.com/download and start it.
2. Download a model (about 5 GB): `ollama pull llama3.1:8b`
3. Restart the API server. That's it.

Set `OLLAMA_MODEL` in `.env` to use a different model (a larger one gives better answers if you have the RAM).

**Anthropic (Claude): paid API key.**

```bash
cd server
cp .env.example .env
# set COACH_PROVIDER=anthropic and ANTHROPIC_API_KEY in .env
```

Restart the server after changing `.env`. `.env` is git-ignored. If the chosen provider isn't set up, the coach page tells you what is missing.

## API

All endpoints are served from `http://localhost:5001`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | `/practice` | List or log practice sessions |
| GET | `/analytics?role=` | Weekly totals, readiness score, recommendations, insights |
| GET | `/plans?start=&end=` | Planned days in a date range (`YYYY-MM-DD`) |
| PUT, DELETE | `/plans/:date` | Create/replace or remove a planned day |
| GET, POST | `/games` | List or log games |
| GET, PUT | `/profile` | Read or save the player profile (PUT completes onboarding) |
| GET, PUT | `/readiness/:date` | Read or save a daily readiness check-in |
| GET | `/templates` | Session template library |
| GET | `/todays-plan?date=` | Recommended cricket session and fitness workout |
| POST | `/demo/seed` | Load sample sessions, games, and a week of plans |
| POST | `/coach/ask` | Ask the AI coach a question (`{ question, history }`) |

## How the recommendations work

These are deliberately simple, explainable rules, not a black box.

- **Fitness pick**: `strain = soreness + pain + (10 - energy) + (10 - sleep)`. Pain of 7 or more, or strain of 24 or more, recommends **Recovery**. Strain of 14 or more recommends **Conditioning**. Otherwise **Strength**.
- **Cricket session**: today's planner entry if one exists, otherwise the primary skill for your role (bowler: bowling, wicketkeeper: keeping, and so on).
- **Training readiness score** (Analytics): 30 points for 300+ minutes in the week, 30 for average fatigue of 6 or less, 40 for average performance of 7 or more.
- **Insights**: a week-over-week change of 20% or more per skill, and any skill untrained for 7 or more days.
- **Streak**: consecutive weeks (ending now) where sessions met your weekly target.

## Testing and CI

```bash
cd server && npm test          # Vitest unit tests (analytics, Today's Plan, coach providers)
cd server && npm run typecheck
cd client && npm run lint && npm run build
```

GitHub Actions runs client lint and build plus server typecheck, tests, and build on every push and pull request.

## Project structure

```
client/         React app (pages, components, styles)
server/         Express API, business logic, JSON stores, tests
data_models/    Original Python/pandas analytics prototype and sample CSV
docs/           Data model reference
```

The weekly analytics logic started life as `data_models/analysis.py` and was ported to TypeScript in `server/src/analytics.ts` so the app can serve it live.

## Data model

See [docs/data-model.md](docs/data-model.md) for every stored entity and its fields.

## Known limitations

- Storage is local JSON files with a single implicit user and no authentication. It is built for one player running it locally, not for multi-user hosting.
- The client calls `http://localhost:5001` directly (no environment-based API URL yet).
- The video field stores a link, not an uploaded file.
