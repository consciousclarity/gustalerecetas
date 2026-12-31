-- Rollback of 0086. It refuses while a recipe has more than one original
-- line: the old rule could not hold it.
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.recipe_sentences WHERE is_original GROUP BY recipe_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION '0086 down: a recipe has more than one original line; the rule of 0052 cannot hold it';
  END IF;
  IF EXISTS (SELECT 1 FROM public.statements s JOIN public.predicates p ON p.id = s.predicate_id WHERE p.slug = 'recipe_instruction') THEN
    RAISE EXCEPTION '0086 down: statements use the predicate recipe_instruction';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.recipe_owner_publish(uuid, text);
DELETE FROM public.predicates WHERE slug = 'recipe_instruction';
CREATE OR REPLACE FUNCTION public.recipe_sentences_language_first_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $guard$
DECLARE
  v_source_recipe uuid;
  v_source_is_original boolean;
  v_original_count integer;
  v_recipe uuid;
BEGIN
  -- The recipe this row belongs to. On DELETE, NEW is NULL, so it must
  -- come from OLD.
  IF TG_OP = 'DELETE' THEN
    v_recipe := OLD.recipe_id;
  ELSE
    v_recipe := NEW.recipe_id;
  END IF;

  -- (1) THE SOURCE MUST BE AN ORIGINAL ROW OF THE SAME RECIPE.
  IF TG_OP <> 'DELETE' AND NEW.source_sentence_id IS NOT NULL THEN
    SELECT recipe_id, is_original
      INTO v_source_recipe, v_source_is_original
      FROM public.recipe_sentences
     WHERE id = NEW.source_sentence_id;

    IF v_source_recipe IS NULL THEN
      RAISE EXCEPTION
        'the recipe sentence % points at a source sentence that does not exist',
        NEW.id;
    END IF;

    IF v_source_recipe <> NEW.recipe_id THEN
      RAISE EXCEPTION
        'the recipe sentence % points at a source sentence belonging to a different recipe',
        NEW.id;
    END IF;

    IF NOT v_source_is_original THEN
      RAISE EXCEPTION
        'the recipe sentence % points at a source sentence that is not an original',
        NEW.id;
    END IF;
  END IF;

  -- (2) EXACTLY ONE ORIGINAL PER RECIPE.
  --
  -- The count is taken over the rows of THIS recipe, excluding the row
  -- being written -- so the rule is enforced on the row's own value,
  -- not on the count after the write.
  IF TG_OP <> 'DELETE' AND NEW.is_original THEN
    SELECT count(*) INTO v_original_count
      FROM public.recipe_sentences
     WHERE recipe_id = NEW.recipe_id
       AND is_original
       AND id IS DISTINCT FROM NEW.id;

    IF v_original_count >= 1 THEN
      RAISE EXCEPTION
        'the recipe % already has an original sentence -- there must be exactly one',
        NEW.recipe_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$guard$;
DROP TRIGGER IF EXISTS recipe_sentences_language_first_trg ON public.recipe_sentences;
CREATE TRIGGER recipe_sentences_language_first_trg
  BEFORE INSERT OR UPDATE OF recipe_id, source_sentence_id, is_original
    ON public.recipe_sentences
  FOR EACH ROW EXECUTE FUNCTION public.recipe_sentences_language_first_guard();
COMMIT;
