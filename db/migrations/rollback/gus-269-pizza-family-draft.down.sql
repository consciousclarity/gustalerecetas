-- Rollback of gus-269: takes the draft of pizza out again, the ingredients of
-- pizza-margherita, and the catalogue rows the migration made, where
-- nothing else uses them. It refuses once pizza is published: then a page is
-- live, and taking it down is a decision, not a rollback.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_child CONSTANT uuid := '58854b46-fa55-441e-b53b-c24bd4f70118';
  c_dish  CONSTANT uuid := 'cb0d0992-ad84-507c-b560-34ce99f23057';
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_dish AND slug = 'pizza') THEN
    RAISE NOTICE 'gus-269 down: the dish is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF (SELECT status FROM public.dishes WHERE id = c_dish) = 'published' THEN
    RAISE EXCEPTION 'gus-269 down: the page is published; not a rollback';
  END IF;
  DELETE FROM public.citations WHERE id IN ('904be660-7667-5d2c-b59a-4508622cf571', '9352a7c0-34a8-55e8-8a2c-11ef640743f5', '32f2bab2-4dd8-5fbb-ac0a-612b2394619d', '435de0b0-fc13-5444-92f3-9c993db363f2');
  DELETE FROM public.dish_ingredients WHERE dish_id = c_child;
  DELETE FROM public.dishes WHERE id = c_dish;
  INSERT INTO public.dish_accompaniments (id, dish_id, label, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
  VALUES ('0d2a774e-cb7a-4c29-9222-f9730ada35ca', c_child, $gus269$Beer or southern Italian red/white wine$gus269$, 'beverage', 'typical', 'Naples', 1, 'likely', 'fbc0cba7-1c17-5dd6-8eed-5b5586fc319c', NULL, 'Corroborated by verified depth bundle (avpn-international-regulations).') ON CONFLICT DO NOTHING;
  UPDATE public.dish_sensory_profiles SET flavor_tags = array_append(flavor_tags, 'smoky') WHERE dish_id = c_child AND NOT 'smoky' = ANY (flavor_tags);
  UPDATE public.dish_sensory_profiles SET texture_tags = array_append(texture_tags, 'charred') WHERE dish_id = c_child AND NOT 'charred' = ANY (texture_tags);
  DELETE FROM public.ingredients i
   WHERE i.created_by = 'gus-269' AND i.status = 'draft'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients x WHERE x.ingredient_id = i.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'gus-269 down: the draft is gone, with % ingredient(s). The source rows stay: they are true and harmless', v_n;
END $$;

COMMIT;
