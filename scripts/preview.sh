#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PORT="${PORT:-3000}"
HOST="${HOST:-0.0.0.0}"
DEV_HMR="${DEV_HMR:-0}"
LOCAL_DB_URL="postgresql://tchat:tchat@127.0.0.1:54332/tchat"
BETTER_AUTH_SECRET_LOCAL="${BETTER_AUTH_SECRET:-tchat-local-dev-secret-0123456789abcdef}"

SERVER_PID=""
cleanup() {
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "[preview] Starting local Postgres via compose.dev.yaml..."
docker compose -f compose.dev.yaml up -d --wait

echo "[preview] Running idempotent devseed..."
DATABASE_URL="$LOCAL_DB_URL" DB_DRIVER="pg" bun scripts/devseed.ts

if [[ "$DEV_HMR" != "1" ]] && [[ ! -f ".next/BUILD_ID" ]]; then
  echo "[preview] Building Next.js production bundle (set DEV_HMR=1 for Turbopack dev server)..."
  bun run build
fi

# Detect Tailscale MagicDNS and IPv4 if available
TS_DNS=""
TS_IP=""
if command -v tailscale >/dev/null 2>&1; then
  TS_IP="$(tailscale ip -4 2>/dev/null | head -n 1 || true)"
  TS_DNS="$(
    tailscale status --self --json 2>/dev/null \
      | bun -e '
          try {
            const data = JSON.parse(await new Response(Bun.stdin).text());
            const dns = data?.Self?.DNSName ?? "";
            process.stdout.write(dns.replace(/\.$/, ""));
          } catch {}
        ' 2>/dev/null || true
  )"
fi

TRUSTED_ORIGINS="http://localhost:${PORT},http://127.0.0.1:${PORT}"
if [[ -n "$TS_DNS" ]]; then
  TRUSTED_ORIGINS="${TRUSTED_ORIGINS},http://${TS_DNS}:${PORT},https://${TS_DNS}"
fi
if [[ -n "$TS_IP" ]]; then
  TRUSTED_ORIGINS="${TRUSTED_ORIGINS},http://${TS_IP}:${PORT}"
fi

# Default to mock AI if no Gemini key is configured in the environment
MOCK_AI_VAL="${TCHAT_MOCK_AI:-}"
if [[ -z "$MOCK_AI_VAL" && -z "${GOOGLE_GENERATIVE_AI_API_KEY:-}" ]]; then
  MOCK_AI_VAL="1"
fi

if [[ "$DEV_HMR" == "1" ]]; then
  SERVER_CMD=(bunx next dev --turbopack -H "$HOST" -p "$PORT")
else
  SERVER_CMD=(bunx next start -H "$HOST" -p "$PORT")
fi

# Pin local overrides AFTER any optional Infisical secret injection so cloud dev
# secrets can never hijack the local preview database.
LOCAL_ENV_CMD=(
  env
  "APP_ENV=development"
  "DATABASE_URL=${LOCAL_DB_URL}"
  "DB_DRIVER=pg"
  "PORT=${PORT}"
  "BETTER_AUTH_SECRET=${BETTER_AUTH_SECRET_LOCAL}"
  "BETTER_AUTH_URL=http://localhost:${PORT}"
  "NEXT_PUBLIC_APP_URL=http://localhost:${PORT}"
  "BETTER_AUTH_TRUSTED_ORIGINS=${TRUSTED_ORIGINS}"
  "TCHAT_DEV_AUTH=1"
  "TCHAT_DEV_PROFILER=1"
  "TCHAT_MOCK_AI=${MOCK_AI_VAL}"
  "${SERVER_CMD[@]}"
)

USE_INFISICAL_ACTIVE=0
if [[ "${USE_INFISICAL:-0}" == "1" ]] || [[ -f ".infisical.json" ]]; then
  if command -v infisical >/dev/null 2>&1; then
    if [[ -n "${INFISICAL_TOKEN:-}" ]] || infisical user get token </dev/null >/dev/null 2>&1; then
      USE_INFISICAL_ACTIVE=1
    fi
  fi
fi

echo "[preview] Starting TChat server on ${HOST}:${PORT} (HMR=${DEV_HMR}, mockAI=${MOCK_AI_VAL:-0})..."
if [[ "$USE_INFISICAL_ACTIVE" == "1" ]]; then
  infisical run --env=dev -- "${LOCAL_ENV_CMD[@]}" &
else
  "${LOCAL_ENV_CMD[@]}" &
fi
SERVER_PID=$!

# Poll /healthz until 200
HEALTH_URL="http://127.0.0.1:${PORT}/healthz"
READY=0
for _ in $(seq 1 60); do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "[preview] ERROR: server exited before becoming healthy." >&2
    exit 1
  fi
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.5
done

if [[ "$READY" != "1" ]]; then
  echo "[preview] ERROR: timed out waiting for ${HEALTH_URL}" >&2
  exit 1
fi

echo ""
echo "=================================================================="
echo "  TChat Local Dev Preview is READY"
echo "=================================================================="
echo "  Local URL:       http://localhost:${PORT}"
if [[ -n "$TS_DNS" ]]; then
  echo "  Tailscale DNS:   http://${TS_DNS}:${PORT}"
fi
if [[ -n "$TS_IP" ]]; then
  echo "  Tailscale IPv4:  http://${TS_IP}:${PORT}"
fi
echo ""
echo "  Dev Login:       dev@tchat.local / dev-password-1234"
echo "  Health check:    http://localhost:${PORT}/healthz"
echo "  Metrics:         http://localhost:${PORT}/metrics"
echo "  Dev Profiler:    http://localhost:${PORT}/debug/profile"
if [[ -n "$TS_DNS" ]]; then
  echo ""
  echo "  Secure-context options (if testing Clipboard / WebCrypto / HTTPS):"
  echo "    SSH tunnel:      ssh -N -L ${PORT}:127.0.0.1:${PORT} $(whoami)@${TS_DNS}"
  echo "    Tailscale HTTPS: tailscale serve --bg ${PORT}  -> https://${TS_DNS}"
fi
echo "=================================================================="
echo "  Press Ctrl-C to stop."
echo ""

wait "$SERVER_PID"
