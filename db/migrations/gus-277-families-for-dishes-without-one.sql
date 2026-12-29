-- gus-277: twelve dishes that show no food family get the one their own first
-- lines name.
--
-- THE DEFECT
-- ----------
-- The page of chow mein says "Family: Not yet classified" and, below it,
-- "Chinese wheat noodles stir-fried with vegetables". These twelve were
-- recorded as "no evidence" (dish_dimension_unset) in GUS-241, when the
-- vocabulary shown on the site was smaller. The families have been listed
-- since 0058 and 0059.
--
-- WHAT CHANGES (dish -> family, and the words on the page)
-- ------------
--   chow-mein         -> noodle-dish     "Chinese wheat noodles stir-fried with vegetables"
--   bubur-ayam        -> porridge        "An Indonesian chicken rice porridge"
--   char-siu          -> pork-dish       "Cantonese barbecued pork"
--   shakshuka         -> egg-dish        "Eggs poached in a spiced sauce"
--   menemen           -> egg-dish        "A Turkish breakfast of softly scrambled eggs"
--   sushi             -> rice-dish       "A traditional Japanese dish of vinegared rice"
--   ikan-bakar        -> fish-dish       "Indonesian grilled fish"
--   ceviche-peruvian  -> fish-dish       "A Peruvian dish of raw fish"
--   kung-pao-chicken  -> chicken-dish    "A Sichuan stir-fry of chicken"
--   lomo-saltado      -> beef-dish       "stir-fry of beef"
--   poutine           -> potato-dish     "A Québécois dish of french fries"
--   chiles-en-nogada  -> stuffed-pepper  "Roasted poblano chiles stuffed with picadillo"
--
-- For each one the "no evidence" record goes and one family row comes. No
-- family is created. The triggers of GUS-241 forbid both at once, so a dish
-- with that record holds no hidden family row: the numbers are exact.
--
-- WHAT IT LEAVES ALONE
-- --------------------
--   bandeja-paisa: a platter; it lost its family by decision (GUS-014).
--   tarte-tatin: "pie" is defined as a filling ENCLOSED in a crust.
--   peking-duck, pempek, halo-halo: no listed family fits.
--   bir-pletok, buttermilk-koldskal, es-doger, es-goyobod, both pizza quattro,
--     sogan-dolma, yin-yang-fried-rice: they have no such record, so they may
--     hold a row that is not listed. That needs a look at live first.
--
-- Rollback: db/migrations/rollback/gus-277-families-for-dishes-without-one.down.sql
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
  CREATE TEMP TABLE gus277 (slug text PRIMARY KEY, family text) ON COMMIT DROP;
  INSERT INTO gus277 VALUES
    ('chow-mein', 'noodle-dish'),
    ('bubur-ayam', 'porridge'),
    ('char-siu', 'pork-dish'),
    ('shakshuka', 'egg-dish'),
    ('menemen', 'egg-dish'),
    ('sushi', 'rice-dish'),
    ('ikan-bakar', 'fish-dish'),
    ('ceviche-peruvian', 'fish-dish'),
    ('kung-pao-chicken', 'chicken-dish'),
    ('lomo-saltado', 'beef-dish'),
    ('poutine', 'potato-dish'),
    ('chiles-en-nogada', 'stuffed-pepper');

  -- Only a dish that is recorded as having no evidence for a family.
  CREATE TEMP TABLE gus277_todo ON COMMIT DROP AS
  SELECT d.id AS dish_id, g.slug, g.family
    FROM gus277 g
    JOIN public.dishes d ON d.slug = g.slug
    JOIN public.dish_dimension_unset u ON u.dish_id = d.id AND u.dimension = 'family' AND u.reason = 'no_evidence';

  -- The family must exist and be listed, or the page would still show none.
  SELECT string_agg(DISTINCT t.family, ', ') INTO v_list FROM gus277_todo t
   WHERE NOT EXISTS (SELECT 1 FROM public.dish_families f WHERE f.slug = t.family AND f.listed);
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'gus-277: not in the listed vocabulary: %', v_list;
  END IF;

  DELETE FROM public.dish_dimension_unset u USING gus277_todo t
   WHERE u.dish_id = t.dish_id AND u.dimension = 'family';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary, provenance, status)
  SELECT t.dish_id, f.id, true, 'description-derived', 'active'
    FROM gus277_todo t JOIN public.dish_families f ON f.slug = t.family;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes SET updated_at = now() WHERE id IN (SELECT dish_id FROM gus277_todo);

  RAISE NOTICE 'gus-277: % change(s) landed this run, on % dish(es)', v_changed, (SELECT count(*) FROM gus277_todo);

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  SELECT string_agg(t.slug, ', ') INTO v_list FROM gus277_todo t
   WHERE (SELECT count(*) FROM public.dish_dish_families j JOIN public.dish_families f ON f.id = j.value_id
           WHERE j.dish_id = t.dish_id AND j.status = 'active' AND f.slug = t.family) <> 1;
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'P1: these dishes do not hold the new family: %', v_list;
  END IF;
  v_passed := v_passed + 1;

  SELECT string_agg(g.slug, ', ') INTO v_list FROM gus277 g
    JOIN public.dishes d ON d.slug = g.slug
    JOIN public.dish_dimension_unset u ON u.dish_id = d.id AND u.dimension = 'family'
   WHERE EXISTS (SELECT 1 FROM public.dish_dish_families j WHERE j.dish_id = d.id);
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'P2: a family and "no evidence" at once: %', v_list;
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS277_FAMILIES_FOR_DISHES_WITHOUT_ONE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
