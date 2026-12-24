#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$PATH"

cd "$ROOT_DIR"
echo "Starting simca-worker (using .env DATABASE_URL and SMTP_* config)..."
exec cargo run -p simca-worker
