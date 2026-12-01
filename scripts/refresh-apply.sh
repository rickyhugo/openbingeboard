#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${CONFIRM:-}" != "1" ]]; then
	echo "Refusing to write to the remote D1 database." >&2
	echo "Preview with: doppler run --config prd -- pnpm exec tsx scripts/ingest.ts --existing --dry-run" >&2
	echo "Set CONFIRM=1 to fetch every title and apply the refresh chunks." >&2
	exit 1
fi

exec pnpm exec tsx scripts/ingest.ts --existing "$@"
