-- gus-260: falafel and shakshuka stop standing on an unsourced Israel.
--
-- THE DEFECT
-- ----------
-- Two published dishes name Israel as their place, and no source supports
-- it. Both values came from the seed's Wikidata "country of origin":
--
--   * falafel    its ONLY place is "Associated with Israel, Unverified".
--   * shakshuka  is filed under "Israeli cuisine", while its own text calls
--                it a Maghrebi dish. packages/db/src/seed-data/dishes.ts was
--                already corrected to Tunisia. Live never was.
--
-- The owner's rule (2026-11-28): dish origins must be real, and dishes
-- taken from others are not normalized.
--
-- WHAT CHANGES
-- ------------
--   1. The four legacy Israel rows are WITHDRAWN, not deleted. They keep
--      their provenance, qualifiers, legacy_value and explanation.
--   2. Six sourced associations are added:
--        falafel    Egypt, Lebanon, Palestine   (Lee, History Today 2019)
--        shakshuka  Tunisia                     (Sienna 2021, UT Press)
--                   Algeria                     (Cuenca-Ortola et al. 2026)
--                   Maghrebi tradition          (Le Robert)
--   3. The origin pin moves to Egypt (Alexandria) and Tunisia (Tunis), the
--      cuisine follows, and the old "Israeli cuisine" category goes.
--   4. Shakshuka's second sentence loses the unsourced dispute claim. Its
--      translations are marked stale by the existing trigger.
--   5. The source "The Field Guide reference pack" becomes S7. It is
--      gustale.com/dishes/shakshuka citing itself, filed as S2 scholarly.
--      The notes that rest on it stay, now honestly labelled, until the
--      shakshuka bundle is rewritten from real sources.
--
-- WHAT IT DOES NOT SAY
-- --------------------
-- None of the six rows is historical_emergence. Lee calls his evidence
-- fragmentary, and only the TITLE of Sienna's chapter was read, which the
-- locator states. Shakshuka's unreviewed Egypt rows are left as they are:
-- no source for or against them was read.
--
-- THE GUARD IS THE LIVE DISH ID. The CI fixtures carry a different falafel,
-- which the atlas tests use as their legacy example. On any database without
-- the two live ids the migration writes nothing and says so.
--
-- Rollback: db/migrations/rollback/gus-260-falafel-shakshuka-places.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_falafel   CONSTANT uuid := '1917ea50-e801-4003-8188-66c5448ce46e';
  c_shakshuka CONSTANT uuid := 'edfdcdc6-bc62-5fd2-89fd-21cff974d371';
  c_israel    CONSTANT uuid := (SELECT id FROM public.geo_entities WHERE iso_code = 'IL');
  v_passed    integer := 0;
  v_count     integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.dishes
   WHERE (id = c_falafel AND slug = 'falafel') OR (id = c_shakshuka AND slug = 'shakshuka');
  IF v_count = 0 THEN
    RAISE NOTICE 'gus-260: neither live dish is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_count <> 2 THEN
    RAISE EXCEPTION 'gus-260: found % of the 2 dishes', v_count;
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  IF (SELECT count(*) FROM public.geo_entities WHERE iso_code IN ('EG','LB','PS','TN','DZ')) <> 5
     OR (SELECT count(*) FROM public.dish_traditions WHERE slug = 'maghrebi') <> 1
     OR (SELECT count(*) FROM public.dish_cuisines WHERE slug IN ('egyptian','tunisian')) <> 2
     OR (SELECT count(*) FROM public.categories WHERE slug = 'maghrebi-cuisine') <> 1
     OR NOT EXISTS (SELECT 1 FROM public.sources WHERE id = '1f3d42b5-271b-58c2-8834-67d335d0b179') THEN
    RAISE EXCEPTION 'gus-260: a place, tradition, cuisine, category or source it needs is missing';
  END IF;

  -- 1. The new sources.
  INSERT INTO public.sources
    (id, source_type, title, authors, year, publisher, doi, url, citation_text, language, source_class)
  VALUES
    ('f408d189-bd69-516e-91be-2c1764804675', 'book', 'Shakshūka for All Seasons: Tunisian Jewish Foodways at the Turn of the Twentieth Century',
     ARRAY['Noam Sienna'], 2021, 'University of Texas Press', '10.7560/324578-012', 'https://doi.org/10.7560/324578-012',
     'Sienna, Noam. "Shakshūka for All Seasons: Tunisian Jewish Foodways at the Turn of the Twentieth Century." In Making Levantine Cuisine, edited by Anny Gaul, Graham Auman Pitts and Vicki Valosik, 170–183. University of Texas Press, 2021.',
     'en', 'S2'),
    ('9dfabedf-667f-546e-bf13-96129b948ada', 'web', 'chakchouka', NULL, NULL, 'Le Robert', NULL, 'https://dictionnaire.lerobert.com/definition/chakchouka',
     'Le Robert, Dico en ligne, « chakchouka », nom féminin. Consulted 24 December 2026.', 'fr', 'S5'),
    ('ef34f16f-ede6-5798-974a-63975541a192', 'article', 'Antioxidant Capacity and Polyphenolic Profile of Extractable and Non-Extractable Fractions of Traditional Mediterranean Diet Recipes from Different Regions',
     ARRAY['Cuenca-Ortola','Gandía','Chaji','El Mossaid','Ennahli','Ajal','Filice','Ammar'], 2026, 'MDPI', '10.3390/antiox15030377', 'https://doi.org/10.3390/antiox15030377',
     'Cuenca-Ortola et al. Antioxidant Capacity and Polyphenolic Profile of Extractable and Non-Extractable Fractions of Traditional Mediterranean Diet Recipes from Different Regions. Antioxidants 15(3), 377, 2026.',
     'en', 'S2')
  ON CONFLICT (id) DO NOTHING;

  -- 2. Withdraw the four Israel rows. Nothing about them is erased.
  UPDATE public.dish_place_associations a
     SET publication_state = 'withdrawn', updated_at = now()
   WHERE a.dish_id IN (c_falafel, c_shakshuka)
     AND a.relationship_type = 'legacy_unreviewed'
     AND a.publication_state = 'published'
     AND ((a.entity_kind = 'place' AND a.entity_id = c_israel)
       OR (a.entity_kind = 'community'
           AND a.entity_id IN (SELECT id FROM public.dish_traditions WHERE slug LIKE 'israeli%' OR name = 'Israeli cuisine')));

  -- 3. The six sourced associations, each with its citation.
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state)
  VALUES
    ('7c79ab70-813c-5aec-8434-1db5f262a98f', '1917ea50-e801-4003-8188-66c5448ce46e', 'established_tradition', 'place', (SELECT id FROM public.geo_entities WHERE iso_code = 'EG'),
     'Historian Alexander Lee argues it was developed here, probably in Alexandria and with fava beans. He calls the evidence fragmentary.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published'),
    ('11c3216b-b307-5be0-977e-31b5e219314c', '1917ea50-e801-4003-8188-66c5448ce46e', 'later_introduction', 'place', (SELECT id FROM public.geo_entities WHERE iso_code = 'LB'),
     'By Lee''s account it arrived shortly after the First World War. Mustafa Sahyoun opened a falafel shop in Beirut in 1933.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published'),
    ('9403c751-a8e0-5cd2-811a-592b752bd21f', '1917ea50-e801-4003-8188-66c5448ce46e', 'established_tradition', 'place', (SELECT id FROM public.geo_entities WHERE iso_code = 'PS'),
     'Lee records it in Palestine before 1948, taken up by the indigenous population and by early Jewish settlers.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published'),
    ('9250f5be-9f37-54b0-970f-8ac1a3bcaa05', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', 'established_tradition', 'place', (SELECT id FROM public.geo_entities WHERE iso_code = 'TN'),
     'Noam Sienna''s 2021 chapter studies shakshuka in Tunisian Jewish cooking at the turn of the twentieth century.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published'),
    ('1c4719d5-1dec-5f83-ad8e-a315d3a0d5dd', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', 'established_tradition', 'place', (SELECT id FROM public.geo_entities WHERE iso_code = 'DZ'),
     'A 2026 laboratory study of traditional Mediterranean recipes includes shakshuka among its eight Algerian dishes.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published'),
    ('3f4b7a45-1791-5be1-8f00-a99edee3f7e9', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', 'established_tradition', 'community', (SELECT id FROM public.dish_traditions WHERE slug = 'maghrebi'),
     'The French dictionary Le Robert defines chakchouka as a vegetable and egg dish originating in the Maghreb.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
  VALUES
    ('7c79ab70-813c-5aec-8434-1db5f262a98f', '1f3d42b5-271b-58c2-8834-67d335d0b179', 'If our fragmentary evidence is to be believed, falafel emerged in Alexandria', true),
    ('11c3216b-b307-5be0-977e-31b5e219314c', '1f3d42b5-271b-58c2-8834-67d335d0b179', 'in 1933, Mustafa Sahyoun opened his falafel shop in Beirut', true),
    ('9403c751-a8e0-5cd2-811a-592b752bd21f', '1f3d42b5-271b-58c2-8834-67d335d0b179', 'Together with the indigenous population, the earliest settlers ( halutzim ) adopted it readily.', true),
    ('9250f5be-9f37-54b0-970f-8ac1a3bcaa05', 'f408d189-bd69-516e-91be-2c1764804675', 'Chapter 9, title, pp. 170–183 (catalogue record read, not the chapter text)', true),
    ('1c4719d5-1dec-5f83-ad8e-a315d3a0d5dd', 'ef34f16f-ede6-5798-974a-63975541a192', 'Figure 4, dish A8', true),
    ('3f4b7a45-1791-5be1-8f00-a99edee3f7e9', '9dfabedf-667f-546e-bf13-96129b948ada', 'chakchouka, nom féminin, définition', true)
  ON CONFLICT DO NOTHING;

  -- 4. The origin pin and the cuisine.
  UPDATE public.dishes
     SET origin_geo_id = (SELECT id FROM public.geo_entities WHERE iso_code = 'EG'),
         origin_location = ST_SetSRID(ST_MakePoint(29.9187, 31.2001), 4326), updated_at = now()
   WHERE id = c_falafel AND origin_geo_id = c_israel;
  UPDATE public.dishes
     SET origin_geo_id = (SELECT id FROM public.geo_entities WHERE iso_code = 'TN'),
         origin_location = ST_SetSRID(ST_MakePoint(10.1815, 36.8065), 4326), updated_at = now()
   WHERE id = c_shakshuka AND origin_geo_id = c_israel;

  UPDATE public.dish_dish_cuisines j
     SET value_id = (SELECT id FROM public.dish_cuisines
                      WHERE slug = CASE j.dish_id WHEN c_falafel THEN 'egyptian' ELSE 'tunisian' END)
   WHERE j.dish_id IN (c_falafel, c_shakshuka)
     AND j.value_id = (SELECT id FROM public.dish_cuisines WHERE slug = 'israeli');

  -- The older category table. It has no Egyptian category, so falafel's
  -- link is removed; shakshuka's moves to the Maghrebi one.
  UPDATE public.dish_categories
     SET category_id = (SELECT id FROM public.categories WHERE slug = 'maghrebi-cuisine')
   WHERE dish_id = c_shakshuka
     AND category_id = (SELECT id FROM public.categories WHERE slug = 'israeli-cuisine');
  DELETE FROM public.dish_categories
   WHERE dish_id = c_falafel
     AND category_id = (SELECT id FROM public.categories WHERE slug = 'israeli-cuisine');

  -- 5. The sentence, only while it still says what was reviewed here.
  UPDATE public.description_sentences
     SET text = 'The French dictionary Le Robert places its origin in the Maghreb. '
   WHERE dish_id = c_shakshuka AND field = 'short' AND locale = 'en' AND position = 2
     AND text = 'Origin disputed between North African and Levantine kitchens; eaten across Israel, Tunisia, Libya, and the Maghreb. ';
  UPDATE public.dishes d
     SET short_description = (SELECT string_agg(s.text, '' ORDER BY s.position)
                                FROM public.description_sentences s
                               WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en')
   WHERE d.id = c_shakshuka
     AND d.short_description LIKE '%Origin disputed between North African and Levantine kitchens; eaten across Israel, Tunisia, Libya, and the Maghreb.%';

  -- 6. The page that cites itself is not evidence.
  UPDATE public.sources
     SET source_class = 'S7'
   WHERE id = 'f8897d29-55a3-581b-880d-5a193fb8a194' AND source_class = 'S2';

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF EXISTS (SELECT 1 FROM public.visible_associations_for_dish(c_falafel) v WHERE v.entity_id = c_israel)
     OR EXISTS (SELECT 1 FROM public.visible_associations_for_dish(c_shakshuka) v WHERE v.entity_id = c_israel)
     OR EXISTS (SELECT 1 FROM public.dish_place_associations a JOIN public.dish_traditions t ON t.id = a.entity_id
                 WHERE a.dish_id IN (c_falafel, c_shakshuka) AND a.entity_kind = 'community'
                   AND (t.slug LIKE 'israeli%' OR t.name = 'Israeli cuisine') AND a.publication_state = 'published') THEN
    RAISE EXCEPTION 'P1: an Israel association is still visible';
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_count
    FROM (SELECT * FROM public.visible_associations_for_dish(c_falafel)
          UNION ALL SELECT * FROM public.visible_associations_for_dish(c_shakshuka)) v
   WHERE v.evidence_status = 'evidenced'
     AND EXISTS (SELECT 1 FROM public.association_sources s JOIN public.sources src ON src.id = s.source_id
                  WHERE s.association_id = v.id AND src.source_class IN ('S1','S2','S3','S4','S5'));
  IF v_count <> 6 THEN RAISE EXCEPTION 'P2: % of 6 sourced associations are visible', v_count; END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations
              WHERE dish_id IN (c_falafel, c_shakshuka) AND publication_state = 'withdrawn'
                AND (legacy_value IS NULL OR explanation IS NULL)) THEN
    RAISE EXCEPTION 'P3: a withdrawn row lost its history';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes WHERE id IN (c_falafel, c_shakshuka)
              AND (origin_geo_id = c_israel OR short_description ILIKE '%israel%'))
     OR EXISTS (SELECT 1 FROM public.dish_dish_cuisines j JOIN public.dish_cuisines c ON c.id = j.value_id
                 WHERE j.dish_id IN (c_falafel, c_shakshuka) AND c.slug = 'israeli')
     OR EXISTS (SELECT 1 FROM public.dish_categories j JOIN public.categories c ON c.id = j.category_id
                 WHERE j.dish_id IN (c_falafel, c_shakshuka) AND c.slug = 'israeli-cuisine') THEN
    RAISE EXCEPTION 'P4: a pin, cuisine, category or sentence still says Israel';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS260_FALAFEL_SHAKSHUKA_PLACES_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
