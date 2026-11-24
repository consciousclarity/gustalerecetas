#!/usr/bin/env bash
# Take a READ-ONLY snapshot of the LIVE database, over SSH, for a dry run.
#
# WHY THIS SCRIPT EXISTS
#
# The dry run needs a copy of live to apply a migration to twice before
# the migration touches live. That copy is a READ of production -- and
# a read of production is the one operation that must be visible as
# such, in a file, rather than buried inside a script that has other
# work to do.
#
# So the read lives HERE, alone, and the dry run script receives the
# finished snapshot as a parameter. The dry run script therefore cannot
# reach live at all, which is what lets
# scripts/check-no-live-db-defaults.py accept it without an allowlist
# entry.
#
# WHAT IT DOES
#
#   1. `pg_dump -Fc` of the live database, run INSIDE the production
#      container (so it reads the running database, not a file copy).
#   2. copies the dump out to the VPS host and `scp`s it to this machine.
#   3. reports its size and sha256, so the copy can be verified against
#      what was dumped.
#
# IT IS READ-ONLY. `pg_dump` reads and writes nothing to the database.
# No migration is applied here, and the dump is a snapshot of a
# consistent transaction.
#
# Usage: dryrun-remote-snapshot.sh <migration.sql> [out.dump]
set -uo pipefail

MIGRATION="${1:?usage: dryrun-remote-snapshot.sh <migration.sql> [out.dump]}"
OUT="${2:-/tmp/gustale_dryrun_snapshot_$(date -u +%Y%m%dT%H%M%SZ).dump}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
case "$MIGRATION" in
  /*) ;;
  *) MIGRATION="${REPO_ROOT}/${MIGRATION}" ;;
esac
[ -f "$MIGRATION" ] || { echo "FAILED: no such migration file: $MIGRATION" >&2; exit 1; }

SSH_KEY="${GUSTALE_LIVE_SSH_KEY:-$HOME/.ssh/gustale-cd/id_ed25519}"
PROD_HOST="${GUSTALE_LIVE_HOST:-root@62.72.7.218}"
PROD_PG_CONTAINER="${GUSTALE_LIVE_PG_CONTAINER:-shared-postgres}"
LIVE_DB="${GUSTALE_LIVE_DB_NAME:-gustale}"

REMOTE_SNAPSHOT="/tmp/gustale_dryrun_snapshot_$$.dump"

cleanup() {
  ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST" \
    "rm -f $REMOTE_SNAPSHOT" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== taking a READ-ONLY snapshot of live ($LIVE_DB on $PROD_HOST) ==="
ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST" \
  "docker exec -u postgres $PROD_PG_CONTAINER pg_dump -U postgres -d $LIVE_DB --format=custom > $REMOTE_SNAPSHOT \
     && ls -l $REMOTE_SNAPSHOT && sha256sum $REMOTE_SNAPSHOT" \
  || { echo "FAILED: the snapshot failed." >&2; exit 1; }

echo
echo "=== copying it down ==="
scp -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST:$REMOTE_SNAPSHOT" "$OUT" \
  || { echo "FAILED: the copy down failed." >&2; exit 1; }
ls -l "$OUT"
sha256sum "$OUT"

echo
echo "SNAPSHOT=$OUT"
echo "SNAPSHOT_OK=1  (the dry run can now use this file)"
