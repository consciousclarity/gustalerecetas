-- The owner's publish (0086), from end to end, on a DISPOSABLE database.
-- Everything runs in one transaction that is rolled back.
--
--   1. an admin without a publish credential is refused, and nothing changes;
--   2. a recipe with a line that has no source is refused as a whole;
--   3. with the credential and the sources, it is on the site, and the log
--      names the person and says `manual`;
--   4. the auto-publish switch is as it was.
\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
  v_ok integer := 0; v_dish uuid; v_ing uuid; v_pred uuid; v_msg text; v_level text;
  v_r uuid := gen_random_uuid(); v_src uuid := gen_random_uuid();
  v_s1 uuid := gen_random_uuid(); v_s2 uuid := gen_random_uuid();
  v_t1 uuid := gen_random_uuid(); v_t2 uuid := gen_random_uuid(); v_mode text;
BEGIN
  SELECT id INTO v_dish FROM public.dishes WHERE status = 'published' LIMIT 1;
  SELECT id INTO v_ing FROM public.ingredients LIMIT 1;
  SELECT id INTO v_pred FROM public.predicates WHERE slug = 'recipe_instruction';
  SELECT auto_publish_mode INTO v_mode FROM public.recipe_settings;
  INSERT INTO "user" (id, name, email, role) VALUES ('owner-publish-test', 'Owner Publish Test', 'owner-publish@example.test', 'admin');
  INSERT INTO session (id, expires_at, token, user_id) VALUES ('owner-publish-test', now() + interval '1 hour', 'owner-publish-token', 'owner-publish-test');
  INSERT INTO public.sources (id, source_type, title, source_class) VALUES (v_src, 'web', 'a test source', 'S3');
  INSERT INTO public.recipes (id, dish_id, slug, title, servings) VALUES (v_r, v_dish, 'the-owner-publish-test', 'the owner publish test', 4);
  INSERT INTO public.recipe_ingredients (recipe_id, ingredient_id, quantity, position) VALUES (v_r, v_ing, '1', 1);
  INSERT INTO public.recipe_sentences (id, recipe_id, field, locale, position, text, is_original)
  VALUES (v_s1, v_r, 'step', 'en', 1, 'first', true), (v_s2, v_r, 'step', 'en', 2, 'second', true);
  INSERT INTO public.statements (id, subject_type, subject_id, predicate_id, value_type, value_literal, claim_class)
  VALUES (v_t1, 'recipe', v_r, v_pred, 'literal', 'first', 'documented'), (v_t2, 'recipe', v_r, v_pred, 'literal', 'second', 'documented');
  INSERT INTO public.recipe_claims (recipe_sentence_id, statement_id) VALUES (v_s1, v_t1), (v_s2, v_t2);
  INSERT INTO public.claim_citations (statement_id, source_id, stance, locator, retrieved_at) VALUES (v_t1, v_src, 'supports', 'p. 1', now());

  BEGIN PERFORM public.recipe_owner_publish(v_r, 'owner-publish-token'); v_msg := NULL;
  EXCEPTION WHEN raise_exception THEN v_msg := SQLERRM; END;
  IF v_msg IS NULL OR v_msg NOT LIKE '%publish credential%' THEN RAISE EXCEPTION 'no credential: expected a refusal, got %', v_msg; END IF;
  v_ok := v_ok + 1;

  INSERT INTO publish_credential (actor, credential_role, verified_by, verified_at) VALUES ('owner-publish-test', 'publisher', 'test', now());
  BEGIN PERFORM public.recipe_owner_publish(v_r, 'owner-publish-token'); v_msg := NULL;
  EXCEPTION WHEN raise_exception THEN v_msg := SQLERRM; END;
  IF v_msg IS NULL THEN RAISE EXCEPTION 'a line without a source was published'; END IF;
  IF EXISTS (SELECT 1 FROM public.statements WHERE subject_id = v_r AND status <> 'draft') THEN RAISE EXCEPTION 'a refused publish left a statement changed'; END IF;
  v_ok := v_ok + 1;

  INSERT INTO public.claim_citations (statement_id, source_id, stance, locator, retrieved_at) VALUES (v_t2, v_src, 'supports', 'p. 2', now());
  v_level := public.recipe_owner_publish(v_r, 'owner-publish-token');
  IF NOT EXISTS (SELECT 1 FROM public.recipe_published WHERE id = v_r) THEN RAISE EXCEPTION 'published, but not visible'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.recipe_publish_log WHERE recipe_id = v_r AND publish_mode = 'manual' AND actor = 'owner-publish-test') THEN RAISE EXCEPTION 'the log does not name the person'; END IF;
  IF (SELECT level FROM public.recipe_confidence WHERE recipe_id = v_r) IS DISTINCT FROM v_level THEN RAISE EXCEPTION 'the stored level differs'; END IF;
  v_ok := v_ok + 1;

  IF (SELECT auto_publish_mode FROM public.recipe_settings) IS DISTINCT FROM v_mode THEN RAISE EXCEPTION 'the auto-publish switch was changed'; END IF;
  v_ok := v_ok + 1;
  RAISE NOTICE 'RECIPE_OWNER_PUBLISH_TESTS: % passed, 0 failed', v_ok;
END $$;
ROLLBACK;
