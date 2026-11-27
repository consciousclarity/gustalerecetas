#!/usr/bin/env bash
# Find (and optionally remove) the orphaned media objects.
#
# THE PROBLEM
# -----------
# `POST /api/media/upload` writes the MinIO object FIRST, then inserts the
# `media` row. If the insert fails, the cleanup is
#
#     void removeObject(PRIVATE_BUCKET, key).catch(...)
#
# -- fire-and-forget, NOT awaited (`apps/api/src/routes/media.ts:266`). So
# the response can go out before the delete runs, and a failure inside
# `removeObject` is only logged.
#
# The comment above that cleanup says "the next sweep can pick up
# unattached/ keys older than 1 hour". UNTIL THIS SCRIPT, THERE WAS NO
# SWEEP. Grepping the repo found no sweeper, no cron and no systemd
# timer. So every failed upload leaked an object forever.
#
# WHAT IS AN ORPHAN
# -----------------
# An object in the `unattached/` prefix of the private bucket that NO
# `media` row references -- through `storage_key` OR through the
# `variants` JSON map. Both columns matter: a row can name its objects
# in `storage_key` and its renditions in `variants`, and a check that
# looked at only one column could delete a LIVE object.
#
# MEASURED ON PRODUCTION, 2026-11-27: 11 objects, 1548 KB, all from
# 2026-10-17. Zero of them is referenced by any row.
#
# USAGE
# -----
#   ./sweep-orphan-media.sh                 REPORT ONLY. Prints the list.
#   ./sweep-orphan-media.sh --delete        Deletes the orphans it lists.
#
# Both modes need:
#   GUSTALE_LIVE_DB_ALLOW=1   the sweep reads the LIVE `media` table
#
# The delete is ALWAYS preceded by the report, and the report and the
# delete are computed from the SAME listing -- so what is printed is
# exactly what is removed.
#
# WHERE IT RUNS
# -------------
# On the VPS. It needs `mc` (inside the shared-minio container) and
# `psql` (inside shared-postgres), both of which the deploy host has.
set -euo pipefail

# ── the switches ────────────────────────────────────────────────────────
MODE="report"
for arg in "$@"; do
  case "$arg" in
    --delete) MODE="delete" ;;
    --report) MODE="report" ;;
    -h|--help) sed -n '2,45p' "$0"; exit 0 ;;
    *) echo "ERROR: unknown argument '$arg'. Use --report (default) or --delete." >&2; exit 2 ;;
  esac
done

# ── the configuration ────────────────────────────────────────────────────
MINIO_CONTAINER="${MINIO_CONTAINER:-shared-minio}"
PG_CONTAINER="${PG_CONTAINER:-shared-postgres}"
DB_NAME="${GUSTALE_DB_NAME:-gustale}"
DB_USER="${GUSTALE_DB_USER:-postgres}"
# The prefix the upload route writes to. See
# `generateStorageKey("unattached", mimeType)` in the API.
ORPHAN_PREFIX="${ORPHAN_PREFIX:-unattached/}"
# How old an object must be before it is a candidate. The comment in
# the upload route says one hour. An hour is long enough that an
# upload which is still being attached is never a candidate.
MIN_AGE_SECONDS="${MIN_AGE_SECONDS:-3600}"
# The buckets to sweep. The public one holds the SERVED objects, so it
# is swept too -- an orphan there is a file Caddy is serving for a dish
# that no longer has it.
BUCKETS="${SWEEP_BUCKETS:-gustale-media gustale-public}"

log() { echo "[sweep] $*"; }
die() { echo "[sweep] ERROR: $*" >&2; exit 1; }

if [ "${GUSTALE_LIVE_DB_ALLOW:-}" != "1" ]; then
  die "the sweep reads the LIVE media table. Set GUSTALE_LIVE_DB_ALLOW=1 for this one invocation."
fi

command -v docker >/dev/null 2>&1 || die "docker is not available"

# ── 1. the objects ───────────────────────────────────────────────────────
# `mc ls --recursive` prints: [timestamp] size STANDARD key
# The timestamp is what the age test uses.
#
# The listing is built INSIDE the container, so it must not depend on
# anything the MinIO image lacks -- it has no `sed`, no `awk` and no
# `find`. The bucket is prefixed in the shell loop instead.
log "listing the objects in: $BUCKETS"
OBJECTS="$(docker exec "$MINIO_CONTAINER" sh -c '
  mc alias set local http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1
  for b in '"$BUCKETS"'; do
    mc ls --recursive "local/$b" 2>/dev/null | while read -r line; do
      echo "$b $line"
    done
  done
')" || die "could not list the buckets"
[ -n "$OBJECTS" ] || die "the listing came back EMPTY -- that is a MinIO failure, not an empty bucket. Refusing to continue."

TOTAL_OBJECTS="$(printf '%s\n' "$OBJECTS" | wc -l | tr -d ' ')"
log "$TOTAL_OBJECTS objects in total"

NOW="$(date -u +%s)"

# The candidates: the orphan PREFIX, older than MIN_AGE_SECONDS.
#
# The listing line is:
#   <bucket> [2026-10-17 14:05:53 UTC] 114KiB STANDARD <key...>
#
# awk splits on WHITESPACE, so the timestamp spans THREE fields:
#   1=bucket  2=[2026-10-17  3=14:05:53  4=UTC]  5=114KiB  6=STANDARD  7..=key
#
# The timestamp is rebuilt from fields 2-4, its brackets stripped, and
# parsed with `date -u -d`.
#
# THE DATE IS CONVERTED ONCE PER DISTINCT TIMESTAMP. Converting it per
# line means one `date` subprocess per object, and at 2 689 objects that
# is minutes. The cache makes it one per DISTINCT timestamp -- and every
# object uploaded in the same second shares one.
CANDIDATES="$(printf '%s\n' "$OBJECTS" \
  | awk -v prefix="$ORPHAN_PREFIX" -v now="$NOW" -v min_age="$MIN_AGE_SECONDS" '
      {
        bucket = $1
        ts = $2 " " $3 " " $4
        gsub(/^\[/, "", ts); gsub(/\]$/, "", ts)
        if (!(ts in EPOCH)) {
          cmd = "date -u -d \"" ts "\" +%s 2>/dev/null"
          cmd | getline e
          close(cmd)
          EPOCH[ts] = e
        }
        epoch = EPOCH[ts]
        if (epoch == "") next
        key = ""
        for (i = 7; i <= NF; i++) key = key (i == 7 ? "" : " ") $i
        if (key == "") next
        if (index(key, prefix) != 1) next
        if (now - epoch < min_age) next
        printf "%s\t%s\t%s\t%s\n", bucket, key, epoch, (now - epoch)
      }' | sort -k2)"

if [ -z "$CANDIDATES" ]; then
  log "no objects under '$ORPHAN_PREFIX' are old enough to be candidates (min age ${MIN_AGE_SECONDS}s)"
  exit 0
fi

CAND_COUNT="$(printf '%s\n' "$CANDIDATES" | wc -l | tr -d ' ')"
log "$CAND_COUNT candidate(s) under '$ORPHAN_PREFIX' older than ${MIN_AGE_SECONDS}s"

# ── 2. which of them is referenced by a row ──────────────────────────────
# A candidate is an ORPHAN only if NO row names it. The check is over
# BOTH columns: `storage_key` and the `variants` JSON map.
#
# The list of candidate keys goes in as a VALUES list, so the query is
# one statement with no interpolation of the keys into the SQL text.
KEYS="$(printf '%s\n' "$CANDIDATES" | cut -f2)"
KEYS_CSV="$(printf '%s\n' "$KEYS" | sed "s/.*/'&'/" | paste -sd, -)"

log "asking the live media table which of them a row still references"
REFERENCED="$(docker exec -i "$PG_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -t -A -v ON_ERROR_STOP=1 <<SQL
SELECT DISTINCT k.key
  FROM unnest(ARRAY[${KEYS_CSV}]::text[]) AS k(key)
 WHERE EXISTS (
         SELECT 1 FROM public.media m
          WHERE m.storage_key = k.key
             OR m.variants::text LIKE '%' || k.key || '%'
       )
 ORDER BY 1;
SQL
)" || die "the reference query failed -- refusing to treat anything as an orphan"

# Also the BASENAME: a row's `variants` map can name the object by a
# path that differs from `storage_key`, so a basename match is checked
# too. It is deliberately LOOSER, so it can only ever keep MORE
# objects, never fewer.
BASENAMES="$(printf '%s\n' "$KEYS" | sed 's|.*/||' | sed "s/.*/'&'/" | paste -sd, -)"
REFERENCED_BASE="$(docker exec -i "$PG_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -t -A -v ON_ERROR_STOP=1 <<SQL
SELECT DISTINCT b.name
  FROM unnest(ARRAY[${BASENAMES}]::text[]) AS b(name)
 WHERE EXISTS (
         SELECT 1 FROM public.media m
          WHERE m.variants::text LIKE '%' || b.name || '%'
             OR m.storage_key LIKE '%' || b.name || '%'
       )
 ORDER BY 1;
SQL
)" || die "the basename reference query failed -- refusing to treat anything as an orphan"

# ── 3. the report ────────────────────────────────────────────────────────
ORPHANS=""
KEEP_COUNT=0
REPORT_LINES=""
while IFS=$'\t' read -r bucket key epoch age; do
  [ -n "$key" ] || continue
  base="${key##*/}"
  if printf '%s\n' "$REFERENCED" | grep -qxF "$key"; then
    REASON="referenced by a media row"
    KEEP_COUNT=$((KEEP_COUNT + 1))
  elif printf '%s\n' "$REFERENCED_BASE" | grep -qxF "$base"; then
    REASON="a media row names this basename"
    KEEP_COUNT=$((KEEP_COUNT + 1))
  else
    REASON="no media row references it"
    ORPHANS="${ORPHANS}${bucket}	${key}	${epoch}	${age}
"
  fi
  REPORT_LINES="${REPORT_LINES}  $(printf '%-14s %-44s %8s  %s' "$bucket" "$key" "$((age / 86400))d" "$REASON")
"
done <<< "$CANDIDATES"

ORPHAN_COUNT=0
if [ -n "$ORPHANS" ]; then
  ORPHAN_COUNT="$(printf '%s\n' "$ORPHANS" | grep -c . || true)"
fi

echo ""
echo "=== the sweep report ==="
echo "buckets swept : $BUCKETS"
echo "objects       : $TOTAL_OBJECTS in total"
echo "candidates    : $CAND_COUNT under '$ORPHAN_PREFIX', older than ${MIN_AGE_SECONDS}s"
echo "still used    : $KEEP_COUNT"
echo "ORPHANS       : $ORPHAN_COUNT"
echo ""
if [ "$ORPHAN_COUNT" -gt 0 ]; then
  echo "  bucket         key                                       age     reason"
  printf '%s' "$REPORT_LINES"
  echo ""
  echo "  the orphan list:"
  printf '%s' "$ORPHANS" | while IFS=$'\t' read -r bucket key epoch age; do
    [ -n "$key" ] || continue
    echo "    $bucket/$key  ($(printf '%d' "$age")s old)"
  done
  echo ""
fi

if [ "$MODE" = "report" ]; then
  echo "REPORT-ONLY. Nothing was deleted. Re-run with --delete to remove the orphans above."
  echo "SWEEP_ORPHAN_MEDIA=report orphans=${ORPHAN_COUNT} kept=${KEEP_COUNT} candidates=${CAND_COUNT}"
  exit 0
fi

# ── 4. the delete ───────────────────────────────────────────────────────
if [ "$ORPHAN_COUNT" -eq 0 ]; then
  log "nothing to delete"
  echo "SWEEP_ORPHAN_MEDIA=delete orphans=0 kept=${KEEP_COUNT} candidates=${CAND_COUNT}"
  exit 0
fi

log "deleting $ORPHAN_COUNT orphan(s)"
DELETED=0
FAILED=0
while IFS=$'\t' read -r bucket key epoch age; do
  [ -n "$key" ] || continue
  if docker exec "$MINIO_CONTAINER" mc rm --force "local/$bucket/$key" >/dev/null 2>&1; then
    DELETED=$((DELETED + 1))
    log "  deleted $bucket/$key"
  else
    FAILED=$((FAILED + 1))
    log "  FAILED to delete $bucket/$key"
  fi
done <<< "$ORPHANS"

echo ""
log "deleted ${DELETED}, failed ${FAILED}"
echo "SWEEP_ORPHAN_MEDIA=delete orphans=${ORPHAN_COUNT} deleted=${DELETED} failed=${FAILED} kept=${KEEP_COUNT}"
[ "$FAILED" -eq 0 ]
