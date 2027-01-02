-- Rollback of gus-295: takes the four recipes and the two new dishes out again,
-- gives the two old drafts their former texts and ingredient lists, and removes the
-- catalogue rows and sources nothing else uses. It refuses once one of the dishes is
-- published: then a page is live, and taking it down is a decision, not a rollback.

BEGIN;
SET LOCAL standard_conforming_strings = on;
SET CONSTRAINTS ALL IMMEDIATE;

DO $$
DECLARE
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE id IN ('8d6beaf3-166c-587b-8ffd-85b7f8dc749c', '0db642e7-5b52-5d0e-bd87-e47bdc5f4957', '4fe68080-d487-54cd-8a5d-bd3fc4953123', '82176291-b5b1-5dbb-bd2e-6167d2147993')) THEN
    RAISE NOTICE 'gus-295 down: the recipes are not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.dishes WHERE id IN ('4fb44eaf-ebe0-4706-bfe2-923c79eb2203', 'eb66ef81-b4d6-4f23-94e7-f8e497013bd1', '013ca3bf-7c1a-5cd5-ab19-7036512268a0', '0254b4ba-f7cd-5b2d-bdb5-0f09f522e8f0') AND status = 'published') THEN
    RAISE EXCEPTION 'gus-295 down: a page is published; not a rollback';
  END IF;
  DELETE FROM public.statements WHERE subject_type = 'recipe' AND subject_id IN ('8d6beaf3-166c-587b-8ffd-85b7f8dc749c', '0db642e7-5b52-5d0e-bd87-e47bdc5f4957', '4fe68080-d487-54cd-8a5d-bd3fc4953123', '82176291-b5b1-5dbb-bd2e-6167d2147993');
  DELETE FROM public.recipe_sentences WHERE recipe_id IN ('8d6beaf3-166c-587b-8ffd-85b7f8dc749c', '0db642e7-5b52-5d0e-bd87-e47bdc5f4957', '4fe68080-d487-54cd-8a5d-bd3fc4953123', '82176291-b5b1-5dbb-bd2e-6167d2147993') AND NOT is_original;
  DELETE FROM public.recipes WHERE id IN ('8d6beaf3-166c-587b-8ffd-85b7f8dc749c', '0db642e7-5b52-5d0e-bd87-e47bdc5f4957', '4fe68080-d487-54cd-8a5d-bd3fc4953123', '82176291-b5b1-5dbb-bd2e-6167d2147993');
  DELETE FROM public.citations WHERE id IN ('aea62f75-fa12-5f39-b429-edf4f443fc2e', '26adc0c7-a72c-50be-a436-06381263b49a', '6c720eeb-e1a6-51e8-b4fe-416728024b38', '060f0e08-f27e-5a9f-8845-833ff2038d9d', '0e40cbc3-6489-5bce-ae2d-d09bf810fd97', '27592ef4-ecbd-51c5-b3d7-f3447962e394', '91c91e65-82d2-5b78-ad1e-aa3b6c84d120', '9f99127b-0fdc-5f24-bbff-40c70c746ce4', '0b6ddc7f-aa3e-5aab-96e9-27d62b2455a6', '344cc1fe-8976-5591-9d57-8b527e2da2a0', '9259029a-f6c8-5e21-81cb-9b28ffb50c8a', '8cc7ae25-fcee-5604-a7f4-1ad41b80fb4e', 'e51cdaee-cb4a-5dad-b4d9-8916032346b4', 'fdb5cedb-2246-5b9f-ad88-ef41ce773944', '48d17e99-8a14-5e51-b30f-64be69b144aa', '2161b703-69fa-508f-948a-d5df8aae7b19', '7aad1b72-bf4a-576b-addb-90aa57fd09c2', '61743457-57ad-5cc5-81f7-197c77de8964', '5bccdc43-253a-5c59-af1e-8729cf866434', 'a8307f5c-16ab-51d8-b4a2-ae338e62c66d', 'deb4aa23-4674-5307-9b80-e91eb0a7eaea', '826183dd-e203-50f9-909d-08b502ecf5fb', '4ca12e0b-a7f1-5f60-bebf-aab68b7f6b7b', '5686c8f5-6e01-5aa0-9380-eff2122c434c', '051a7053-8ce4-51d7-bc58-e43ff2d1195a', 'edcf91af-0c4e-59c0-b2f7-ef9fb53539fb', '2c556f94-b6cb-53c9-82b1-fe229ee5dde7', '92934209-6e13-5b48-bed3-516722f26484', '105b9733-6a11-5e61-800e-27405d5a1ae5', 'f8a33baa-5b80-58ad-9035-ecd5432d7828');
  DELETE FROM public.dish_place_associations WHERE id IN ('36af69fe-3846-5aeb-8192-796e6eb0bbdd', '1f98f326-bda6-5cb9-b1aa-fbbb6f89514f', '2b49ad4c-7c0e-5f28-a122-17c9ddd16307', '338a9393-b0de-5b58-a78e-b9e7b3a665a7');
  DELETE FROM public.dish_ingredients WHERE dish_id IN ('4fb44eaf-ebe0-4706-bfe2-923c79eb2203', 'eb66ef81-b4d6-4f23-94e7-f8e497013bd1', '013ca3bf-7c1a-5cd5-ab19-7036512268a0', '0254b4ba-f7cd-5b2d-bdb5-0f09f522e8f0');
  DELETE FROM public.dishes WHERE id IN ('013ca3bf-7c1a-5cd5-ab19-7036512268a0', '0254b4ba-f7cd-5b2d-bdb5-0f09f522e8f0');
  DELETE FROM public.dish_dish_courses WHERE dish_id = 'eb66ef81-b4d6-4f23-94e7-f8e497013bd1' AND value_id = (SELECT id FROM public.dish_courses WHERE slug = 'main-course');
  DELETE FROM public.dish_dish_techniques WHERE dish_id = 'eb66ef81-b4d6-4f23-94e7-f8e497013bd1' AND value_id = (SELECT id FROM public.dish_techniques WHERE slug = 'simmering');
  DELETE FROM public.dish_names WHERE dish_id = 'eb66ef81-b4d6-4f23-94e7-f8e497013bd1' AND language = 'es' AND name = $g295$Fabada asturiana$g295$;
  DELETE FROM public.dish_names WHERE dish_id = 'eb66ef81-b4d6-4f23-94e7-f8e497013bd1' AND language = 'es' AND name = $g295$fabada$g295$;
  -- The two old drafts get back what they held, word for word.
  IF (SELECT count(*) FROM public.edit_history WHERE id IN ('d9f126c7-b97e-50cd-9c97-db4a500d53b9', 'e8170e14-ab13-5b14-acf8-7af5255d8616')) <> 2 THEN
    RAISE EXCEPTION 'gus-295 down: the saved state of an old draft is missing';
  END IF;
  DELETE FROM public.description_sentences WHERE dish_id IN ('4fb44eaf-ebe0-4706-bfe2-923c79eb2203', 'eb66ef81-b4d6-4f23-94e7-f8e497013bd1') AND field::text IN ('short', 'long') AND locale = 'en';
  INSERT INTO public.description_sentences
  SELECT s.* FROM public.edit_history h, jsonb_populate_recordset(NULL::public.description_sentences, h.diff -> 'sentences') s
   WHERE h.id IN ('d9f126c7-b97e-50cd-9c97-db4a500d53b9', 'e8170e14-ab13-5b14-acf8-7af5255d8616');
  INSERT INTO public.description_sentence_translations
  SELECT t.* FROM public.edit_history h, jsonb_populate_recordset(NULL::public.description_sentence_translations, h.diff -> 'translations') t
   WHERE h.id IN ('d9f126c7-b97e-50cd-9c97-db4a500d53b9', 'e8170e14-ab13-5b14-acf8-7af5255d8616');
  INSERT INTO public.dish_ingredients
  SELECT i.* FROM public.edit_history h, jsonb_populate_recordset(NULL::public.dish_ingredients, h.diff -> 'ingredients') i
   WHERE h.id IN ('d9f126c7-b97e-50cd-9c97-db4a500d53b9', 'e8170e14-ab13-5b14-acf8-7af5255d8616');
  INSERT INTO public.citations
  SELECT c.* FROM public.edit_history h, jsonb_populate_recordset(NULL::public.citations, h.diff -> 'citations') c
   WHERE h.id IN ('d9f126c7-b97e-50cd-9c97-db4a500d53b9', 'e8170e14-ab13-5b14-acf8-7af5255d8616');
  UPDATE public.dishes d SET short_description = h.diff -> 'dish' ->> 'short', long_description = h.diff -> 'dish' ->> 'long',
         last_edited_by = h.diff -> 'dish' ->> 'last_edited_by', updated_at = (h.diff -> 'dish' ->> 'updated_at')::timestamptz
    FROM public.edit_history h WHERE h.target_id = d.id AND h.id IN ('d9f126c7-b97e-50cd-9c97-db4a500d53b9', 'e8170e14-ab13-5b14-acf8-7af5255d8616');
  DELETE FROM public.edit_history WHERE id IN ('d9f126c7-b97e-50cd-9c97-db4a500d53b9', 'e8170e14-ab13-5b14-acf8-7af5255d8616');
  DELETE FROM public.ingredients i
   WHERE i.created_by = 'gus-295' AND i.status = 'draft'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients x WHERE x.ingredient_id = i.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  DELETE FROM public.sources s WHERE s.created_by = 'gus-295'
     AND NOT EXISTS (SELECT 1 FROM public.claim_citations c WHERE c.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.association_sources c WHERE c.source_id = s.id);
  RAISE NOTICE 'gus-295 down: the drafts are gone, with % ingredient(s)', v_n;
END $$;

COMMIT;
