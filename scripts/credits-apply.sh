#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${CONFIRM:-}" != "1" ]]; then
	echo "Refusing to write to the remote D1 database." >&2
	echo "Generate SQL only with: pnpm exec tsx scripts/backfill-credits.ts --dry-run" >&2
	echo "Set CONFIRM=1 to fetch missing credits and apply the chunks." >&2
	exit 1
fi

exec pnpm exec tsx scripts/backfill-credits.ts "$@"
