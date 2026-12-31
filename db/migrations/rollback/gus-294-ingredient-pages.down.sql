-- Rollback of gus-294: takes the pages out again. A scientific name that was
-- filled in stays: it is right, and nobody recorded that it was missing.
BEGIN;
DO $$
BEGIN
  DELETE FROM public.ingredient_pages g USING public.ingredients i
   WHERE g.ingredient_id = i.id AND i.slug IN ('tomato', 'potato', 'cucumber', 'olive-oil', 'table-salt', 'white-bread', 'whole-egg', 'fabes-de-la-granja', 'chorizo');
  -- These were drafts before.
  UPDATE public.ingredients SET status = 'draft', updated_at = now()
   WHERE slug IN ('potato', 'cucumber', 'olive-oil', 'table-salt', 'whole-egg') AND last_edited_by = 'gus-294';
  -- These did not exist before. One that a dish or a recipe uses by now
  -- stays, and becomes a draft.
  UPDATE public.ingredients SET status = 'draft', updated_at = now()
   WHERE created_by = 'gus-294';
  DELETE FROM public.ingredients i
   WHERE i.created_by = 'gus-294'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients d WHERE d.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients r WHERE r.ingredient_id = i.id);
  RAISE NOTICE 'gus-294 down: done';
END $$;
COMMIT;
