-- gus-276: six dishes get places with a source, and two map pins move to where
-- the source says.
--
-- THE DEFECT
-- ----------
-- 92 of the 100 dishes name a country that nothing on the page supports
-- ("Unverified associations"), from the old Wikidata import. For these six a
-- source has been read and saved. Two pins are simply wrong: tarte Tatin
-- stands in Orléans, 35 km from the hotel it is named after, and poutine in
-- the city of Québec, although its own text says Centre-du-Québec.
--
-- WHAT CHANGES
-- ------------
--   tarte-tatin           FR     historical_emergence
--   poutine               CA-QC  established_tradition
--   jollof-rice           NG     established_tradition
--   empanada              ES     earliest_documentation
--   empanada              AR     established_tradition
--   empanada              CL     established_tradition
--   gado-gado             ID     earliest_documentation
--   chicken-tikka-masala  GB     established_tradition
--
--   * The unsourced country row of five of them is WITHDRAWN, not deleted.
--     Poutine keeps "Canada" beside the sourced Quebec, the way rendang keeps
--     Indonesia beside West Sumatra.
--   * Jollof rice has two sources: a Nigerian writer today, and a cookbook of
--     1910 as the older trace. It is NOT marked as the earliest record: the
--     book was printed in England.
--   * Pin of tarte-tatin: Lamotte-Beuvron.
--   * Pin of poutine: the middle of Centre-du-Québec, between Warwick and
--     Drummondville. Both towns claim the dish; the pin takes no side.
--   * Seven new sources. Two that the pages already cite are used again.
--     Their ids are derived from these keys, so that a later bundle can declare
--     the same rows: tt-01-leclercq-liege-2018, lr-10-leith-ross-ruxton-1910, sok-25-sokoh-chop-chop-2025, em-01-castro-la-region-2022, em-04-gorriti-1890, em-05-cocinero-chileno-1896, gg-01-bataviaasch-handelsblad-1873.
--
-- WHAT IT DOES NOT SAY
-- --------------------
-- Only tarte Tatin has a place called its origin (historical_emergence): the
-- historian writes that its birth is known quite precisely. "Earliest
-- documentation" is the oldest text READ HERE, which is not an invention.
-- Unchanged, for Alejandro: the pins of jollof rice (Lagos), empanada (Buenos
-- Aires) and chicken tikka masala (Glasgow, one of several stories), and the
-- cuisines.
--
-- Rollback: db/migrations/rollback/gus-276-places-with-a-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_tatin   CONSTANT uuid := 'c0b2ca48-fa49-454e-a52d-2fd60ff7a768';
  c_poutine CONSTANT uuid := '32fcfbcd-4292-42da-bb93-96197e733017';
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_irepi   uuid;
  v_cook    uuid;
  v_list    text;
BEGIN
  -- THE GUARD: the five unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('d6025ad5-5efc-4cbf-be98-401ef11c697c', '965f50c7-6e5e-4c06-a378-119d71053a0a', '47fae2c4-e50f-4d69-a214-a034aa4edc39', '7ae72ff3-d687-4c10-b294-c1e386f25e51', '9701797d-a6c1-486e-82ce-bc1e297aebc2')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-276: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 5 THEN
    RAISE EXCEPTION 'gus-276: found % of the five live rows', v_n;
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_irepi FROM public.sources WHERE url = 'https://www.irepi.ulaval.ca/fiches/la-poutine' ORDER BY created_at LIMIT 1;
  SELECT id INTO v_cook FROM public.sources WHERE url = 'https://www.theguardian.com/world/2001/apr/19/race.britishidentity' ORDER BY created_at LIMIT 1;
  IF v_irepi IS NULL OR v_cook IS NULL
     OR (SELECT count(*) FROM public.geo_entities WHERE iso_code IN ('FR','NG','ES','AR','CL','ID','GB') AND entity_type = 'country') <> 7
     OR (SELECT count(*) FROM public.geo_entities WHERE iso_code = 'CA-QC' AND entity_type = 'region') <> 1 THEN
    RAISE EXCEPTION 'gus-276: a source or a place it needs is missing';
  END IF;

  -- 1. The new sources.
  INSERT INTO public.sources
    (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class)
  VALUES
    ('4ce4a096-4c7a-5602-b5f3-33c418a09dd4', 'article', 'Les grands mythes de la gastronomie : La tarte des demoiselles Tatin', ARRAY['Pierre Leclercq'], 2018, 'Université de Liège', 'https://www.news.uliege.be/cms/c_9917930/fr/les-grands-mythes-de-la-gastronomie-la-tarte-des-demoiselles-tatin',
     'Leclercq, Pierre. "Les grands mythes de la gastronomie : La tarte des demoiselles Tatin." Université de Liège, 15 April 2018.', 'fr', 'S3'),
    ('b0f87ed1-b853-52a2-a0ce-290c46a0b9ba', 'book', 'Practical West African Cookery', ARRAY['S. Leith-Ross', 'G. Ruxton'], 1910, 'J. W. Moore (Chichester)', 'https://archive.org/details/b28132762',
     'Leith-Ross, S., and G. Ruxton. Practical West African Cookery. Chichester: J. W. Moore, 1910, pp. 80–81.', 'en', 'S1'),
    ('72b13b4a-8387-5e71-b0e8-78fcbfe9b2b1', 'web', 'Classic Nigerian Jollof Rice, from Chop Chop', ARRAY['Ozoz Sokoh'], 2025, 'The Splendid Table', 'https://www.splendidtable.org/story/2025/03/21/classic-nigerian-jollof-rice',
     'Sokoh, Ozoz. "Classic Nigerian Jollof Rice." From Chop Chop, 2025. The Splendid Table, 21 March 2025.', 'en', 'S4'),
    ('69d0fc4c-78e8-5b00-b503-5ab7c3425977', 'article', 'La empanada románica', ARRAY['Xavier Castro'], 2022, 'La Región (Ourense)', 'https://laregion.es/opinion/xavier-castro/empanada-romanica/202203052311151112740.html',
     'Castro, Xavier. "La empanada románica." La Región, 6 March 2022.', 'es', 'S3'),
    ('88588051-6d83-5ee0-a10c-58ee37d338d6', 'book', 'Cocina ecléctica', ARRAY['Juana Manuela Gorriti'], 1890, 'Buenos Aires', 'https://archive.org/details/cocina-eclectica-juana-manuela-gorriti',
     'Gorriti, Juana Manuela. Cocina ecléctica. Buenos Aires, 1890. Read in a later digital edition.', 'es', 'S1'),
    ('5a028119-6b84-51af-847d-bfeb33baa368', 'book', 'Novísimo manual del cocinero práctico chileno', NULL, 1896, 'Santiago de Chile', 'https://archive.org/details/novsimomanuald00sant',
     'Novísimo manual del cocinero práctico chileno. Santiago de Chile, 1896, pp. 95–96.', 'es', 'S1'),
    ('67343c5b-94c5-5120-807d-bc1c14ae8de5', 'article', 'Bataviaasch handelsblad, 31 October 1873', NULL, 1873, 'Bataviaasch handelsblad', 'https://resolver.kb.nl/resolve?urn=ddd:110534023:mpeg21:a0020',
     'Bataviaasch handelsblad, 31 October 1873, warning about cholera. Delpher, Koninklijke Bibliotheek.', 'nl', 'S1')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 2. Withdraw the unsourced rows. Nothing about them is erased.
  UPDATE public.dish_place_associations SET publication_state = 'withdrawn', updated_at = now()
   WHERE id IN ('d6025ad5-5efc-4cbf-be98-401ef11c697c', '965f50c7-6e5e-4c06-a378-119d71053a0a', '47fae2c4-e50f-4d69-a214-a034aa4edc39', '7ae72ff3-d687-4c10-b294-c1e386f25e51', '9701797d-a6c1-486e-82ce-bc1e297aebc2')
     AND publication_state = 'published';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. The places, each with its source.
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state)
  VALUES
    ('8968ee51-eb00-5a5a-a289-c37a7f30f05e', 'c0b2ca48-fa49-454e-a52d-2fd60ff7a768', 'historical_emergence', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'FR' AND entity_type = 'country'),
     'The tart is named after the Hôtel Tatin in Lamotte-Beuvron, in the Sologne, which the sisters Stéphanie and Caroline Tatin ran from 1894 to 1906. In 1899 a Paris newspaper already names it.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('f730c0cc-71b1-5a63-bf30-df5f843bec00', '32fcfbcd-4292-42da-bb93-96197e733017', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CA-QC' AND entity_type = 'region'),
     'An inventory of intangible heritage at Université Laval records it as a dish tied to Québécois identity. Drummondville holds a festival for it.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('dd60a05c-4b5f-587f-ace5-e2a147447749', '497ee0ef-465d-42c7-9bf8-3296ce0a380b', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'NG' AND entity_type = 'country'),
     'The food writer Ozoz Sokoh gives the Nigerian way of cooking it. A cookbook printed in England in 1910, with a preface signed in Zungeru, Northern Nigeria, already has a recipe called "Joloff Rice". The name comes from the Jolof state, in today''s Senegal and Gambia.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('35f33268-6c17-56f9-a68c-3fa23803b192', '3ff7bd06-8c52-5d00-82c9-ae416e111690', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ES' AND entity_type = 'country'),
     'In Galicia an empanada seals a private sale in a document of 1226, the food historian Xavier Castro reports.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('e4455fb2-6d9d-5efe-9be7-1bc33f9e27a5', '3ff7bd06-8c52-5d00-82c9-ae416e111690', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'AR' AND entity_type = 'country'),
     'A Buenos Aires cookbook of 1890 prints one for the traveller''s bag, because it stays fresh for many days.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('fe73e3d1-5131-538b-bb2c-66db550b6ace', '3ff7bd06-8c52-5d00-82c9-ae416e111690', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CL' AND entity_type = 'country'),
     'A cookbook printed in Santiago in 1896 fills them with minced meat and onion and bakes them in the oven.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('5af00553-f10f-53fc-b60b-eae89897fe0c', '6226947d-ae6a-56a8-89fc-5a8d20f9acea', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'The oldest text read for this page is a newspaper of 1873 from Batavia, today''s Jakarta. During a cholera scare it wants sellers of gado-gado kept away.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('277d8d9f-525c-5909-9301-9a19118c3f33', 'e6b44561-1a88-460f-98dc-020ad7613143', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'GB' AND entity_type = 'country'),
     'In 2001 the foreign secretary Robin Cook called it "a true British national dish", because it shows how Britain takes in what comes from outside.', 'editorial', 'evidenced', 'completed', 'accepted', 'published')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
  VALUES
    ('dd60a05c-4b5f-587f-ace5-e2a147447749', 'b0f87ed1-b853-52a2-a0ce-290c46a0b9ba', 'pp. 80–81: Joloff Rice. (I). 1 fowl. 10 small tomatoes or 6 large ones.', false),
    ('8968ee51-eb00-5a5a-a289-c37a7f30f05e', '4ce4a096-4c7a-5602-b5f3-33c418a09dd4', 'Son enquête minutieuse nous emmène à Lamotte-Beuvron, en pleine Sologne', true),
    ('f730c0cc-71b1-5a63-bf30-df5f843bec00', v_irepi, 'un met associé à l''identité québécoise', true),
    ('dd60a05c-4b5f-587f-ace5-e2a147447749', '72b13b4a-8387-5e71-b0e8-78fcbfe9b2b1', 'Classic Nigerian Jollof Rice', true),
    ('35f33268-6c17-56f9-a68c-3fa23803b192', '69d0fc4c-78e8-5b00-b503-5ab7c3425977', 'en un documento de Oseira, datado en 1226', true),
    ('e4455fb2-6d9d-5efe-9be7-1bc33f9e27a5', '88588051-6d83-5ee0-a10c-58ee37d338d6', 'se la puede conservar fresca y agradable durante muchos días', true),
    ('fe73e3d1-5131-538b-bb2c-66db550b6ace', '5a028119-6b84-51af-847d-bfeb33baa368', 'p. 95: Empanadas de hornos', true),
    ('5af00553-f10f-53fc-b60b-eae89897fe0c', '67343c5b-94c5-5120-807d-bc1c14ae8de5', 'Verkoopers van roetjak, gado-gado en dergelijken', true),
    ('277d8d9f-525c-5909-9301-9a19118c3f33', v_cook, 'Chicken Tikka Massala is now a true British national dish', true)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 4. The two pins, only from where they stand today.
  UPDATE public.dishes SET origin_location = ST_SetSRID(ST_MakePoint(2.0256, 47.6011), 4326)
   WHERE id = c_tatin AND abs(ST_X(origin_location::geometry) - 1.909) < 0.001 AND abs(ST_Y(origin_location::geometry) - 47.9025) < 0.001;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes SET origin_location = ST_SetSRID(ST_MakePoint(-72.23, 45.92), 4326)
   WHERE id = c_poutine AND abs(ST_X(origin_location::geometry) + 71.208) < 0.001 AND abs(ST_Y(origin_location::geometry) - 46.8139) < 0.001;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (SELECT dish_id FROM public.dish_place_associations WHERE id IN ('8968ee51-eb00-5a5a-a289-c37a7f30f05e', 'f730c0cc-71b1-5a63-bf30-df5f843bec00', 'dd60a05c-4b5f-587f-ace5-e2a147447749', '35f33268-6c17-56f9-a68c-3fa23803b192', 'e4455fb2-6d9d-5efe-9be7-1bc33f9e27a5', 'fe73e3d1-5131-538b-bb2c-66db550b6ace', '5af00553-f10f-53fc-b60b-eae89897fe0c', '277d8d9f-525c-5909-9301-9a19118c3f33'));
  END IF;
  RAISE NOTICE 'gus-276: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF EXISTS (SELECT 1 FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
              WHERE a.id IN ('d6025ad5-5efc-4cbf-be98-401ef11c697c', '965f50c7-6e5e-4c06-a378-119d71053a0a', '47fae2c4-e50f-4d69-a214-a034aa4edc39', '7ae72ff3-d687-4c10-b294-c1e386f25e51', '9701797d-a6c1-486e-82ce-bc1e297aebc2') AND v.id = a.id) THEN
    RAISE EXCEPTION 'P1: an unsourced row is still visible';
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_n FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
   WHERE a.id IN ('8968ee51-eb00-5a5a-a289-c37a7f30f05e', 'f730c0cc-71b1-5a63-bf30-df5f843bec00', 'dd60a05c-4b5f-587f-ace5-e2a147447749', '35f33268-6c17-56f9-a68c-3fa23803b192', 'e4455fb2-6d9d-5efe-9be7-1bc33f9e27a5', 'fe73e3d1-5131-538b-bb2c-66db550b6ace', '5af00553-f10f-53fc-b60b-eae89897fe0c', '277d8d9f-525c-5909-9301-9a19118c3f33') AND v.id = a.id
     AND EXISTS (SELECT 1 FROM public.association_sources s JOIN public.sources src ON src.id = s.source_id
                  WHERE s.association_id = a.id AND src.source_class IN ('S1','S2','S3','S4','S5'));
  IF v_n <> 8 THEN RAISE EXCEPTION 'P2: % of 8 sourced places are visible', v_n; END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations
              WHERE id IN ('8968ee51-eb00-5a5a-a289-c37a7f30f05e', 'f730c0cc-71b1-5a63-bf30-df5f843bec00', 'dd60a05c-4b5f-587f-ace5-e2a147447749', '35f33268-6c17-56f9-a68c-3fa23803b192', 'e4455fb2-6d9d-5efe-9be7-1bc33f9e27a5', 'fe73e3d1-5131-538b-bb2c-66db550b6ace', '5af00553-f10f-53fc-b60b-eae89897fe0c', '277d8d9f-525c-5909-9301-9a19118c3f33') AND relationship_type = 'historical_emergence' AND dish_id <> c_tatin) THEN
    RAISE EXCEPTION 'P3: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  SELECT string_agg(slug, ', ') INTO v_list FROM public.dishes
   WHERE (id = c_tatin AND abs(ST_Y(origin_location::geometry) - 47.6011) > 0.001)
      OR (id = c_poutine AND abs(ST_Y(origin_location::geometry) - 45.92) > 0.001);
  IF v_list IS NOT NULL THEN RAISE EXCEPTION 'P4: the pin was moved by someone else: %', v_list; END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS276_PLACES_WITH_A_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
