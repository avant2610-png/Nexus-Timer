# Nexus — Study Tracker

A Discord/Obsidian/Physics Wallah-inspired study tracker as a single-page React web app.

## Hierarchy
Space → Server → Channel → Sub-channel → Element → Sub-level 1 (Sub-level 2 deferred for future).

Everything is renameable — there are no fixed types. "Custom" means the user names everything (a Sub-channel can be a Chapter, Book, Topic, etc.).

## Stats
- **Calendar, streak, recall, average score** terminate at the **Element** level.
- **Sub-level 1** has its own attempts log, last score, average score, and revision count.
- **Revision cycles** are tracked at **channel**, **element**, and **sub-level 1**.
- Recall uses an exponential forgetting curve: `lastScore * exp(-0.05 * daysSinceLastAttempt)`.
- Score colors: ≥75 green, ≥50 amber, >0 red.
- XP: 250 XP per level. Activities log capped at 500 entries.

## AI Personas
Two AI personas — both have **chat AND analysis report** tabs:
- **The Warden** — discipline & motivation (red).
- **The Cryptologist** — analysis & insight (purple).

Both call `POST /api/ai/chat` on the api-server, which proxies to Anthropic (claude-sonnet-4-6) via the Replit AI Integrations proxy. Snapshots of the user's current data (spaces → servers → channels → … → attempts/revisions/recall) are sent in the system prompt so replies quote real names and numbers.

## Architecture
- **Frontend:** `artifacts/nexus` — React + Vite + TypeScript, single-file `App.tsx` with inline styles, Cinzel/Outfit/JetBrains Mono fonts. Persistence is `localStorage` under key `nexus_v1`.
- **API:** `artifacts/api-server` — Express. Adds one route `POST /api/ai/chat` (`src/routes/ai.ts`) using `@anthropic-ai/sdk` configured against `AI_INTEGRATIONS_ANTHROPIC_BASE_URL` + `AI_INTEGRATIONS_ANTHROPIC_API_KEY`.
- **Fonts** loaded in `artifacts/nexus/index.html`. `index.css` is intentionally minimal (no Tailwind).

## Important Files
- `artifacts/nexus/src/App.tsx` — full app (data model, screens, AI calls)
- `artifacts/nexus/index.html` — fonts + base body styles
- `artifacts/api-server/src/routes/ai.ts` — Anthropic proxy
- `artifacts/api-server/src/routes/index.ts` — mounts aiRouter

## Theme
Dark — background `#07070f`, gold accent `#e8a020`. Per-space accent colors from `SPACE_PALETTE`.
