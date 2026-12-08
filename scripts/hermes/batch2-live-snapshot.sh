#!/usr/bin/env bash
# Take a READ-ONLY snapshot of the LIVE database for the Batch 2 rehearsal.
#
# READ-ONLY: `pg_dump` reads and writes nothing to the database. The
# dump is taken INSIDE the production container (that is where pg_dump
# lives -- the host has no pg_dump binary), copied out to the VPS host
# and scp'd down here. No migration is applied and no live write happens.
#
# The dump lands on the LOCAL test postgres, in its own throwaway
# database. Live is never a target.
set -euo pipefail

OUT="${1:-/tmp/live-batch2-copy.dump}"
SSH_KEY="${GUSTALE_LIVE_SSH_KEY:-$HOME/.ssh/gustale-cd/id_ed25519}"
PROD_HOST="${GUSTALE_LIVE_HOST:-root@62.72.7.218}"
PROD_PG_CONTAINER="${GUSTALE_LIVE_PG_CONTAINER:-shared-postgres}"
LIVE_DB="${GUSTALE_LIVE_DB_NAME:-gustale}"

REMOTE="/tmp/live-batch2-$$.dump"

cleanup() {
  ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST" \
    "rm -f $REMOTE" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== READ-ONLY snapshot of live ($LIVE_DB on $PROD_HOST) ==="
ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST" \
  "docker exec -u postgres $PROD_PG_CONTAINER pg_dump -U postgres -d $LIVE_DB --format=custom > $REMOTE \
     && ls -l $REMOTE && sha256sum $REMOTE"

scp -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 \
  "$PROD_HOST:$REMOTE" "$OUT" >/dev/null

echo "=== local copy ==="
ls -l "$OUT"
sha256sum "$OUT"
echo "SNAPSHOT: $OUT"
