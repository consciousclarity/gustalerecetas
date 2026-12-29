-- Rollback of gus-271: takes the draft of paella out again, the ingredients of
-- paella-valenciana, and the catalogue rows the migration made, where
-- nothing else uses them. It refuses once paella is published: then a page is
-- live, and taking it down is a decision, not a rollback.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_child CONSTANT uuid := '8c143316-666b-4c9a-99ee-3cc9864a80d3';
  c_dish  CONSTANT uuid := '3d42d0a4-292d-5dc1-b185-3d438601d581';
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_dish AND slug = 'paella') THEN
    RAISE NOTICE 'gus-271 down: the dish is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF (SELECT status FROM public.dishes WHERE id = c_dish) = 'published' THEN
    RAISE EXCEPTION 'gus-271 down: the page is published; not a rollback';
  END IF;
  DELETE FROM public.citations WHERE id IN ('021985dc-f79f-5d47-b3cf-184b83779bd0', '028bef89-509a-53f2-8e51-edc75858d991', '88a980ed-e6dc-5078-9728-30f2a990708b', '425d1a6c-8623-51e1-976e-1a7fbcf41a96', '775e9d05-4587-5b40-bd6b-b1bc04d81fde');
  DELETE FROM public.dish_ingredients WHERE dish_id = c_child;
  DELETE FROM public.dishes WHERE id = c_dish;
  UPDATE public.description_sentences SET text = $gus271$A Valencian rice dish with saffron, olive oil, vegetables, and a choice of seafood, meat, or beans. $gus271$ WHERE id = 'e7f3e10a-b353-4be3-aeaa-fb9d301affa2' AND text = $gus271$The paella of Valencia: round rice cooked dry in a wide, shallow pan with chicken, rabbit, flat green beans and garrofó, a large white bean. $gus271$;
  UPDATE public.description_sentences SET text = $gus271$Cooked in a wide, shallow pan over an open fire. $gus271$ WHERE id = '8846a6de-512b-40be-b376-14972bee3ce5' AND text = $gus271$Saffron and sweet paprika go in, and a sprig of rosemary near the end. $gus271$;
  UPDATE public.description_sentences SET text = $gus271$A Spanish rice dish from the Valencian Community, an identifying symbol of the region. $gus271$ WHERE id = 'a691f4d8-ab34-4696-b4cd-974fed51fc28' AND text = $gus271$Snails, artichokes or duck may be added. $gus271$;
  UPDATE public.description_sentences SET text = $gus271$Versions include rabbit, chicken, duck and snails; livestock; or seafood.$gus271$ WHERE id = 'e300f502-e9c2-475c-b6f5-a83ae3674941' AND text = $gus271$About garlic in the pan and lemon beside it, cooks do not agree.$gus271$;
  UPDATE public.dishes SET short_description = $gus271$A Valencian rice dish with saffron, olive oil, vegetables, and a choice of seafood, meat, or beans. Cooked in a wide, shallow pan over an open fire. A Spanish rice dish from the Valencian Community, an identifying symbol of the region. Versions include rabbit, chicken, duck and snails; livestock; or seafood.$gus271$, updated_at = now() WHERE id = c_child AND short_description = $gus271$The paella of Valencia: round rice cooked dry in a wide, shallow pan with chicken, rabbit, flat green beans and garrofó, a large white bean. Saffron and sweet paprika go in, and a sprig of rosemary near the end. Snails, artichokes or duck may be added. About garlic in the pan and lemon beside it, cooks do not agree.$gus271$;
  UPDATE public.dishes SET canonical_name = 'Paella', long_description = 'Paella is regarded as one of the community''s identifying symbols. It is one of the best-known dishes in Spanish cuisine.' WHERE id = c_child AND canonical_name = 'Paella valenciana';
  UPDATE public.dish_names SET name = CASE language WHEN 'ca' THEN 'paella' ELSE 'Paella' END
   WHERE dish_id = c_child AND is_primary AND (language, name) IN (('en', 'Paella valenciana'), ('es', 'Paella valenciana'), ('ca', 'paella valenciana'));
  UPDATE public.dish_names SET is_primary = true WHERE dish_id = c_child AND language = 'en' AND name = 'paella';
  UPDATE public.dish_accompaniments SET source_id = '2eba0486-65e8-5425-8535-8e80abc21940', locator = NULL, explanation = NULL,
         scope_note = 'Corroborated by verified depth bundle (boe-decreto-176-2021).' WHERE id = 'cb94d4e1-ab2c-41cc-8600-782d189de72e' AND dish_id = c_child;
  UPDATE public.dishes SET slug = 'paella', updated_at = now() WHERE id = '4a67abaf-4cea-4fd1-9c0c-e06a05a9b7a0' AND slug = 'paella-wikidata-archived';
  DELETE FROM public.ingredients i
   WHERE i.created_by = 'gus-271' AND i.status = 'draft'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients x WHERE x.ingredient_id = i.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'gus-271 down: the draft is gone, with % ingredient(s). The source rows stay: they are true and harmless', v_n;
END $$;

COMMIT;
