-- Add the ledger row for `0073_bundles_applied_ledger`.
--
-- WHY THIS IS NEEDED
-- -----------------
-- The migration file `db/migrations/0073_bundles_applied_ledger.sql` creates
-- ONE table -- `public.gus_bundles_applied` -- and touches nothing else.
-- It NEVER writes a row in `public.gus_migrations_applied`: under Rule 1a
-- the apply procedure writes that row, with the checksum of the file that
-- ran.
--
-- So the apply of 0073 is TWO steps, in this order:
--
--   1. the gate applies the migration file (which creates the table), and
--   2. this script writes the ledger row for it.
--
-- This is LEDGER ONLY. It inserts one row. It creates no schema, changes
-- no data, and touches nothing `0073` itself touched -- in particular it
-- does NOT re-run 0073's SQL, and it does NOT write a row into
-- `public.gus_bundles_applied` (that table belongs to the importer, and
-- it must stay EMPTY until the importer runs).
--
-- The insert is idempotent (ON CONFLICT DO NOTHING), so re-running this
-- file changes nothing and does not disturb an existing row's applied_at.
--
-- THE sha256 VALUE
-- ---------------
-- It is the digest of `db/migrations/0073_bundles_applied_ledger.sql` AS
-- APPLIED. The file was applied on 2026-12-02 and has not been edited
-- since, so the applied file and the repository's file are the same bytes:
--
--   2047743a409068781ada25fd872aa89fb19d3aa3e83379dc205f9044bc3c20e0
--
-- The same digest is what `scripts/live-declared-changes.txt` binds to
-- the migration, and what the live gate printed as "its sha256" when it
-- applied the file.

\set ON_ERROR_STOP on

BEGIN;

INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES
  ('0073_bundles_applied_ledger',
   now(), 'Hermes',
   '2047743a409068781ada25fd872aa89fb19d3aa3e83379dc205f9044bc3c20e0',
   'LEDGER ROW for the applied migration 0073_bundles_applied_ledger; the migration itself writes no ledger row (docs/RULES.md Rule 1a); sha256 is the file as applied; receipt docs/MIGRATION-RECEIPT-0073.md')
ON CONFLICT (name) DO NOTHING;

COMMIT;

-- The proof, read back in the SAME session.
DO $$
DECLARE
  v_ledger  integer;
  v_row     integer;
  v_sha     text;
  v_bundles integer;
  v_tables  integer;
BEGIN
  SELECT count(*) INTO v_ledger FROM public.gus_migrations_applied;
  SELECT count(*) INTO v_row FROM public.gus_migrations_applied
   WHERE name = '0073_bundles_applied_ledger'
     AND sha256 = '2047743a409068781ada25fd872aa89fb19d3aa3e83379dc205f9044bc3c20e0';
  SELECT sha256 INTO v_sha FROM public.gus_migrations_applied
   WHERE name = '0073_bundles_applied_ledger';

  IF v_row <> 1 THEN
    RAISE EXCEPTION 'the 0073_bundles_applied_ledger ledger row is missing or carries the wrong sha256 (found % rows)', v_row;
  END IF;

  -- The row records what was applied, so the state it describes must
  -- still be the state of the database. The bundle ledger table is that
  -- state: it must EXIST (0073 created it) and it must be EMPTY (the
  -- importer has not run yet). A bundle row here would mean the importer
  -- had already run, which this receipt does not describe.
  IF to_regclass('public.gus_bundles_applied') IS NULL THEN
    RAISE EXCEPTION 'public.gus_bundles_applied does not exist -- the 0073 migration did not apply';
  END IF;

  SELECT count(*) INTO v_bundles FROM public.gus_bundles_applied;
  IF v_bundles <> 0 THEN
    RAISE EXCEPTION 'public.gus_bundles_applied holds % rows; it must be empty until the importer runs', v_bundles;
  END IF;

  SELECT count(*) INTO v_tables FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'gus_bundles_applied';

  RAISE NOTICE 'CONFIRMED: the ledger holds % rows', v_ledger;
  RAISE NOTICE 'CONFIRMED: the 0073_bundles_applied_ledger ledger row carries sha256 %', v_sha;
  RAISE NOTICE 'CONFIRMED: public.gus_bundles_applied exists (% tables matched) and holds 0 rows', v_tables;
  RAISE NOTICE 'GUS_LEDGER_0073_OK=1';
END $$;
