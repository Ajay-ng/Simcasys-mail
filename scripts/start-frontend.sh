#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR/apps/frontend"
NEXT_PUBLIC_API_BASE_URL=http://localhost:8081/api/v1 \
NEXT_PUBLIC_MAIL_APP_URL="${NEXT_PUBLIC_MAIL_APP_URL:-http://localhost:3002}" \
exec npm run dev
