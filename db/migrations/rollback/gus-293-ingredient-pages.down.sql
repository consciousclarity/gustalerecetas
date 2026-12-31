-- Rollback of gus-293: takes the pages out again. A scientific name that was
-- filled in stays: it is right, and nobody recorded that it was missing.
BEGIN;
DO $$
BEGIN
  DELETE FROM public.ingredient_pages g USING public.ingredients i
   WHERE g.ingredient_id = i.id AND i.slug IN ('eggplant', 'garlic');
  -- These were drafts before.
  UPDATE public.ingredients SET status = 'draft', updated_at = now()
   WHERE slug IN ('garlic') AND last_edited_by = 'gus-293';
  RAISE NOTICE 'gus-293 down: done';
END $$;
COMMIT;
