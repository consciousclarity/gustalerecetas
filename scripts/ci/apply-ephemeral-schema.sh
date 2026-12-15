#!/usr/bin/env bash
# Apply the committed base schema (role setup, extensions, Drizzle chain, and
# MANIFEST.toml phase=schema migrations) to the ephemeral CI Postgres database.
#
# Extracted from `.github/workflows/ci.yml` ("Apply schema to ephemeral DB")
# so the migration-apply sequence can be syntax-checked, dry-run tested, and
# reused outside inline workflow YAML (#492).
#
# Environment defaults match the CI Postgres service container:
#   PGHOST=127.0.0.1  PGPORT=5432  PGUSER=postgres
#   PGPASSWORD=gustale  PGDATABASE=gustale_ci
#
# Options:
#   --dry-run   Print the ordered SQL files that would be applied and exit 0.
#   -h, --help  Show usage and exit 0.
set -euo pipefail

DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: bash scripts/ci/apply-ephemeral-schema.sh [--dry-run] [-h|--help]

Applies the CI migration role, PostGIS/uuid-ossp extensions, committed
packages/db/drizzle/*.sql files, and db/migrations/MANIFEST.toml (phase=schema)
files to the ephemeral CI database.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-5432}"
PGUSER="${PGUSER:-postgres}"
PGPASSWORD="${PGPASSWORD:-gustale}"
PGDATABASE="${PGDATABASE:-gustale_ci}"

run_psql() {
  PGPASSWORD="$PGPASSWORD" psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" -v ON_ERROR_STOP=1 "$@"
}

mapfile -t drizzle_files < <(git ls-files 'packages/db/drizzle/*.sql' | LC_ALL=C sort)
if [ "${#drizzle_files[@]}" -eq 0 ]; then
  echo "No committed packages/db/drizzle/*.sql migrations found" >&2
  exit 1
fi

mapfile -t gus_files < <(python3 scripts/read-migration-manifest.py --phase schema)
if [ "${#gus_files[@]}" -eq 0 ]; then
  echo "The migration manifest produced an empty schema list" >&2
  exit 1
fi

for f in "${gus_files[@]}"; do
  if ! git ls-files --error-unmatch "$f" >/dev/null 2>&1; then
    echo "Missing committed migration $f" >&2
    exit 1
  fi
done

if [ "$DRY_RUN" -eq 1 ]; then
  echo "role: scripts/ci-migration-role.sql"
  echo "extensions: postgis, uuid-ossp"
  for f in "${drizzle_files[@]}"; do
    echo "drizzle: $f"
  done
  for f in "${gus_files[@]}"; do
    echo "schema: $f"
  done
  exit 0
fi

# 1. Create the ordinary bot role (`gustale`) while running as superuser (`postgres`).
run_psql -f scripts/ci-migration-role.sql

# 2. Extensions required by the schema.
run_psql \
  -c "CREATE EXTENSION IF NOT EXISTS postgis;" \
  -c "CREATE EXTENSION IF NOT EXISTS \"uuid-ossp\";"

# 3. Drizzle base chain (sorted deterministically from git-tracked files).
for f in "${drizzle_files[@]}"; do
  echo "Applying $f"
  run_psql -f "$f"
done

# 4. GUS schema-phase migrations from db/migrations/MANIFEST.toml.
for f in "${gus_files[@]}"; do
  echo "Applying $f"
  run_psql -f "$f"
done
