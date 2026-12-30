-- gus-283: the last seventeen dishes get a place with a source.
--
-- THE DEFECT
-- ----------
-- Most dishes name a country that nothing on the page supports ("Unverified
-- associations"), from the old Wikidata import. gus-276, gus-279,
-- gus-281 and gus-282 repaired seventy. For these seventeen a source was
-- looked for on 2026-12-30, or was saved in gustale-state before.
--
-- WHAT CHANGES
-- ------------
--   bir-pletok            ID     established_tradition
--   bulgur                SY     earliest_documentation
--   chow-mein             US     earliest_documentation
--   chow-mein             CN     established_tradition
--   es-doger              ID     established_tradition
--   es-goyobod            ID     established_tradition
--   festival-food         JM     established_tradition
--   fried-rice            CN     established_tradition
--   hamburger-american    US     earliest_documentation
--   java-rice             PH     established_tradition
--   knife-cut-noodles     CN     established_tradition
--   moussaka-levant       LB     established_tradition
--   onion-ring            US     established_tradition
--   pizza-quattro-formaggi IT     established_tradition
--   shawarma              LB     established_tradition
--   sogan-dolma           BA     established_tradition
--   sogan-dolma           TR     established_tradition
--   stuffed-leaves        TR     established_tradition
--   stuffed-leaves        SY     established_tradition
--   yin-yang-fried-rice   HK     established_tradition
--
--   * The unsourced country row of all seventeen is WITHDRAWN, not deleted.
--   * Nineteen new sources. Their ids are derived from these
--     keys, so that a later bundle can declare the same rows:
--       bp-06-pergub-dki-11-2017
--       bg-01-russell-aleppo-1756
--       cm-01-beck-new-yorks-chinatown-1898
--       cm-07-emory-noodles-nyc
--       ed-01-gnfi-singkatan-kuliner-2018
--       eg-01-detikjabar-minuman-2022
--       fe-01-gleaner-emancipation-cookout-2012
--       fr-01-munchies-yangzhou-2016
--       hb-01-tombstone-epitaph-1896
--       jr-01-food-network-java-rice
--       kn-01-ihchina-viii-160
--       ml-01-cbc-maghmour
--       or-02-golden-rule-cookbook-1908
--       qf-01-gambero-rosso-classic-pizzas-2022
--       sw-01-nationaal-archief-beirut-1950
--       sd-02-culture-trip-bosnian-dishes
--       sd-01-index-hr-sogan-dolma
--       sl-03-turabi-turkish-cookery-book-1864
--       yy-01-wong-vibrant-hong-kong-table-2024
--
-- WHAT IT DOES NOT SAY
-- --------------------
-- No place is called the origin. "Earliest documentation" is the oldest text
-- READ HERE, which is not an invention. No pin and no cuisine changes.
--
-- THREE PLACES CHANGE: bulgur goes from Lebanon to Aleppo's Syria, stuffed
-- leaves from the Ottoman Empire to Turkey and Syria, yin yang fried rice from
-- China to Hong Kong. Sogan-dolma gets Bosnia and Herzegovina beside Turkey.
--
-- ONE TEXT: the page of fried rice said as a fact that the dish developed in
-- the Sui dynasty. The source calls it a legend. Two sentences change.
--
-- LEFT OUT: butter chicken (a court case), and ayam pansuh, bakso, banh mi and
-- baba ganoush, whose sources come with their bundles.
--
-- Rollback: db/migrations/rollback/gus-283-places-with-a-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  -- THE GUARD: the seventeen unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('25220be6-af21-453c-9dad-c65564c6e9b6', 'a808a7d5-6190-4a52-b89d-a46cd3014819', '9e9a6e66-0150-45f3-8acf-2cdcd3840617', '1b8bb625-e8e0-4c4c-b4b6-bf1c3114c2e3', 'eeb85dd7-e8a3-4a46-8f19-4ba687028e15', '64148907-b52c-40b9-b6a8-17c79b11c797', '7fdf0cae-284c-40de-879c-017e38d3dc26', '80d11f43-a03c-4941-a3a9-b1007571b705', 'd0595c8e-9e98-4124-b0a0-add826f20fde', '8a961600-5e5c-43ac-9183-4d543a7715c3', '821fc0d0-0d1d-45f1-b153-6ad18f52bc4b', '2464afd2-ce9f-444d-9500-26ecd34f7014', '8c54baf5-f0d8-4c30-bb46-6735b3e9cfe7', 'de813391-2b36-4354-9287-f61e1c406e5d', 'a8acb4f1-ce54-4be6-99b5-fc01a876c1b5', '5899635a-b01a-4c46-ae8a-98c304b977af', 'df457ccb-3426-4e8d-b2b1-c4feba7546de')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-283: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 17 THEN
    RAISE EXCEPTION 'gus-283: found % of the seventeen live rows', v_n;
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  IF (SELECT count(*) FROM public.geo_entities WHERE iso_code IN ('BA','CN','HK','ID','IT','JM','LB','PH','SY','TR','US') AND entity_type = 'country') <> 11 THEN
    RAISE EXCEPTION 'gus-283: a place it needs is missing';
  END IF;

  -- 1. The new sources.
  INSERT INTO public.sources
    (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class)
  VALUES
    ('58f44618-8952-5659-8698-909e6acee34a', 'government', 'Peraturan Gubernur DKI Jakarta No. 11 Tahun 2017 tentang Ikon Budaya Betawi', NULL, 2017, 'Pemerintah Provinsi DKI Jakarta', 'https://peraturan.bpk.go.id/Details/61138/pergub-prov-dki-jakarta-no-11-tahun-2017',
     'Peraturan Gubernur Provinsi DKI Jakarta Nomor 11 Tahun 2017 tentang Ikon Budaya Betawi, art. 1 (2).', 'id', 'S1'),
    ('b57ed74b-25b3-52bf-9d64-90240b19af8e', 'book', 'The Natural History of Aleppo', ARRAY['Alexander Russell'], 1756, 'London', 'https://archive.org/details/b3041085x',
     'Russell, Alexander. The Natural History of Aleppo. London, 1756.', 'en', 'S1'),
    ('6b7e6a79-6b7a-57b9-8883-d9e573fbae7d', 'book', 'New York’s Chinatown', ARRAY['Louis J. Beck'], 1898, 'New York', 'https://archive.org/details/newyorkschinato00beckgoog',
     'Beck, Louis J. New York’s Chinatown. New York, 1898, pp. 49–51.', 'en', 'S1'),
    ('ea2d60fb-5de9-5a79-a653-d4090fb6122a', 'web', 'Evolution of Chinese Noodles in NYC: A Tale of Immigration and Adaptation', ARRAY['Dylan Frank'], NULL, 'Emory University', 'https://scholarblogs.emory.edu/noodles/?p=895',
     'Frank, Dylan. “Evolution of Chinese Noodles in NYC: A Tale of Immigration and Adaptation.” Course page, Emory University.', 'en', 'S5'),
    ('954d9272-ff3c-5ac3-83f2-7b179fa1a7ec', 'web', 'Ini Lho Singkatan Kuliner-Kuliner di Indonesia', NULL, 2018, 'Good News From Indonesia', 'https://www.goodnewsfromindonesia.id/2018/06/28/ini-lho-singkatan-kuliner-kuliner-di-indonesia',
     '“Ini Lho Singkatan Kuliner-Kuliner di Indonesia.” Good News From Indonesia, 28 June 2018.', 'id', 'S5'),
    ('a83e40b1-1e2d-576a-8be9-b56fc825d295', 'web', '8 Minuman Khas Jawa Barat Paling Populer', ARRAY['Tya Eka Yulianti'], 2022, 'detikJabar', 'https://www.detik.com/jabar/kuliner/d-6008859/8-minuman-khas-jawa-barat-paling-populer',
     'Yulianti, Tya Eka. “8 Minuman Khas Jawa Barat Paling Populer.” detikJabar, 30 March 2022.', 'id', 'S5'),
    ('eaf53527-b55d-5e68-b14f-d3829d2edd04', 'article', 'Emancipation Cookout', ARRAY['Heather Little-White'], 2012, 'The Gleaner (Kingston)', 'https://past.jamaica-gleaner.com/gleaner/20120726/cook/cook4.html',
     'Little-White, Heather. “Emancipation Cookout.” The Gleaner, Kingston, 26 July 2012.', 'en', 'S5'),
    ('67f1eaf7-5e39-521d-afb0-786efecf886e', 'article', 'The Highs and Lows of China’s Fried Rice Capital', ARRAY['Clarissa Wei'], 2016, 'Munchies (Vice)', 'https://munchies.vice.com/en/articles/the-highs-and-lows-of-chinas-fried-rice-capital',
     'Wei, Clarissa. “The Highs and Lows of China’s Fried Rice Capital.” Munchies, Vice, January 2016.', 'en', 'S5'),
    ('0da7d98f-6675-577e-b9b5-353b3a962b45', 'article', 'Tombstone Epitaph, 6 September 1896', NULL, 1896, 'Tombstone Epitaph', 'https://archive.org/details/per_tombstone-epitaph_1896-09',
     'Tombstone Epitaph, 6 September 1896, p. 3.', 'en', 'S1'),
    ('2fe65786-5d7b-5838-aff9-10152a5f05f7', 'web', 'Java Rice', ARRAY['Richmond Flores'], NULL, 'Food Network Kitchen', 'https://www.foodnetwork.com/recipes/food-network-kitchen/java-rice-19788589',
     'Flores, Richmond, for Food Network Kitchen. “Java Rice.”', 'en', 'S4'),
    ('9da3781a-0cd0-54a7-933a-07735c91fc2b', 'government', '龙须拉面和刀削面制作技艺', NULL, 2008, '中国非物质文化遗产网', 'https://www.ihchina.cn/project_details/14642/',
     'National list of intangible cultural heritage of China, no. Ⅷ-160, second batch, 2008, Shanxi.', 'zh', 'S1'),
    ('de9a1b88-b463-5017-9e3f-cc2be906b1c6', 'web', 'Lebanese moussaka: A vegan dish starring tender caramelized eggplant', ARRAY['Amina Al-Saigh'], NULL, 'CBC Life', 'https://amp.cbc.ca/lite/story/1.7128195',
     'Al-Saigh, Amina. “Lebanese moussaka: A vegan dish starring tender caramelized eggplant.” CBC Life.', 'en', 'S4'),
    ('5df6b53b-e5a0-5c76-9f47-6301c62e624d', 'book', 'The Golden Rule Cookbook', ARRAY['M. R. L. Sharpe'], 1908, 'Cambridge, Mass.', 'https://archive.org/details/b21539686',
     'Sharpe, M. R. L. The Golden Rule Cookbook: Six Hundred Recipes for Meatless Dishes. Cambridge, Mass., 1908.', 'en', 'S1'),
    ('5656e49d-47fa-5ab5-bfe4-c06dc466a046', 'article', 'Pizza: how classic pizzas most loved by Italians were born', ARRAY['Michela Becchi'], 2022, 'Gambero Rosso International', 'https://www.gamberorossointernational.com/?p=398165',
     'Becchi, Michela. “Pizza: how classic pizzas most loved by Italians were born.” Gambero Rosso International, 12 August 2022.', 'en', 'S5'),
    ('a63cac78-4979-55c6-b44c-402fdec92f15', 'archive', 'Restauranthouder bij zijn shoarma spit', ARRAY['Willem van de Poll'], 1950, 'Nationaal Archief', 'https://commons.wikimedia.org/wiki/File:Restauranthouder_bij_zijn_shoarma_spit,_Bestanddeelnr_255-6509.jpg',
     'Van de Poll, Willem. “Restauranthouder bij zijn shoarma spit.” Beirut, 1950. Nationaal Archief, 255-6509.', 'nl', 'S1'),
    ('9e1ca2b9-dcd7-5937-954e-b9c521787af3', 'web', 'Traditional Bosnian Dishes You Need to Try', NULL, NULL, 'Culture Trip', 'https://theculturetrip.com/europe/bosnia-herzegovina/articles/10-traditional-bosnian-dishes-you-need-to-try',
     '“Traditional Bosnian Dishes You Need to Try.” Culture Trip.', 'en', 'S5'),
    ('a6499bbf-9e84-53e8-bce6-757b41e6d83c', 'web', 'Jeste li čuli za sogan dolmu? Turci ju obožavaju - baš kao i sarmu', NULL, NULL, 'Index.hr', 'https://www.index.hr/food/clanak/ako-volite-sarmu-morate-probati-jos-jedan-turski-i-bosanski-specijalitet/2726859.aspx',
     '“Jeste li čuli za sogan dolmu?” Index.hr.', 'hr', 'S5'),
    ('5bfe3615-29e6-525b-b54f-4ac50abce689', 'book', 'Turkish Cookery Book', ARRAY['Turabi Efendi'], 1864, 'London', 'https://archive.org/details/b21527830',
     'Turabi Efendi. Turkish Cookery Book. London, 1864, nos. 111 and 115.', 'en', 'S1'),
    ('26ffce19-97f1-5a0a-9ce3-d6cffa1dc5d9', 'book', 'Vibrant Hong Kong Table', ARRAY['Christine Wong'], 2024, NULL, 'https://app.ckbk.com/recipe/vibr19912c03s001r016/yin-yang-fried-rice',
     'Wong, Christine. Vibrant Hong Kong Table. 2024, “Yin Yang Fried Rice.” Introduction read on ckbk.', 'en', 'S4')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 2. Withdraw the unsourced rows. Nothing about them is erased.
  UPDATE public.dish_place_associations SET publication_state = 'withdrawn', updated_at = now()
   WHERE id IN ('25220be6-af21-453c-9dad-c65564c6e9b6', 'a808a7d5-6190-4a52-b89d-a46cd3014819', '9e9a6e66-0150-45f3-8acf-2cdcd3840617', '1b8bb625-e8e0-4c4c-b4b6-bf1c3114c2e3', 'eeb85dd7-e8a3-4a46-8f19-4ba687028e15', '64148907-b52c-40b9-b6a8-17c79b11c797', '7fdf0cae-284c-40de-879c-017e38d3dc26', '80d11f43-a03c-4941-a3a9-b1007571b705', 'd0595c8e-9e98-4124-b0a0-add826f20fde', '8a961600-5e5c-43ac-9183-4d543a7715c3', '821fc0d0-0d1d-45f1-b153-6ad18f52bc4b', '2464afd2-ce9f-444d-9500-26ecd34f7014', '8c54baf5-f0d8-4c30-bb46-6735b3e9cfe7', 'de813391-2b36-4354-9287-f61e1c406e5d', 'a8acb4f1-ce54-4be6-99b5-fc01a876c1b5', '5899635a-b01a-4c46-ae8a-98c304b977af', 'df457ccb-3426-4e8d-b2b1-c4feba7546de')
     AND publication_state = 'published';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. The places, each with its source.
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state)
  VALUES
    ('8832c42e-c8dd-5824-b484-6d2fcb785df2', '097a1f0b-1fa7-4e03-b863-5b31807bf539', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'A rule of the governor of Jakarta of 2017 lists it among the eight icons of Betawi culture.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('b8797e29-4a8d-5432-a0b0-07b638026f88', '6a2a7c80-ee76-4f21-9146-6a4590db8ff5', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'SY' AND entity_type = 'country'),
     'The oldest text read for this page is Alexander Russell’s book on Aleppo of 1756: wheat boiled, bruised in a mill and dried.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('e42438a7-87f7-5ffd-956f-6696311831cc', '3f8131d4-2297-460d-b98f-66113cf9c054', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'US' AND entity_type = 'country'),
     'The oldest text read for this page is a menu in a book on New York’s Chinatown of 1898: fried noodles, fifty cents a dish.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('953788be-727f-5a64-9a1d-c20c0a2d6708', '3f8131d4-2297-460d-b98f-66113cf9c054', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CN' AND entity_type = 'country'),
     'A course page of Emory University compares it with the stir-fried noodles of Guangdong.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('f876bf5e-04c4-54c6-8310-152d49b967ac', '58c77fb2-8c11-40c5-8dcc-b878117f4621', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'An Indonesian magazine says that it is often found in Bandung. Another one says that it comes from Cirebon.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('39d87d10-828e-5351-a64d-dad02ffa828c', '7691b9a4-c913-40b1-84aa-d4a8a4466fa8', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country'),
     'A news site for West Java calls it a drink from Garut.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('eaeb7008-c9b7-5780-a562-473f03113e98', '2d5f7485-2e96-4a10-98a5-7584e6afedb8', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'JM' AND entity_type = 'country'),
     'The Gleaner of Kingston writes that it began at Hellshire Beach, in St Catherine.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('ef7d5f54-592c-5f67-9e7b-4fcff12b258b', 'db5e7007-3a9c-40a3-bb46-6923ebe3038c', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CN' AND entity_type = 'country'),
     'A report from Yangzhou tells the legend of Emperor Yang of the Sui dynasty and adds that the history remains vague.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('aa5447ae-2e30-57f2-9e12-7ba9ed18b229', '3295bf34-bf16-43c7-a898-16ea2c321517', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'US' AND entity_type = 'country'),
     'The oldest text read for this page that names the sandwich is a newspaper from Tombstone, Arizona, of 1896.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('3a223e3f-9237-5a0b-85d0-c4fe34d71cd1', 'cc75f485-6dbb-4b66-9dc0-b9fce2074112', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PH' AND entity_type = 'country'),
     'Food Network Kitchen says that this yellow rice is originally Filipino, whatever its name says.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('f50a2539-c3ac-5e5e-86de-043e12c36351', 'ade15dba-5ba7-4364-ad56-79739c34b172', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CN' AND entity_type = 'country'),
     'China’s national list of intangible heritage has the craft since 2008, entered by Shanxi.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('0d6d7805-28b6-58dc-ab58-8b06badcb84f', '5109b962-c483-47b9-92d0-837768b39509', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'LB' AND entity_type = 'country'),
     'A Canadian cook of the CBC describes it as Lebanese, under the name maghmour.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('e2b72ea0-6d5f-50f8-97cf-c5a85822421a', '2856c659-8d1a-41fb-857f-72959ba4460b', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'US' AND entity_type = 'country'),
     'A cookbook printed in Cambridge, Massachusetts, in 1908 fries the rings until crisp and calls them French fried onions.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('d69a3a4d-58b7-5b9a-9098-d9748ad2b1dd', 'ff249384-6aa2-4383-8714-bc46653324dd', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IT' AND entity_type = 'country'),
     'The Italian food magazine Gambero Rosso counts it among the classic pizzas that Italians love most.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('034f99cc-f7b3-5b78-977c-59465e94e3d1', 'ef91c8d4-41a2-478a-8d9a-a34a73a5c05d', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'LB' AND entity_type = 'country'),
     'A photograph of 1950 in the Dutch national archive shows a restaurant keeper in Beirut at his shawarma spit.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('dc218c91-7c3f-5f5b-b8f6-29d1a19d83e7', '613854a6-d989-44e7-b03f-01ca1ee6feec', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'BA' AND entity_type = 'country'),
     'A travel guide calls it a speciality of Mostar.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('ed7e443d-2b74-56c4-8e4d-fa1c17920649', '613854a6-d989-44e7-b03f-01ca1ee6feec', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TR' AND entity_type = 'country'),
     'A Croatian news site writes that it comes from Turkey and has long been part of Bosnian cooking.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('9938d9b9-1662-5031-8f92-3b4f48724378', 'e20bd95b-4982-4b10-9955-15e74651f949', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TR' AND entity_type = 'country'),
     'A Turkish cookbook printed in London in 1864 fills young vine leaves with rice, onions and mint.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('24f7ffde-7cd2-5464-8870-7caff64df255', 'e20bd95b-4982-4b10-9955-15e74651f949', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'SY' AND entity_type = 'country'),
     'In Aleppo in 1756, Alexander Russell saw rice and minced meat wrapped in vine leaves, beet and borage.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('c428a2a5-5a00-5654-aacd-cdfe6a4ed660', '6c0d8b87-7d1d-4611-8acc-6bfae27ec727', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'HK' AND entity_type = 'country'),
     'A Hong Kong cookbook of 2024 says that it is popular at wedding banquets.', 'editorial', 'evidenced', 'completed', 'accepted', 'published')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
  VALUES
    ('8832c42e-c8dd-5824-b484-6d2fcb785df2', '58f44618-8952-5659-8698-909e6acee34a', 'h. Bir Pletok.', true),
    ('b8797e29-4a8d-5432-a0b0-07b638026f88', 'b57ed74b-25b3-52bf-9d64-90240b19af8e', 'Burgle is wheat boiled, then bruised by a mill', true),
    ('e42438a7-87f7-5ffd-956f-6696311831cc', '6b7e6a79-6b7a-57b9-8883-d9e573fbae7d', 'Chow Mean — (Fried Noodles)', true),
    ('953788be-727f-5a64-9a1d-c20c0a2d6708', 'ea2d60fb-5de9-5a79-a653-d4090fb6122a', 'chow mein is similar to versions of stir-fried noodle dishes from Guangdong Province in China', true),
    ('f876bf5e-04c4-54c6-8310-152d49b967ac', '954d9272-ff3c-5ac3-83f2-7b179fa1a7ec', 'Minuman ini sering ditemui di Bandung, Jawa Barat.', true),
    ('39d87d10-828e-5351-a64d-dad02ffa828c', 'a83e40b1-1e2d-576a-8be9-b56fc825d295', 'Minuman segar khas Garut ini punya banyak penggemar.', true),
    ('eaeb7008-c9b7-5780-a562-473f03113e98', 'eaf53527-b55d-5e68-b14f-d3829d2edd04', 'a sweetened, cornmeal fried dumpling originated in Hellshire Beach, St Catherine', true),
    ('ef7d5f54-592c-5f67-9e7b-4fcff12b258b', '67f1eaf7-5e39-521d-afb0-786efecf886e', 'According to local Chinese legend, the dish was a favorite of Emperor Yang of the Sui Dynasty.', true),
    ('aa5447ae-2e30-57f2-9e12-7ba9ed18b229', '0da7d98f-6675-577e-b9b5-353b3a962b45', 'weiner- wurst, hamburger sandwiches, hot cakes', true),
    ('3a223e3f-9237-5a0b-85d0-c4fe34d71cd1', '2fe65786-5d7b-5838-aff9-10152a5f05f7', 'this style of yellow rice is proudly and originally Filipino', true),
    ('f50a2539-c3ac-5e5e-86de-043e12c36351', '9da3781a-0cd0-54a7-933a-07735c91fc2b', '所属地区：山西省', true),
    ('0d6d7805-28b6-58dc-ab58-8b06badcb84f', 'de9a1b88-b463-5017-9e3f-cc2be906b1c6', 'Maghmour is a Lebanese moussaka', true),
    ('e2b72ea0-6d5f-50f8-97cf-c5a85822421a', '5df6b53b-e5a0-5c76-9f47-6301c62e624d', 'then separate the slices into rings', true),
    ('d69a3a4d-58b7-5b9a-9098-d9748ad2b1dd', '5656e49d-47fa-5ab5-bfe4-c06dc466a046', 'the "Quattro Formaggi" is a must', true),
    ('034f99cc-f7b3-5b78-977c-59465e94e3d1', 'a63cac78-4979-55c6-b44c-402fdec92f15', 'Restauranthouder bij zijn shoarma spit. Datum : 1950. Locatie : Beiroet, Libanon.', true),
    ('dc218c91-7c3f-5f5b-b8f6-29d1a19d83e7', '9e1ca2b9-dcd7-5937-954e-b9c521787af3', 'In Mostar, a regional speciality is the Sogan Dolma', true),
    ('ed7e443d-2b74-56c4-8e4d-fa1c17920649', 'a6499bbf-9e84-53e8-bce6-757b41e6d83c', 'dolma jelo je koje potječe iz Turske', true),
    ('9938d9b9-1662-5031-8f92-3b4f48724378', '5bfe3615-29e6-525b-b54f-4ac50abce689', 'no. 111: Procure seven or eight dozens of young vine leaves', true),
    ('24f7ffde-7cd2-5464-8870-7caff64df255', 'b57ed74b-25b3-52bf-9d64-90240b19af8e', 'p. 106: Rice, and minced meat, wrapped up in vine-leaves', true),
    ('c428a2a5-5a00-5654-aacd-cdfe6a4ed660', '26ffce19-97f1-5a0a-9ce3-d6cffa1dc5d9', 'this dish is popular at wedding banquets', true)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 4. THE TEXT of fried rice. The page keeps it in the two columns alone.
  IF EXISTS (SELECT 1 FROM public.description_sentences WHERE dish_id = 'db5e7007-3a9c-40a3-bb46-6923ebe3038c') THEN
    RAISE EXCEPTION 'gus-283: fried rice has sentence rows now; this file does not know them';
  END IF;
  UPDATE public.dishes SET short_description = 'A Chinese rice dish made by stir-frying cooked rice in a wok or frying pan, usually with eggs, vegetables, seafood, or meat. A legend links it to the Sui emperor Yang and the city of Yangzhou, but its beginnings are not known. It spread through Chinese migration.',
         long_description = 'It is often eaten as a main dish or as an accompaniment to another dish. Fried rice is a popular component of East Asian, Southeast Asian, South Asian and American Chinese cuisines. As a homemade dish, fried rice is typically made with ingredients left over from other dishes, leading to countless variations. A legend says that Emperor Yang of the Sui dynasty brought it to Yangzhou; others point to Guangzhou. Its history remains vague. It spread across the world through the migration of the Chinese diaspora.'
   WHERE id = 'db5e7007-3a9c-40a3-bb46-6923ebe3038c'
     AND short_description = 'A Chinese rice dish made by stir-frying cooked rice in a wok or frying pan, usually with eggs, vegetables, seafood, or meat. It developed during the Sui dynasty and spread through Chinese migration.'
     AND long_description = 'It is often eaten as a main dish or as an accompaniment to another dish. Fried rice is a popular component of East Asian, Southeast Asian, South Asian and American Chinese cuisines. As a homemade dish, fried rice is typically made with ingredients left over from other dishes, leading to countless variations. Fried rice first developed during the Sui dynasty in China and later spread across the world through the migration of the Chinese diaspora.';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (SELECT dish_id FROM public.dish_place_associations WHERE id IN ('8832c42e-c8dd-5824-b484-6d2fcb785df2', 'b8797e29-4a8d-5432-a0b0-07b638026f88', 'e42438a7-87f7-5ffd-956f-6696311831cc', '953788be-727f-5a64-9a1d-c20c0a2d6708', 'f876bf5e-04c4-54c6-8310-152d49b967ac', '39d87d10-828e-5351-a64d-dad02ffa828c', 'eaeb7008-c9b7-5780-a562-473f03113e98', 'ef7d5f54-592c-5f67-9e7b-4fcff12b258b', 'aa5447ae-2e30-57f2-9e12-7ba9ed18b229', '3a223e3f-9237-5a0b-85d0-c4fe34d71cd1', 'f50a2539-c3ac-5e5e-86de-043e12c36351', '0d6d7805-28b6-58dc-ab58-8b06badcb84f', 'e2b72ea0-6d5f-50f8-97cf-c5a85822421a', 'd69a3a4d-58b7-5b9a-9098-d9748ad2b1dd', '034f99cc-f7b3-5b78-977c-59465e94e3d1', 'dc218c91-7c3f-5f5b-b8f6-29d1a19d83e7', 'ed7e443d-2b74-56c4-8e4d-fa1c17920649', '9938d9b9-1662-5031-8f92-3b4f48724378', '24f7ffde-7cd2-5464-8870-7caff64df255', 'c428a2a5-5a00-5654-aacd-cdfe6a4ed660'));
  END IF;
  RAISE NOTICE 'gus-283: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF EXISTS (SELECT 1 FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
              WHERE a.id IN ('25220be6-af21-453c-9dad-c65564c6e9b6', 'a808a7d5-6190-4a52-b89d-a46cd3014819', '9e9a6e66-0150-45f3-8acf-2cdcd3840617', '1b8bb625-e8e0-4c4c-b4b6-bf1c3114c2e3', 'eeb85dd7-e8a3-4a46-8f19-4ba687028e15', '64148907-b52c-40b9-b6a8-17c79b11c797', '7fdf0cae-284c-40de-879c-017e38d3dc26', '80d11f43-a03c-4941-a3a9-b1007571b705', 'd0595c8e-9e98-4124-b0a0-add826f20fde', '8a961600-5e5c-43ac-9183-4d543a7715c3', '821fc0d0-0d1d-45f1-b153-6ad18f52bc4b', '2464afd2-ce9f-444d-9500-26ecd34f7014', '8c54baf5-f0d8-4c30-bb46-6735b3e9cfe7', 'de813391-2b36-4354-9287-f61e1c406e5d', 'a8acb4f1-ce54-4be6-99b5-fc01a876c1b5', '5899635a-b01a-4c46-ae8a-98c304b977af', 'df457ccb-3426-4e8d-b2b1-c4feba7546de') AND v.id = a.id) THEN
    RAISE EXCEPTION 'P1: an unsourced row is still visible';
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_n FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
   WHERE a.id IN ('8832c42e-c8dd-5824-b484-6d2fcb785df2', 'b8797e29-4a8d-5432-a0b0-07b638026f88', 'e42438a7-87f7-5ffd-956f-6696311831cc', '953788be-727f-5a64-9a1d-c20c0a2d6708', 'f876bf5e-04c4-54c6-8310-152d49b967ac', '39d87d10-828e-5351-a64d-dad02ffa828c', 'eaeb7008-c9b7-5780-a562-473f03113e98', 'ef7d5f54-592c-5f67-9e7b-4fcff12b258b', 'aa5447ae-2e30-57f2-9e12-7ba9ed18b229', '3a223e3f-9237-5a0b-85d0-c4fe34d71cd1', 'f50a2539-c3ac-5e5e-86de-043e12c36351', '0d6d7805-28b6-58dc-ab58-8b06badcb84f', 'e2b72ea0-6d5f-50f8-97cf-c5a85822421a', 'd69a3a4d-58b7-5b9a-9098-d9748ad2b1dd', '034f99cc-f7b3-5b78-977c-59465e94e3d1', 'dc218c91-7c3f-5f5b-b8f6-29d1a19d83e7', 'ed7e443d-2b74-56c4-8e4d-fa1c17920649', '9938d9b9-1662-5031-8f92-3b4f48724378', '24f7ffde-7cd2-5464-8870-7caff64df255', 'c428a2a5-5a00-5654-aacd-cdfe6a4ed660') AND v.id = a.id
     AND EXISTS (SELECT 1 FROM public.association_sources s JOIN public.sources src ON src.id = s.source_id
                  WHERE s.association_id = a.id AND src.source_class IN ('S1','S2','S3','S4','S5'));
  IF v_n <> 20 THEN RAISE EXCEPTION 'P2: % of 20 sourced places are visible', v_n; END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations
              WHERE id IN ('8832c42e-c8dd-5824-b484-6d2fcb785df2', 'b8797e29-4a8d-5432-a0b0-07b638026f88', 'e42438a7-87f7-5ffd-956f-6696311831cc', '953788be-727f-5a64-9a1d-c20c0a2d6708', 'f876bf5e-04c4-54c6-8310-152d49b967ac', '39d87d10-828e-5351-a64d-dad02ffa828c', 'eaeb7008-c9b7-5780-a562-473f03113e98', 'ef7d5f54-592c-5f67-9e7b-4fcff12b258b', 'aa5447ae-2e30-57f2-9e12-7ba9ed18b229', '3a223e3f-9237-5a0b-85d0-c4fe34d71cd1', 'f50a2539-c3ac-5e5e-86de-043e12c36351', '0d6d7805-28b6-58dc-ab58-8b06badcb84f', 'e2b72ea0-6d5f-50f8-97cf-c5a85822421a', 'd69a3a4d-58b7-5b9a-9098-d9748ad2b1dd', '034f99cc-f7b3-5b78-977c-59465e94e3d1', 'dc218c91-7c3f-5f5b-b8f6-29d1a19d83e7', 'ed7e443d-2b74-56c4-8e4d-fa1c17920649', '9938d9b9-1662-5031-8f92-3b4f48724378', '24f7ffde-7cd2-5464-8870-7caff64df255', 'c428a2a5-5a00-5654-aacd-cdfe6a4ed660') AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P3: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'db5e7007-3a9c-40a3-bb46-6923ebe3038c'
                  AND short_description = 'A Chinese rice dish made by stir-frying cooked rice in a wok or frying pan, usually with eggs, vegetables, seafood, or meat. A legend links it to the Sui emperor Yang and the city of Yangzhou, but its beginnings are not known. It spread through Chinese migration.'
                  AND long_description = 'It is often eaten as a main dish or as an accompaniment to another dish. Fried rice is a popular component of East Asian, Southeast Asian, South Asian and American Chinese cuisines. As a homemade dish, fried rice is typically made with ingredients left over from other dishes, leading to countless variations. A legend says that Emperor Yang of the Sui dynasty brought it to Yangzhou; others point to Guangzhou. Its history remains vague. It spread across the world through the migration of the Chinese diaspora.') THEN
    RAISE EXCEPTION 'P4: the text of fried rice was edited; not the one I know';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS283_PLACES_WITH_A_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
