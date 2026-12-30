-- Rollback of gus-291: takes the four drafts out again, with the catalogue rows
-- the migration made, where nothing else uses them. It refuses once one of them
-- is published: then a page is live, and taking it down is a decision, not a
-- rollback.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab')) THEN
    RAISE NOTICE 'gus-291 down: the dishes are not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.dishes WHERE id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab') AND status = 'published') THEN
    RAISE EXCEPTION 'gus-291 down: a page is published; not a rollback';
  END IF;
  DELETE FROM public.citations WHERE target_type = 'dish' AND target_id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab');
  DELETE FROM public.dish_ingredients WHERE dish_id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab');
  DELETE FROM public.dishes WHERE id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab');
  DELETE FROM public.ingredients i
   WHERE i.created_by = 'gus-291' AND i.status = 'draft'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients x WHERE x.ingredient_id = i.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'gus-291 down: the drafts are gone, with % ingredient(s). The source rows stay: they are true and harmless', v_n;
END $$;

COMMIT;
