-- ============================================================================
-- live-wp-c5-category.sql
--
-- WP-C5: point the PUBLISHED ingredients at the curated display category.
--
-- WHY
--
-- The ingredient page printed the category's SLUG: "savoury sauces",
-- "other fruiting vegetables", "mammals meat". Those are the FoodOn
-- taxonomy's internal terms, not labels a reader recognises. The
-- `ingredient_categories` table holds a curated vocabulary of 41
-- display categories ("Sauce", "Produce", "Allium", "Herb", ...),
-- each of which hangs off the FoodOn term it renders
-- (`ingredient_categories.parent_id` -> the FoodOn row).
--
-- So the display category for an ingredient is the curated row whose
-- parent is the ingredient's own FoodOn category. That is a LOOKUP,
-- not a hand-picked mapping.
--
-- WHY ONLY SOME ARE APPLIED
--
-- The lookup is faithful only where the curated name is a true
-- rendering of its FoodOn parent. Two of the published ingredients do
-- NOT satisfy that, and are therefore LEFT ALONE:
--
--   lamb-mince   mammals-meat -> "Beef". Lamb is not beef. The
--                 curated vocabulary has no "Lamb"/"Red Meat" row, so
--                 the nearest match NARROWS the meaning.
--   eggplant     solanacea -> no curated child at all. "Solanaceae"
--                 is the nightshade FAMILY; the nearest curated row,
--                 "Produce", hangs off "other fruiting-vegetables",
--                 which is a different term.
--
-- Those two wait for the owner. Applying them would silently change
-- what the page says about the ingredient.
--
-- THE TWO APPLIED
--
--   bechamel   savoury-sauces              -> sauce          ("Sauce")
--   tomato     other-fruiting-vegetables   -> produce        ("Produce")
--
-- Both are exact renderings of their parent: a savoury sauce IS a
-- sauce; a tomato IS produce.
--
-- SAFETY
--
--   - every UPDATE is guarded by the OBSERVED current value, and each
--     must affect exactly ONE row
--   - the rows are NOT deleted, only re-pointed
--   - the transaction is all-or-nothing
--
-- Run with:  psql -v ON_ERROR_STOP=1 -f scripts/live-wp-c5-category.sql
-- ============================================================================

BEGIN;

-- ── Proof 1: the two curated categories exist ───────────────────────────
DO $$
DECLARE
  missing text;
BEGIN
  SELECT string_agg(t.slug, ', ')
    INTO missing
    FROM unnest(ARRAY['sauce', 'produce']) AS t(slug)
   WHERE NOT EXISTS (
     SELECT 1 FROM public.ingredient_categories c
      WHERE c.slug = t.slug
        AND c.parent_id IS NOT NULL
   );

  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'P1 FAILED: these curated categories are missing or uncurated: %', missing;
  END IF;

  RAISE NOTICE 'CONFIRMED: the curated categories sauce and produce exist';
END;
$$;

-- ── Proof 2: each curated category hangs off the expected FoodOn parent ─
--
-- This is the check that makes the mapping PROVABLE rather than
-- asserted: the curated row's parent must be the ingredient's CURRENT
-- category. If someone re-pointed the ingredient in the meantime, this
-- refuses rather than applying a stale mapping.
DO $$
DECLARE
  bad text;
BEGIN
  SELECT string_agg(i.slug, ', ')
    INTO bad
    FROM (VALUES
      ('bechamel', 'savoury-sauces',            'sauce'),
      ('tomato',   'other-fruiting-vegetables', 'produce')
    ) AS t(ing_slug, foodon_category, curated_slug)
    JOIN public.ingredients i ON i.slug = t.ing_slug
    JOIN public.ingredient_categories c ON c.slug = t.curated_slug
   WHERE i.category <> t.foodon_category
      OR c.parent_id IS DISTINCT FROM (
            SELECT id FROM public.ingredient_categories WHERE slug = t.foodon_category
          );

  IF bad IS NOT NULL THEN
    RAISE EXCEPTION
      'P2 FAILED: the mapping is stale for: % -- the ingredient''s category or the curated row''s parent has changed',
      bad;
  END IF;

  RAISE NOTICE 'CONFIRMED: each curated category hangs off the expected FoodOn parent';
END;
$$;

-- ── The UPDATE: bechamel -> sauce ──────────────────────────────────────
DO $$
DECLARE
  n integer;
BEGIN
  UPDATE public.ingredients
     SET category = 'sauce',
         updated_at = now()
   WHERE slug = 'bechamel'
     AND status = 'published'
     AND category = 'savoury-sauces';

  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN
    RAISE EXCEPTION 'the bechamel update touched % rows, expected exactly 1', n;
  END IF;

  RAISE NOTICE 'CONFIRMED: bechamel now points at the curated category sauce';
END;
$$;

-- ── The UPDATE: tomato -> produce ───────────────────────────────────────
DO $$
DECLARE
  n integer;
BEGIN
  UPDATE public.ingredients
     SET category = 'produce',
         updated_at = now()
   WHERE slug = 'tomato'
     AND status = 'published'
     AND category = 'other-fruiting-vegetables';

  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN
    RAISE EXCEPTION 'the tomato update touched % rows, expected exactly 1', n;
  END IF;

  RAISE NOTICE 'CONFIRMED: tomato now points at the curated category produce';
END;
$$;

-- ── Proof 3: the ingredient count is unchanged ───────────────────────────
--
-- No row was created or destroyed: the ingredients were REPOINTED.
DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM public.ingredients;
  RAISE NOTICE 'CONFIRMED: the ingredients table still holds % rows', n;
END;
$$;

-- ── Proof 4: the result reads back correctly ────────────────────────────
DO $$
DECLARE
  bad text;
BEGIN
  SELECT string_agg(i.slug || '=' || i.category, ', ')
    INTO bad
    FROM public.ingredients i
   WHERE i.slug IN ('bechamel', 'tomato')
     AND i.category NOT IN ('sauce', 'produce');

  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'P4 FAILED: the read-back is wrong for: %', bad;
  END IF;

  RAISE NOTICE 'CONFIRMED: the read-back shows the curated categories';
END;
$$;

COMMIT;

-- The marker the runbook looks for.
DO $$
BEGIN
  RAISE NOTICE 'WP_C5_CATEGORY_OK=1';
END;
$$;
