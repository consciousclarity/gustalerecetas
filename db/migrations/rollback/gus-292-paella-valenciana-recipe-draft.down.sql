-- Rollback of gus-292: takes the draft out again. It refuses once the recipe is
-- published: then a page is live, and taking it down is a decision.
BEGIN;
SET CONSTRAINTS ALL IMMEDIATE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c') THEN
    RAISE NOTICE 'gus-292 down: the recipe is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.recipe_published WHERE id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c') THEN
    RAISE EXCEPTION 'gus-292 down: the recipe is published; not a rollback';
  END IF;
  DELETE FROM public.statements WHERE subject_type = 'recipe' AND subject_id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c';
  DELETE FROM public.recipe_sentences WHERE recipe_id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c' AND NOT is_original;
  DELETE FROM public.recipes WHERE id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c';
  DELETE FROM public.sources s WHERE s.created_by = 'gus-292'
     AND NOT EXISTS (SELECT 1 FROM public.claim_citations c WHERE c.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  RAISE NOTICE 'gus-292 down: the draft is gone';
END $$;
COMMIT;
