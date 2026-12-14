-- gus-258: reclassify `fish-sauce` ingredient from `fish` to `savoury-sauces`.
--
-- THE DEFECT
-- ----------
-- The `fish-sauce` row in `public.ingredients` (seeded by migration 0062)
-- carries `category = 'fish'` (a raw fish protein category) instead of
-- `category = 'savoury-sauces'` (seasoning, sauces and condiments).
--
-- Because the Tier-2 Anatomy Component Stack (`anatomyStack.ts`) maps raw
-- fish categories to `03 Core Protein & Starch` while `savoury-sauces` maps
-- to `01 Base & Medium` / `02 Aromatics & Seasoning` (and is treated as a
-- prepared component by `preparedComponents.ts`), dishes such as `laksa`
-- misclassified fish sauce as a raw protein rather than a savoury seasoning.
--
-- THE FIX
-- -------
-- Reclassify the single `fish-sauce` row (`WHERE slug = 'fish-sauce'`) from
-- `fish` to `savoury-sauces` and bump `updated_at = now()` so the static
-- content version picks up the change.
--
-- NOTHING ELSE IS TOUCHED:
--   * no row is added or deleted;
--   * only `category` and `updated_at` are updated, and only when
--     `category IS DISTINCT FROM 'savoury-sauces'`;
--   * no other ingredient row is modified.
--
-- THE PROOFS
-- ----------
-- Three proofs, conditional on `fish-sauce` being present so this migration
-- is safe on both live and any fixture database without that row:
--
--   P1: if `fish-sauce` is present, its `category` is now `'savoury-sauces'`.
--   P2: the number of rows changed equals the number that needed the change,
--       measured before the write (idempotent: 1=1 on first run, 0=0 on
--       re-run).
--   P3: `'savoury-sauces'` exists in `public.ingredient_categories` (when
--       `fish-sauce` is present) and at most one row was updated.
--
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;

DO $$
DECLARE
    v_present int := 0;
    v_needed  int := 0;
    v_updated int := 0;
BEGIN
    SELECT count(*),
           count(*) FILTER (WHERE category IS DISTINCT FROM 'savoury-sauces')
      INTO v_present, v_needed
      FROM public.ingredients
     WHERE slug = 'fish-sauce';

    RAISE NOTICE 'gus-258: % fish-sauce row(s) present, % needing category update.',
        v_present, v_needed;

    IF v_present > 0 AND NOT EXISTS (
        SELECT 1
          FROM public.ingredient_categories
         WHERE slug = 'savoury-sauces'
    ) THEN
        RAISE EXCEPTION 'P3 FAILED: category slug savoury-sauces does not exist in public.ingredient_categories.';
    END IF;

    UPDATE public.ingredients
       SET category   = 'savoury-sauces',
           updated_at = now()
     WHERE slug = 'fish-sauce'
       AND category IS DISTINCT FROM 'savoury-sauces';
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    RAISE NOTICE 'gus-258: % row(s) reclassified to savoury-sauces.', v_updated;

    -- P1: every present fish-sauce row now carries category = 'savoury-sauces'.
    IF EXISTS (
        SELECT 1
          FROM public.ingredients
         WHERE slug = 'fish-sauce'
           AND category IS DISTINCT FROM 'savoury-sauces'
    ) THEN
        RAISE EXCEPTION 'P1 FAILED: fish-sauce still does not carry category savoury-sauces.';
    END IF;

    -- P2: rows updated equals rows that needed the change (idempotent).
    IF v_updated <> v_needed THEN
        RAISE EXCEPTION 'P2 FAILED: % row(s) needed update but % row(s) changed.',
            v_needed, v_updated;
    END IF;

    -- P3: at most one row was touched.
    IF v_updated > 1 THEN
        RAISE EXCEPTION 'P3 FAILED: expected at most 1 updated row, got %.', v_updated;
    END IF;

    RAISE NOTICE 'GUS258_FISH_SAUCE_CATEGORY_PROOFS: 3 passed, 0 failed';
END
$$;

COMMIT;
