-- gus-285: three pages say how sure their history is.
--
-- THE DEFECT
-- ----------
--   * menemen: "Its name originates from Menemen, a small town in İzmir
--     Province." A Turkish columnist looked for years and found no answer.
--   * biryani-hyderabadi: "taken by the Mughals in the 1630s". The Qutb Shahis
--     ruled Hyderabad until 1687. No source read here has the story of "the first
--     Nizam's chef"; the one that has a tale tells of Aurangzeb's governor.
--   * gado-gado: the choice of 2018 is right but had no source, and "Betawi in
--     origin" had none at all. The oldest mention read here is from Batavia, 1873.
--
-- WHAT CHANGES
-- ------------
--   * Six sentence rows and four texts, two new sources, six citations with a
--     quote. No sentence row comes or goes. (The long text of menemen has no
--     sentence rows; it is changed in the column only.)
--   * The second first line of menemen, which said the first one again.
--   * Four more sources are used by their address: two newspaper articles that
--     are on live, the newspaper of 1873 from
--     gus-276 and the column by Murat Bardakçı from gus-282 (#688 goes first).
--
-- Rollback: db/migrations/rollback/gus-285-history-with-a-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_bhp uuid;
  v_bhs uuid;
  v_bat uuid;
  v_bar uuid;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('dc2078a6-1389-4a0b-99c7-61e62f639342', 'e3187604-124a-4fac-824f-87ed42f3bed9', '6226947d-ae6a-56a8-89fc-5a8d20f9acea');
  -- The seed of CI has one of them under its live id, so a count alone is not enough.
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'dc2078a6-1389-4a0b-99c7-61e62f639342') THEN
    RAISE NOTICE 'gus-285: the live menemen is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 3 THEN
    RAISE EXCEPTION 'gus-285: found % of the three dishes', v_n;
  END IF;

  CREATE TEMP TABLE gus285_s (id uuid PRIMARY KEY, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus285_s VALUES
    ('1eaaf2c7-e417-4710-81c0-7f256495ffc5', $gus285$A Turkish breakfast dish of eggs, tomato, green peppers, and ground black and red pepper cooked in olive oil, commonly served with bread and sometimes made with onions.$gus285$, $gus285$Bread goes with it.$gus285$),
    ('4c3af597-e9d1-4782-9547-cd287ff95155', $gus285$Hyderabad was taken by the Mughals in the 1630s and later governed by the Nizams, and the kitchen bearing their name mixes Mughlai practice with local Deccani and Telangana flavours. $gus285$, $gus285$The Qutb Shahis, linked by one account to migrants from Persia, ruled there until 1687; later came the Nizams, and a cookbook from their time holds nearly two dozen biryanis. $gus285$),
    ('cb5c2d8e-0562-4c98-b316-061a23ed9b4a', $gus285$Alongside the story of the first Nizam's chef runs a trail to Persian pilafs brought by Arab traders.$gus285$, $gus285$One tale has the dish begin when the emperor Aurangzeb sent Nizam-ul-Mulk to rule Hyderabad; the oldest recipe read here, by a writer from the Deccan, is in a book of 1832.$gus285$),
    ('bcc80cd1-b3f5-4aad-9d23-71b1512fd044', $gus285$Gado-gado is an Indonesian salad, in the Betawi and broader Indonesian sense, of raw, slightly boiled, blanched, or steamed vegetables together with hard-boiled eggs, boiled potato, fried tofu and tempeh, and sliced lontong (compressed rice cake wrapped in a banana leaf), dressed with a peanut sauce. $gus285$, $gus285$Gado-gado is an Indonesian salad of raw, blanched or steamed vegetables with hard-boiled eggs, boiled potato, fried tofu and tempeh, and sliced lontong (compressed rice cake wrapped in a banana leaf), dressed with a peanut sauce. $gus285$),
    ('3bc1bc5b-1895-4280-a9b2-8ea96481c1a5', $gus285$In 2018, the Indonesian government promoted gado-gado as one of five national dishes of Indonesia, alongside soto, sate, nasi goreng, and rendang. $gus285$, $gus285$In 2018 the Indonesian Ministry of Tourism chose it as one of five national dishes, with soto, sate, nasi goreng and rendang. $gus285$),
    ('14d79420-0cdb-4930-a5e7-c0cd4f91f1c7', $gus285$The dish is Indonesian in its general form and specifically Betawi (the Jakarta region) in origin, and is found across the country with local variations.$gus285$, $gus285$The oldest mention read here is from Batavia, today Jakarta: in 1873, in a time of cholera, a newspaper there wanted the sellers of gado-gado kept away.$gus285$);
  CREATE TEMP TABLE gus285_c (dish uuid, field text, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus285_c VALUES
    ('dc2078a6-1389-4a0b-99c7-61e62f639342', 'short', $gus285$A Turkish breakfast of softly scrambled eggs cooked with tomatoes, green peppers, olive oil, and spices, sometimes enriched with onion, cheese, or sucuk. A Turkish breakfast dish of eggs, tomato, green peppers, and ground black and red pepper cooked in olive oil, commonly served with bread and sometimes made with onions.$gus285$, $gus285$A Turkish breakfast of softly scrambled eggs cooked with tomatoes, green peppers, olive oil, and spices, sometimes enriched with onion, cheese, or sucuk. Bread goes with it.$gus285$),
    ('dc2078a6-1389-4a0b-99c7-61e62f639342', 'long', $gus285$Menemen is commonly eaten for breakfast and served with bread. Its name originates from Menemen, a small town in İzmir Province. Menemen may be made with onions, but the addition of onions is often debated and is more common when the dish is eaten as a main dish, rather than at breakfast.$gus285$, $gus285$Menemen is a breakfast dish, served with bread. Some cooks add onion and others will not hear of it. The dish shares its name with a small town in İzmir Province, but nobody has shown that it is named after the town: the Turkish columnist Murat Bardakçı searched for years and found no answer. He knows of one study, from 2004, which says that the word stood in a manuscript of the 18th century as “melemen”; it does not say which manuscript.$gus285$),
    ('e3187604-124a-4fac-824f-87ed42f3bed9', 'long', $gus285$It is built around sealing a pot and letting steam do the work. The base is long-grain basmati rice with meat — goat mostly, though chicken and beef appear — plus dahi, fried onion and ghee. The spices run long: cinnamon, cloves, cardamom, bay leaves, nutmeg, mace flower, star anise, garam masala, lemon and saffron.

In the kachchi, or raw, method, meat is marinated overnight in spices, soaked in curd, set at the bottom of a wide degh, covered with fragrant rice, and the handi sealed with dough for the dum cooking. Getting the meat right without drying it or leaving it underdone asks for careful control of heat and time. The pakki method cooks the meat first, then layers it with rice; a vegetable version works the same way.

Its own history is not settled. Hyderabad was taken by the Mughals in the 1630s and later governed by the Nizams, and the kitchen bearing their name mixes Mughlai practice with local Deccani and Telangana flavours. Alongside the story of the first Nizam's chef runs a trail to Persian pilafs brought by Arab traders.$gus285$, $gus285$It is built around sealing a pot and letting steam do the work. The base is long-grain basmati rice with meat — goat mostly, though chicken and beef appear — plus dahi, fried onion and ghee. The spices run long: cinnamon, cloves, cardamom, bay leaves, nutmeg, mace flower, star anise, garam masala, lemon and saffron.

In the kachchi, or raw, method, meat is marinated overnight in spices, soaked in curd, set at the bottom of a wide degh, covered with fragrant rice, and the handi sealed with dough for the dum cooking. Getting the meat right without drying it or leaving it underdone asks for careful control of heat and time. The pakki method cooks the meat first, then layers it with rice; a vegetable version works the same way.

Its own history is not settled. The Qutb Shahis, linked by one account to migrants from Persia, ruled there until 1687; later came the Nizams, and a cookbook from their time holds nearly two dozen biryanis. One tale has the dish begin when the emperor Aurangzeb sent Nizam-ul-Mulk to rule Hyderabad; the oldest recipe read here, by a writer from the Deccan, is in a book of 1832.$gus285$),
    ('6226947d-ae6a-56a8-89fc-5a8d20f9acea', 'long', $gus285$Gado-gado is an Indonesian salad, in the Betawi and broader Indonesian sense, of raw, slightly boiled, blanched, or steamed vegetables together with hard-boiled eggs, boiled potato, fried tofu and tempeh, and sliced lontong (compressed rice cake wrapped in a banana leaf), dressed with a peanut sauce. In 2018, the Indonesian government promoted gado-gado as one of five national dishes of Indonesia, alongside soto, sate, nasi goreng, and rendang. The dish is Indonesian in its general form and specifically Betawi (the Jakarta region) in origin, and is found across the country with local variations.$gus285$, $gus285$Gado-gado is an Indonesian salad of raw, blanched or steamed vegetables with hard-boiled eggs, boiled potato, fried tofu and tempeh, and sliced lontong (compressed rice cake wrapped in a banana leaf), dressed with a peanut sauce. In 2018 the Indonesian Ministry of Tourism chose it as one of five national dishes, with soto, sate, nasi goreng and rendang. The oldest mention read here is from Batavia, today Jakarta: in 1873, in a time of cholera, a newspaper there wanted the sellers of gado-gado kept away.$gus285$);

  -- Everything must be as this file knows it BEFORE anything is written.
  IF (SELECT count(*) FROM gus285_s e JOIN public.description_sentences s ON s.id = e.id AND s.text IN (e.o, e.n)) <> 6
     OR (SELECT count(*) FROM gus285_c e JOIN public.dishes d ON d.id = e.dish
          WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END IN (e.o, e.n)) <> 4 THEN
    RAISE EXCEPTION 'gus-285: a text was edited; not the one I know';
  END IF;
  SELECT id INTO v_bhp FROM public.sources WHERE url = 'https://indianexpress.com/article/lifestyle/food-wine/paradise-gained-4819877/' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_bhs FROM public.sources WHERE url = 'https://www.thehindu.com/life-and-style/food/telangana-the-secret-ingredient-in-hyderabads-biryani/article67022913.ece' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_bat FROM public.sources WHERE url = 'https://resolver.kb.nl/resolve?urn=ddd:110534023:mpeg21:a0020' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_bar FROM public.sources WHERE url = 'https://www.haberturk.com/yazarlar/murat-bardakci/2118124-menemen-sozu-nereden-gelir-bilen-var-mi' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  IF v_bhp IS NULL
     OR v_bhs IS NULL
     OR v_bat IS NULL
     OR v_bar IS NULL THEN
    RAISE EXCEPTION 'gus-285: a source it needs is missing (are gus-276 and gus-282 applied?)';
  END IF;

  INSERT INTO public.sources (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class) VALUES
    ('e2a500d3-41a3-5522-bb01-44576fb9b20c', 'book', $gus285$Qanoon-e-Islam, or the Customs of the Moosulmans of India$gus285$, ARRAY[$gus285$Jaffur Shurreef$gus285$], 1832, $gus285$Parbury, Allen, and Co., London$gus285$, $gus285$https://archive.org/details/10250385bsb$gus285$, $gus285$Jaffur Shurreef. Qanoon-e-Islam, or the Customs of the Moosulmans of India. Translated by G. A. Herklots. London: Parbury, Allen, and Co., 1832.$gus285$, 'en', 'S1'),
    ('1a24b16f-a502-567d-aeb5-cbe2570a0e2c', 'article', $gus285$Tourism Ministry declares five dishes as national food$gus285$, NULL::text[], 2018, $gus285$The Jakarta Post$gus285$, $gus285$https://www.thejakartapost.com/travel/2018/09/20/tourism-ministry-declares-five-dishes-national-food.html$gus285$, $gus285$“Tourism Ministry declares five dishes as national food.” The Jakarta Post, 20 September 2018.$gus285$, 'en', 'S5')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.description_sentences s SET text = e.n FROM gus285_s e WHERE s.id = e.id AND s.text = e.o AND e.o <> e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.n, updated_at = now() FROM gus285_c e WHERE d.id = e.dish AND e.field = 'long' AND d.long_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.n, updated_at = now() FROM gus285_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('9a65a2e7-9c36-518e-a316-a040fe8bdd02', v_bar, 'dish', 'dc2078a6-1389-4a0b-99c7-61e62f639342', $gus285$That nobody knows where the name comes from, and the study of 2004.$gus285$, $gus285$HİÇ BİR YERDE BULAMADIM!$gus285$),
    ('82cab5bb-96bf-54c5-b847-f717101cd5f1', v_bhs, 'dish', 'e3187604-124a-4fac-824f-87ed42f3bed9', $gus285$The Qutb Shahis until 1687, and the cookbook from the time of the Nizams.$gus285$, $gus285$nearly two dozen biryani preparations of the Nizams$gus285$),
    ('0dc5b70d-1423-51e2-a65b-a8552fb1125e', v_bhp, 'dish', 'e3187604-124a-4fac-824f-87ed42f3bed9', $gus285$The tale of Aurangzeb and Nizam-ul-Mulk.$gus285$, $gus285$when Emperor Aurangzeb appointed Niza-ul-Mulk as the new ruler of Hyderabad$gus285$),
    ('1a9fdde4-8f94-5a0b-8956-389294601aec', 'e2a500d3-41a3-5522-bb01-44576fb9b20c', 'dish', 'e3187604-124a-4fac-824f-87ed42f3bed9', $gus285$The oldest recipe read here, 1832.$gus285$, $gus285$repeat the layers of meat, rice, spices, onions, and ghee as before$gus285$),
    ('bfedbab2-b5cd-5ae5-83c4-74d9e00cab97', '1a24b16f-a502-567d-aeb5-cbe2570a0e2c', 'dish', '6226947d-ae6a-56a8-89fc-5a8d20f9acea', $gus285$One of five national dishes, 2018.$gus285$, $gus285$soto, rendang, nasi goreng, satay and gado-gado as the five national dishes$gus285$),
    ('5a19ec9f-2f9d-5bb2-a1a3-5365b24cacd1', v_bat, 'dish', '6226947d-ae6a-56a8-89fc-5a8d20f9acea', $gus285$The newspaper in Batavia, 1873.$gus285$, $gus285$Verkoopers van roetjak, gado-gado$gus285$)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-285: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM gus285_c e JOIN public.dishes d ON d.id = e.dish
       WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END = e.n) <> 4 THEN
    RAISE EXCEPTION 'P1: a text is not the new one';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id IN ('dc2078a6-1389-4a0b-99c7-61e62f639342', 'e3187604-124a-4fac-824f-87ed42f3bed9', '6226947d-ae6a-56a8-89fc-5a8d20f9acea')
              AND (d.short_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = d.id AND s.field::text = 'short' AND s.locale = 'en')
                OR EXISTS (SELECT 1 FROM public.description_sentences s WHERE s.dish_id = d.id AND s.field::text = 'long' AND s.locale = 'en')
               AND d.long_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = d.id AND s.field::text = 'long' AND s.locale = 'en'))) THEN
    RAISE EXCEPTION 'P2: a text disagrees with its sentences';
  END IF;
  v_passed := v_passed + 1;

  IF (SELECT count(*) FROM public.citations c JOIN public.sources s ON s.id = c.source_id
       WHERE c.id IN ('9a65a2e7-9c36-518e-a316-a040fe8bdd02', '82cab5bb-96bf-54c5-b847-f717101cd5f1', '0dc5b70d-1423-51e2-a65b-a8552fb1125e', '1a9fdde4-8f94-5a0b-8956-389294601aec', 'bfedbab2-b5cd-5ae5-83c4-74d9e00cab97', '5a19ec9f-2f9d-5bb2-a1a3-5365b24cacd1') AND s.source_class IN ('S1','S2','S3','S4','S5')) <> 6 THEN
    RAISE EXCEPTION 'P3: a citation is missing';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS285_HISTORY_WITH_A_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
