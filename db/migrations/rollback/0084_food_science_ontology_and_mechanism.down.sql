-- Rollback for 0084_food_science_ontology_and_mechanism.sql

BEGIN;

ALTER TABLE public.dish_practice_notes
  DROP COLUMN IF EXISTS mechanism_text;

ALTER TABLE public.ingredients
  DROP CONSTRAINT IF EXISTS ingredients_functional_roles_check,
  DROP CONSTRAINT IF EXISTS ingredients_allergens_check,
  DROP CONSTRAINT IF EXISTS ingredients_ingredient_kind_check,
  DROP COLUMN IF EXISTS functional_roles,
  DROP COLUMN IF EXISTS allergens,
  DROP COLUMN IF EXISTS ingredient_kind;

COMMIT;
