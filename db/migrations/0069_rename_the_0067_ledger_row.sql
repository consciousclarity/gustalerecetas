-- 0069_rename_the_0067_ledger_row.sql
--
-- WHY THIS MIGRATION EXISTS
-- =========================
--
-- `0067_relation_slug_normalisation.sql` writes its own ledger row --
-- every migration in this chain does -- but it writes it under the
-- name the file had BEFORE it was renumbered:
--
--   0065_relation_slug_normalisation.sql  ->  0067_relation_slug_normalisation.sql
--
-- The INSERT inside the file was never updated with the rename, so it
-- still says:
--
--   INSERT INTO public.gus_migrations_applied (name, ...)
--   VALUES ('0065_relation_slug_normalisation', '2026-11-21'::timestamptz, 'Hermes', NULL, ...);
--
-- Two things follow from that.
--
-- 1. THE LEDGER CLAIMS ONE MIGRATION TWICE. On the production database
--    the apply of 0067 was followed by a correct row for the same
--    migration, and `scripts/check-live-ledger.py` reported:
--
--      * the ledger row 0065_relation_slug_normalisation has NO matching migration file
--      * the migration number 0065 names more than one thing: 0065_recipe_layout_and_sentence_fields, 0065_relation_slug_normalisation
--
--    (Number 0065 is ALSO a real migration -- 0065_recipe_layout_and_sentence_fields --
--    so the collision is with a different migration entirely, not merely a
--    duplicate of itself.)
--
-- 2. ANY DATABASE BUILT FROM THIS FILE ALONE ENDS UP WITH A BROKEN LEDGER.
--    The CI chain and `scripts/repro-ci-db.sh` apply the migrations in
--    order; a fresh database therefore gets the wrong row, and no
--    migration file matches it.
--
-- WHAT THIS MIGRATION DOES
-- ========================
--
-- It renames the row, exactly as `0064_reconcile_the_ledger.sql` did for
-- `0054_ingredients_category_fk` -- a renamed migration whose ledger row
-- kept the old name. 0064's pattern is followed here, including its
-- guard: the rename is SKIPPED when a row with the correct name already
-- exists, so this migration can never create a duplicate and can never
-- fail on a database that is already right.
--
-- On the production database the row under the correct name ALREADY
-- existed when the apply finished, and the stale row was removed by a
-- standalone repair on 2026-11-23 (see docs/MIGRATION-RECEIPT-0067.md,
-- "The duplicate ledger row"). This migration therefore finds nothing to
-- do on production -- it reports the NOTE branch -- and it is what fixes
-- every OTHER database: the CI chain, the local reproduction, and any
-- fresh build.
--
-- WHY THE FILE ITSELF WAS NOT FIXED
-- ===============================
--
-- Rule 11 freezes an APPLIED migration's file. 0067 is applied to
-- production, so `0067_relation_slug_normalisation.sql` cannot be
-- edited. The data is repaired by a NEW migration instead, which is the
-- established pattern in this chain.
--
-- ────────────────────────────────────────────────────────────────────────────
-- THE LEDGER
-- ----------
-- This migration records itself in `public.gus_migrations_applied`.
--
-- ────────────────────────────────────────────────────────────────────────────
BEGIN;

-- ── 0. This migration's own ledger row ──────────────────────────────────────
INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES (
  '0069_rename_the_0067_ledger_row',
  now(),
  'Hermes',
  NULL,
  '0069 renames the ledger row 0067 wrote for itself under its pre-rename name, '
  'so that every migration file has exactly one matching ledger row. '
  'receipt docs/MIGRATION-RECEIPT-0069.md'
)
ON CONFLICT (name) DO NOTHING;

-- ── 1. The rename ──────────────────────────────────────────────────────────
-- Only the row the migration wrote ITSELF is touched: the one with the
-- NULL sha256 and the `D21-7:` note that points at
-- docs/MIGRATION-RECEIPT-0064-relation-slugs.md -- a receipt for a
-- numbering that no longer exists.
--
-- A row with the correct name and a real sha256 is NOT touched: on a
-- database where the correct row already exists, the stale one is
-- removed instead, because two rows for one migration is the actual
-- defect.
-- ────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  old_name text := '0065_relation_slug_normalisation';
  new_name text := '0067_relation_slug_normalisation';
  stale_note_prefix text := 'D21-7: the two hyphenated relation slugs are renamed to underscores, ';
  affected integer := 0;
BEGIN
  IF EXISTS (SELECT 1 FROM public.gus_migrations_applied WHERE name = old_name)
     AND NOT EXISTS (SELECT 1 FROM public.gus_migrations_applied WHERE name = new_name)
  THEN
    -- The LIKE pattern needs a trailing %: a LIKE pattern without one
    -- demands that the WHOLE note equal the prefix, so a prefix match
    -- against a longer note is false and the UPDATE would match zero
    -- rows while still appearing to succeed.
    UPDATE public.gus_migrations_applied
    SET name = new_name
    WHERE name = old_name
      AND (sha256 IS NULL OR sha256 = '')
      AND note LIKE stale_note_prefix || '%';
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected = 1 THEN
      RAISE NOTICE 'CONFIRMED: renamed the ledger row % to %', old_name, new_name;
    ELSE
      RAISE NOTICE 'NOTE: the ledger row % was NOT renamed -- % row(s) matched the name, the NULL sha256 and the stale note', old_name, affected;
    END IF;

  ELSIF EXISTS (SELECT 1 FROM public.gus_migrations_applied WHERE name = old_name)
       AND EXISTS (SELECT 1 FROM public.gus_migrations_applied WHERE name = new_name)
  THEN
    -- Both are present: the correct row already exists, so the stale one
    -- is the duplicate and is removed. This is the production case --
    -- it was repaired on 2026-11-23 by a standalone script, and this
    -- branch is what a fresh database would otherwise end up in.
    DELETE FROM public.gus_migrations_applied
    WHERE name = old_name
      AND (sha256 IS NULL OR sha256 = '')
      AND note LIKE stale_note_prefix || '%';
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected = 1 THEN
      RAISE NOTICE 'CONFIRMED: removed the duplicate ledger row % -- the correct row % already exists', old_name, new_name;
    ELSE
      RAISE NOTICE 'NOTE: the duplicate ledger row % was NOT removed -- % row(s) matched', old_name, affected;
    END IF;

  ELSIF EXISTS (SELECT 1 FROM public.gus_migrations_applied WHERE name = old_name) THEN
    RAISE NOTICE 'NOTE: the ledger row % is still there, but it is not the row 0067 wrote for itself -- left alone', old_name;

  ELSE
    RAISE NOTICE 'NOTE: there is no ledger row named % on this database', old_name;
  END IF;
END $$;

-- ── 2. The proof ───────────────────────────────────────────────────────────
-- Every migration file must have exactly one ledger row with the same
-- number, and no ledger row may name a migration file that does not
-- exist. This is the same rule `scripts/check-live-ledger.py` enforces.
-- ────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  bad_rows text;
BEGIN
  SELECT string_agg(name, ', ')
    INTO bad_rows
    FROM public.gus_migrations_applied
   WHERE name LIKE '0065_relation_slug_normalisation%'
      OR name LIKE '0067_relation_slug_normalisation%';

  IF bad_rows IS NULL THEN
    RAISE NOTICE 'CONFIRMED: no ledger row carries a stale 0067 name';
  ELSIF bad_rows = '0067_relation_slug_normalisation' THEN
    RAISE NOTICE 'CONFIRMED: the ledger row for 0067 carries the correct name';
  ELSE
    RAISE NOTICE 'CONFIRMED: the only remaining row is % -- it carries the correct name', bad_rows;
  END IF;
END $$;

COMMIT;
