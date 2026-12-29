-- gus-268: the Turkish musakka gets its ingredients, its texts and sources.
--
-- THE DEFECT
-- ----------
-- The live page has no ingredient, no history and no source but Wikipedia.
-- It says twice that the dish is an "unlayered stovetop braise". A recipe of
-- 1864 and one of 2013 layer it, and a kitchen of 2019 bakes it. It calls the
-- dish "garlicky"; no recipe we have uses garlic. And it calls pilaf an
-- essential side without a source.
--
-- WHAT CHANGES (all on musakka-turkish)
-- -------------------------------------
--   * nine ingredients, all from one recipe (Şen 2020, a canteen kitchen in
--     Gebze). Quantities are left out: it is a recipe for thirty.
--   * the intro (one row, rewritten), "About this dish" (four new rows) and
--     the note on the relatives.
--   * Turkey as a place with a source; the unsourced row is withdrawn, not
--     deleted. No place is called the origin.
--   * the "unlayered" pin on the map goes; "garlicky" goes; pilaf is no
--     longer called essential, and stays marked as unverified.
--   * two sources attached to the dish.
-- The history and the ways of making it follow in
-- docs/bundles/musakka-turkish.depth.yaml.
--
-- NOT DONE HERE: the photograph. It shows the Greek dish, with potatoes. It
-- needs another picture, chosen by the owner.
--
-- THE GUARD is the live dish with its live association row. Every text is
-- compared with what stood on live on 2026-12-29; anything edited since then
-- stops the whole migration.
--
-- Rollback: db/migrations/rollback/gus-268-turkish-musakka.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_dish   CONSTANT uuid := 'd4c7d489-3d10-446d-8fd6-29357fef63a2';
  c_legacy CONSTANT uuid := '0153a5be-8901-41ed-8bc7-849a08caeeb7'; -- "Associated with Turkey", from the import
  c_sent   CONSTANT uuid := '08e34a0b-1f53-40c1-bbe7-6979ccda1e6a'; -- its one sentence on live
  c_pin    CONSTANT uuid := '32d0d5f5-d114-4ef4-8de1-9892de24a3b9'; -- the "unlayered" pin
  c_assoc  CONSTANT uuid := '8be084bc-25d4-50b6-a400-c77edfc8aecb';
  v_n       integer;
  v_changed integer := 0;
  v_tr      uuid;
  v_passed  integer := 0;
BEGIN
  -- THE GUARD: the live dish with its live association, or nothing happens.
  IF NOT EXISTS (SELECT 1 FROM public.dishes d JOIN public.dish_place_associations a ON a.dish_id = d.id
                  WHERE d.id = c_dish AND d.slug = 'musakka-turkish' AND a.id = c_legacy) THEN
    RAISE NOTICE 'gus-268: the live dish is not in this database -- skipped cleanly';
    RETURN;
  END IF;

  -- 0. A second run finds the new place and writes nothing.
  IF EXISTS (SELECT 1 FROM public.dish_place_associations WHERE id = c_assoc) THEN
    RAISE NOTICE 'gus-268: in place already';
  ELSE
  SELECT id INTO v_tr FROM public.geo_entities WHERE iso_code = 'TR' AND entity_type = 'country';
  IF v_tr IS NULL THEN RAISE EXCEPTION 'gus-268: Turkey is missing'; END IF;
  IF EXISTS (SELECT 1 FROM public.dish_ingredients WHERE dish_id = c_dish)
     OR (SELECT count(*) FROM public.description_sentences WHERE dish_id = c_dish AND locale = 'en') <> 1
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_sent AND dish_id = c_dish AND field::text = 'short' AND text = $gus268$A Turkish aubergine dish of fried slices in tomato-pepper meat sauce, typically without béchamel and often served with pilav.$gus268$)
     OR NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_dish AND long_description IS NULL AND disambiguation_summary = $gus268$Unlike Greek baked béchamel moussaka, Turkish patlıcan musakka is an unlayered stovetop braise of sautéed eggplant, minced meat, tomatoes, and green peppers with no dairy custard.$gus268$) THEN
    RAISE EXCEPTION 'gus-268: the page is not the one I know: it has ingredients already, or a text was edited';
  END IF;

  -- 1. THE TEXTS.
  UPDATE public.description_sentences SET text = $gus268$Fried eggplant with minced meat and onion, often with tomato and long green peppers on top, and no white sauce. It can be cooked in a pan on the stove, layered in a tray, or turned out upside down on a copper plate. A poet in Istanbul already had a wish for it in the eighteenth century.$gus268$ WHERE id = c_sent;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text) VALUES
    ('b89ad80b-7549-514b-b145-ec5b6f7855ce', c_dish, 'long', 'en', 1, $gus268$Turkey's official dictionary keeps the word wide: vegetables cut small and cooked with cubed or minced meat and onion. Eggplant and zucchini are its examples, and a study of the region's cooking adds cauliflower.

$gus268$),
    ('828590af-ba18-5760-8b27-5b992e8cc7d5', c_dish, 'long', 'en', 2, $gus268$There is more than one way to put it together. A recipe printed in London in 1864 by Turabi Efendi layers minced mutton or lamb with raw eggplant, lets it simmer over charcoal and turns it out whole. Recipes published by Halıcı in 2013 build three layers in a tray, or add chickpeas and serve it upside down. A canteen kitchen in Gebze baked it in 2019 with sliced tomatoes and peppers on top.

$gus268$),
    ('aa11fcfd-ac4a-55d4-8ae3-a52d5dbb3499', c_dish, 'long', 'en', 3, $gus268$In Afyonkarahisar it is a dish for guests: at circumcision feasts, when a son leaves for the army, and when people visit someone back from the hajj.

$gus268$),
    ('31a27444-73ed-5de8-8abb-bbc45a2503b3', c_dish, 'long', 'en', 4, $gus268$The oldest record read here is a couplet by İbrahim Tırsî. If a fat piece of meat came to hand, he writes, he would have musakka made, for there is dried eggplant in the house.$gus268$);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes
     SET short_description = $gus268$Fried eggplant with minced meat and onion, often with tomato and long green peppers on top, and no white sauce. It can be cooked in a pan on the stove, layered in a tray, or turned out upside down on a copper plate. A poet in Istanbul already had a wish for it in the eighteenth century.$gus268$,
         long_description = $gus268$Turkey's official dictionary keeps the word wide: vegetables cut small and cooked with cubed or minced meat and onion. Eggplant and zucchini are its examples, and a study of the region's cooking adds cauliflower.

There is more than one way to put it together. A recipe printed in London in 1864 by Turabi Efendi layers minced mutton or lamb with raw eggplant, lets it simmer over charcoal and turns it out whole. Recipes published by Halıcı in 2013 build three layers in a tray, or add chickpeas and serve it upside down. A canteen kitchen in Gebze baked it in 2019 with sliced tomatoes and peppers on top.

In Afyonkarahisar it is a dish for guests: at circumcision feasts, when a son leaves for the army, and when people visit someone back from the hajj.

The oldest record read here is a couplet by İbrahim Tırsî. If a fat piece of meat came to hand, he writes, he would have musakka made, for there is dried eggplant in the house.$gus268$,
         disambiguation_summary = $gus268$Turkish musakka has no white sauce; Greek moussaka is baked under a thick béchamel. The Turkish dish may be layered in a tray, baked, or turned out upside down.$gus268$
   WHERE id = c_dish;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 2. THE INGREDIENTS. One that live already has is used as it is; a
  --    missing one is created, as a draft.
  CREATE TEMP TABLE gus268_ing (position integer, name text, slugs text[], category text, note text) ON COMMIT DROP;
  INSERT INTO gus268_ing VALUES
    (1, $gus268$Eggplant$gus268$, ARRAY['eggplant'], 'solanacea', NULL::text),
    (2, $gus268$Minced meat$gus268$, ARRAY['minced-meat'], 'mammals-meat', $gus268$The source does not name the animal.$gus268$),
    (3, $gus268$Onion$gus268$, ARRAY['onion'], 'onions-and-similar', NULL::text),
    (4, $gus268$Tomato$gus268$, ARRAY['tomato'], 'produce', $gus268$Sliced, on top.$gus268$),
    (5, $gus268$Long green pepper$gus268$, ARRAY['long-green-pepper', 'sivri-biber'], 'solanacea', $gus268$Sivri biber, on top.$gus268$),
    (6, $gus268$Tomato paste$gus268$, ARRAY['tomato-paste'], 'processed-tomato-products', NULL::text),
    (7, $gus268$Sunflower oil$gus268$, ARRAY['sunflower-oil'], 'vegetable-fats-and-oils-edible', $gus268$For frying the eggplant.$gus268$),
    (8, $gus268$Salt$gus268$, ARRAY['table-salt'], 'seasonings', NULL::text),
    (9, $gus268$Black pepper$gus268$, ARRAY['black-pepper'], 'fruit-spices', NULL::text);
  INSERT INTO public.ingredients (canonical_name, slug, category, status, created_by)
  SELECT g.name, g.slugs[1], g.category, 'draft', 'gus-268' FROM gus268_ing g
   WHERE NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.slug = ANY (g.slugs));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-268: % ingredient(s) added to the catalogue, % found there', v_n, 9 - v_n;
  INSERT INTO public.dish_ingredients (dish_id, ingredient_id, position, is_optional, role, preparation_note)
  SELECT c_dish, (SELECT i.id FROM public.ingredients i WHERE i.slug = ANY (g.slugs) ORDER BY array_position(g.slugs, i.slug) LIMIT 1),
         g.position, false, 'core', g.note
    FROM gus268_ing g;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. THE SOURCES these rows need. The bundle declares the same rows.
  INSERT INTO public.sources (id, source_type, title, url, year, language, citation_text, source_class) VALUES
    ('3a3b2d8c-946b-54ee-9c39-7437ff56f288', 'book', $gus268$Turabi Efendi, Turkish Cookery Book$gus268$, $gus268$https://archive.org/details/b21527830/page/n52/mode/1up$gus268$, 1864, 'en', $gus268$Turabi Efendi. Turkish Cookery Book: A Collection of Receipts. London, 1864, no. 106, pp. 35–36.$gus268$, 'S1'),
    ('65e1314e-fd0b-5358-b353-78d75a0e91d2', 'web', $gus268$Turkish Language Association, dictionary — musakka$gus268$, $gus268$https://sozluk.gov.tr/gts?ara=musakka$gus268$, NULL::integer, 'tr', $gus268$Türk Dil Kurumu, Güncel Türkçe Sözlük, “musakka”.$gus268$, 'S3'),
    ('eb877685-bf94-527f-b487-ad2468835e64', 'web', $gus268$Mehmet Akif Şen, a study of fried eggplant and musakka$gus268$, $gus268$https://doi.org/10.21325/jotags.2020.728$gus268$, 2020, 'tr', $gus268$Şen, Mehmet Akif. “Farklı Yöntemlerle Kızartılan Patlıcanların Yağ Çekme Oranları ve Bu Patlıcanlarla Yapılan Patlıcan Musakkanın Tüketiciler Tarafından Beğenilme Durumu.” Journal of Tourism and Gastronomy Studies 8(4), 2588–2602, 2020. DOI 10.21325/jotags.2020.728.$gus268$, 'S2'),
    ('f1accc80-91da-5b52-8fa5-56df1ea227b0', 'web', $gus268$Ozan Çidal, daily life in the poems of İbrahim Tırsî (master’s thesis)$gus268$, $gus268$https://avesis.yyu.edu.tr/file?id=3ecf9cd5-d4a3-4232-9fd4-27d480571c8e$gus268$, 2021, 'tr', $gus268$Çidal, Ozan. İbrahim Tırsî Divanı’nda Sosyal Hayat. Master’s thesis, Van Yüzüncü Yıl Üniversitesi, 2021, p. 131.$gus268$, 'S2')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('19415e16-96a7-53b3-8e1c-dafab5389e12', 'eb877685-bf94-527f-b487-ad2468835e64', 'dish', c_dish, $gus268$The ingredients; three ways of making it; the custom in Afyonkarahisar.$gus268$, $gus268$30 kişilik patlıcan musakka yapımı için 6000 g. patlıcan, 3000 ml. ayçiçek yağı, 1200 g. kıyma, 2400 g. soğan, 1500 g. domates, 300 g. sivri biber, 240 g. domates salçası, 8 g. tuz, 5 g. karabiber kullanılmıştır.$gus268$),
    ('f035a208-dbe4-596b-8d3b-a4528bcaec21', '65e1314e-fd0b-5358-b353-78d75a0e91d2', 'dish', c_dish, $gus268$What the word covers: small-cut vegetables with cubed or minced meat and onion.$gus268$, $gus268$Ufak parçalar biçiminde doğranmış sebzelerin, kuşbaşı et veya kıyma ve soğanla pişirilmesiyle yapılan bir yemek$gus268$);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 4. THE PLACE.
  UPDATE public.dish_place_associations SET publication_state = 'withdrawn', updated_at = now()
   WHERE id = c_legacy AND publication_state = 'published';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state)
  VALUES (c_assoc, c_dish, 'established_tradition', 'place', v_tr,
     'A study of 2020 describes it as a dish for guests in Afyonkarahisar and as everyday canteen food in Gebze.', 'editorial',
     'evidenced', 'completed', 'accepted', 'published');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
  VALUES (c_assoc, 'eb877685-bf94-527f-b487-ad2468835e64', 'misafirlere patlıcan musakka ikram etmek bir gelenek halini almıştır', true);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 5. THE STATEMENTS NO SOURCE SUPPORTS.
  DELETE FROM public.dish_locations WHERE id = c_pin AND dish_id = c_dish;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dish_sensory_profiles SET flavor_tags = array_remove(flavor_tags, 'garlicky'), updated_at = now()
   WHERE dish_id = c_dish AND 'garlicky' = ANY (flavor_tags);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dish_accompaniments SET frequency = 'typical', updated_at = now()
   WHERE id = '95a877da-71d8-47f5-a7c3-606d256d02f9' AND dish_id = c_dish AND frequency = 'essential' AND source_id IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes SET updated_at = now() WHERE id = c_dish;
  END IF;
  RAISE NOTICE 'gus-268: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM public.dish_ingredients x JOIN public.ingredients i ON i.id = x.ingredient_id
       WHERE x.dish_id = c_dish AND x.role = 'core' AND i.slug <> 'lamb-mince') <> 9 THEN
    RAISE EXCEPTION 'P1: the ingredient list is not the list of the recipe';
  END IF;
  v_passed := v_passed + 1;
  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id = c_dish
              AND (d.short_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = c_dish AND s.field::text = 'short' AND s.locale = 'en')
                OR d.long_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = c_dish AND s.field::text = 'long' AND s.locale = 'en')
                OR d.disambiguation_summary ~* 'unlayered')) THEN
    RAISE EXCEPTION 'P2: the texts disagree with their sentences, or still say "unlayered"';
  END IF;
  v_passed := v_passed + 1;
  IF (SELECT count(*) FROM public.visible_associations_for_dish(c_dish) v WHERE v.id = c_assoc AND v.evidence_status = 'evidenced') <> 1
     OR EXISTS (SELECT 1 FROM public.visible_associations_for_dish(c_dish) v WHERE v.id = c_legacy) THEN
    RAISE EXCEPTION 'P3: Turkey does not stand on its source';
  END IF;
  v_passed := v_passed + 1;
  IF EXISTS (SELECT 1 FROM public.dish_locations WHERE id = c_pin)
     OR EXISTS (SELECT 1 FROM public.dish_sensory_profiles WHERE dish_id = c_dish AND 'garlicky' = ANY (flavor_tags)) THEN
    RAISE EXCEPTION 'P4: a statement without a source is still there';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS268_TURKISH_MUSAKKA_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
