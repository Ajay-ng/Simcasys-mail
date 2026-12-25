#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR/apps/mail"
NEXT_PUBLIC_API_BASE_URL="${NEXT_PUBLIC_API_BASE_URL:-http://localhost:8081/api/v1}" \
NEXT_PUBLIC_FRONTEND_APP_URL="${NEXT_PUBLIC_FRONTEND_APP_URL:-http://localhost:3000}" \
exec npm run dev
