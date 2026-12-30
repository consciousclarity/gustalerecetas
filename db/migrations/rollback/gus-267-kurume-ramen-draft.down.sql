-- Rollback of gus-267: takes the draft of Kurume ramen out again, with the
-- catalogue rows the migration made, where nothing else uses them.
-- It refuses once the dish is published: then a page is live, and taking it
-- down is a decision, not a rollback.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_dish CONSTANT uuid := '178b65f9-f2ba-5d2f-98db-c505c5279820';
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_dish AND slug = 'kurume-ramen') THEN
    RAISE NOTICE 'gus-267 down: the dish is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF (SELECT status FROM public.dishes WHERE id = c_dish) = 'published' THEN
    RAISE EXCEPTION 'gus-267 down: the page is published; not a rollback';
  END IF;
  DELETE FROM public.citations WHERE target_type = 'dish' AND target_id = c_dish;
  DELETE FROM public.dish_ingredients WHERE dish_id = c_dish;
  DELETE FROM public.dishes WHERE id = c_dish;
  DELETE FROM public.ingredients i
   WHERE i.created_by = 'gus-267' AND i.status = 'draft'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients x WHERE x.ingredient_id = i.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'gus-267 down: the draft is gone, with % ingredient(s). The source rows stay: they are true and harmless', v_n;
END $$;

COMMIT;
