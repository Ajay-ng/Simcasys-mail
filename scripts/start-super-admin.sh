#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR/apps/super-admin"
rm -rf .next
NEXT_PUBLIC_API_BASE_URL=http://localhost:8081/api/v1 exec npm run dev
