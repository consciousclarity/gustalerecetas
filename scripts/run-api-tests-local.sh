#!/usr/bin/env bash
# Run the API test suite against the TEST CONTAINER's database.
#
# The EXISTING `scripts/run-api-tests.sh` runs against the local dev
# Postgres on port 5432, reading the password out of `.env`. This one
# runs against the dedicated test container on port 5434, and builds the
# DSN from that container's own variables -- so no secret is written
# into this file and none is printed.
#
# Usage: bash scripts/run-api-tests-local.sh [vitest args...]
#
# The database name comes from GUSTALE_TEST_DB_NAME and defaults to
# `gustale_ci_local` -- the CI-SHAPED database, built by
# scripts/repro-ci-db.sh. It used to default to `gustale_t_5c002b54`,
# and a local run against a thin stub (7 dishes, no lineages) proves
# nothing: most contract tests SKIP themselves when their fixture data
# is absent, so a green local run said nothing about whether the change
# broke anything. The CI-shaped database has the full chain, the seeds
# and the fixtures, so a local run means what CI means.
#
# Build it first:
#     bash scripts/repro-ci-db.sh gustale_ci_local
#     bash scripts/run-api-tests-local.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# shellcheck source=/dev/null
source "$REPO_ROOT/scripts/lib/test_pg.sh"

DB_NAME="${GUSTALE_TEST_DB_NAME:-gustale_ci_local}"

# The database must EXIST, and it must be the CI-shaped one.
#
# Without this check the failure is silent and misleading: a missing
# database makes the suite fail to connect (or, worse, the tests skip
# themselves and the run is GREEN with nothing tested). So the check
# refuses to run against a database that is not there, and it says how
# to build it.
if ! test_pg_psql postgres -tAc \
      "SELECT 1 FROM pg_database WHERE datname = '${DB_NAME}'" 2>/dev/null \
      | grep -qx 1; then
  echo "ERROR: the test database '$DB_NAME' does not exist on ${TEST_PG_CONTAINER}." >&2
  echo "       Build it with:" >&2
  echo "           bash scripts/repro-ci-db.sh ${DB_NAME}" >&2
  echo "       (or point GUSTALE_TEST_DB_NAME at a database that already exists)" >&2
  exit 1
fi

export DATABASE_URL="postgres://${TEST_PG_USER}:${TEST_PG_PASSWORD}@127.0.0.1:${TEST_PG_PORT}/${DB_NAME}"

# The same non-secret values CI uses. The server boots through env
# validation before the tests run, so these must be present -- they are
# safe because nothing here talks to a real MinIO or auth provider.
export SESSION_SECRET="ci-session-secret-do-not-use-anywhere-real"
export AUTH_SECRET="ci-auth-secret-do-not-use-anywhere-real"
export BETTER_AUTH_SECRET="ci-auth-secret-do-not-use-anywhere-real"
export MINIO_ENDPOINT="http://127.0.0.1:9000"
export MINIO_ACCESS_KEY="minioadmin"
export MINIO_SECRET_KEY="minioadmin"
export MINIO_BUCKET_PUBLIC="gustale-media"
export MINIO_BUCKET_PRIVATE="gustale-media-private"
export NODE_ENV="test"

cd "$REPO_ROOT/apps/api"
exec npx vitest run "$@"
