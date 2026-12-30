-- Rollback of gus-285. Puts back exactly the texts it replaced.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('dc2078a6-1389-4a0b-99c7-61e62f639342', 'e3187604-124a-4fac-824f-87ed42f3bed9', '6226947d-ae6a-56a8-89fc-5a8d20f9acea');
  -- The seed of CI has one of them under its live id, so a count alone is not enough.
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'dc2078a6-1389-4a0b-99c7-61e62f639342') THEN
    RAISE NOTICE 'gus-285 down: the live menemen is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 3 THEN
    RAISE EXCEPTION 'gus-285 down: found % of the three dishes', v_n;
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

  DELETE FROM public.citations WHERE id IN ('9a65a2e7-9c36-518e-a316-a040fe8bdd02', '82cab5bb-96bf-54c5-b847-f717101cd5f1', '0dc5b70d-1423-51e2-a65b-a8552fb1125e', '1a9fdde4-8f94-5a0b-8956-389294601aec', 'bfedbab2-b5cd-5ae5-83c4-74d9e00cab97', '5a19ec9f-2f9d-5bb2-a1a3-5365b24cacd1');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.description_sentences s SET text = e.o FROM gus285_s e WHERE s.id = e.id AND s.text = e.n AND e.n <> e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.o, updated_at = now() FROM gus285_c e WHERE d.id = e.dish AND e.field = 'long' AND d.long_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.o, updated_at = now() FROM gus285_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  DELETE FROM public.sources s
   WHERE s.id IN ('e2a500d3-41a3-5522-bb01-44576fb9b20c', '1a24b16f-a502-567d-aeb5-cbe2570a0e2c')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  RAISE NOTICE 'gus-285 down: % change(s)', v_changed;
END $$;

COMMIT;
