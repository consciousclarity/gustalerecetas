-- gus-275: seven dishes in a food family their own first lines contradict.
--
-- THE DEFECT
-- ----------
-- The page of pad thai says "Family: Noodle Soup" and, two lines higher, "a
-- stir-fried rice noodle dish". Congee is a "Soup" and a rice porridge, a
-- whole roasted pig is a "Kebab", cracked wheat is a "Rice Dish".
--
-- WHAT CHANGES (old family -> new family, and the words on the page)
-- ------------
--   pad-thai           noodle-soup -> noodle-dish   "A stir-fried rice noodle dish"
--   dan-dan-noodles    noodle-soup -> noodle-dish   "noodles dressed with a spicy sesame or peanut sauce"
--   babi-guling        kebab       -> pork-dish     "whole-roasted suckling pig"
--   bulgur             rice-dish   -> cooked-grain  "cracked wheat used as a staple grain"
--   festival-food      dumpling    -> bread         "a slightly sweet, deep-fried bread"
--   congee             soup        -> porridge      "A long-simmered rice porridge"
--   goulash-hungarian  stew        -> soup          "A Hungarian soup of meat"
--
-- All seven new families are in the vocabulary that is listed today, and each
-- one's definition fits: noodle-dish is "Noodles as the base of a dressed or
-- stir-fried dish", porridge "A soft, pourable grain porridge". No family is
-- created. Each dish keeps exactly one family (dish_dish_families_single): the
-- row is changed in place, so no count moves.
--
-- The OLD CATEGORY of the same name goes with it, because the pages under
-- /dishes/category/ still read it: seven rows out of dish_categories. Two of
-- them belong to dishes that lost the family long ago (GUS-014, approved
-- 2026-10-26): bubur-ayam is no soup, bandeja-paisa is no rice dish. Every
-- dish here keeps its cuisine and "Main course". Goulash keeps both "Stew" and
-- "Soup" as categories: outside Hungary the name is used for the stew.
--
-- WHAT IT LEAVES ALONE
-- --------------------
--   Dishes that show no family (chow-mein, bubur-ayam, char-siu, shakshuka and
--     others). They may hold a row that is not listed, which the public API
--     does not show, so their count cannot be declared from outside.
--   stuffed-leaves (Rice Dish), moussaka-levant (Casserole), bacalhau-a-bras
--     (Egg Dish), mapo-tofu (Stew): not a clear contradiction.
--
-- Rollback: db/migrations/rollback/gus-275-families-from-own-text.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_list    text;
BEGIN
  CREATE TEMP TABLE gus275_fam (slug text PRIMARY KEY, old_family text, new_family text) ON COMMIT DROP;
  INSERT INTO gus275_fam VALUES
    ('pad-thai', 'noodle-soup', 'noodle-dish'),
    ('dan-dan-noodles', 'noodle-soup', 'noodle-dish'),
    ('babi-guling', 'kebab', 'pork-dish'),
    ('bulgur', 'rice-dish', 'cooked-grain'),
    ('festival-food', 'dumpling', 'bread'),
    ('congee', 'soup', 'porridge'),
    ('goulash-hungarian', 'stew', 'soup');
  CREATE TEMP TABLE gus275_cat (slug text, category text) ON COMMIT DROP;
  INSERT INTO gus275_cat VALUES
    ('pad-thai', 'noodle-soup'),
    ('dan-dan-noodles', 'noodle-soup'),
    ('babi-guling', 'kebab'),
    ('bulgur', 'rice-dish'),
    ('congee', 'soup'),
    ('bubur-ayam', 'soup'),
    ('bandeja-paisa', 'rice-dish');

  -- Only a dish that holds exactly the family named here is touched.
  CREATE TEMP TABLE gus275_todo ON COMMIT DROP AS
  SELECT j.id AS row_id, d.id AS dish_id, g.slug, g.new_family
    FROM gus275_fam g
    JOIN public.dishes d ON d.slug = g.slug
    JOIN public.dish_dish_families j ON j.dish_id = d.id AND j.status = 'active'
    JOIN public.dish_families f ON f.id = j.value_id AND f.slug = g.old_family;

  -- The new family must exist and be listed, or the page would show none.
  SELECT string_agg(DISTINCT t.new_family, ', ') INTO v_list FROM gus275_todo t
   WHERE NOT EXISTS (SELECT 1 FROM public.dish_families f WHERE f.slug = t.new_family AND f.listed);
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'gus-275: not in the listed vocabulary: %', v_list;
  END IF;

  UPDATE public.dish_dish_families j SET value_id = f.id, provenance = 'description-derived'
    FROM gus275_todo t JOIN public.dish_families f ON f.slug = t.new_family
   WHERE j.id = t.row_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  CREATE TEMP TABLE gus275_out ON COMMIT DROP AS
  SELECT dc.id AS row_id, dc.dish_id, dc.is_primary, g.slug
    FROM gus275_cat g
    JOIN public.dishes d ON d.slug = g.slug
    JOIN public.categories c ON c.slug = g.category
    JOIN public.dish_categories dc ON dc.dish_id = d.id AND dc.category_id = c.id;
  SELECT string_agg(slug, ', ') INTO v_list FROM gus275_out WHERE is_primary;
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'gus-275: the category is the main one of: % -- not the rows I know', v_list;
  END IF;
  DELETE FROM public.dish_categories dc USING gus275_out o WHERE dc.id = o.row_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes SET updated_at = now()
   WHERE id IN (SELECT dish_id FROM gus275_todo UNION SELECT dish_id FROM gus275_out);

  RAISE NOTICE 'gus-275: % change(s) landed this run (% families, % old categories out)', v_changed,
    (SELECT count(*) FROM gus275_todo), (SELECT count(*) FROM gus275_out);

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  SELECT string_agg(t.slug, ', ') INTO v_list FROM gus275_todo t
   WHERE NOT EXISTS (SELECT 1 FROM public.dish_dish_families j JOIN public.dish_families f ON f.id = j.value_id
                      WHERE j.dish_id = t.dish_id AND j.status = 'active' AND f.slug = t.new_family);
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'P1: these dishes do not hold the new family: %', v_list;
  END IF;
  v_passed := v_passed + 1;

  SELECT string_agg(g.slug, ', ') INTO v_list FROM gus275_fam g
    JOIN public.dishes d ON d.slug = g.slug
    JOIN public.dish_dish_families j ON j.dish_id = d.id AND j.status = 'active'
    JOIN public.dish_families f ON f.id = j.value_id AND f.slug = g.old_family;
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'P2: these dishes still hold the old family: %', v_list;
  END IF;
  v_passed := v_passed + 1;

  SELECT string_agg(DISTINCT o.slug, ', ') INTO v_list FROM gus275_out o
   WHERE NOT EXISTS (SELECT 1 FROM public.dish_categories dc WHERE dc.dish_id = o.dish_id AND dc.is_primary);
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'P3: these dishes have no main category any more: %', v_list;
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS275_FAMILIES_FROM_OWN_TEXT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
