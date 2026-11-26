-- 0073_revert_media_rights_declarations.sql
--
-- THE ROLLBACK OF `0072_media_rights_declarations.sql`.
--
-- WHY A SEPARATE MIGRATION AND NOT AN EDIT
-- -----------------------------------------
-- `0072` will be applied to live. Rule 11 (docs/RULES.md) freezes the file
-- of an applied migration: the committed chain and the applied chain must
-- stay identical, so the undo goes in a NEW migration, numbered after the
-- last one. This file is that new migration. It is `0073` because `0071`
-- and `0072` are reserved by #315 and #317.
--
-- WHAT IT UNDOES -- EXACTLY WHAT 0072 DID
-- ----------------------------------------
-- `0072` changed the database in five persistent ways. This file undoes
-- those five, in the reverse order of their creation, in ONE transaction:
--
--   1. added `public.media.rights_transformations` (text)
--   2. added `public.media.rights_share_alike` (text)
--   3. created the functions
--        public.gus_media_field_has_content(text)
--        public.gus_media_is_archival_scan(public.media)
--        public.gus_media_attachments_reject_archival_cover()
--        public.gus_media_reject_becoming_archival_cover()
--   4. created the triggers
--        media_attachments_archival_never_cover  (BEFORE INSERT OR UPDATE ON public.media_attachments)
--        media_reject_becoming_archival_cover    (BEFORE UPDATE ON public.media)
--   5. created the index
--        media_attachments_media_role_idx  ON public.media_attachments (media_id, role)
--
-- The temporary table `_gustale_0072_state` needs no undo: it is declared
-- `ON COMMIT DROP`, so it is already gone when `0072`'s transaction ended.
--
-- THE FOUR COLUMNS 0070 ADDED ARE NOT TOUCHED
-- ---------------------------------------------
-- `rights_statement`, `source_url`, `holding_institution` and
-- `rights_credit` came from `0070_media_rights_fields.sql`, which is a
-- DIFFERENT migration and is still applied. This file drops only the two
-- columns `0072` added. Dropping 0070's four would undo a migration that
-- is not being reverted.
--
-- THE DATA IN THE TWO COLUMNS IS LOST
-- ------------------------------------
-- The two columns hold, per media row, which transformation was applied to
-- a BY-SA scan and the share-alike obligation. `ALTER TABLE ... DROP COLUMN`
-- removes those values. This is the point of a rollback: the state
-- `0072` described is removed with it. A rollback that kept the values
-- would leave the database in a state no migration describes.
--
-- THE LEDGER ROW IS NOT WRITTEN HERE
-- -----------------------------------
-- Under Rule 1a a migration file never writes `public.gus_migrations_applied`;
-- the apply procedure writes that row, with this file's SHA-256, and then
-- runs `scripts/check-live-ledger.py --live`. There is deliberately no
-- `INSERT INTO public.gus_migrations_applied` statement in this file.
--
-- THE TRIGGERS ARE DROPPED BEFORE THE FUNCTIONS
-- ------------------------------------------------
-- A trigger whose function no longer exists cannot be dropped cleanly on
-- every Postgres configuration, and leaving the trigger behind would leave
-- the rule enforced against a schema that no longer has the columns. So:
-- triggers, then index, then functions, then columns.
--
-- IDEMPOTENCE
-- -----------
-- Every statement below is `IF EXISTS`-guarded, so re-running this file
-- changes nothing and does not fail on a database where it has already
-- been applied.

\set ON_ERROR_STOP on

BEGIN;

-- ── 1. The triggers ─────────────────────────────────────────────────────────
--
--    media_attachments_archival_never_cover  fires BEFORE INSERT OR UPDATE
--    on public.media_attachments; media_reject_becoming_archival_cover
--    fires BEFORE UPDATE on public.media. Both are dropped first.

DROP TRIGGER IF EXISTS media_attachments_archival_never_cover
  ON public.media_attachments;

DROP TRIGGER IF EXISTS media_reject_becoming_archival_cover
  ON public.media;

-- ── 2. The index ────────────────────────────────────────────────────────────

DROP INDEX IF EXISTS public.media_attachments_media_role_idx;

-- ── 3. The functions ────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.gus_media_attachments_reject_archival_cover();
DROP FUNCTION IF EXISTS public.gus_media_reject_becoming_archival_cover();
DROP FUNCTION IF EXISTS public.gus_media_is_archival_scan(public.media);
DROP FUNCTION IF EXISTS public.gus_media_field_has_content(text);

-- ── 4. The two columns ──────────────────────────────────────────────────────

ALTER TABLE public.media
  DROP COLUMN IF EXISTS rights_transformations;

ALTER TABLE public.media
  DROP COLUMN IF EXISTS rights_share_alike;

-- ── 5. The proof, read back in the SAME session ─────────────────────────────
--
--    The rollback has to be proved, not asserted. A rollback that reported
--    success while leaving a trigger behind would be worse than no rollback
--    at all, because the operator would believe the state was clean.

DO $$
DECLARE
  v_cols integer;
  v_funcs integer;
  v_trigs integer;
  v_idx  integer;
  v_pass integer := 0;
  v_fail integer := 0;
BEGIN
  -- 5a. The two columns are gone.
  SELECT count(*) INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'media'
     AND column_name IN ('rights_transformations', 'rights_share_alike');

  IF v_cols = 0 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: public.media no longer has rights_transformations or rights_share_alike';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: % of the two columns are still on public.media', v_cols;
  END IF;

  -- 5b. The four functions are gone.
  SELECT count(*) INTO v_funcs
    FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('gus_media_field_has_content',
                         'gus_media_is_archival_scan',
                         'gus_media_attachments_reject_archival_cover',
                         'gus_media_reject_becoming_archival_cover');

  IF v_funcs = 0 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the four 0072 functions are gone';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: % of the four 0072 functions still exist', v_funcs;
  END IF;

  -- 5c. The two triggers are gone. Only the two this migration created are
  --      counted; any other trigger on the table is not this migration's
  --      business.
  SELECT count(*) INTO v_trigs
    FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
     WHERE c.relname IN ('media', 'media_attachments')
       AND t.tgname IN ('media_attachments_archival_never_cover',
                        'media_reject_becoming_archival_cover')
       AND NOT t.tgisinternal;

  IF v_trigs = 0 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the two 0072 triggers are gone';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: % of the two 0072 triggers still exist', v_trigs;
  END IF;

  -- 5d. The index is gone.
  SELECT count(*) INTO v_idx
    FROM pg_indexes
   WHERE schemaname = 'public'
     AND tablename = 'media_attachments'
     AND indexname = 'media_attachments_media_role_idx';

  IF v_idx = 0 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: media_attachments_media_role_idx is gone';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: media_attachments_media_role_idx still exists';
  END IF;

  -- 5e. 0070's four columns are STILL THERE. If they are gone, this
  --      migration has undone more than it should have.
  SELECT count(*) INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'media'
     AND column_name IN ('rights_statement', 'source_url',
                         'holding_institution', 'rights_credit');

  IF v_cols = 4 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the four 0070 columns are untouched';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: only % of the four 0070 columns remain -- this rollback went too far', v_cols;
  END IF;

  RAISE NOTICE 'MEDIA_RIGHTS_DECLARATIONS_ROLLBACK_PROOFS: % passed, % failed', v_pass, v_fail;

  IF v_fail > 0 THEN
    RAISE EXCEPTION 'the media rights declarations rollback proofs FAILED (% of %)', v_fail, v_pass + v_fail;
  END IF;
END;
$$;

-- ── The end ──────────────────────────────────────────────────────────────────
--
-- There is NO 'INSERT INTO public.gus_migrations_applied' statement in this
-- file, and there must not be one. The apply procedure writes the ledger row.

COMMIT;
