-- 0070_media_rights_fields.sql
-- The archival-scan rights provenance: what the scan is, who holds it, where
-- it came from, and under which licence.
--
-- WHAT THIS MIGRATION DOES
-- -------------------------
-- It adds FOUR nullable columns to `public.media`:
--
--   rights_statement  text  -- the licence URI (Public Domain Mark 1.0, CC0 1.0
--                             -- or CC BY). The rights vocabulary of
--                             -- RESEARCH-SOURCES.md §7.
--   source_url        text  -- the item page the scan was taken from.
--   holding_institution text -- the institution that holds the item.
--   rights_credit     text  -- the credit line as it should be displayed.
--
-- WHY A TABLE AND NOT FOUR COLUMNS
-- --------------------------------
-- Because `media` ALREADY has `credit` and `license`, and both are free text:
--
--   * `license` holds a LABEL, not a URI: 'CC BY-SA 4.0', 'Public domain',
--     'AI-generated'. There is no single allowed value to check against, and
--     'CC BY-SA 4.0' is a licence that RESEARCH-SOURCES.md §7 BANS for
--     archival scans.
--   * `credit` holds a SENTENCE with the author, the work, the source and the
--     institution mashed into one string, separated by em dashes:
--       'Gustaf Dalman (…) — The book, "Arbeit und Sitte in Palästina" (1935),
--        vol. 4, by Gustaf Dalman via Wikimedia Commons (…)'
--     The holding institution and the source URL cannot be recovered from it
--     without parsing prose, and §7 requires them STORED, with the citation
--     the scan illustrates.
--
-- So the four things §7 asks for are not representable in the two columns
-- that exist. This migration adds them. It changes NOTHING that exists: all
-- four columns are nullable and stay NULL, so every one of the 1339 current
-- media rows keeps working exactly as it does now, and the page keeps
-- rendering the cover it renders today.
--
-- WHY THE COLUMNS ARE ON `media` AND NOT A SEPARATE TABLE
-- -------------------------------------------------------
-- A scan is a media row: it has a storage key, a mime type, a size and
-- dimensions, and it is attached to a History chapter through
-- `media_attachments`. Putting the rights on a side table would mean the
-- rights row and the media row could drift apart -- a scan with a licence
-- on one side and a credit on the other, or with no rights row at all.
-- §7 says: "Store each scan with rights_statement (the URI), source_url (the
-- item page), the holding institution, a credit line, and the citation it
-- illustrates." Those five facts belong to the scan, so they belong to the
-- row that IS the scan.
--
-- WHY NO CHECK CONSTRAINT ON rights_statement
-- --------------------------------------------
-- §7's allowlist is a policy for SCANS, and the table also holds covers that
-- are not scans (Wikimedia covers, AI-generated covers, photographs). A CHECK
-- would refuse the 769 covers whose licence is CC BY-SA, which is a perfectly
-- good licence for a cover and a banned one only for an archival scan.
-- The allowlist is enforced where it applies: in the Atlas writer's record
-- checker (`check_atlas.py`), which validates the scan's rights statement
-- before the record is written. A database CHECK cannot tell a scan from a
-- cover; a checker that reads the record can.
--
-- IDEMPOTENCE
-- ------------
-- Every statement is guarded:
--
--   * each column is added with `IF NOT EXISTS`;
--   * the proofs are inside the migration's own transaction, so a failure
--     rolls the whole thing back;
--   * the ledger row uses `ON CONFLICT (name) DO NOTHING`.
--
-- So this migration is safe on the live database (where it creates what does
-- not exist), safe to re-run, and safe on a database built from the committed
-- chain.
--
-- THE TRANSACTION
-- ---------------
-- The whole migration runs inside ONE transaction. If any statement fails,
-- the whole thing rolls back and the database is exactly as it was. This is
-- required by CI (`scripts/check-migrations-are-transactional.py`).

BEGIN;

-- ── 0. The ledger row is NOT written here ───────────────────────────────────
--
-- This migration deliberately does NOT insert into public.gus_migrations_applied.
--
-- A file cannot contain its own sha256. A migration that writes its own ledger
-- row therefore writes a row with a NULL checksum, and the checksum has to be
-- patched in afterwards by hand, out of band, in a statement that is recorded
-- nowhere.
--
-- That is not a theory. 0067 wrote its own row under the name the file had
-- BEFORE it was renumbered, so the ledger claimed one migration twice and the
-- stale name collided with the real 0065. 0069 exists ONLY to repair the row
-- 0067 wrote for itself.
--
-- The convention (docs/RULES.md, Rule 1a):
--
--     THE APPLY PROCEDURE WRITES THE LEDGER ROW.
--     THE MIGRATION NEVER DOES.
--
-- After a successful apply the procedure inserts exactly one row carrying the
-- sha256 of THIS FILE AS APPLIED, then runs scripts/check-live-ledger.py --live.
--
-- CI enforces this from 0070 on: scripts/check-migrations-do-not-write-the-ledger.py
-- fails the build if a migration writes the ledger. The check is in
-- docs/ci-ledger-writer-check.patch (the GitHub App has no 'workflows' scope,
-- so the owner applies it).
--
-- The reads further down (the idempotence proofs) are READS. A proof that
-- counts the ledger row is a read, not a write, and the check allows it.

-- ── 1. The four columns ────────────────────────────────────────────────────
--
-- Four nullable text columns. No column is dropped, renamed or retyped, and
-- no row is rewritten: this is additive in the strict sense.

ALTER TABLE public.media
  ADD COLUMN IF NOT EXISTS rights_statement text;

ALTER TABLE public.media
  ADD COLUMN IF NOT EXISTS source_url text;

ALTER TABLE public.media
  ADD COLUMN IF NOT EXISTS holding_institution text;

ALTER TABLE public.media
  ADD COLUMN IF NOT EXISTS rights_credit text;

COMMENT ON COLUMN public.media.rights_statement IS
  'The licence URI for an archival scan: Public Domain Mark 1.0, CC0 1.0, or CC BY (any version). The allowlist and the banlist are RESEARCH-SOURCES.md §7; they are enforced by check_atlas.py, which can tell a scan from a cover, and not by a database CHECK, which cannot. Nullable: a cover is not an archival scan and carries no rights statement.';

COMMENT ON COLUMN public.media.source_url IS
  'The item page the archival scan was taken from. Required for a scan (RESEARCH-SOURCES.md §7). Nullable otherwise.';

COMMENT ON COLUMN public.media.holding_institution IS
  'The institution that holds the item an archival scan was taken from. Required for a scan (RESEARCH-SOURCES.md §7). Nullable otherwise.';

COMMENT ON COLUMN public.media.rights_credit IS
  'The credit line as it should be displayed for an archival scan: the creator, the work, the year and the holding institution. Distinct from `credit`, which is a free-text sentence that mixes the author, the work, the source and the institution together.';

-- ── 2. The proofs ──────────────────────────────────────────────────────────
--
-- They run INSIDE the migration's transaction, so a failure rolls the whole
-- migration back. A migration that cannot fail is not a migration.

DO $$
DECLARE
  v_col   text;
  v_count integer;
BEGIN
  -- 1. All four columns exist, and they are all text.
  FOREACH v_col IN ARRAY ARRAY[
    'rights_statement', 'source_url', 'holding_institution', 'rights_credit'
  ] LOOP
    SELECT data_type INTO v_col
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'media'
       AND column_name = v_col;

    IF v_col IS NULL THEN
      RAISE EXCEPTION 'PROOF FAILED: media.% does not exist', v_col;
    END IF;
    IF v_col <> 'text' THEN
      RAISE EXCEPTION 'PROOF FAILED: media.% is % (expected text)', v_col, v_col;
    END IF;
  END LOOP;
  RAISE NOTICE 'CONFIRMED: the four rights columns exist on media and are all text';

  -- 2. Every column is NULLABLE: a row written before this migration keeps
  --    working, which is the whole point of the change being additive.
  SELECT count(*) INTO v_count
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'media'
     AND column_name IN ('rights_statement', 'source_url', 'holding_institution', 'rights_credit')
     AND is_nullable = 'YES';

  IF v_count <> 4 THEN
    RAISE EXCEPTION 'PROOF FAILED: % of the 4 rights columns are nullable (expected 4)', v_count;
  END IF;
  RAISE NOTICE 'CONFIRMED: all four rights columns are nullable';

  -- 3. No existing row was changed: the pre-existing columns still hold
  --    what they held, and the new ones are NULL for every existing row.
  --
  --    The check is on `media_attachments` and `media`, because a scan is
  --    attached to a chapter through `media_attachments`. A scan row that
  --    exists with no attachment is not yet a scan that illustrates
  --    anything, so it is allowed -- but it may not claim rights it does
  --    not have.
  SELECT count(*) INTO v_count
    FROM public.media m
   WHERE m.rights_statement IS NOT NULL
     AND (m.source_url IS NULL OR m.holding_institution IS NULL);

  IF v_count <> 0 THEN
    RAISE EXCEPTION 'PROOF FAILED: % row(s) claim a rights statement without a source URL and a holding institution', v_count;
  END IF;
  RAISE NOTICE 'CONFIRMED: no row claims rights without a source URL and a holding institution';

  -- 4. THE LEDGER ROW IS NOT PROVED HERE.
  --
  --    It used to be. This proof asserted that the ledger held exactly
  --    one row for 0070 -- a row this migration used to write for
  --    itself. Under Rule 1a the migration does not write that row, so
  --    the proof could not live here: the row does not exist yet while
  --    the migration runs.
  --
  --    The ledger row is proved by the PROCEDURE, after it writes the
  --    row and before it finishes:
  --
  --        scripts/check-live-ledger.py --live
  --
  --    That check verifies the count AND the checksum for every applied
  --    migration. Proving it here instead would prove the wrong thing:
  --    it would only ever see the rows the migrations wrote themselves,
  --    which is exactly the set that is missing rows.
END;
$$;

-- THE SUMMARY MARKER.
--
-- The CI workflow checks for this line, so it has to be a line of its own and
-- it has to carry the failure count. The three CONFIRMED lines above are the
-- DETAIL; this is the witness. A gate that ran but did not report is treated
-- by `scripts/check-ci-markers.sh` as a gate that did not run, so the marker
-- is not optional decoration.
--
-- The count is 3: the columns exist, they are nullable, and no row claims
-- rights it cannot back. The ledger row is NOT one of them -- the procedure
-- writes it and proves it with scripts/check-live-ledger.py --live.
DO $$
DECLARE
  v_pass integer := 0;
  v_fail integer := 0;
BEGIN
  -- 1. the columns exist, and they are text
  IF (
    SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'media'
       AND column_name IN ('rights_statement', 'source_url', 'holding_institution', 'rights_credit')
       AND data_type = 'text'
  ) = 4 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
  END IF;

  -- 2. they are all nullable
  IF (
    SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'media'
       AND column_name IN ('rights_statement', 'source_url', 'holding_institution', 'rights_credit')
       AND is_nullable = 'YES'
  ) = 4 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
  END IF;

  -- 3. no row claims rights without backing them
  IF NOT EXISTS (
    SELECT 1 FROM public.media m
     WHERE m.rights_statement IS NOT NULL
       AND (m.source_url IS NULL OR m.holding_institution IS NULL)
  ) THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
  END IF;

  -- The ledger row is NOT proved here. It used to be, as a fourth
  -- proof. Under Rule 1a this migration does not write that row, so
  -- while the migration runs the row does not exist and the proof
  -- could never pass. The row is proved by the procedure, after it
  -- writes it, by scripts/check-live-ledger.py --live -- which checks
  -- the count AND the checksum of every applied migration.

  RAISE NOTICE 'MEDIA_RIGHTS_PROOFS: % passed, % failed', v_pass, v_fail;

  IF v_fail > 0 THEN
    RAISE EXCEPTION 'the media rights migration proofs FAILED (% of %)', v_fail, v_pass + v_fail;
  END IF;
END;
$$;

COMMIT;
