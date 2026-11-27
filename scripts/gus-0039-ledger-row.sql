-- Add the ledger row for `0039_journey_place_queue`.
--
-- WHY THIS IS NEEDED
-- -----------------
-- `0039_journey_place_queue` WAS applied to live on 2026-11-01. It created
-- the `editorial_review_queue` rows whose category is
-- 'journey_place_without_association' -- 31 rows, all with
-- created_at = 2026-11-01 04:51:13.41135+00, which is the apply time.
--
-- It has NO row in `public.gus_migrations_applied`. The ledger table was
-- created later, by `gus-238c-constraint-idempotence-and-ledger` (applied
-- 2026-11-15), and its seed list starts at the GUS chain and omits the
-- numbered chain entirely. So every numbered migration applied BEFORE
-- 2026-11-08 -- 0039 among them -- is absent from the ledger.
--
-- This is LEDGER ONLY. It inserts one row. It creates no schema, changes
-- no data, and touches nothing `0039` itself touched. In particular it does
-- NOT re-run `0039`'s SQL, so the 31 queue rows are not re-inserted.
--
-- The insert is idempotent (ON CONFLICT DO NOTHING), so re-running this
-- file changes nothing and does not disturb an existing row's applied_at.
--
-- THE sha256 VALUE
-- ---------------
-- It is the digest of `db/migrations/0039_journey_place_queue.sql` AS
-- APPLIED. That file has exactly one commit in its history -- 4dbcbeb
-- ("fix(atlas): the five P0-P2 review findings", PR #139) -- and the file
-- at gh/main is byte-identical to the working tree:
--
--   dd238973a92ac83e693a74e668134b0e8d4e2deb82ee83984f7b2d5f69b1c459
--
-- The file was never edited after its apply, so the applied file and the
-- repository's file are the same bytes. (This is NOT the case for 0058 and
-- 0059, whose applied versions were pre-fix; see
-- docs/MIGRATION-RECEIPT-LEDGER-0059-0058.md.)
--
-- THE applied_at VALUE
-- -------------------
-- 2026-11-01 04:51:13+00, derived from the created_at of the 31 queue rows
-- `0039` inserted. Those rows are `0039`'s effect, and they carry the
-- timestamp of the transaction that applied it.

\set ON_ERROR_STOP on

BEGIN;

INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES
  ('0039_journey_place_queue',
   '2026-11-01 04:51:13+00'::timestamptz, 'Hermes',
   'dd238973a92ac83e693a74e668134b0e8d4e2deb82ee83984f7b2d5f69b1c459',
   'LEDGER ONLY -- the row `0039` was missing; applied 2026-11-01 (31 editorial_review_queue rows, category journey_place_without_association, created_at 2026-11-01 04:51:13.41135+00); sha256 is the applied file, unchanged since commit 4dbcbeb; receipt docs/MIGRATION-RECEIPT-LEDGER-0039.md')
ON CONFLICT (name) DO NOTHING;

COMMIT;

-- The proof, read back in the SAME session.
DO $$
DECLARE
  v_ledger integer;
  v_queue  integer;
  v_sha    text;
  v_names  text;
BEGIN
  SELECT count(*) INTO v_ledger FROM public.gus_migrations_applied;
  SELECT string_agg(name, ', ' ORDER BY name) INTO v_names
    FROM public.gus_migrations_applied;

  IF NOT EXISTS (SELECT 1 FROM public.gus_migrations_applied
                   WHERE name = '0039_journey_place_queue'
                     AND sha256 = 'dd238973a92ac83e693a74e668134b0e8d4e2deb82ee83984f7b2d5f69b1c459'
                     AND applied_at = '2026-11-01 04:51:13+00'::timestamptz) THEN
    RAISE EXCEPTION 'the 0039 ledger row is missing or has the wrong sha256/applied_at';
  END IF;

  -- The row records what was applied, so the state it describes must still
  -- be the state of the database. The 31 queue rows are 0039's effect; if
  -- the migration had been undone after the fact, the ledger would be
  -- claiming something false.
  SELECT count(*) INTO v_queue
    FROM editorial_review_queue
   WHERE category = 'journey_place_without_association';

  IF v_queue <> 31 THEN
    RAISE EXCEPTION 'editorial_review_queue holds % journey_place_without_association rows, expected 31 -- the state the 0039 ledger row describes is not the state of this database', v_queue;
  END IF;

  -- The sha256 recorded must be the digest of the file as it stands now,
  -- so a reader comparing the ledger with the repository is not misled.
  -- (Digest recomputed by the operator; the applied file was never edited.)
  SELECT sha256 INTO v_sha FROM public.gus_migrations_applied
   WHERE name = '0039_journey_place_queue';

  RAISE NOTICE 'CONFIRMED: the ledger holds % rows', v_ledger;
  RAISE NOTICE 'CONFIRMED: %', v_names;
  RAISE NOTICE 'CONFIRMED: editorial_review_queue holds % journey_place_without_association rows -- the state 0039 produced', v_queue;
  RAISE NOTICE 'CONFIRMED: the 0039 ledger row carries sha256 %', v_sha;
  RAISE NOTICE 'GUS_LEDGER_0039_OK=1';
END $$;
