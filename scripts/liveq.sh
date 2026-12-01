#!/usr/bin/env bash
# Run a read-only query against the LIVE gustale database.
#
# The live DB is only reachable from the VPS: the password file lives at
# /home/deploy/gustale.com/.db-password and the postgres client lives in
# the shared-postgres container. This script carries the whole path so
# every live read is the same, auditable command.
#
# The SQL travels on STDIN, never in argv: argv crosses the SSH layer and
# gets re-quoted, which mangles parentheses and quotes.
#
# Usage: scripts/liveq.sh "SELECT ..."
set -euo pipefail

ssh -i "$HOME/.ssh/gustale-cd/id_ed25519" -o StrictHostKeyChecking=no \
  root@62.72.7.218 \
  'set -euo pipefail
   PW="$(sed -n "s/^GUSTALE_DB_PASSWORD=//p" /home/deploy/gustale.com/.db-password)"
   docker exec -i -e PGPASSWORD="$PW" shared-postgres \
     psql -U gustale -d gustale -X -A -F "|" -v ON_ERROR_STOP=1' <<< "$1"
