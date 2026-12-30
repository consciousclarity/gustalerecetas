-- gus-282: thirty-five more dishes get a place with a source.
--
-- THE DEFECT
-- ----------
-- Most dishes name a country that nothing on the page supports ("Unverified
-- associations"), from the old Wikidata import. gus-276, gus-279 and
-- gus-281 repaired thirty-five. For these thirty-five a source has been read
-- and saved in gustale-state.
--
-- WHAT CHANGES
-- ------------
--   aloo-gobi             IN     established_tradition
--   american-fried-rice   TH     established_tradition
--   babi-guling           ID     established_tradition
--   bubur-ayam            ID     established_tradition
--   buttermilk-koldskal   DK     earliest_documentation
--   ceviche-peruvian      PE     established_tradition
--   chole-bhature         IN     established_tradition
--   doner-kebab           TR     established_tradition
--   doro-wat              ET     established_tradition
--   ikan-bakar            ID     established_tradition
--   iskender-kebab        TR     established_tradition
--   javanese-fried-rice   ID     earliest_documentation
--   kare-kare             PH     established_tradition
--   khao-soi              TH     established_tradition
--   manti                 TR     established_tradition
--   menemen               TR     established_tradition
--   moussaka-greek        GR     established_tradition
--   nasi-campur-bali      ID     established_tradition
--   nasi-goreng           ID     established_tradition
--   nasi-padang           ID     established_tradition
--   pad-thai              TH     established_tradition
--   paella-valenciana     ES     established_tradition
--   palak-paneer          IN     established_tradition
--   pempek                ID     established_tradition
--   pizza-margherita      IT     established_tradition
--   pizza-quattro-stagioni IT     established_tradition
--   ramen                 JP     established_tradition
--   risotto-alla-milanese IT     earliest_documentation
--   sambal                ID     established_tradition
--   sate-lilit            ID     established_tradition
--   soto-ayam             ID     established_tradition
--   sushi                 JP     established_tradition
--   tacos-al-pastor       MX     established_tradition
--   tagine-moroccan       MA     established_tradition
--   vada                  IN     established_tradition
--
--   * The unsourced country row of all thirty-five is WITHDRAWN, not deleted.
--   * Sixteen new sources. Fourteen more are on live already, and two come in
--     with gus-280 and gus-281, which go first. The ids of the new ones are
--     derived from these
--     keys, so that a later bundle can declare the same rows:
--       bl-01-covarrubias-island-of-bali-1937
--       ba-01-djaja-1965
--       ko-01-agnes-werner-1903
--       le-01-samanci-history-of-doner
--       mk-01-mustikarasa-1967
--       jf-01-kuliner-jawa-serat-centhini-2014
--       ks-01-khao-soi-sauce-2025
--       ma-01-samanci-manti-2022
--       mn-01-bardakci-menemen-2018
--       nc-09-jakarta-post-nasi-campur-2015
--       np-01-muktamar-nu-1959
--       pp-01-sunday-calcutta-1974
--       qs-01-radiocorriere-1955
--       ri-02-sorbiatti-gastronomia-moderna-1871
--       su-02-crd-nigiri-wasabi
--       va-01-madras-assembly-1961
--
-- WHAT IT DOES NOT SAY
-- --------------------
-- No place is called the origin. "Earliest documentation" is the oldest text
-- READ HERE, which is not an invention. No pin and no cuisine changes.
--
-- LEFT OUT ON PURPOSE: butter chicken (a court case), chow mein, onion rings
-- and the American hamburger (their oldest texts and their country do not fit
-- together yet), and dishes without a saved source.
--
-- Rollback: db/migrations/rollback/gus-282-places-with-a-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_akl     uuid;
  v_cs2     uuid;
  v_epu     uuid;
  v_nat     uuid;
  v_uce     uuid;
  v_toi     uuid;
  v_eat     uuid;
  v_isk     uuid;
  v_gnt     uuid;
  v_can     uuid;
  v_smi     uuid;
  v_boe     uuid;
  v_upi     uuid;
  v_jnt     uuid;
  v_cdm     uuid;
  v_vmo     uuid;
BEGIN
  -- THE GUARD: the thirty-five unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('c33368af-b571-43cf-bde7-df9b7975cc95', '3b589837-886b-4a5b-b51f-652c2af866cb', '45ed5904-db4e-4933-a52d-523575b93ba7', '1661f94d-84f2-4fdf-abd3-8dcc484382a7', 'b1f2e2f9-02bc-4ef6-aa05-3ec6ab776fd6', '6cc98f8b-29fe-4723-80af-c3496d2c8473', 'a0edfbbf-4f61-41b6-b1cc-dcadc575c8b6', '06aaee63-b043-4c72-a393-5f1827887847', 'a3f0e3bc-ddee-4c69-9813-18216417a7e1', 'c13a338b-31b7-4bc3-bfa5-18cd851a2640', 'c3b0abc4-7a25-4f71-9143-27979dcce65f', '5040eb15-4da5-44a9-8edb-87b43d60d8eb', 'b7d8b1ce-d5be-4ab5-84dc-9afbdce929ce', '6ae1edb1-ccc7-40ac-a41b-cf2724b0fe46', 'b32d9149-d4cf-4fb9-8ba5-a689f24a6aba', '51b4fd6f-ed3f-4c20-ab90-e02adb01adc5', 'e9a43d03-02b1-498f-907a-b391512d4233', '2d7f1a60-41a8-4d20-9f91-3435424b813e', '9a148160-1c71-4158-97e7-2c1976f4848b', 'ac7d9cbd-dd12-4e43-9228-68e33b614e18', '7c117d2a-d713-4bda-845c-6eefe97a9be9', '08690c52-3dbe-483f-a25a-fb8f9c380ce1', 'a2a45801-cfb8-49b4-8ecf-9ca34b2d2720', '197e2f2d-265b-4fa0-b9e4-b70919ebecdf', '0eefeddb-5c3e-478c-9a1c-4071a3704f4d', '3e43b96f-ccf8-40f9-8913-9f96cda0a457', '5182c3e9-db55-4e28-b0e0-ebef0922db6b', '55a3d831-91b4-4712-8e8e-4aa5b3edf2fa', 'ae8f0166-49bc-43b2-aeac-433ee1ef818a', 'e2fcf1c3-9cf0-48a1-9505-17536789c54d', 'ca46e02e-e884-4582-8655-922fa4333019', '0ef3361e-52b2-4bf2-97a9-46cda98874a3', '33379dfb-a7d8-4f0b-ab3e-5518798325c0', '13deb806-6899-472a-884f-de0c3b5c96ce', '4077a8da-42d3-4466-b3e0-68291594546b')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-282: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 35 THEN
    RAISE EXCEPTION 'gus-282: found % of the thirty-five live rows', v_n;
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_akl FROM public.sources WHERE url = 'https://archive.org/details/aklat-ng-pagluluto-hinango' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_cs2 FROM public.sources WHERE url = 'https://doi.org/10.20956/canrea.v6i1.680' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_epu FROM public.sources WHERE url = 'https://www.explorepartsunknown.com/punjab/recipe-aloo-gobi/' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_nat FROM public.sources WHERE url = 'https://www.nationthailand.com/thailand/general/40031146' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_uce FROM public.sources WHERE url = 'https://ich.unesco.org/en/decisions/18.COM/8.B.4' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_toi FROM public.sources WHERE url = 'https://timesofindia.indiatimes.com/city/delhi/the-rich-history-and-flavours-of-delhis-iconic-chhole-bhature/articleshow/124800727.cms' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_eat FROM public.sources WHERE url = 'https://eatshistory.com/doro-wat-and-injera-ethiopias-royal-dish-through-the-ages/' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_isk FROM public.sources WHERE url = 'https://iskender.com/?lang=en' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_gnt FROM public.sources WHERE url = 'https://www.visitgreece.gr/en/experiences/gastronomy/recipes/mousaka' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_can FROM public.sources WHERE url = 'https://doi.org/10.20956/canrea.v7i2.1326' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_smi FROM public.sources WHERE url = 'https://www.smithsonianmag.com/travel/the-surprising-history-of-pad-thai-180984625/' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_boe FROM public.sources WHERE url = 'https://www.boe.es/diario_boe/txt.php?id=BOE-A-2022-4133' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_upi FROM public.sources WHERE url = 'https://ich.unesco.org/en/RL/art-of-neapolitan-pizzaiuolo-00722' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_jnt FROM public.sources WHERE url = 'https://www.japan.travel/en/guide/a-guide-to-ramen-in-japan/' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_cdm FROM public.sources WHERE url = 'https://mexicocity.cdmx.gob.mx/e/delicias-chilangas/benito-juarez-consentida-del-taco-de-pastor-los-mariscos-y-un-deleite-yucateco/?lang=en' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_vmo FROM public.sources WHERE url = 'https://www.visitmorocco.com/en/travel-info/food-drinks' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  IF v_akl IS NULL
     OR v_cs2 IS NULL
     OR v_epu IS NULL
     OR v_nat IS NULL
     OR v_uce IS NULL
     OR v_toi IS NULL
     OR v_eat IS NULL
     OR v_isk IS NULL
     OR v_gnt IS NULL
     OR v_can IS NULL
     OR v_smi IS NULL
     OR v_boe IS NULL
     OR v_upi IS NULL
     OR v_jnt IS NULL
     OR v_cdm IS NULL
     OR v_vmo IS NULL
     OR (SELECT count(*) FROM public.geo_entities WHERE iso_code IN ('DK','ES','ET','GR','ID','IN','IT','JP','MA','MX','PE','PH','TH','TR') AND entity_type = 'country') <> 14 THEN
    RAISE EXCEPTION 'gus-282: a source or a place it needs is missing (are gus-280 and gus-281 applied?)';
  END IF;

  -- 1. The new sources.
  INSERT INTO public.sources
    (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class)
  VALUES
    ('432c205f-2e99-5f27-b3fe-2d12b2fe680c', 'book', 'Island of Bali', ARRAY['Miguel Covarrubias'], 1937, 'Alfred A. Knopf (New York)', 'https://archive.org/details/IslandOfBali',
     'Covarrubias, Miguel. Island of Bali. New York, 1937, pp. 105–109.', 'en', 'S1'),
    ('aef8e951-feaa-5bfa-b28d-8f2d282c3bf6', 'article', 'Mingguan Djaja, September 1965', NULL, 1965, 'Mingguan Djaja (Jakarta)', 'https://archive.org/details/MingguanDjaja',
     'Mingguan Djaja, Jakarta, September 1965, article on Teluk Betung and Pandjang.', 'id', 'S1'),
    ('b25cc48e-989a-53fe-b0eb-3c725d2e3968', 'book', 'Husmoderens Haandbog', ARRAY['Agnes Werner'], 1903, 'Arnold Jacobs Forlag (Ringe)', 'https://archive.org/details/BSG_8SCSUP27448NOR',
     'Werner, Agnes. Husmoderens Haandbog. Ringe: Arnold Jacobs Forlag, 1903, p. 38.', 'da', 'S1'),
    ('a209d886-cb10-5d1d-9980-02a1843d158d', 'web', 'The History of Doner Kebab: How Did Doner Kebab Originate?', ARRAY['Özge Samancı'], 2025, 'Lezzet', 'https://www.lezzet.com.tr/lezzetten-haberler/the-history-of-doner-kebab-how-did-doner-kebab-originate',
     'Samancı, Özge, interview. “The History of Doner Kebab.” Lezzet, updated 28 November 2025.', 'en', 'S5'),
    ('e020f4d2-ce61-5062-a263-f67176c2f55d', 'book', 'Mustikarasa', NULL, 1967, 'Departemen Pertanian (Jakarta)', 'https://archive.org/details/Mustikarasa',
     'Mustikarasa: resep masakan Indonesia. Jakarta: Departemen Pertanian, 1967.', 'id', 'S1'),
    ('3630576e-a6f2-5ba4-afa8-faa4fbe363fb', 'book', 'Kuliner Jawa dalam Serat Centhini', ARRAY['Wahjudi Pantja Sunjata'], 2014, 'Balai Pelestarian Nilai Budaya Yogyakarta', 'http://kebudayaan.kemdikbud.go.id/bpnbyogyakarta/wp-content/uploads/sites/24/2015/01/Kuliner_Dalam_Serat_Centhini.pdf',
     'Sunjata, Wahjudi Pantja, et al. Kuliner Jawa dalam Serat Centhini. Yogyakarta: Balai Pelestarian Nilai Budaya, 2014. Read in the Internet Archive.', 'id', 'S2'),
    ('48cea1f0-b6a2-5f69-a06d-a7c1bb953d97', 'article', 'Development and Evaluation of Ready to Khao Soi Sauce', ARRAY['A. Jainan'], 2025, 'Future of Food', 'https://thefutureoffoodjournal.com/manuscript/index.php/FOFJ/article/view/817',
     'Jainan, A., et al. “Development and Evaluation of Ready to Khao Soi Sauce.” Future of Food 13, no. 2, 2025.', 'en', 'S2'),
    ('bdd0aced-89bb-513c-9a85-1dfa18f616d8', 'article', 'Mantının tarihteki izleri 1', ARRAY['Özge Samancı'], 2022, 'Mantı Postası', 'https://www.mantipostasi.com/tr/yazi/traces-of-i-manti-i-throughout-history',
     'Samancı, Özge. “Mantının tarihteki izleri 1.” Mantı Postası, Hrant Dink Foundation, 17th Istanbul Biennial, 2022.', 'tr', 'S5'),
    ('6172417a-9668-5b2c-9f9f-571e9d851474', 'article', '“Menemen” sözü nereden gelir, bilen var mı?', ARRAY['Murat Bardakçı'], 2018, 'Habertürk', 'https://www.haberturk.com/yazarlar/murat-bardakci/2118124-menemen-sozu-nereden-gelir-bilen-var-mi',
     'Bardakçı, Murat. “‘Menemen’ sözü nereden gelir, bilen var mı?” Habertürk, 26 August 2018.', 'tr', 'S5'),
    ('5aa5da02-4aab-5c8f-a2a2-e43f92493f80', 'article', 'The hunt for true nasi campur', NULL, 2015, 'The Jakarta Post', 'https://www.thejakartapost.com/news/2015/05/19/the-hunt-true-nasi-campur',
     '“The hunt for true nasi campur.” The Jakarta Post, 19 May 2015.', 'en', 'S5'),
    ('daf108fe-a885-5be5-8bd5-8e180b85709a', 'book', 'Buku Kenang-Kenangan Muktamar Ke-22 Partai Nahdlatul Ulama', NULL, 1959, 'Jakarta', 'https://archive.org/details/nu-history-buku-kenang-kenangan-muktamar-ke-22-partai-nahdlatul-ulama-di-jakarta-1959-desember-13-18',
     'Buku Kenang-Kenangan Muktamar Ke-22 Partai Nahdlatul Ulama. Jakarta, 1959, list of private gifts.', 'id', 'S1'),
    ('7a878cd4-d89e-5fb8-a8b1-ba5cf3340b4a', 'article', 'Sunday, vol. 2, 1974', NULL, 1974, 'Sunday (Calcutta)', 'https://archive.org/details/dli.bengal.10689.15514',
     'Sunday, weekly, Calcutta, vol. 2, 1974, list of recipes.', 'en', 'S1'),
    ('3ce0fcb5-b94c-5773-a14c-a0412b38ed69', 'article', 'Radiocorriere, no. 16, 1955', ARRAY['Luisa de Ruggieri'], 1955, 'Radiocorriere', 'https://archive.org/details/Radiocorriere-1955-16',
     'De Ruggieri, Luisa. “Il menù di ‘Vetrine’.” Radiocorriere, no. 16, April 1955.', 'it', 'S1'),
    ('e7ba297a-1368-5bcf-a2ca-61d4d5ccc734', 'book', 'La gastronomia moderna', ARRAY['Giuseppe Sorbiatti'], 1871, 'Milano', 'https://archive.org/details/sorbiatti-la-gastronomia-moderna',
     'Sorbiatti, Giuseppe. La gastronomia moderna. 2nd ed. Milan, 1871, no. 10.', 'it', 'S1'),
    ('5bf96d4a-cf22-5f8f-a51e-62ec52dfdb90', 'web', 'にぎり寿司にワサビがつくようになったのはいつ頃か', NULL, NULL, '国立国会図書館 レファレンス協同データベース', 'https://crd.ndl.go.jp/reference/entry/index.php?page=ref_view&id=1000186188',
     'Chiba Prefectural Western Library. Collaborative Reference Database, National Diet Library, case 1000186188.', 'ja', 'S3'),
    ('b2cfa1ef-2e11-5958-bb3a-79c65be96e18', 'report', 'Madras Legislative Assembly, 30 March 1961', NULL, 1961, 'Madras Legislative Assembly', 'https://archive.org/details/TNLA-DB-2-1961-10-43-5-AX1_1961-03-30',
     'Madras Legislative Assembly, 30 March 1961, Appendix I: prices of foods in hotels in Madras City.', 'en', 'S1')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 2. Withdraw the unsourced rows. Nothing about them is erased.
  UPDATE public.dish_place_associations SET publication_state = 'withdrawn', updated_at = now()
   WHERE id IN ('c33368af-b571-43cf-bde7-df9b7975cc95', '3b589837-886b-4a5b-b51f-652c2af866cb', '45ed5904-db4e-4933-a52d-523575b93ba7', '1661f94d-84f2-4fdf-abd3-8dcc484382a7', 'b1f2e2f9-02bc-4ef6-aa05-3ec6ab776fd6', '6cc98f8b-29fe-4723-80af-c3496d2c8473', 'a0edfbbf-4f61-41b6-b1cc-dcadc575c8b6', '06aaee63-b043-4c72-a393-5f1827887847', 'a3f0e3bc-ddee-4c69-9813-18216417a7e1', 'c13a338b-31b7-4bc3-bfa5-18cd851a2640', 'c3b0abc4-7a25-4f71-9143-27979dcce65f', '5040eb15-4da5-44a9-8edb-87b43d60d8eb', 'b7d8b1ce-d5be-4ab5-84dc-9afbdce929ce', '6ae1edb1-ccc7-40ac-a41b-cf2724b0fe46', 'b32d9149-d4cf-4fb9-8ba5-a689f24a6aba', '51b4fd6f-ed3f-4c20-ab90-e02adb01adc5', 'e9a43d03-02b1-498f-907a-b391512d4233', '2d7f1a60-41a8-4d20-9f91-3435424b813e', '9a148160-1c71-4158-97e7-2c1976f4848b', 'ac7d9cbd-dd12-4e43-9228-68e33b614e18', '7c117d2a-d713-4bda-845c-6eefe97a9be9', '08690c52-3dbe-483f-a25a-fb8f9c380ce1', 'a2a45801-cfb8-49b4-8ecf-9ca34b2d2720', '197e2f2d-265b-4fa0-b9e4-b70919ebecdf', '0eefeddb-5c3e-478c-9a1c-4071a3704f4d', '3e43b96f-ccf8-40f9-8913-9f96cda0a457', '5182c3e9-db55-4e28-b0e0-ebef0922db6b', '55a3d831-91b4-4712-8e8e-4aa5b3edf2fa', 'ae8f0166-49bc-43b2-aeac-433ee1ef818a', 'e2fcf1c3-9cf0-48a1-9505-17536789c54d', 'ca46e02e-e884-4582-8655-922fa4333019', '0ef3361e-52b2-4bf2-97a9-46cda98874a3', '33379dfb-a7d8-4f0b-ab3e-5518798325c0', '13deb806-6899-472a-884f-de0c3b5c96ce', '4077a8da-42d3-4466-b3e0-68291594546b')
     AND publication_state = 'published';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. The places, each with its source.
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state)
  VALUES
    ('18af4bc5-4ad9-55f9-ac55-2f95d521462c', '6d15c70e-e2be-453d-9ebf-1eb49e86cc53', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IN' AND entity_type = 'country'),
     'A recipe page on Punjab calls it a well-loved vegetarian dish of all India.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('676bb4bf-532f-5fe5-88cb-8b1dc10d5141', 'df1bb0c6-0742-41de-96c1-2003a371a99b', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TH' AND entity_type = 'country'),
     'A Bangkok newspaper calls it Thailand’s famous American fried rice and reports who is said to have made it up, at the airport of Don Mueang.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('c9996fde-c524-513e-abd2-e5bdd7f2c867', '9dd52cae-111c-50d3-8a9c-41402d4d90fd', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'Miguel Covarrubias describes the festival dishes of Bali in 1937, with roast suckling pig among them.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('8c5cceb2-cf9e-5cf3-90dc-e33d9c7c25cc', '5e456dee-50cd-465b-859f-81b7199eb2e2', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'An Indonesian weekly of 1965 names it among the food sold by the roadside at night.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('cc7e2860-3c56-5559-ad56-7ded40bf85f3', '624c74d5-c2de-4d07-8b32-624e8aa86201', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'DK' AND entity_type = 'country'),
     'The oldest recipe with buttermilk read for this page is in a Danish household book of 1903: whole eggs, sugar and buttermilk.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('866f255a-e74d-5b72-ae3c-51c0cee3a13b', '7cd32cc0-b366-414e-ab2c-a766320c2d6f', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PE' AND entity_type = 'country'),
     'UNESCO’s committee describes ceviche as a traditional dish in Peru.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('0d668bff-0db8-5113-bfc8-c08c64b45d7c', 'dac9b58e-7190-47bb-983b-ebb4a246819b', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IN' AND entity_type = 'country'),
     'A Delhi newspaper counts it among the flavours that made the city what it is.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('f9ccd083-4eac-5d4f-be2e-612c234aebe9', 'f5fecc6f-cf42-41c2-a5e2-170f09c0ede5', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TR' AND entity_type = 'country'),
     'The food historian Özge Samancı says that döner emerged in the Ottoman lands.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('cb594742-cb62-54e6-9afb-6f0d3c3e01e4', '52e7f84f-6aa0-4b53-95dd-274707436c81', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ET' AND entity_type = 'country'),
     'An article on its history calls the stew with injera the centre of Ethiopian celebrations.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('7d1f1dfa-af3a-57b4-9ead-2af67864d45f', '58ca9c09-8873-4eaf-b7bb-6ae0294ba240', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'The Indonesian state cookbook of 1967 has it from Makassar.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('b1f94e2e-fe9b-5bc2-881d-f96c51894eab', '37a8ed88-d6f2-45d2-b328-b73fb03bb5f1', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TR' AND entity_type = 'country'),
     'The family business that carries the name tells its story from Bursa, where İskender Efendi had his shop.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('983be0d5-8ff3-5dc4-9468-b4550fb2bb50', 'b6cad492-364d-4ea3-823d-17cac6702377', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'The oldest text read for this page is the Javanese poem Serat Centhini, begun in 1814, in a study of 2014: sekul goreng, fried rice, stands in a list of rice dishes.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('cc42683d-5cac-568e-9886-465cb4c5bd35', '24f7c377-701a-4025-81c7-20820fea08d5', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PH' AND entity_type = 'country'),
     'A cookbook printed in Manila in 1919 has it under the name cari: tripe or oxtail, boiled soft, with aubergine and long beans.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('f29a52d2-0627-5cb2-b192-acd46f53f0e9', 'c6993f13-509c-5c2a-ab90-3425c26363d0', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TH' AND entity_type = 'country'),
     'A Thai study says that Yunnanese Muslims brought it to the Lanna region, and sold it in Chiang Mai.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('b075cb93-1527-5ff5-88c3-305a3304e0cd', '84d13392-e2e9-457a-99a0-e9e63cd1c65b', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TR' AND entity_type = 'country'),
     'The food historian Özge Samancı writes that many cities of Turkey have their own manti, with its own name and method.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('3722b708-4772-59ce-8992-ceca7f9e7146', 'dc2078a6-1389-4a0b-99c7-61e62f639342', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TR' AND entity_type = 'country'),
     'A Turkish columnist quotes the dictionary of the Turkish language: a dish of eggs, onion, green pepper and tomato.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('73902d19-a5d0-5ddd-bbdd-51cb1e7aa32f', '00000000-0000-0000-0000-000000000020', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'GR' AND entity_type = 'country'),
     'The Greek tourism board gives the recipe and says that it is made around Greece.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('d59fa281-6404-5514-93ff-8bc5b05988fb', 'afa8bdd2-25a1-5a81-9ee7-236c7fa1bffe', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'The Jakarta Post compares the mixed rice plates of Indonesia. In Bali they are called nasi campur.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('22eea0ef-5371-567d-8f2b-338ecde1ab58', '9f592080-5ac2-4faf-9f92-449371d436c2', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'A study of 2024 calls nasi goreng a national dish.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('ab245691-3071-5b6f-bdd0-51f93f160a19', 'ebc2d85d-7c07-485d-9501-fe0ed0d02350', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'A list of gifts printed in Jakarta in 1959 has a Warung Nasi Padang among the givers.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('86f14a10-c417-5ed9-b4c9-e0ef40f6bdb1', 'eddd86af-b937-42dc-8906-faaec1681496', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TH' AND entity_type = 'country'),
     'Smithsonian Magazine calls it the national dish of Thailand.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('2e757b95-d945-5477-ad18-cb083b3058f0', '8c143316-666b-4c9a-99ee-3cc9864a80d3', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ES' AND entity_type = 'country'),
     'The Valencian government declared paella valenciana a protected part of its heritage in 2021.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('4f3cfb28-253f-575a-a3c3-30eb76b75811', '0b03727a-cf56-43eb-8688-22413e95d972', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IN' AND entity_type = 'country'),
     'An Indian weekly of 1974 has it in its list of recipes.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('1c5b2cdd-529c-528a-b95d-747362d31e2a', '4e77c0a4-2118-5879-b5ee-c8adae247d17', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'The Indonesian state cookbook of 1967 has several kinds, all from Palembang.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('a7e29a50-325f-5a9f-9d75-60afcb856740', '58854b46-fa55-441e-b53b-c24bd4f70118', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IT' AND entity_type = 'country'),
     'UNESCO lists the art of the pizza makers of Naples.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('d13f1629-7201-5b27-968f-bfca4c4113ff', '5bfcf23c-7b3c-4ef3-a9c0-c8a6669b2a4c', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IT' AND entity_type = 'country'),
     'The Italian radio magazine of April 1955 puts it on a weekly menu.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('af09d06e-c35d-5682-bc0d-2b4f5b4ae500', '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'JP' AND entity_type = 'country'),
     'Japan’s tourism board calls ramen the soul food of the country.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('1932ae1a-547e-5a2b-8f4d-22b24128370d', '49291b0c-b8f8-54c0-bcae-7142704715a5', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IT' AND entity_type = 'country'),
     'The oldest recipe read for this page is in a cookbook printed in Milan in 1871, with saffron and beef marrow.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('cde45d9d-f35f-5729-aeec-bb51f53fc9b5', '9c800cfb-5e72-4b49-842d-dbf22322bf84', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'In the Javanese poem Serat Centhini, begun in 1814, guests hear how sambal is ground in the kitchen.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('03c1a218-9991-5c30-97b4-4b1f633cbc48', '47e417ee-1336-5a85-82ae-a29344dbbf26', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'The Indonesian state cookbook of 1967 has it from Bali, with fish and coconut.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('20b0c054-9530-5b26-bc11-3bd8897dad2b', 'ba0f4361-a550-5865-b954-974e77a9ba6f', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'A study of 2023 names the sotos of Indonesia that are made with chicken, those of Lamongan and Kudus among them.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('8035c1b3-4ae7-5019-956e-15cb6b9d39fd', '507eac64-cfb8-4aa3-88c4-262677e3a25e', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'JP' AND entity_type = 'country'),
     'A Japanese library quotes the dictionary: hand-pressed sushi appeared in Edo, today’s Tokyo, between 1804 and 1830.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('6eec8f33-d7de-55c4-8956-c1489b314f72', '10779b56-148d-4c5c-9c54-b90c113c4608', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'MX' AND entity_type = 'country'),
     'Mexico City’s guide describes the spits of its taquerías.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('1881ddc3-279e-544e-942f-731aaefda663', '3b521d38-14e7-41e4-8a67-269941745dd5', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'MA' AND entity_type = 'country'),
     'Morocco’s tourism board calls it one of the most sought-after dishes of the country.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('be42149c-60a2-5c4b-9989-41d43ca73a2e', '5e76b357-7ceb-40e3-afd5-fb493f531526', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IN' AND entity_type = 'country'),
     'A price list of the hotels of Madras, laid before the assembly in 1961, has vadai.', 'editorial', 'evidenced', 'completed', 'accepted', 'published')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
  VALUES
    ('18af4bc5-4ad9-55f9-ac55-2f95d521462c', v_epu, 'it has become a well-loved vegetarian dish throughout India', true),
    ('676bb4bf-532f-5fe5-88cb-8b1dc10d5141', v_nat, 'Thailand’s famous “American fried rice”', true),
    ('c9996fde-c524-513e-abd2-e5bdd7f2c867', '432c205f-2e99-5f27-b3fe-2d12b2fe680c', 'roast suckling pig (be guling)', true),
    ('8c5cceb2-cf9e-5cf3-90dc-e33d9c7c25cc', 'aef8e951-feaa-5bfa-b28d-8f2d282c3bf6', 'makan bubur ajam', true),
    ('cc7e2860-3c56-5559-ad56-7ded40bf85f3', 'b25cc48e-989a-53fe-b0eb-3c725d2e3968', 'Koldskaal af Kernemælk. 5 hele Æg røres', true),
    ('866f255a-e74d-5b72-ae3c-51c0cee3a13b', v_uce, 'Ceviche is a traditional dish in Peru prepared with raw fish marinated in lemon', true),
    ('0d668bff-0db8-5113-bfc8-c08c64b45d7c', v_toi, 'the flavours that made Delhi what it is', true),
    ('f9ccd083-4eac-5d4f-be2e-612c234aebe9', 'a209d886-cb10-5d1d-9980-02a1843d158d', 'It emerged in the Ottoman geography.', true),
    ('cb594742-cb62-54e6-9afb-6f0d3c3e01e4', v_eat, 'the centerpiece of Ethiopian celebrations', true),
    ('7d1f1dfa-af3a-57b4-9ead-2af67864d45f', 'e020f4d2-ce61-5062-a263-f67176c2f55d', 'p. 723: IKAN BAKAR (Makasar)', true),
    ('b1f94e2e-fe9b-5bc2-881d-f96c51894eab', v_isk, 'a brand born and made renowned through the affection of the people of Bursa', true),
    ('983be0d5-8ff3-5dc4-9468-b4550fb2bb50', '3630576e-a6f2-5ba4-afa8-faa4fbe363fb', 'p. 48: sekul cemeng sekul goreng sekul gurih', true),
    ('cc42683d-5cac-568e-9886-465cb4c5bd35', v_akl, 'p. 90: Ilalagay sa isang palayok ang mga bituka at goto ng baka', true),
    ('f29a52d2-0627-5cb2-b192-acd46f53f0e9', '48cea1f0-b6a2-5f69-a06d-a7c1bb953d97', 'the main cultural group that brought food culture such as Khao Soi into Lanna territory', true),
    ('b075cb93-1527-5ff5-88c3-305a3304e0cd', 'bdd0aced-89bb-513c-9a85-1dfa18f616d8', 'Türkiye’nin birçok şehrinde farklı isimlerle anılan ve farklı tekniklerle hazırlanan mantı', true),
    ('3722b708-4772-59ce-8992-ceca7f9e7146', '6172417a-9668-5b2c-9f9f-571e9d851474', 'Yumurta, soğan, yeşilbiber ve domatesle yapılan bir yemek', true),
    ('73902d19-a5d0-5ddd-bbdd-51cb1e7aa32f', v_gnt, 'Region Around Greece', true),
    ('d59fa281-6404-5514-93ff-8bc5b05988fb', '5aa5da02-4aab-5c8f-a2a2-e43f92493f80', 'nasi campur in Balinese', true),
    ('22eea0ef-5371-567d-8f2b-338ecde1ab58', v_can, 'nasi goreng stands as a national dish', true),
    ('ab245691-3071-5b6f-bdd0-51f93f160a19', 'daf108fe-a885-5be5-8bd5-8e180b85709a', 'Warung Nasi Padang Djakarta', true),
    ('86f14a10-c417-5ed9-b4c9-e0ef40f6bdb1', v_smi, 'Pad thai, the national dish of Thailand', true),
    ('2e757b95-d945-5477-ad18-cb083b3058f0', v_boe, 'de declaración de bien de interés cultural, con categoría de bien inmaterial, de la paella valenciana', true),
    ('4f3cfb28-253f-575a-a3c3-30eb76b75811', '7a878cd4-d89e-5fb8-a8b1-ba5cf3340b4a', 'Palak Paneer', true),
    ('1c5b2cdd-529c-528a-b95d-747362d31e2a', 'e020f4d2-ce61-5062-a263-f67176c2f55d', 'p. 874: EMPEK EMPEK DOS (Palembang)', true),
    ('a7e29a50-325f-5a9f-9d75-60afcb856740', v_upi, 'The element originates in Naples, the capital of the Campania Region', true),
    ('d13f1629-7201-5b27-968f-bfca4c4113ff', '3ce0fcb5-b94c-5773-a14c-a0412b38ed69', 'Pizza alle quattro stagioni', true),
    ('af09d06e-c35d-5682-bc0d-2b4f5b4ae500', v_jnt, 'Ramen noodles are the quintessential Japanese soul food', true),
    ('1932ae1a-547e-5a2b-8f4d-22b24128370d', 'e7ba297a-1368-5bcf-a2ca-61d4d5ccc734', 'no. 10: Risotto alla milanese ed alla romana', true),
    ('cde45d9d-f35f-5729-aeec-bb51f53fc9b5', '3630576e-a6f2-5ba4-afa8-faa4fbe363fb', 'Terdengar pula bunyi orang menghaluskan sambal', true),
    ('03c1a218-9991-5c30-97b4-4b1f633cbc48', 'e020f4d2-ce61-5062-a263-f67176c2f55d', 'p. 746: SATE LILIT (Bali)', true),
    ('20b0c054-9530-5b26-bc11-3bd8897dad2b', v_cs2, 'Soto types using chicken meat as the main ingredient are Soto Lamongan', true),
    ('8035c1b3-4ae7-5019-956e-15cb6b9d39fd', '5bf96d4a-cf22-5f8f-a51e-62ec52dfdb90', '文化・文政年間（1804-30）頃、江戸で握鮨が登場、大流行した', true),
    ('6eec8f33-d7de-55c4-8956-c1489b314f72', v_cdm, 'monumental trompos of pastor spin tirelessly', true),
    ('1881ddc3-279e-544e-942f-731aaefda663', v_vmo, 'Amongst the most sought-after dishes in Morocco is Tajine', true),
    ('be42149c-60a2-5c4b-9989-41d43ca73a2e', 'b2cfa1ef-2e11-5958-bb3a-79c65be96e18', 'Vadai', true)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (SELECT dish_id FROM public.dish_place_associations WHERE id IN ('18af4bc5-4ad9-55f9-ac55-2f95d521462c', '676bb4bf-532f-5fe5-88cb-8b1dc10d5141', 'c9996fde-c524-513e-abd2-e5bdd7f2c867', '8c5cceb2-cf9e-5cf3-90dc-e33d9c7c25cc', 'cc7e2860-3c56-5559-ad56-7ded40bf85f3', '866f255a-e74d-5b72-ae3c-51c0cee3a13b', '0d668bff-0db8-5113-bfc8-c08c64b45d7c', 'f9ccd083-4eac-5d4f-be2e-612c234aebe9', 'cb594742-cb62-54e6-9afb-6f0d3c3e01e4', '7d1f1dfa-af3a-57b4-9ead-2af67864d45f', 'b1f94e2e-fe9b-5bc2-881d-f96c51894eab', '983be0d5-8ff3-5dc4-9468-b4550fb2bb50', 'cc42683d-5cac-568e-9886-465cb4c5bd35', 'f29a52d2-0627-5cb2-b192-acd46f53f0e9', 'b075cb93-1527-5ff5-88c3-305a3304e0cd', '3722b708-4772-59ce-8992-ceca7f9e7146', '73902d19-a5d0-5ddd-bbdd-51cb1e7aa32f', 'd59fa281-6404-5514-93ff-8bc5b05988fb', '22eea0ef-5371-567d-8f2b-338ecde1ab58', 'ab245691-3071-5b6f-bdd0-51f93f160a19', '86f14a10-c417-5ed9-b4c9-e0ef40f6bdb1', '2e757b95-d945-5477-ad18-cb083b3058f0', '4f3cfb28-253f-575a-a3c3-30eb76b75811', '1c5b2cdd-529c-528a-b95d-747362d31e2a', 'a7e29a50-325f-5a9f-9d75-60afcb856740', 'd13f1629-7201-5b27-968f-bfca4c4113ff', 'af09d06e-c35d-5682-bc0d-2b4f5b4ae500', '1932ae1a-547e-5a2b-8f4d-22b24128370d', 'cde45d9d-f35f-5729-aeec-bb51f53fc9b5', '03c1a218-9991-5c30-97b4-4b1f633cbc48', '20b0c054-9530-5b26-bc11-3bd8897dad2b', '8035c1b3-4ae7-5019-956e-15cb6b9d39fd', '6eec8f33-d7de-55c4-8956-c1489b314f72', '1881ddc3-279e-544e-942f-731aaefda663', 'be42149c-60a2-5c4b-9989-41d43ca73a2e'));
  END IF;
  RAISE NOTICE 'gus-282: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF EXISTS (SELECT 1 FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
              WHERE a.id IN ('c33368af-b571-43cf-bde7-df9b7975cc95', '3b589837-886b-4a5b-b51f-652c2af866cb', '45ed5904-db4e-4933-a52d-523575b93ba7', '1661f94d-84f2-4fdf-abd3-8dcc484382a7', 'b1f2e2f9-02bc-4ef6-aa05-3ec6ab776fd6', '6cc98f8b-29fe-4723-80af-c3496d2c8473', 'a0edfbbf-4f61-41b6-b1cc-dcadc575c8b6', '06aaee63-b043-4c72-a393-5f1827887847', 'a3f0e3bc-ddee-4c69-9813-18216417a7e1', 'c13a338b-31b7-4bc3-bfa5-18cd851a2640', 'c3b0abc4-7a25-4f71-9143-27979dcce65f', '5040eb15-4da5-44a9-8edb-87b43d60d8eb', 'b7d8b1ce-d5be-4ab5-84dc-9afbdce929ce', '6ae1edb1-ccc7-40ac-a41b-cf2724b0fe46', 'b32d9149-d4cf-4fb9-8ba5-a689f24a6aba', '51b4fd6f-ed3f-4c20-ab90-e02adb01adc5', 'e9a43d03-02b1-498f-907a-b391512d4233', '2d7f1a60-41a8-4d20-9f91-3435424b813e', '9a148160-1c71-4158-97e7-2c1976f4848b', 'ac7d9cbd-dd12-4e43-9228-68e33b614e18', '7c117d2a-d713-4bda-845c-6eefe97a9be9', '08690c52-3dbe-483f-a25a-fb8f9c380ce1', 'a2a45801-cfb8-49b4-8ecf-9ca34b2d2720', '197e2f2d-265b-4fa0-b9e4-b70919ebecdf', '0eefeddb-5c3e-478c-9a1c-4071a3704f4d', '3e43b96f-ccf8-40f9-8913-9f96cda0a457', '5182c3e9-db55-4e28-b0e0-ebef0922db6b', '55a3d831-91b4-4712-8e8e-4aa5b3edf2fa', 'ae8f0166-49bc-43b2-aeac-433ee1ef818a', 'e2fcf1c3-9cf0-48a1-9505-17536789c54d', 'ca46e02e-e884-4582-8655-922fa4333019', '0ef3361e-52b2-4bf2-97a9-46cda98874a3', '33379dfb-a7d8-4f0b-ab3e-5518798325c0', '13deb806-6899-472a-884f-de0c3b5c96ce', '4077a8da-42d3-4466-b3e0-68291594546b') AND v.id = a.id) THEN
    RAISE EXCEPTION 'P1: an unsourced row is still visible';
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_n FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
   WHERE a.id IN ('18af4bc5-4ad9-55f9-ac55-2f95d521462c', '676bb4bf-532f-5fe5-88cb-8b1dc10d5141', 'c9996fde-c524-513e-abd2-e5bdd7f2c867', '8c5cceb2-cf9e-5cf3-90dc-e33d9c7c25cc', 'cc7e2860-3c56-5559-ad56-7ded40bf85f3', '866f255a-e74d-5b72-ae3c-51c0cee3a13b', '0d668bff-0db8-5113-bfc8-c08c64b45d7c', 'f9ccd083-4eac-5d4f-be2e-612c234aebe9', 'cb594742-cb62-54e6-9afb-6f0d3c3e01e4', '7d1f1dfa-af3a-57b4-9ead-2af67864d45f', 'b1f94e2e-fe9b-5bc2-881d-f96c51894eab', '983be0d5-8ff3-5dc4-9468-b4550fb2bb50', 'cc42683d-5cac-568e-9886-465cb4c5bd35', 'f29a52d2-0627-5cb2-b192-acd46f53f0e9', 'b075cb93-1527-5ff5-88c3-305a3304e0cd', '3722b708-4772-59ce-8992-ceca7f9e7146', '73902d19-a5d0-5ddd-bbdd-51cb1e7aa32f', 'd59fa281-6404-5514-93ff-8bc5b05988fb', '22eea0ef-5371-567d-8f2b-338ecde1ab58', 'ab245691-3071-5b6f-bdd0-51f93f160a19', '86f14a10-c417-5ed9-b4c9-e0ef40f6bdb1', '2e757b95-d945-5477-ad18-cb083b3058f0', '4f3cfb28-253f-575a-a3c3-30eb76b75811', '1c5b2cdd-529c-528a-b95d-747362d31e2a', 'a7e29a50-325f-5a9f-9d75-60afcb856740', 'd13f1629-7201-5b27-968f-bfca4c4113ff', 'af09d06e-c35d-5682-bc0d-2b4f5b4ae500', '1932ae1a-547e-5a2b-8f4d-22b24128370d', 'cde45d9d-f35f-5729-aeec-bb51f53fc9b5', '03c1a218-9991-5c30-97b4-4b1f633cbc48', '20b0c054-9530-5b26-bc11-3bd8897dad2b', '8035c1b3-4ae7-5019-956e-15cb6b9d39fd', '6eec8f33-d7de-55c4-8956-c1489b314f72', '1881ddc3-279e-544e-942f-731aaefda663', 'be42149c-60a2-5c4b-9989-41d43ca73a2e') AND v.id = a.id
     AND EXISTS (SELECT 1 FROM public.association_sources s JOIN public.sources src ON src.id = s.source_id
                  WHERE s.association_id = a.id AND src.source_class IN ('S1','S2','S3','S4','S5'));
  IF v_n <> 35 THEN RAISE EXCEPTION 'P2: % of 35 sourced places are visible', v_n; END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations
              WHERE id IN ('18af4bc5-4ad9-55f9-ac55-2f95d521462c', '676bb4bf-532f-5fe5-88cb-8b1dc10d5141', 'c9996fde-c524-513e-abd2-e5bdd7f2c867', '8c5cceb2-cf9e-5cf3-90dc-e33d9c7c25cc', 'cc7e2860-3c56-5559-ad56-7ded40bf85f3', '866f255a-e74d-5b72-ae3c-51c0cee3a13b', '0d668bff-0db8-5113-bfc8-c08c64b45d7c', 'f9ccd083-4eac-5d4f-be2e-612c234aebe9', 'cb594742-cb62-54e6-9afb-6f0d3c3e01e4', '7d1f1dfa-af3a-57b4-9ead-2af67864d45f', 'b1f94e2e-fe9b-5bc2-881d-f96c51894eab', '983be0d5-8ff3-5dc4-9468-b4550fb2bb50', 'cc42683d-5cac-568e-9886-465cb4c5bd35', 'f29a52d2-0627-5cb2-b192-acd46f53f0e9', 'b075cb93-1527-5ff5-88c3-305a3304e0cd', '3722b708-4772-59ce-8992-ceca7f9e7146', '73902d19-a5d0-5ddd-bbdd-51cb1e7aa32f', 'd59fa281-6404-5514-93ff-8bc5b05988fb', '22eea0ef-5371-567d-8f2b-338ecde1ab58', 'ab245691-3071-5b6f-bdd0-51f93f160a19', '86f14a10-c417-5ed9-b4c9-e0ef40f6bdb1', '2e757b95-d945-5477-ad18-cb083b3058f0', '4f3cfb28-253f-575a-a3c3-30eb76b75811', '1c5b2cdd-529c-528a-b95d-747362d31e2a', 'a7e29a50-325f-5a9f-9d75-60afcb856740', 'd13f1629-7201-5b27-968f-bfca4c4113ff', 'af09d06e-c35d-5682-bc0d-2b4f5b4ae500', '1932ae1a-547e-5a2b-8f4d-22b24128370d', 'cde45d9d-f35f-5729-aeec-bb51f53fc9b5', '03c1a218-9991-5c30-97b4-4b1f633cbc48', '20b0c054-9530-5b26-bc11-3bd8897dad2b', '8035c1b3-4ae7-5019-956e-15cb6b9d39fd', '6eec8f33-d7de-55c4-8956-c1489b314f72', '1881ddc3-279e-544e-942f-731aaefda663', 'be42149c-60a2-5c4b-9989-41d43ca73a2e') AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P3: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS282_PLACES_WITH_A_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
