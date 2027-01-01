-- 0084_food_science_ontology_and_mechanism.sql
-- Food-science ontology columns on `ingredients` and sourced process
-- mechanism notes on `dish_practice_notes`.
--
-- WHAT THIS MIGRATION DOES
-- ------------------------
-- 1. Distinguishes biological taxa (`biological_taxon`), compound/prepared
--    components (`prepared_component`, e.g. béchamel, gochujang, dashi),
--    and minerals/additives (`mineral_or_additive`, e.g. salt, baking soda)
--    so prepared sauces no longer display "Scientific name: No evidence".
-- 2. Adds major allergen tags (`allergens`) and food-science functional
--    roles (`functional_roles`) on `ingredients`, constrained to fixed
--    vocabularies.
-- 3. Adds `mechanism_text` on `dish_practice_notes` so sourced culinary
--    process mechanisms (osmosis, emulsion breaking, starch gelatinization,
--    Maillard browning, fermentation/pH) ride alongside the existing
--    citation and evidence tier inside "The technique".
--
-- Everything is additive and nullable/defaulted. No existing row is broken.
-- No ledger row is written here (docs/RULES.md Rule 1a).
-- Rollback: db/migrations/rollback/0084_food_science_ontology_and_mechanism.down.sql

BEGIN;

-- ── 1. Ingredient ontology columns ────────────────────────────────────

ALTER TABLE public.ingredients
  ADD COLUMN IF NOT EXISTS ingredient_kind text,
  ADD COLUMN IF NOT EXISTS allergens text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS functional_roles text[] NOT NULL DEFAULT '{}'::text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'ingredients_ingredient_kind_check'
  ) THEN
    ALTER TABLE public.ingredients
      ADD CONSTRAINT ingredients_ingredient_kind_check
      CHECK (
        ingredient_kind IS NULL
        OR ingredient_kind IN (
          'biological_taxon',
          'prepared_component',
          'mineral_or_additive'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'ingredients_allergens_check'
  ) THEN
    ALTER TABLE public.ingredients
      ADD CONSTRAINT ingredients_allergens_check
      CHECK (
        allergens <@ ARRAY[
          'gluten',
          'crustaceans',
          'eggs',
          'fish',
          'peanuts',
          'soybeans',
          'milk',
          'tree_nuts',
          'celery',
          'mustard',
          'sesame',
          'sulphites',
          'lupin',
          'molluscs'
        ]::text[]
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'ingredients_functional_roles_check'
  ) THEN
    ALTER TABLE public.ingredients
      ADD CONSTRAINT ingredients_functional_roles_check
      CHECK (
        functional_roles <@ ARRAY[
          'emulsifier',
          'thickener',
          'acidulant',
          'leavening',
          'fermented_base',
          'aromatic',
          'fat_medium',
          'sweetener',
          'umami_source',
          'humectant',
          'seasoning',
          'binder',
          'preservative'
        ]::text[]
      );
  END IF;
END $$;

COMMENT ON COLUMN public.ingredients.ingredient_kind IS
  'Ontology kind: biological_taxon, prepared_component, or mineral_or_additive.';
COMMENT ON COLUMN public.ingredients.allergens IS
  'Major allergen identifiers (EU-14 vocabulary) carried by this ingredient.';
COMMENT ON COLUMN public.ingredients.functional_roles IS
  'Food-science functional roles (e.g. emulsifier, thickener, fermented_base).';

-- Deterministic backfill for rows whose kind is unambiguous.
UPDATE public.ingredients
   SET ingredient_kind = 'biological_taxon'
 WHERE ingredient_kind IS NULL
   AND scientific_name IS NOT NULL
   AND btrim(scientific_name) <> '';

UPDATE public.ingredients i
   SET ingredient_kind = 'prepared_component'
 WHERE i.ingredient_kind IS NULL
   AND (
     EXISTS (
       SELECT 1
         FROM public.ingredient_components ic
        WHERE ic.parent_ingredient_id = i.id
     )
     OR i.category IN (
       'sauce',
       'savoury-sauces',
       'savoury-sauce-dry-preparation',
       'seasoning-sauces-and-condiments',
       'fruit-sauce',
       'chocolate-sauce',
       'fudge-sauce',
       'alcoholic-sweet-sauce',
       'salad-dressing',
       'broth',
       'stock',
       'stock-cubes-or-granulate-bouillon-base',
       'dough',
       'raw-doughs-and-pre-mixes',
       'paste',
       'vegetable-puree-or-paste',
       'fermented',
       'fermented-milk-products',
       'fermented-or-pickled-vegetables',
       'pickle',
       'cheese',
       'fresh-uncured-cheese',
       'ripened-cheese',
       'brined-cheese-feta-type-and-similar',
       'processed-cheese-and-spreads',
       'cheese-powder',
       'bread',
       'leavened-bread-and-similar',
       'unleavened-or-flat-bread-and-similar',
       'crisp-bread',
       'additional-bread-products',
       'noodle',
       'pasta-and-similar-products',
       'vinegar',
       'wrapper',
       'aromatic-base',
       'relishes'
     )
   );

UPDATE public.ingredients
   SET ingredient_kind = 'mineral_or_additive'
 WHERE ingredient_kind IS NULL
   AND category IN (
     'salt',
     'raising-agents',
     'emulsifier',
     'preservative',
     'antioxidant',
     'flavour-enhancer',
     'processing-aids',
     'other-regulated-additives'
   );

-- ── 2. Sourced process mechanism on dish_practice_notes ───────────────

ALTER TABLE public.dish_practice_notes
  ADD COLUMN IF NOT EXISTS mechanism_text text;

COMMENT ON COLUMN public.dish_practice_notes.mechanism_text IS
  'Sourced food-science process mechanism explaining how the technique works (e.g. osmosis, emulsion breaking, gelatinization).';

-- ── Proofs ────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_passed integer := 0;
  v_cols integer;
  v_refused boolean;
BEGIN
  -- P1: all three ontology columns exist on ingredients.
  SELECT count(*)::int INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'ingredients'
     AND column_name IN ('ingredient_kind', 'allergens', 'functional_roles');
  IF v_cols <> 3 THEN
    RAISE EXCEPTION '0084 P1: expected 3 ontology columns on ingredients, got %', v_cols;
  END IF;
  v_passed := v_passed + 1;

  -- P2: mechanism_text exists on dish_practice_notes.
  SELECT count(*)::int INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'dish_practice_notes'
     AND column_name = 'mechanism_text';
  IF v_cols <> 1 THEN
    RAISE EXCEPTION '0084 P2: mechanism_text missing on dish_practice_notes';
  END IF;
  v_passed := v_passed + 1;

  -- P3: invalid ingredient_kind is refused.
  v_refused := false;
  BEGIN
    INSERT INTO public.ingredients (canonical_name, slug, ingredient_kind)
    VALUES ('__proof_0084__', '__proof_0084__', 'invalid_kind');
  EXCEPTION WHEN check_violation THEN
    v_refused := true;
  END;
  IF NOT v_refused THEN
    RAISE EXCEPTION '0084 P3: ingredients accepted an invalid ingredient_kind';
  END IF;
  v_passed := v_passed + 1;

  -- P4: unknown allergen is refused.
  v_refused := false;
  BEGIN
    INSERT INTO public.ingredients (canonical_name, slug, allergens)
    VALUES ('__proof_0084_b__', '__proof_0084_b__', ARRAY['not_an_allergen']);
  EXCEPTION WHEN check_violation THEN
    v_refused := true;
  END;
  IF NOT v_refused THEN
    RAISE EXCEPTION '0084 P4: ingredients accepted an unknown allergen';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE '0084_FOOD_SCIENCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
