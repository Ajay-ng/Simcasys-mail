#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$PATH"

echo "1. Ensuring Redis is running on :6379..."
if ! redis-cli -p 6379 ping >/dev/null 2>&1; then
  redis-server --port 6379 --dir /tmp --daemonize yes
fi

cd "$ROOT_DIR"

echo "2. Starting simca-worker in background..."
cargo run -p simca-worker &
WORKER_PID=$!

cleanup() {
  if kill -0 "$WORKER_PID" >/dev/null 2>&1; then
    echo "Stopping simca-worker (PID $WORKER_PID)..."
    kill -TERM "$WORKER_PID" >/dev/null 2>&1 || true
    wait "$WORKER_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

echo "3. Starting simca-backend on http://localhost:8081 (using .env DATABASE_URL)..."
API_BIND_ADDR="${API_BIND_ADDR_OVERRIDE:-0.0.0.0:8081}" \
REDIS_URL="${REDIS_URL:-redis://localhost:6379}" \
cargo run -p simca-backend
