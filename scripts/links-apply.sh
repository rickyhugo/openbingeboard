#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${CONFIRM:-}" != "1" ]]; then
	echo "Refusing to write to the remote D1 database." >&2
	echo "Preview with: pnpm links:backfill -- --dry-run --limit=100" >&2
	echo "Set CONFIRM=1 to fetch provider links and apply the update chunks." >&2
	exit 1
fi

exec pnpm exec tsx scripts/backfill-offer-links.ts "$@"
