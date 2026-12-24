-- Rollback of gus-260. Puts back exactly the values it replaced.
-- It restores the unsourced Israel rows, so use it only to undo a faulty apply.

BEGIN;
DO $$
DECLARE
  c_falafel   CONSTANT uuid := '1917ea50-e801-4003-8188-66c5448ce46e';
  c_shakshuka CONSTANT uuid := 'edfdcdc6-bc62-5fd2-89fd-21cff974d371';
  c_israel    CONSTANT uuid := (SELECT id FROM public.geo_entities WHERE iso_code = 'IL');
BEGIN
  IF (SELECT count(*) FROM public.dishes WHERE id IN (c_falafel, c_shakshuka)) <> 2 THEN
    RAISE NOTICE 'gus-260 rollback: the live dishes are not here -- skipped cleanly';
    RETURN;
  END IF;

  DELETE FROM public.dish_place_associations WHERE id IN ('7c79ab70-813c-5aec-8434-1db5f262a98f', '11c3216b-b307-5be0-977e-31b5e219314c', '9403c751-a8e0-5cd2-811a-592b752bd21f', '9250f5be-9f37-54b0-970f-8ac1a3bcaa05', '1c4719d5-1dec-5f83-ad8e-a315d3a0d5dd', '3f4b7a45-1791-5be1-8f00-a99edee3f7e9');
  DELETE FROM public.sources s
   WHERE s.id IN ('f408d189-bd69-516e-91be-2c1764804675', '9dfabedf-667f-546e-bf13-96129b948ada', 'ef34f16f-ede6-5798-974a-63975541a192')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);

  UPDATE public.dish_place_associations a
     SET publication_state = 'published', updated_at = now()
   WHERE a.dish_id IN (c_falafel, c_shakshuka) AND a.relationship_type = 'legacy_unreviewed'
     AND a.publication_state = 'withdrawn'
     AND ((a.entity_kind = 'place' AND a.entity_id = c_israel)
       OR (a.entity_kind = 'community'
           AND a.entity_id IN (SELECT id FROM public.dish_traditions WHERE slug LIKE 'israeli%' OR name = 'Israeli cuisine')));

  UPDATE public.dishes SET origin_geo_id = c_israel, updated_at = now(),
         origin_location = '0101000020E6100000DE9387855A9B41404D840D4FAFC43F40'
   WHERE id = c_falafel;
  UPDATE public.dishes SET origin_geo_id = c_israel, updated_at = now(),
         origin_location = '0101000020E6100000A301BC0512644140A52C431CEB0A4040'
   WHERE id = c_shakshuka;
  UPDATE public.dish_dish_cuisines SET value_id = (SELECT id FROM public.dish_cuisines WHERE slug = 'israeli')
   WHERE dish_id IN (c_falafel, c_shakshuka);
  UPDATE public.dish_categories
     SET category_id = (SELECT id FROM public.categories WHERE slug = 'israeli-cuisine')
   WHERE dish_id = c_shakshuka AND category_id = (SELECT id FROM public.categories WHERE slug = 'maghrebi-cuisine');
  INSERT INTO public.dish_categories (dish_id, category_id, is_primary)
  SELECT c_falafel, id, true FROM public.categories WHERE slug = 'israeli-cuisine'
  ON CONFLICT DO NOTHING;

  UPDATE public.description_sentences SET text = 'Origin disputed between North African and Levantine kitchens; eaten across Israel, Tunisia, Libya, and the Maghreb. '
   WHERE dish_id = c_shakshuka AND field = 'short' AND locale = 'en' AND position = 2 AND text = 'The French dictionary Le Robert places its origin in the Maghreb. ';
  UPDATE public.dishes d
     SET short_description = (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                               WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en')
   WHERE d.id = c_shakshuka;
  UPDATE public.sources SET source_class = 'S2'
   WHERE id = 'f8897d29-55a3-581b-880d-5a193fb8a194' AND source_class = 'S7';
  RAISE NOTICE 'gus-260 rolled back';
END $$;
COMMIT;
