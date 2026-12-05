# AGENTS.md — TChat

Guidance for AI coding agents and developers working in this repository.

## Package Manager & Runtime
- **Bun-first** (`bun.lock`): use `bun install`, `bun test`, `bun run <script>`, and `bunx`. Do not commit `package-lock.json`, `pnpm-lock.yaml`, or `yarn.lock`.
- Framework: Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4.
- Auth: Better Auth (`src/lib/auth.ts`) with Drizzle PostgreSQL adapter (`src/lib/db/schema.ts`).
- Database: PostgreSQL 16 via Drizzle ORM (`src/lib/db/db.ts`), automatically using `node-postgres` for local/standard Postgres URLs and `neon-http` for `*.neon.tech` URLs (overridable via `DB_DRIVER=pg|neon-http`).

## Standard Command Surface (`Makefile`)

| Command | Purpose |
| --- | --- |
| `make test` | Fast loop: `tsc --noEmit`, `next lint`, pure unit tests. |
| `make test-integration` | Real-Postgres integration tests (`quota.test.ts`, `list.test.ts`, `devseed.test.ts`). |
| `make test-e2e` | Real headless Chromium smoke suite via Playwright (`e2e/smoke.spec.ts`). |
| `make bench` | Hot-path microbenchmarks with ops/s, p95/p99 µs, and bytes/op. |
| `make perf` | End-to-end latency/SLO check on an **isolated temporary Postgres DB** (never touches the dev preview DB). |
| `make dev-up` / `make dev-down` | Start/stop local Postgres 16 (`compose.dev.yaml` on `127.0.0.1:54332`). |
| `make seed` | Migrate and idempotently seed local dev Postgres (`dev@tchat.local` / `dev-password-1234`). |
| `make bundle-budget` | Measure raw + gzipped `.next/static` JS/CSS against budgets. |
| `make preview` | Boot Tailscale-accessible full-stack local preview, wait for `/healthz`, print URLs + credentials. |
| `make verify` | Single pre-commit gate: `test` + `build` + `bundle-budget` + `test-integration`. |

## Fast Integration Tests
- By default, `make test-integration` starts `compose.dev.yaml` and passes `TEST_DATABASE_URL=postgresql://tchat:tchat@127.0.0.1:54332/tchat` so `devseed.test.ts` creates/drops an isolated temp DB quickly.
- `quota.test.ts` and `list.test.ts` spin up ephemeral Docker Postgres containers when Docker is available.

## Local Preview & Tailscale Access
- Run `make preview` (or `DEV_HMR=1 make preview` for Turbopack HMR, `PORT=3001 make preview` for a custom port).
- Default dev login: `dev@tchat.local` / `dev-password-1234` (enabled only when `TCHAT_DEV_AUTH=1` and non-production runtime; hard-disabled in production via `src/lib/env-guards.ts`).
- When `GOOGLE_GENERATIVE_AI_API_KEY` is unset, `scripts/preview.sh` enables `TCHAT_MOCK_AI=1` (also hard-disabled in production) so streaming chat works offline.
- Observability endpoints:
  - `GET /healthz` (rewritten to `/api/healthz`)
  - `GET /metrics` (Prometheus text; `?format=json` for JSON)
  - `GET /debug/profile` (dev-only heap/CPU/event-loop snapshot when `TCHAT_DEV_PROFILER=1`; returns `404` in production)
- For Playwright against an already-running preview server:
  `PLAYWRIGHT_BASE_URL=http://localhost:3000 bunx playwright test`
