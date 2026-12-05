.PHONY: test test-integration test-e2e bench perf dev-up dev-down seed preview bundle-budget build verify

DEV_DATABASE_URL ?= postgresql://tchat:tchat@127.0.0.1:54332/tchat

## Fast pre-commit feedback loop: typecheck, lint, and pure unit tests
test:
	bunx tsc --noEmit
	bun run lint
	bun test src/lib/chat/markdown-blocks.test.ts src/lib/env-guards.test.ts

## Real-Postgres integration tests across all DB/service modules
test-integration: dev-up
	TEST_DATABASE_URL="$(DEV_DATABASE_URL)" bun test src/lib/usage/quota.test.ts src/lib/chat/list.test.ts src/lib/db/devseed.test.ts

## Real headless Chromium smoke suite (Playwright)
test-e2e: dev-up seed
	@test -f .next/BUILD_ID || bun run build
	DATABASE_URL="$(DEV_DATABASE_URL)" bunx playwright test

## Hot-path microbenchmarks with allocation stats
bench:
	bun scripts/bench.ts

## Isolated latency/SLO check against a temporary Postgres DB (never mutates dev DB)
perf: dev-up
	DATABASE_URL="$(DEV_DATABASE_URL)" bun scripts/perfcheck.ts

## Start local Postgres 16 dependency (127.0.0.1:54332)
dev-up:
	docker compose -f compose.dev.yaml up -d --wait

## Stop local Postgres dependency
dev-down:
	docker compose -f compose.dev.yaml down

## Migrate and idempotently seed local dev Postgres
seed: dev-up
	DATABASE_URL="$(DEV_DATABASE_URL)" DB_DRIVER=pg bun scripts/devseed.ts

## Production build
build:
	bun run build

## Measure raw + gzipped JS/CSS sizes against budgets
bundle-budget:
	bun scripts/check-bundle-budget.ts

## Boot full-stack Tailscale-accessible local dev preview
preview:
	bash scripts/preview.sh

## Single pre-commit gate: unit tests + build + bundle budget + integration tests
verify: test build bundle-budget test-integration
