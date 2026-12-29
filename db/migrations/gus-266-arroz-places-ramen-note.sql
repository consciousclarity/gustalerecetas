-- gus-266: arroz con pollo gets places with a source, and the ramen page
-- says who names the "Three Great Ramen".
--
-- THE DEFECT
-- ----------
-- arroz-con-pollo  Its only place is "Peru, Unverified", from the old
--                  Wikidata import. The oldest text found is from Madrid,
--                  1853; the dish is just as well recorded in Cuba and
--                  Venezuela. Its technique says "Steaming"; the recipes we
--                  have cook the rice in broth or water in the pot.
-- ramen            One note states as a fact that Kitakata is one of the
--                  "Three Great Ramen". The cited magazine only says that it
--                  is considered so; its issue of February 2023 says that
--                  the media do it, and the ramen museum names Tokyo instead.
--
-- WHAT CHANGES
-- ------------
--   1. The unsourced Peru row is WITHDRAWN, not deleted. It keeps its
--      history.
--   2. Four sourced places: Spain (earliest record found), Cuba, Venezuela,
--      and Peru (its green form, from the tourism agency that the page
--      already cites). Three new sources.
--   3. Technique: steaming becomes simmering.
--   4. The ramen note says who names the three. Its citation stays.
--
-- WHAT IT DOES NOT SAY
-- --------------------
-- No place is called the origin (historical_emergence). Spain is the
-- earliest DOCUMENTATION found so far, which is not an invention.
-- The pin on the map and the cuisine stay on Peru: the text of the page is
-- about the Peruvian form today. They move when the page is rebuilt as a
-- main page with a page for each strong form.
--
-- THE GUARD is two live row ids. Anything edited since 2026-12-29 stops the
-- whole migration.
--
-- Rollback: db/migrations/rollback/gus-266-arroz-places-ramen-note.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_arroz   CONSTANT uuid := '38287f48-3619-4e1b-84ed-77ccdd2a64dd';
  c_ramen   CONSTANT uuid := '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44';
  c_legacy  CONSTANT uuid := '2ef481a0-5f30-44c7-8eb9-9c8817bbbe15'; -- "Associated with Peru", from the import
  c_note    CONSTANT uuid := '6bd70091-04c3-5b9d-80ea-60fc4c7529a2'; -- the ramen note on Kitakata
  c_steam   CONSTANT uuid := 'ffe54acc-931e-42ab-9969-9bd13959d965';
  c_simmer  CONSTANT uuid := 'ce930c4a-9cc7-4d89-8621-4d5e301ae464';
  v_n       integer;
  v_changed integer := 0;
  v_peru    uuid;
  v_passed  integer := 0;
BEGIN
  -- THE GUARD: both live rows by id, or nothing happens. The test databases
  -- have a ramen dish under the same id, but not these two rows.
  SELECT (SELECT count(*) FROM public.dish_place_associations WHERE id = c_legacy AND dish_id = c_arroz)
       + (SELECT count(*) FROM public.dish_practice_notes WHERE id = c_note AND dish_id = c_ramen) INTO v_n;
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-266: neither live row is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 2 THEN
    RAISE EXCEPTION 'gus-266: found only one of the two live rows';
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_peru FROM public.sources
   WHERE url = 'https://peru.info/es-pe/gastronomia/blogperu/2/12/simple-y-delicioso--conoce-mas-sobre-la-historia-del-arroz-con-pollo'
   ORDER BY created_at LIMIT 1;
  IF v_peru IS NULL
     OR (SELECT count(*) FROM public.geo_entities WHERE iso_code IN ('ES','CU','VE','PE') AND entity_type = 'country') <> 4
     OR (SELECT count(*) FROM public.dish_techniques WHERE (id = c_steam AND slug = 'steaming') OR (id = c_simmer AND slug = 'simmering')) <> 2 THEN
    RAISE EXCEPTION 'gus-266: a source, a country or a technique it needs is missing';
  END IF;

  -- 1. The new sources.
  INSERT INTO public.sources
    (id, source_type, title, authors, year, publisher, doi, url, citation_text, language, source_class)
  VALUES
    ('4c5d1680-30ee-5950-9850-f1594b621c0f', 'article', 'El viajante y el mesonero', ARRAY['Eugenio de Tapia'], 1853,
     'Semanario pintoresco español (Madrid)', NULL, 'https://archive.org/details/semanariopintore1853fern',
     'Tapia, Eugenio de. "El viajante y el mesonero." Semanario pintoresco español (Madrid), 1853, p. 200.', 'es', 'S1'),
    ('f19eea22-5a75-5fa3-b11c-7d10c532cd54', 'book', 'Finis: últimos días de España en Cuba', ARRAY['Waldo A. Insua'], 1901,
     NULL, NULL, 'https://archive.org/details/finisltimosdasd00insgoog',
     'Insua, Waldo A. Finis: últimos días de España en Cuba. 1901.', 'es', 'S1'),
    ('f500ef3c-f34b-5167-89af-92889bad3506', 'article', 'Presencia del arroz en los recetarios venezolanos: Comentarios y bibliografía',
     ARRAY['Marisela López et al.'], 2002, 'Anales Venezolanos de Nutrición', NULL,
     'http://ve.scielo.org/scielo.php?script=sci_arttext&pid=S0798-07522002000200007',
     'López, Marisela, et al. "Presencia del arroz en los recetarios venezolanos: Comentarios y bibliografía." Anales Venezolanos de Nutrición 15(2), 99–109, 2002.', 'es', 'S2')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 2. Withdraw the unsourced row. Nothing about it is erased.
  UPDATE public.dish_place_associations SET publication_state = 'withdrawn', updated_at = now()
   WHERE id = c_legacy AND relationship_type = 'legacy_unreviewed' AND publication_state = 'published';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. The four sourced places, each with its citation.
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state)
  VALUES
    ('e0bb953d-da77-57bb-9bef-ba05511c870c', c_arroz, 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ES' AND entity_type = 'country'),
     'The oldest text found so far is a poem printed in Madrid in 1853. A hungry traveller asks for the dish at an inn.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published'),
    ('7dc7b676-e5ec-5e38-9f12-549a95ec6271', c_arroz, 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CU' AND entity_type = 'country'),
     'In a book of 1901, two people about to leave Cuba drive out to La Chorrera, in Havana, to eat it once more.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published'),
    ('c14e0dae-27a4-5c5c-ae6f-7a36c20a921b', c_arroz, 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'VE' AND entity_type = 'country'),
     'A 2002 study of Venezuelan recipe collections found it more often than any other complete rice dish.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published'),
    ('d37165cb-41eb-5941-b360-7f736117bd28', c_arroz, 'regional_adaptation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PE' AND entity_type = 'country'),
     'Peru''s tourism agency describes a green form, coloured with fresh coriander, and a yellow one.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
  VALUES
    ('e0bb953d-da77-57bb-9bef-ba05511c870c', '4c5d1680-30ee-5950-9850-f1594b621c0f', 'p. 200: Arroz con pollo.— Ni una gallina con esa indina faccion quedó.', true),
    ('7dc7b676-e5ec-5e38-9f12-549a95ec6271', 'f19eea22-5a75-5fa3-b11c-7d10c532cd54', 'p. 276 and later: á comer un arroz con pollo en la Chorrera.', true),
    ('c14e0dae-27a4-5c5c-ae6f-7a36c20a921b', 'f500ef3c-f34b-5167-89af-92889bad3506', 'Entre los platos completos, el arroz con pollo fue la preparación que mostró mayor porcentaje', true),
    ('d37165cb-41eb-5941-b360-7f736117bd28', v_peru, 'su característico color verde gracias al atado de culantro fresco molido', true)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 4. The technique. Muro (Madrid 1894, p. 727) covers the rice with broth;
  --    a Panama cookbook of 1970 (p. 170) uses boiling water.
  IF (SELECT count(*) FROM public.dish_dish_techniques WHERE dish_id = c_arroz AND value_id IN (c_steam, c_simmer)) <> 1 THEN
    RAISE EXCEPTION 'gus-266: the technique of arroz-con-pollo is not the one I know';
  END IF;
  UPDATE public.dish_dish_techniques SET value_id = c_simmer WHERE dish_id = c_arroz AND value_id = c_steam;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 5. The ramen note, only while it still says what was reviewed here.
  IF (SELECT count(*) FROM public.dish_practice_notes WHERE id = c_note AND (label, difference) IN (
        ($gus266$Kitakata among Japan's Three Great Ramen$gus266$, $gus266$Kitakata City in Fukushima Prefecture has roughly a century of local ramen history and is recognized across Japan as one of the country's Three Great Ramen alongside Sapporo and Hakata.$gus266$),
        ($gus266$Often named with Sapporo and Hakata$gus266$, $gus266$Kitakata, Sapporo and Hakata are often called Japan’s “Three Great Ramen”, a government magazine reports. Ramen has been made in Kitakata for about a hundred years.$gus266$))) <> 1 THEN
    RAISE EXCEPTION 'gus-266: the ramen note holds a text I do not know';
  END IF;
  UPDATE public.dish_practice_notes
     SET label = $gus266$Often named with Sapporo and Hakata$gus266$,
         difference = $gus266$Kitakata, Sapporo and Hakata are often called Japan’s “Three Great Ramen”, a government magazine reports. Ramen has been made in Kitakata for about a hundred years.$gus266$,
         updated_at = now()
   WHERE id = c_note AND label = $gus266$Kitakata among Japan's Three Great Ramen$gus266$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now() WHERE id IN (c_arroz, c_ramen);
  END IF;
  RAISE NOTICE 'gus-266: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF EXISTS (SELECT 1 FROM public.visible_associations_for_dish(c_arroz) v WHERE v.id = c_legacy)
     OR (SELECT count(*) FROM public.dish_place_associations WHERE id = c_legacy AND publication_state = 'withdrawn') <> 1 THEN
    RAISE EXCEPTION 'P1: the unsourced Peru row is still visible';
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_n FROM public.visible_associations_for_dish(c_arroz) v
   WHERE v.evidence_status = 'evidenced' AND v.entity_kind = 'place'
     AND EXISTS (SELECT 1 FROM public.association_sources s JOIN public.sources src ON src.id = s.source_id
                  WHERE s.association_id = v.id AND src.source_class IN ('S1','S2','S3','S4','S5'));
  IF v_n <> 4 THEN RAISE EXCEPTION 'P2: % of 4 sourced places are visible', v_n; END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations
              WHERE dish_id = c_arroz AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P3: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_dish_techniques WHERE dish_id = c_arroz AND value_id = c_steam)
     OR NOT EXISTS (SELECT 1 FROM public.dish_dish_techniques WHERE dish_id = c_arroz AND value_id = c_simmer) THEN
    RAISE EXCEPTION 'P4: the technique is wrong';
  END IF;
  v_passed := v_passed + 1;

  IF (SELECT count(*) FROM public.dish_practice_notes WHERE id = c_note AND source_id IS NOT NULL
        AND difference LIKE '%a government magazine reports%') <> 1 THEN
    RAISE EXCEPTION 'P5: the ramen note does not say who names the three, or lost its source';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS266_ARROZ_PLACES_RAMEN_NOTE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
