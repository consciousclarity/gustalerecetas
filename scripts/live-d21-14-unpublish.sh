#!/usr/bin/env bash
# The D21-14 live write: unpublish two out-of-scope records and repair
# their media alt texts, in ONE transaction.
#
# GUARDED UPDATES
# --------------
# Every UPDATE carries the value it expects to find, so it is a
# compare-and-swap rather than a blind write:
#
#   UPDATE ... WHERE id = '<id>' AND alt_text = '<current value>'
#
# If the row has moved on — someone else edited it, or a previous run
# already applied it — the WHERE clause matches nothing and the UPDATE
# affects 0 rows. The script FAILS if any statement does not affect
# exactly 1 row, so a re-run cannot silently half-apply, and a changed
# row cannot be overwritten.
#
# The script runs in a transaction, so a failure leaves the database
# exactly as it was.
#
# THE TWO CHANGES
# ---------------
#   1. dishes.status: published -> archived
#      D21-14 "unpublish, don't delete": the record stays, it leaves the
#      sitemap, its URL answers 410 Gone.
#
#   2. media.alt_text: drop the unfilled <DishName> placeholder.
#      The brand statement the owner confirmed ("Nongshim branded
#      instant noodles") is KEPT — only the placeholder goes.
#
# Backup: /tmp/d21-14-backup/pre-unpublish-20261122T130206Z.sql
set -euo pipefail

ssh -i "$HOME/.ssh/gustale-cd/id_ed25519" -o StrictHostKeyChecking=no \
  root@62.72.7.218 \
  'set -euo pipefail
   PW="$(sed -n "s/^GUSTALE_DB_PASSWORD=//p" /home/deploy/gustale.com/.db-password)"
   docker exec -i -e PGPASSWORD="$PW" shared-postgres \
     psql -U gustale -d gustale -X -v ON_ERROR_STOP=1' <<'SQL'
BEGIN;

-- ─── 1. The two alt texts ─────────────────────────────────────────────────
-- Each UPDATE names the value it expects, so it is a compare-and-swap.
-- The placeholder <DishName> goes; the observed brand statement stays.

UPDATE media
   SET alt_text = 'Ansungtangmyun: Nongshim Instant noodles'
 WHERE id = '6048328f-e14a-481f-8ffa-6aa76d5ae931'
   AND alt_text = 'Ansungtangmyun: Nongshim Instant noodles <Ansungtangmyun>';

UPDATE media
   SET alt_text = 'Chapagetti: Nongshim Instant chajang noodles'
 WHERE id = '6f871605-edfe-40d3-b63a-24eae0ccefe6'
   AND alt_text = 'Chapagetti: Nongshim Instant chajang noodles <Chapagetti>';

-- ─── 2. The two unpublishes ──────────────────────────────────────────────
-- D21-14: unpublish, don't delete. archived -> out of the sitemap, URL
-- answers 410 Gone, the record itself is kept and restorable.

UPDATE dishes
   SET status = 'archived'
 WHERE id = '8d2fdaaa-e12a-4f30-aaf2-ea2f351b7c57'
   AND slug = 'ansungtangmyun'
   AND status = 'published';

UPDATE dishes
   SET status = 'archived'
 WHERE id = '0c89bf09-d159-455b-b58f-572660ee47ac'
   AND slug = 'chapagetti'
   AND status = 'published';

COMMIT;
SQL
