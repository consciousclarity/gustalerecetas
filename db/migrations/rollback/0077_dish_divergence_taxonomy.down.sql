-- =====================================================================
-- Reversible rollback script for db/migrations/0077_dish_divergence_taxonomy.sql
--
-- Stored under db/migrations/rollback/ (outside db/migrations/*.sql so
-- scripts/validate-migration-manifest.py does not treat it as a forward
-- migration). Intended for local/staging rollback testing only.
-- =====================================================================

BEGIN;

-- 1. Restore ramen / ramen-japanese slugs if promoted by 0077
DO $$
DECLARE
  v_ramen_id uuid;
  v_stub_id uuid;
BEGIN
  SELECT id INTO v_ramen_id FROM public.dishes WHERE slug = 'ramen' AND entity_role = 'HUB' LIMIT 1;
  SELECT id INTO v_stub_id FROM public.dishes WHERE slug = 'ramen-wikidata-archived' LIMIT 1;

  IF v_ramen_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.dishes WHERE slug = 'ramen-japanese') THEN
    UPDATE public.dishes
       SET slug = 'ramen-japanese',
           divergence_tier = NULL,
           entity_role = 'CANONICAL',
           modeling_pattern = NULL,
           disambiguation_summary = NULL,
           updated_at = now()
     WHERE id = v_ramen_id;
  END IF;

  IF v_stub_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.dishes WHERE slug = 'ramen') THEN
    UPDATE public.dishes
       SET slug = 'ramen',
           status = 'archived',
           updated_at = now()
     WHERE id = v_stub_id;
  END IF;
END
$$;

-- 2. Remove pilot rows added exclusively by 0077 (preserve pre-existing pindang dish row)
DELETE FROM public.dish_practice_notes
 WHERE dish_id IN (SELECT id FROM public.dishes WHERE slug IN ('pindang', 'ayam-betutu'));

DELETE FROM public.dish_locations
 WHERE dish_id IN (SELECT id FROM public.dishes WHERE slug IN ('pindang', 'ayam-betutu'));

DELETE FROM public.dish_name_relations
 WHERE from_dish_id IN (SELECT id FROM public.dishes WHERE slug = 'pindang')
   AND relation_kind = 'homonym';

DELETE FROM public.dish_identities
 WHERE from_dish_id IN (SELECT id FROM public.dishes WHERE slug = 'pindang')
   AND identity_kind = 'lexical_homonym';

DELETE FROM public.dish_relations
 WHERE relation_type = 'lexical_homonym';

DELETE FROM public.dishes
 WHERE slug IN ('pindang-patin', 'pindang-serani', 'pindang-kudus', 'ayam-betutu');

-- 3. Drop redirect table + trigger function
DROP TRIGGER IF EXISTS dish_slug_redirects_flatten_trg ON public.dish_slug_redirects;
DROP FUNCTION IF EXISTS public.dish_slug_redirects_flatten_fn();
DROP TABLE IF EXISTS public.dish_slug_redirects;

-- 4. Remove lexical_homonym relation type
DELETE FROM public.relation_types WHERE slug = 'lexical_homonym';

-- 5. Remove additive columns & restore prior CHECK constraints
ALTER TABLE public.dish_locations
  DROP COLUMN IF EXISTS geo_entity_id;

DROP INDEX IF EXISTS public.dish_practice_notes_target_dish_idx;
ALTER TABLE public.dish_practice_notes
  DROP COLUMN IF EXISTS divergence_axes,
  DROP COLUMN IF EXISTS geo_entity_id,
  DROP COLUMN IF EXISTS target_dish_id;

ALTER TABLE public.dish_name_relations
  DROP CONSTRAINT IF EXISTS dish_name_relations_evidence_status_check,
  DROP CONSTRAINT IF EXISTS dish_name_relations_kind_check;
ALTER TABLE public.dish_name_relations
  ADD CONSTRAINT dish_name_relations_kind_check
  CHECK (relation_kind IN ('alias', 'translation', 'transliteration'));
ALTER TABLE public.dish_name_relations
  DROP COLUMN IF EXISTS shared_label,
  DROP COLUMN IF EXISTS explanation,
  DROP COLUMN IF EXISTS source_id,
  DROP COLUMN IF EXISTS locator,
  DROP COLUMN IF EXISTS evidence_status;

ALTER TABLE public.dish_identities
  DROP CONSTRAINT IF EXISTS dish_identities_evidence_status_check,
  DROP CONSTRAINT IF EXISTS dish_identities_kind_check;
ALTER TABLE public.dish_identities
  ADD CONSTRAINT dish_identities_kind_check
  CHECK (identity_kind IN ('shared_dish', 'regional_variant', 'historically_related'));
ALTER TABLE public.dish_identities
  DROP COLUMN IF EXISTS source_id,
  DROP COLUMN IF EXISTS locator,
  DROP COLUMN IF EXISTS evidence_status;

DROP INDEX IF EXISTS public.dishes_entity_role_idx;
DROP INDEX IF EXISTS public.dishes_divergence_tier_idx;
ALTER TABLE public.dishes
  DROP CONSTRAINT IF EXISTS dishes_divergence_tier_check,
  DROP CONSTRAINT IF EXISTS dishes_entity_role_check,
  DROP CONSTRAINT IF EXISTS dishes_modeling_pattern_check,
  DROP CONSTRAINT IF EXISTS dishes_divergence_evidence_status_check;
ALTER TABLE public.dishes
  DROP COLUMN IF EXISTS divergence_tier,
  DROP COLUMN IF EXISTS entity_role,
  DROP COLUMN IF EXISTS modeling_pattern,
  DROP COLUMN IF EXISTS disambiguation_summary,
  DROP COLUMN IF EXISTS divergence_evidence_status;

COMMIT;
