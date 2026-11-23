-- 0016_media_rights_fields.sql
-- Add the archival-scan rights provenance to `media`.
--
-- See packages/db/src/schema/index.ts for the columns' meaning, and
-- tools/hermes-skills/gustale-atlas-writer/references/RESEARCH-SOURCES.md §7
-- for why they are needed: a scan must carry the rights URI, the item page,
-- the holding institution and the credit line as four separate facts.
--
-- `credit` and `license` cannot hold them. `license` is a free-text label
-- ("CC BY-SA 4.0", "Public domain") rather than a URI, and `credit` is a
-- sentence with the author, the work, the source and the institution mashed
-- together.
--
-- The columns are nullable and are left NULL for every existing row, so
-- nothing that renders today changes. The rights ALLOWLIST (Public Domain
-- Mark 1.0, CC0 1.0, CC BY) and BANLIST (NC, ND, BY-SA) are enforced by the
-- Atlas writer's `check_atlas.py`, not by a database CHECK: the table also
-- holds covers, and a CHECK cannot tell a scan from a cover.
--
-- This is the drizzle-chain half of the change. The numeric-chain half is
-- db/migrations/0070_media_rights_fields.sql, which carries the in-transaction
-- proofs and the ledger row. Both halves use IF NOT EXISTS, so applying both
-- is safe in either order.

CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
  id          integer PRIMARY KEY,
  hash        text    NOT NULL,
  created_at  bigint
);

ALTER TABLE media
  ADD COLUMN IF NOT EXISTS rights_statement text;

ALTER TABLE media
  ADD COLUMN IF NOT EXISTS source_url text;

ALTER TABLE media
  ADD COLUMN IF NOT EXISTS holding_institution text;

ALTER TABLE media
  ADD COLUMN IF NOT EXISTS rights_credit text;

-- Drizzle migration tracking row (mirrors the existing convention; the
-- 0009-0015 migrations used the same hardcoded id scheme).
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at)
VALUES (
  16,
  'media_rights_fields',
  EXTRACT(EPOCH FROM NOW()) * 1000
)
ON CONFLICT (id) DO NOTHING;
