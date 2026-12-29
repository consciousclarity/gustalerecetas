-- gus-279: eleven more dishes get a place with a source.
--
-- THE DEFECT
-- ----------
-- Most dishes name a country that nothing on the page supports ("Unverified
-- associations"), from the old Wikidata import. gus-276 repaired the first
-- six. For these eleven a source has been read and saved in gustale-state.
--
-- WHAT CHANGES
-- ------------
--   congee                CN     established_tradition
--   kung-pao-chicken      CN     established_tradition
--   lomo-saltado          PE     earliest_documentation
--   mole-poblano          MX     earliest_documentation
--   peking-duck           CN     established_tradition
--   pierogi               PL     established_tradition
--   rawon                 ID     earliest_documentation
--   satay                 ID     earliest_documentation
--   vindaloo              IN     earliest_documentation
--   vindaloo              IN-GA  established_tradition
--   wiener-schnitzel      AT     established_tradition
--   xiaolongbao           CN     established_tradition
--
--   * The unsourced country row of all eleven is WITHDRAWN, not deleted.
--   * Eleven new sources. National Geographic is on the page of Peking duck
--     already and is used again. The ids of the new ones are derived from these
--     keys, so that a later bundle can declare the same rows:
--       cg-01-yuan-mei-congee-1792
--       kc-01-chengdu-museum-2017
--       ls-02-larco-herrera-menu-1949
--       n31-novisimo-arte-de-cocina-1831
--       pi-04-golebiowski-domy-i-dwory-1830
--       rw-01-locomotief-1876
--       st-01-locomotief-1878
--       vd-01-indian-cookery-book-1869
--       vd-07-goya-goa-vindaloo-2023
--       ws-01-austria-register-169
--       xl-05-shenbao-1929
--
-- WHAT IT DOES NOT SAY
-- --------------------
-- No place is called the origin. "Earliest documentation" is the oldest text
-- READ HERE, which is not an invention. No pin and no cuisine changes.
-- Butter chicken is left out on purpose: two families are in court over it.
--
-- Rollback: db/migrations/rollback/gus-279-places-with-a-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_ng      uuid;
BEGIN
  -- THE GUARD: the eleven unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('5bd99fc2-3c70-47cd-bfbb-ca5567a8a7ed', '95359645-673f-4d92-81a2-e875074e691f', '4c50081a-7b20-42d5-8e12-f4af56edf923', '1c4d0f8e-fd5b-4895-a45a-e865dcbc1ea3', '14ff6053-1ebe-45f3-afef-5d5abcb85d8b', 'a2420fdd-c04f-44f1-92fd-766d74271e24', '02af70a4-4f11-491d-80f1-e677a23cb2de', '5695280a-448d-4ab9-aeb6-56fe873ca323', '98e36901-9b00-4914-8d30-0a98fa532f09', 'fe5571d5-d227-45cd-8d7e-aebe06d3e25e', '57cc11c6-9f60-4001-ac7d-0fcea2519fde')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-279: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 11 THEN
    RAISE EXCEPTION 'gus-279: found % of the eleven live rows', v_n;
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_ng FROM public.sources WHERE url = 'https://www.nationalgeographic.com/travel/article/peking-duck-complex-history-chinese-classic' ORDER BY created_at LIMIT 1;
  IF v_ng IS NULL
     OR (SELECT count(*) FROM public.geo_entities WHERE iso_code IN ('CN','PE','MX','PL','ID','IN','AT') AND entity_type = 'country') <> 7
     OR (SELECT count(*) FROM public.geo_entities WHERE iso_code = 'IN-GA' AND entity_type = 'region') <> 1 THEN
    RAISE EXCEPTION 'gus-279: a source or a place it needs is missing';
  END IF;

  -- 1. The new sources.
  INSERT INTO public.sources
    (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class)
  VALUES
    ('77ce069b-0d79-59c4-96c8-1d7cccf9a86f', 'book', '隨園食單 (Suiyuan shidan)', ARRAY['袁枚 (Yuan Mei)'], 1792, NULL, 'https://zh.wikisource.org/wiki/隨園食單/第五節',
     'Yuan Mei. Suiyuan shidan. 1792. Chapter on rice and congee, entry 粥. Read on Wikisource.', 'zh', 'S1'),
    ('ac3a8da9-9b0e-5364-bf12-7a4a2112e9e6', 'web', '宫保鸡丁的公案', NULL, 2017, '成都博物馆 (Chengdu Museum)', 'https://www.cdmuseum.com/wenhua/201903/196.html',
     'Chengdu Museum. "宫保鸡丁的公案" (The case of kung pao chicken). 9 August 2017.', 'zh', 'S3'),
    ('1a528dbb-b46d-53a8-90c9-52b092503dd9', 'book', 'Memoria del Hospital Víctor Larco Herrera, 1949', NULL, 1949, 'Lima', 'https://archive.org/details/memorias-institucionales-del-hospital-victor-larco-herrera',
     'Hospital Víctor Larco Herrera. Memoria 1949. Lima, p. 19, ten-day menu.', 'es', 'S1'),
    ('a8525229-5ad2-5a5b-b17f-56e155c3b744', 'book', 'Novísimo arte de cocina', NULL, 1831, 'Alejandro Valdés (México)', 'https://archive.org/details/14011110R.nlm.nih.gov',
     'Novísimo arte de cocina. México: Alejandro Valdés, 1831, no. 80, pp. 34–35.', 'es', 'S1'),
    ('cd7de765-fecc-5385-a584-e8e5b41cbad5', 'book', 'Domy i dwory', ARRAY['Łukasz Gołębiowski'], 1830, 'Warszawa', 'https://archive.org/details/domyidworyprzyt00gogoog',
     'Gołębiowski, Łukasz. Domy i dwory. Warsaw, 1830.', 'pl', 'S1'),
    ('85c752d5-6e34-5510-a1c0-454be2f0c25c', 'article', 'De Locomotief, 3 April 1876', NULL, 1876, 'De Locomotief (Semarang)', 'https://resolver.kb.nl/resolve?urn=ddd:010288590:mpeg21:a0004',
     'De Locomotief, Semarang, 3 April 1876. Delpher, Koninklijke Bibliotheek.', 'nl', 'S1'),
    ('be97d42b-6213-5e98-abc8-53c0ef9a21d6', 'article', 'De Locomotief, 4 January 1878', NULL, 1878, 'De Locomotief (Semarang)', 'https://resolver.kb.nl/resolve?urn=ddd:010289129:mpeg21:a0007',
     'De Locomotief, Semarang, 4 January 1878. Delpher, Koninklijke Bibliotheek.', 'nl', 'S1'),
    ('1447f8ec-5738-56b8-9050-1bdb528717f4', 'book', 'The Indian Cookery Book', NULL, 1869, 'Wyman (Calcutta)', 'https://archive.org/details/b2152824x',
     'The Indian Cookery Book. Calcutta: Wyman, 1869, nos. 60 to 64.', 'en', 'S1'),
    ('97fea10b-cd89-5bd3-be7a-86e10c290162', 'web', 'Vindaloo: One Curry’s 500-Year Resistance', NULL, 2023, 'Goya', 'https://www.goya.in/blog/vindaloo-one-currys-500-year-resistance',
     '"Vindaloo: One Curry’s 500-Year Resistance." Goya, 4 April 2023.', 'en', 'S4'),
    ('65d1741b-ab1c-5e09-8544-e5b74511f9a8', 'web', 'Wiener Schnitzel', NULL, NULL, 'Bundesministerium für Land- und Forstwirtschaft (Austria)', 'https://www.bmluk.gv.at/themen/lebensmittel/trad-lebensmittel/speisen/wiener_schnitzel.html',
     'Austrian agriculture ministry, register of traditional foods, no. 169, Wiener Schnitzel.', 'de', 'S3'),
    ('4a48f973-844f-523f-905e-27b1d81b81a5', 'article', '三陽樓新增美味點心', NULL, 1929, '申報 (Shenbao, Shanghai)', 'https://zh.wikisource.org/wiki/申報/1929/11/25',
     'Shenbao, Shanghai, 25 November 1929. Read on Wikisource.', 'zh', 'S1')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 2. Withdraw the unsourced rows. Nothing about them is erased.
  UPDATE public.dish_place_associations SET publication_state = 'withdrawn', updated_at = now()
   WHERE id IN ('5bd99fc2-3c70-47cd-bfbb-ca5567a8a7ed', '95359645-673f-4d92-81a2-e875074e691f', '4c50081a-7b20-42d5-8e12-f4af56edf923', '1c4d0f8e-fd5b-4895-a45a-e865dcbc1ea3', '14ff6053-1ebe-45f3-afef-5d5abcb85d8b', 'a2420fdd-c04f-44f1-92fd-766d74271e24', '02af70a4-4f11-491d-80f1-e677a23cb2de', '5695280a-448d-4ab9-aeb6-56fe873ca323', '98e36901-9b00-4914-8d30-0a98fa532f09', 'fe5571d5-d227-45cd-8d7e-aebe06d3e25e', '57cc11c6-9f60-4001-ac7d-0fcea2519fde')
     AND publication_state = 'published';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. The places, each with its source.
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state)
  VALUES
    ('340cfd68-a59d-514d-bc01-3644f3d9a5e0', '0da98acd-e3c8-55ed-a4a6-022165942de1', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CN' AND entity_type = 'country'),
     'The writer Yuan Mei says in 1792 what congee is: water and rice that have become one, soft and smooth.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('70efb2c9-5cca-5d66-9d4f-4946baf808af', '6486bb58-c9e8-4e8d-9c02-ffa0b4a3d0ff', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CN' AND entity_type = 'country'),
     'The Chengdu Museum writes that Sichuan and Shandong cooking each have a dish of this name, and that Guizhou counts it among its own.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('c00cb2ee-0b71-5972-8062-df6e78ca4507', '383b883c-a9c0-4e5f-9863-7afdf65b2f51', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PE' AND entity_type = 'country'),
     'The oldest text read for this page is a hospital menu from Lima, 1949: lomo saltado with rice on the ninth day.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('9d2bca78-38d4-58e0-b1b1-03174e23a4d9', 'b01b8b4d-35ab-45b7-991b-cf0549226d7b', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'MX' AND entity_type = 'country'),
     'The oldest recipe read for this page is in a cookbook printed in Mexico City in 1831. It has turkey, two kinds of chile and sesame, and no chocolate.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('d5ed3610-563c-51e4-a57c-0ac68fae1bf2', '1d2b36f4-0e39-4e93-920e-c0a5da7002f2', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CN' AND entity_type = 'country'),
     'National Geographic calls it as much an emblem of Beijing as the Forbidden City.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('26c5d009-c35e-588f-aa0d-0c4acbe85749', 'b2ada13a-ad8c-42b6-8a31-876078a106f5', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PL' AND entity_type = 'country'),
     'A book on Polish houses of 1830 lists them among the food of the peasants, boiled or baked, with cheese, cabbage, onion, berries or poppy seed.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('09f9012f-56a8-542c-b064-60b8ad1afecc', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'The oldest text read for this page is a newspaper from Semarang, 1876, which mentions nasi rawon in passing.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('83bef4f0-0bbc-5f8e-a61c-a7a2ae6bd22d', 'b8a5d063-187d-4e64-9f18-204cff40498d', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'The oldest text read for this page is a newspaper from Semarang, 1878: a Javanese satay seller is robbed.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('202159a5-a18c-5266-88e1-0eee2253e99e', '485cd99a-9019-5a63-8e33-73f0b68cbec6', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IN' AND entity_type = 'country'),
     'The oldest recipe read for this page is in a cookbook printed in Calcutta in 1869.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('c824d221-dbcb-5909-80a2-a83af9deb322', '485cd99a-9019-5a63-8e33-73f0b68cbec6', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IN-GA' AND entity_type = 'region'),
     'A report of 2023 follows the dish from the Portuguese meat in wine and garlic to the kitchens of Goa.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('2040b04f-380b-5837-8929-c3a456d21260', 'b294e715-2d99-413e-8b70-01c6f44530c2', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'AT' AND entity_type = 'country'),
     'Austria''s register of traditional foods has it as no. 169.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('59c46237-3c25-5e54-a7d7-182d6ee6a841', 'eb67fe51-95c3-48c1-86d1-84754d5adddf', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CN' AND entity_type = 'country'),
     'A Shanghai newspaper of 1929 reports a restaurant with small steamer buns.', 'editorial', 'evidenced', 'completed', 'accepted', 'published')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
  VALUES
    ('340cfd68-a59d-514d-bc01-3644f3d9a5e0', '77ce069b-0d79-59c4-96c8-1d7cccf9a86f', '見水不見米，非粥也；見米不見水，非粥也。', true),
    ('70efb2c9-5cca-5d66-9d4f-4946baf808af', 'ac3a8da9-9b0e-5364-bf12-7a4a2112e9e6', '川菜和鲁菜中，都有一道“宫保鸡丁”，贵州人也把这道菜列入贵州名菜', true),
    ('c00cb2ee-0b71-5972-8062-df6e78ca4507', '1a528dbb-b46d-53a8-90c9-52b092503dd9', 'p. 19: papa a la huancaína, arroz, lomo saltado', true),
    ('9d2bca78-38d4-58e0-b1b1-03174e23a4d9', 'a8525229-5ad2-5a5b-b17f-56e155c3b744', 'no. 80: Mole poblano. A un guajolote grande se le ponen dos codillos', true),
    ('d5ed3610-563c-51e4-a57c-0ac68fae1bf2', v_ng, 'as much an emblem of Beijing as the Forbidden City', true),
    ('26c5d009-c35e-588f-aa0d-0c4acbe85749', 'cd7de765-fecc-5385-a584-e8e5b41cbad5', 'to gotowane, to w piecu pieczone', true),
    ('09f9012f-56a8-542c-b064-60b8ad1afecc', '85c752d5-6e34-5510-a1c0-454be2f0c25c', 'roedjak en nassi rawon', true),
    ('83bef4f0-0bbc-5f8e-a61c-a7a2ae6bd22d', 'be97d42b-6213-5e98-abc8-53c0ef9a21d6', 'Een Javaansch saté-verkooper', true),
    ('202159a5-a18c-5266-88e1-0eee2253e99e', '1447f8ec-5738-56b8-9050-1bdb528717f4', 'no. 60: This well-known Portuguese curry can only be made properly of beef', true),
    ('c824d221-dbcb-5909-80a2-a83af9deb322', '97fea10b-cd89-5bd3-be7a-86e10c290162', 'it is also one that Goa has made its own', true),
    ('2040b04f-380b-5837-8929-c3a456d21260', '65d1741b-ab1c-5e09-8544-e5b74511f9a8', 'Das Wiener Schnitzel gehört zu den bekanntesten Spezialitäten der Wiener Küche', true),
    ('59c46237-3c25-5e54-a7d7-182d6ee6a841', '4a48f973-844f-523f-905e-27b1d81b81a5', '精製眞正灌湯餃子及小籠饅頭', true)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (SELECT dish_id FROM public.dish_place_associations WHERE id IN ('340cfd68-a59d-514d-bc01-3644f3d9a5e0', '70efb2c9-5cca-5d66-9d4f-4946baf808af', 'c00cb2ee-0b71-5972-8062-df6e78ca4507', '9d2bca78-38d4-58e0-b1b1-03174e23a4d9', 'd5ed3610-563c-51e4-a57c-0ac68fae1bf2', '26c5d009-c35e-588f-aa0d-0c4acbe85749', '09f9012f-56a8-542c-b064-60b8ad1afecc', '83bef4f0-0bbc-5f8e-a61c-a7a2ae6bd22d', '202159a5-a18c-5266-88e1-0eee2253e99e', 'c824d221-dbcb-5909-80a2-a83af9deb322', '2040b04f-380b-5837-8929-c3a456d21260', '59c46237-3c25-5e54-a7d7-182d6ee6a841'));
  END IF;
  RAISE NOTICE 'gus-279: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF EXISTS (SELECT 1 FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
              WHERE a.id IN ('5bd99fc2-3c70-47cd-bfbb-ca5567a8a7ed', '95359645-673f-4d92-81a2-e875074e691f', '4c50081a-7b20-42d5-8e12-f4af56edf923', '1c4d0f8e-fd5b-4895-a45a-e865dcbc1ea3', '14ff6053-1ebe-45f3-afef-5d5abcb85d8b', 'a2420fdd-c04f-44f1-92fd-766d74271e24', '02af70a4-4f11-491d-80f1-e677a23cb2de', '5695280a-448d-4ab9-aeb6-56fe873ca323', '98e36901-9b00-4914-8d30-0a98fa532f09', 'fe5571d5-d227-45cd-8d7e-aebe06d3e25e', '57cc11c6-9f60-4001-ac7d-0fcea2519fde') AND v.id = a.id) THEN
    RAISE EXCEPTION 'P1: an unsourced row is still visible';
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_n FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
   WHERE a.id IN ('340cfd68-a59d-514d-bc01-3644f3d9a5e0', '70efb2c9-5cca-5d66-9d4f-4946baf808af', 'c00cb2ee-0b71-5972-8062-df6e78ca4507', '9d2bca78-38d4-58e0-b1b1-03174e23a4d9', 'd5ed3610-563c-51e4-a57c-0ac68fae1bf2', '26c5d009-c35e-588f-aa0d-0c4acbe85749', '09f9012f-56a8-542c-b064-60b8ad1afecc', '83bef4f0-0bbc-5f8e-a61c-a7a2ae6bd22d', '202159a5-a18c-5266-88e1-0eee2253e99e', 'c824d221-dbcb-5909-80a2-a83af9deb322', '2040b04f-380b-5837-8929-c3a456d21260', '59c46237-3c25-5e54-a7d7-182d6ee6a841') AND v.id = a.id
     AND EXISTS (SELECT 1 FROM public.association_sources s JOIN public.sources src ON src.id = s.source_id
                  WHERE s.association_id = a.id AND src.source_class IN ('S1','S2','S3','S4','S5'));
  IF v_n <> 12 THEN RAISE EXCEPTION 'P2: % of 12 sourced places are visible', v_n; END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations
              WHERE id IN ('340cfd68-a59d-514d-bc01-3644f3d9a5e0', '70efb2c9-5cca-5d66-9d4f-4946baf808af', 'c00cb2ee-0b71-5972-8062-df6e78ca4507', '9d2bca78-38d4-58e0-b1b1-03174e23a4d9', 'd5ed3610-563c-51e4-a57c-0ac68fae1bf2', '26c5d009-c35e-588f-aa0d-0c4acbe85749', '09f9012f-56a8-542c-b064-60b8ad1afecc', '83bef4f0-0bbc-5f8e-a61c-a7a2ae6bd22d', '202159a5-a18c-5266-88e1-0eee2253e99e', 'c824d221-dbcb-5909-80a2-a83af9deb322', '2040b04f-380b-5837-8929-c3a456d21260', '59c46237-3c25-5e54-a7d7-182d6ee6a841') AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P3: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS279_PLACES_WITH_A_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
