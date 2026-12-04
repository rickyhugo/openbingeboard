#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${CONFIRM:-}" != "1" ]]; then
	echo "Refusing to write to the remote D1 database." >&2
	echo "Preview with: pnpm import:title -- --imdb-id=tt1255953 --dry-run" >&2
	echo "Set CONFIRM=1 to fetch the requested titles and apply the import chunks." >&2
	exit 1
fi

exec pnpm exec tsx scripts/ingest.ts --import "$@"
