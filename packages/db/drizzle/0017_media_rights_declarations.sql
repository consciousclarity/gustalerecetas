-- 0017_media_rights_declarations.sql
-- Add the archival-scan DECLARATIONS to `media`.
--
-- See packages/db/src/schema/index.ts for the columns' meaning, and
-- tools/hermes-skills/gustale-atlas-writer/references/RESEARCH-SOURCES.md §7
-- for why they are needed.
--
-- 0070 added the four PROVENANCE facts: the rights URI, the item page, the
-- holding institution and the credit line. A scan also has to say what was
-- DONE to the file before it may be published:
--
--   rights_transformations  which of the permitted operations was applied
--                           (none | resize | format-conversion |
--                            resize-and-format-conversion). This is a
--                           statement about the BYTES, so it is set by the
--                           ingest CLI from the decoded image and never by
--                           a caller.
--
--   rights_share_alike      the share-alike obligation that travels with the
--                           image under CC BY-SA.
--
-- Both are nullable, and both stay NULL for every existing row. A NULL
-- means "nothing was declared", and the attach boundary REFUSES a scan
-- whose declarations are missing -- so a NULL is never mistaken for a
-- declaration.
--
-- This is the drizzle-chain half of the change. The numeric-chain half is
-- db/migrations/0072_media_rights_declarations.sql, which carries the
-- in-transaction proofs and the triggers. Both halves use IF NOT EXISTS, so
-- applying both is safe in either order.

CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
  id          integer PRIMARY KEY,
  hash        text    NOT NULL,
  created_at  bigint
);

ALTER TABLE media
  ADD COLUMN IF NOT EXISTS rights_transformations text;

ALTER TABLE media
  ADD COLUMN IF NOT EXISTS rights_share_alike text;

-- Drizzle migration tracking row (mirrors the existing convention; the
-- 0009-0016 migrations used the same hardcoded id scheme).
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at)
VALUES (
  17,
  'media_rights_declarations',
  EXTRACT(EPOCH FROM NOW()) * 1000
)
ON CONFLICT (id) DO NOTHING;
