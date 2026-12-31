-- 0086_recipe_owner_publish.sql
--
-- The step that was missing between a finished recipe and the site.
--
-- WHAT WAS WRONG
-- --------------
-- 1. A RECIPE COULD NOT HAVE A METHOD. recipe_sentences_language_first_guard()
--    (0052) allowed exactly ONE original sentence per RECIPE. A recipe has one
--    original sentence per LINE: every step, every note. With the old rule the
--    second step was refused, or had to be stored as a "translation" of the
--    first one, which is false. The rule is now one original per recipe, field
--    and position. That is what language-first means: each line has one
--    original, and its translations point at it.
--
-- 2. A MEDIUM RECIPE COULD NOT BE PUBLISHED AT ALL. RECIPE-STYLE.md section 6:
--    HIGH publishes by itself, "MEDIUM waits for Alejandro". But nothing
--    existed for him to use. recipe_auto_publish() refuses everything below
--    HIGH, and `publish_mode = 'manual'` in recipe_publish_log had no writer.
--
-- WHAT THIS ADDS
-- --------------
--   * the predicate `recipe_instruction`: what a recipe's own statement says;
--   * recipe_owner_publish(recipe, session token): a PERSON publishes.
--
-- IT OPENS NO NEW DOOR. Every statement goes through statement_set_status()
-- with the person's own session, so the publish credential (ADR-006), the
-- evidence gates and the transition log all apply unchanged. No credential is
-- issued here. The auto-publish switch is neither read as a permission nor
-- changed; its state is only written to the log.
--
-- LOW is refused: RECIPE-STYLE.md says LOW never publishes.
--
-- Rollback: db/migrations/rollback/0086_recipe_owner_publish.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;

-- ── 1. One original PER LINE ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.recipe_sentences_language_first_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $guard$
DECLARE
  v_src public.recipe_sentences%ROWTYPE;
BEGIN
  IF NEW.source_sentence_id IS NOT NULL THEN
    SELECT * INTO v_src FROM public.recipe_sentences WHERE id = NEW.source_sentence_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION
        'the recipe sentence % points at a source sentence that does not exist', NEW.id;
    END IF;
    IF v_src.recipe_id <> NEW.recipe_id THEN
      RAISE EXCEPTION
        'the recipe sentence % points at a source sentence belonging to a different recipe', NEW.id;
    END IF;
    IF NOT v_src.is_original THEN
      RAISE EXCEPTION
        'the recipe sentence % points at a source sentence that is not an original', NEW.id;
    END IF;
  END IF;

  IF NEW.is_original AND EXISTS (
    SELECT 1 FROM public.recipe_sentences rs
     WHERE rs.recipe_id = NEW.recipe_id
       AND rs.field = NEW.field
       AND rs.position = NEW.position
       AND rs.is_original
       AND rs.id IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION
      'the recipe % already has an original sentence at % % -- there must be exactly one',
      NEW.recipe_id, NEW.field, NEW.position;
  END IF;

  RETURN NEW;
END;
$guard$;

COMMENT ON FUNCTION public.recipe_sentences_language_first_guard() IS
'LANGUAGE-FIRST (ADR-007-A1 §4.3), as a trigger, because a CHECK cannot '
'see other rows. A translation must point at an ORIGINAL sentence of the '
'SAME recipe, and each LINE of a recipe (field and position) has exactly '
'one original. Until 0086 the rule was one original per recipe, which '
'made a recipe with more than one step impossible to store.';

-- The trigger must also fire when a line is moved.
DROP TRIGGER IF EXISTS recipe_sentences_language_first_trg ON public.recipe_sentences;
CREATE TRIGGER recipe_sentences_language_first_trg
  BEFORE INSERT OR UPDATE OF recipe_id, source_sentence_id, is_original, field, position
    ON public.recipe_sentences
  FOR EACH ROW EXECUTE FUNCTION public.recipe_sentences_language_first_guard();

-- ── 2. What a recipe's statement says ────────────────────────────────────
INSERT INTO public.predicates (slug, name, value_kind, value_type, description)
VALUES ('recipe_instruction', 'Recipe says', 'literal', NULL,
        'One line of a recipe: a step, a note, a variation. The subject is a recipe, the value is the line in its original language.')
ON CONFLICT (slug) DO NOTHING;

-- ── 3. A person publishes a recipe ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.recipe_owner_publish(p_recipe_id uuid, p_session_token text)
RETURNS text
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_recipe public.recipes%ROWTYPE;
  v_actor  text;
  v_conf   jsonb;
  v_on     boolean;
  v_live   integer;
  r        record;
BEGIN
  SELECT * INTO v_recipe FROM public.recipes WHERE id = p_recipe_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the recipe % does not exist', p_recipe_id;
  END IF;
  IF v_recipe.status = 'archived' OR v_recipe.review_state = 'rejected' THEN
    RAISE EXCEPTION 'the recipe % is archived or rejected', v_recipe.slug;
  END IF;

  v_actor := public.session_actor(p_session_token);
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'the recipe % is not published: no valid session was presented', v_recipe.slug;
  END IF;

  v_conf := public.recipe_compute_confidence(p_recipe_id);
  IF v_conf ->> 'level' = 'low' THEN
    RAISE EXCEPTION 'the recipe % is LOW, and LOW is never published', v_recipe.slug;
  END IF;

  -- Every statement behind the recipe, through the one gate there is. It
  -- checks the credential and the evidence, and raises if either is missing;
  -- then nothing at all is published, because this is one transaction.
  FOR r IN
    SELECT DISTINCT st.id, st.status
      FROM public.recipe_sentences rs
      JOIN public.recipe_claims rc ON rc.recipe_sentence_id = rs.id
      JOIN public.statements st ON st.id = rc.statement_id
     WHERE rs.recipe_id = p_recipe_id
       AND st.subject_type = 'recipe' AND st.subject_id = p_recipe_id
       AND st.status <> 'published'
  LOOP
    IF r.status <> 'verified' THEN
      PERFORM public.statement_set_status(r.id, 'verified', p_session_token);
    END IF;
    PERFORM public.statement_set_status(r.id, 'published', p_session_token);
  END LOOP;

  UPDATE public.recipes
     SET review_state = 'approved', status = 'published',
         last_edited_by = v_actor, updated_at = now()
   WHERE id = p_recipe_id;

  -- Is it really on the site now? A line without a statement would leave the
  -- recipe invisible while this function said "published".
  SELECT count(*) INTO v_live FROM public.recipe_published WHERE id = p_recipe_id;
  IF v_live <> 1 THEN
    RAISE EXCEPTION 'the recipe % would still not be visible: a line has no statement, or the dish is not published', v_recipe.slug;
  END IF;

  INSERT INTO public.recipe_confidence (
    recipe_id, level, conditions_met, independent_sources,
    source_count, ingredient_count, sentence_count, computed_at)
  VALUES (p_recipe_id, v_conf ->> 'level', v_conf -> 'conditions_met', v_conf -> 'independent_sources',
          (v_conf ->> 'source_count')::int, (v_conf ->> 'ingredient_count')::int,
          (v_conf ->> 'sentence_count')::int, now())
  ON CONFLICT (recipe_id) DO UPDATE
    SET level = EXCLUDED.level, conditions_met = EXCLUDED.conditions_met,
        independent_sources = EXCLUDED.independent_sources, source_count = EXCLUDED.source_count,
        ingredient_count = EXCLUDED.ingredient_count, sentence_count = EXCLUDED.sentence_count,
        computed_at = now();

  SELECT coalesce(bool_or(auto_publish_enabled), false) INTO v_on FROM public.recipe_settings;
  INSERT INTO public.recipe_publish_log (
    recipe_id, confidence, publish_mode, conditions_met, sources, actor,
    kill_switch_on, daily_count_at_publish)
  VALUES (p_recipe_id, v_conf ->> 'level', 'manual', v_conf -> 'conditions_met',
          jsonb_build_object('sources', v_conf -> 'sources', 'independent', v_conf -> 'independent_sources'),
          v_actor, v_on, 0);

  RETURN v_conf ->> 'level';
END;
$fn$;

COMMENT ON FUNCTION public.recipe_owner_publish(uuid, text) IS
'A PERSON publishes a recipe that is MEDIUM or HIGH (RECIPE-STYLE.md §6: '
'"MEDIUM waits for Alejandro"). SECURITY INVOKER: every statement goes '
'through statement_set_status() with the person''s session, so the publish '
'credential and the evidence gates apply unchanged. LOW is refused. It '
'writes recipe_confidence and recipe_publish_log (publish_mode manual).';

REVOKE ALL ON FUNCTION public.recipe_owner_publish(uuid, text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gustale') THEN
    GRANT EXECUTE ON FUNCTION public.recipe_owner_publish(uuid, text) TO gustale;
  END IF;
END $$;

-- ── The proofs ───────────────────────────────────────────────────────────
-- A throwaway recipe in a subtransaction that is always rolled back.
DO $$
DECLARE
  v_ok integer := 0;
  v_dish uuid; v_pred uuid; v_src uuid; v_r uuid := gen_random_uuid();
  v_a uuid := gen_random_uuid(); v_b uuid := gen_random_uuid(); v_st uuid;
  v_refused boolean;
BEGIN
  SELECT id INTO v_dish FROM public.dishes WHERE status = 'published' LIMIT 1;
  SELECT id INTO v_pred FROM public.predicates WHERE slug = 'recipe_instruction';
  IF v_pred IS NULL THEN RAISE EXCEPTION '0086: the predicate is missing'; END IF;
  v_ok := v_ok + 1;
  IF has_function_privilege('public', 'public.recipe_owner_publish(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION '0086: PUBLIC may execute recipe_owner_publish()';
  END IF;
  v_ok := v_ok + 1;
  IF v_dish IS NOT NULL THEN
    BEGIN
      INSERT INTO public.recipes (id, dish_id, slug, title, servings) VALUES (v_r, v_dish, 'the-0086-proof', 'the 0086 proof', 4);
      -- two steps, two originals: refused before 0086
      INSERT INTO public.recipe_sentences (id, recipe_id, field, locale, position, text, is_original)
      VALUES (v_a, v_r, 'step', 'es', 1, 'uno', true), (v_b, v_r, 'step', 'es', 2, 'dos', true);
      INSERT INTO public.recipe_sentences (recipe_id, field, locale, position, text, source_sentence_id)
      VALUES (v_r, 'step', 'en', 1, 'one', v_a), (v_r, 'step', 'en', 2, 'two', v_b);
      v_ok := v_ok + 1;
      -- a second original on the same line is still refused
      v_refused := false;
      BEGIN
        INSERT INTO public.recipe_sentences (recipe_id, field, locale, position, text, is_original) VALUES (v_r, 'step', 'fr', 1, 'un', true);
      EXCEPTION WHEN raise_exception THEN v_refused := true;
      END;
      IF NOT v_refused THEN RAISE EXCEPTION '0086: two originals on one line were accepted'; END IF;
      v_ok := v_ok + 1;
      -- nobody publishes without a session
      v_refused := false;
      BEGIN
        PERFORM public.recipe_owner_publish(v_r, 'not-a-session');
      EXCEPTION WHEN raise_exception THEN v_refused := SQLERRM LIKE '%no valid session%';
      END;
      IF NOT v_refused THEN RAISE EXCEPTION '0086: a publish without a session was not refused'; END IF;
      v_ok := v_ok + 1;
      RAISE EXCEPTION USING ERRCODE = 'P0086', MESSAGE = 'undo';
    EXCEPTION WHEN SQLSTATE 'P0086' THEN NULL;
    END;
    IF EXISTS (SELECT 1 FROM public.recipes WHERE slug = 'the-0086-proof') THEN
      RAISE EXCEPTION '0086: the proof left a row behind';
    END IF;
    v_ok := v_ok + 1;
  END IF;
  RAISE NOTICE 'RECIPE_OWNER_PUBLISH_0086_PROOFS: % passed, 0 failed', v_ok;
END $$;

COMMIT;
