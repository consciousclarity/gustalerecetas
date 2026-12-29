-- gus-270: soto, the page of the whole family, as a DRAFT; and the
-- ingredients of soto-ayam.
--
-- WHAT THIS IS
-- ------------
-- One new dish, `soto`, with its names, texts, place, three main sources and
-- the link to `soto-ayam`. Its history, disputes and forms come from
-- docs/bundles/soto.depth.yaml, applied after it. The row is a draft: not in
-- the API, the sitemap or the search. It goes public in a last, separate step.
--
-- VISIBLE AT ONCE, on the published page of soto-ayam, which has no
-- ingredients today:
--   * seventeen ingredients, thirteen of them from one recipe of 1967;
--   * a new intro. The old one names lemongrass, lime leaves, egg and crispy
--     shallots, and no source we have read supports them;
--   * the tags "citrusy" and "herbaceous" go with them.
--
-- WHAT IT DOES NOT DO
-- -------------------
--   * It does not touch the two regional forms, the map pins or the side
--     dishes of soto-ayam. They are marked as unverified on the page.
--   * It names no origin. Indonesia is an established tradition, with a source.
--   * It invents no quantities, times or serving profile.
--
-- THE CATALOGUE. An ingredient that live already has under one of the names
-- listed below is used as it is; only a missing one is created, as a draft.
--
-- THE GUARD is the live row of soto-ayam, by id and slug. If a dish called
-- soto exists that this file did not make, or soto-ayam has
-- ingredients already, it stops.
--
-- Rollback: db/migrations/rollback/gus-270-soto-family-draft.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_child CONSTANT uuid := 'ba0f4361-a550-5865-b954-974e77a9ba6f';
  c_dish  CONSTANT uuid := '4918e92c-6e59-5a1c-b48b-a49a52d188ac';
  v_geo     uuid;
  v_type    uuid;
  v_new     boolean;
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_child AND slug = 'soto-ayam') THEN
    RAISE NOTICE 'gus-270: the live soto-ayam page is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.dishes WHERE slug = 'soto' AND id <> c_dish) THEN
    RAISE EXCEPTION 'gus-270: a dish called soto exists already, under another id';
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_geo FROM public.geo_entities WHERE iso_code = 'ID' AND entity_type = 'country';
  SELECT id INTO v_type FROM public.relation_types WHERE slug = 'regional_variant_of';
  IF v_geo IS NULL OR v_type IS NULL
     OR (SELECT count(*) FROM public.dish_families WHERE slug = 'soup') <> 1
     OR (SELECT count(*) FROM public.dish_cuisines WHERE slug = 'indonesian') <> 1
     OR (SELECT count(*) FROM public.dish_courses WHERE slug = 'main-course') <> 1
     OR (SELECT count(*) FROM public.dish_techniques WHERE slug = 'simmering') <> 1 THEN
    RAISE EXCEPTION 'gus-270: the country, the relation type, or a category it needs is missing';
  END IF;

  -- 1. THE DISH, as a draft. A second run leaves it alone, also when it has
  --    been published in the meantime.
  --    No point on the map: the evidence places the family in a country,
  --    not in a city. Its forms carry their own places.
  INSERT INTO public.dishes
    (id, canonical_name, slug, short_description, long_description, origin_geo_id, origin_location,
     status, content_type, entity_role, modeling_pattern, divergence_tier, divergence_evidence_status)
  VALUES (c_dish, $gus270$Soto$gus270$, 'soto',
     $gus270$A spiced broth, cooked on its own, with meat or offal, noodles or rice, vegetables and something crisp added just before it is served. The broth may be clear, yellow with turmeric, or thick with coconut milk or ground peanuts. Most of Indonesia writes soto; Makassar says coto, Banyumas sroto, and Suriname kept an older spelling, saoto.$gus270$,
     $gus270$What makes a soto is the order of work. Indonesia's official dictionary says that the broth is cooked by itself and the rest goes in when the bowl is about to be served. What goes in is open. The state cookbook Mustikarasa (1967) names glass noodles, potato crisps and bean sprouts, and allows a broth with or without coconut milk. It prints seven sotos, among them one from Kedu with fermented tempeh.

The oldest mention found so far is in a Javanese poem begun in Surakarta in 1814: it lists a saoto among the food at a night of shadow theatre. In 1884 a Batavia newspaper complained that a poor Chinese seller of porridge and soto had been arrested for selling at a gate. Dictionaries of 1901 and 1939 call soto a Chinese dish. Which Chinese word is behind the name is still disputed.

The dish travelled with people. In 1948 a restaurant in The Hague offered Soto-Ajam Nasi. In 1949 a fairground tent in Paramaribo sold Saoto Madoera and Saoto Bandoeng. In Singapore, soto ayam and mee soto are common hawker food.$gus270$,
     v_geo, NULL, 'draft', 'dish', 'HUB', 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES', 1, 'unevidenced')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_new := v_n = 1;
  v_changed := v_changed + v_n;

  IF NOT v_new THEN
    RAISE NOTICE 'gus-270: the dish is here already; nothing is written over it';
  ELSE
    IF EXISTS (SELECT 1 FROM public.dish_ingredients WHERE dish_id = c_child) THEN
      RAISE EXCEPTION 'gus-270: soto-ayam has ingredients already; not the page I know';
    END IF;
    IF (SELECT count(*) FROM public.description_sentences WHERE dish_id = c_child AND locale = 'en') <> 1
       OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = '6cdbadaf-a67c-404d-b191-67764f961b55' AND dish_id = c_child AND field::text = 'short' AND text = $gus270$An Indonesian clear chicken soup fragrant with turmeric, lemongrass, and lime leaves, served with rice or vermicelli, shredded chicken, boiled egg, bean sprouts, and crispy shallots.$gus270$) THEN
      RAISE EXCEPTION 'gus-270: the intro of soto-ayam was edited; not the text I know';
    END IF;
    UPDATE public.description_sentences SET text = $gus270$Chicken boiled until tender, pulled into shreds and served in its clear, golden broth with turmeric, ginger, cloves and cinnamon. In the state cookbook of 1967 crushed fried garlic goes on top. Glass noodles, bean sprouts and potato crisps may go in too, and rice is eaten with it.$gus270$ WHERE id = '6cdbadaf-a67c-404d-b191-67764f961b55';
    UPDATE public.dishes SET short_description = $gus270$Chicken boiled until tender, pulled into shreds and served in its clear, golden broth with turmeric, ginger, cloves and cinnamon. In the state cookbook of 1967 crushed fried garlic goes on top. Glass noodles, bean sprouts and potato crisps may go in too, and rice is eaten with it.$gus270$, updated_at = now() WHERE id = c_child;
    v_changed := v_changed + 2;
    INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text) VALUES
    ('a8e60d5d-05f2-5171-b084-dc0919e38a36', c_dish, 'short', 'en', 1, $gus270$A spiced broth, cooked on its own, with meat or offal, noodles or rice, vegetables and something crisp added just before it is served. $gus270$),
    ('368c66a4-5774-59cc-8ec4-394c88fa0cb2', c_dish, 'short', 'en', 2, $gus270$The broth may be clear, yellow with turmeric, or thick with coconut milk or ground peanuts. $gus270$),
    ('3b50c702-9609-5ad0-926a-8f061be3b3fa', c_dish, 'short', 'en', 3, $gus270$Most of Indonesia writes soto; Makassar says coto, Banyumas sroto, and Suriname kept an older spelling, saoto.$gus270$),
    ('7beb3b26-347e-530b-a5c3-9056d04dfee9', c_dish, 'long', 'en', 1, $gus270$What makes a soto is the order of work. $gus270$),
    ('2be0155f-c327-5a09-8198-f617d6e891e1', c_dish, 'long', 'en', 2, $gus270$Indonesia's official dictionary says that the broth is cooked by itself and the rest goes in when the bowl is about to be served. $gus270$),
    ('6330223f-eb7c-5904-aacc-8cc1317c45b1', c_dish, 'long', 'en', 3, $gus270$What goes in is open. $gus270$),
    ('67d87ea6-86a1-5ad7-8d5a-3e8bb8e087b7', c_dish, 'long', 'en', 4, $gus270$The state cookbook Mustikarasa (1967) names glass noodles, potato crisps and bean sprouts, and allows a broth with or without coconut milk. $gus270$),
    ('79430066-48ee-5601-91e8-91715e1b8397', c_dish, 'long', 'en', 5, $gus270$It prints seven sotos, among them one from Kedu with fermented tempeh.

$gus270$),
    ('34618736-d653-5d50-9464-2662b0893817', c_dish, 'long', 'en', 6, $gus270$The oldest mention found so far is in a Javanese poem begun in Surakarta in 1814: it lists a saoto among the food at a night of shadow theatre. $gus270$),
    ('d544ab27-f110-579b-980a-31482af2cebf', c_dish, 'long', 'en', 7, $gus270$In 1884 a Batavia newspaper complained that a poor Chinese seller of porridge and soto had been arrested for selling at a gate. $gus270$),
    ('0cdbee90-d184-57fa-8e50-e43835d7d26b', c_dish, 'long', 'en', 8, $gus270$Dictionaries of 1901 and 1939 call soto a Chinese dish. $gus270$),
    ('705f5f69-381b-5b0a-aa43-9c4d496e42a0', c_dish, 'long', 'en', 9, $gus270$Which Chinese word is behind the name is still disputed.

$gus270$),
    ('bc835a3f-0e55-55e5-b0de-03ea0e51e6d0', c_dish, 'long', 'en', 10, $gus270$The dish travelled with people. $gus270$),
    ('8b099d02-286f-5f1a-af3d-7ce9e006c858', c_dish, 'long', 'en', 11, $gus270$In 1948 a restaurant in The Hague offered Soto-Ajam Nasi. $gus270$),
    ('f1330b7f-62a6-5df1-82fb-2e2f612e1579', c_dish, 'long', 'en', 12, $gus270$In 1949 a fairground tent in Paramaribo sold Saoto Madoera and Saoto Bandoeng. $gus270$),
    ('62073df8-52eb-575e-a0d1-2fd205529802', c_dish, 'long', 'en', 13, $gus270$In Singapore, soto ayam and mee soto are common hawker food.$gus270$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary) VALUES
      (c_dish, 'id', 'Latn', $gus270$soto$gus270$, 'endonym', true),
      (c_dish, 'jv', 'Latn', $gus270$saoto$gus270$, 'endonym', true),
      (c_dish, 'ms', 'Latn', $gus270$soto$gus270$, 'exonym', true),
      (c_dish, 'en', 'Latn', $gus270$Soto$gus270$, 'exonym', true);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary) SELECT c_dish, id, true FROM public.dish_families WHERE slug = 'soup';
    INSERT INTO public.dish_dish_cuisines (dish_id, value_id, is_primary) SELECT c_dish, id, true FROM public.dish_cuisines WHERE slug = 'indonesian';
    INSERT INTO public.dish_dish_courses (dish_id, value_id) SELECT c_dish, id FROM public.dish_courses WHERE slug = 'main-course';
    INSERT INTO public.dish_dish_techniques (dish_id, value_id) SELECT c_dish, id FROM public.dish_techniques WHERE slug = 'simmering';
    v_changed := v_changed + 4;

    -- 2. THE INGREDIENTS of soto-ayam.
    CREATE TEMP TABLE gus270_ing (position integer, name text, slugs text[], category text, optional boolean, note text) ON COMMIT DROP;
    INSERT INTO gus270_ing VALUES
    (1, $gus270$Chicken$gus270$, ARRAY['chicken', 'whole-chicken'], 'chicken', false, $gus270$Boiled whole, then pulled into shreds.$gus270$),
    (2, $gus270$Chicken broth$gus270$, ARRAY['chicken-broth'], 'broth', false, $gus270$The water the chicken was boiled in.$gus270$),
    (3, $gus270$Shallot$gus270$, ARRAY['shallot', 'shallots'], 'onions-and-similar', false, NULL::text),
    (4, $gus270$Garlic$gus270$, ARRAY['garlic'], 'garlic-and-similar', false, $gus270$In the spice paste; crushed and fried on top.$gus270$),
    (5, $gus270$Turmeric$gus270$, ARRAY['turmeric', 'fresh-turmeric'], 'root-and-rhizome-spices', false, NULL::text),
    (6, $gus270$Ginger$gus270$, ARRAY['ginger', 'fresh-ginger'], 'root-and-rhizome-spices', false, NULL::text),
    (7, $gus270$Clove$gus270$, ARRAY['clove', 'cloves'], 'bud-spices', false, NULL::text),
    (8, $gus270$Cinnamon$gus270$, ARRAY['cinnamon'], 'bark-spices', false, NULL::text),
    (9, $gus270$Pepper$gus270$, ARRAY['pepper'], 'fruit-spices', false, $gus270$The recipe does not say which colour.$gus270$),
    (10, $gus270$Spring onion$gus270$, ARRAY['green-onion', 'spring-onion', 'scallion', 'scallions'], 'spring-onions-and-similar', false, NULL::text),
    (11, $gus270$Soy sauce$gus270$, ARRAY['soy-sauce'], 'savoury-sauces', false, $gus270$The recipe does not say which kind.$gus270$),
    (12, $gus270$Salt$gus270$, ARRAY['table-salt', 'salt'], 'seasonings', false, NULL::text),
    (13, $gus270$Cooking oil$gus270$, ARRAY['cooking-oil', 'vegetable-oil'], 'oil', false, NULL::text),
    (14, $gus270$Glass noodles$gus270$, ARRAY['glass-noodles', 'cellophane-noodles'], 'noodle', true, NULL::text),
    (15, $gus270$Bean sprouts$gus270$, ARRAY['bean-sprouts', 'mung-bean-sprouts'], 'mung-bean-sprouts', true, NULL::text),
    (16, $gus270$Potato crisps$gus270$, ARRAY['potato-crisps'], 'potatoes-and-similar', true, NULL::text),
    (17, $gus270$Rice$gus270$, ARRAY['cooked-rice', 'steamed-rice', 'rice'], 'rice', true, $gus270$Beside it or in it.$gus270$);
    INSERT INTO public.ingredients (canonical_name, slug, category, status, created_by)
    SELECT x.name, x.slugs[1], x.category, 'draft', 'gus-270' FROM gus270_ing x
     WHERE NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.slug = ANY (x.slugs));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    RAISE NOTICE 'gus-270: % ingredient(s) added to the catalogue, % found there', v_n, 17 - v_n;
    INSERT INTO public.dish_ingredients (dish_id, ingredient_id, position, is_optional, role, preparation_note)
    SELECT c_child, (SELECT i.id FROM public.ingredients i WHERE i.slug = ANY (x.slugs) ORDER BY array_position(x.slugs, i.slug) LIMIT 1),
           x.position, x.optional, CASE WHEN x.optional THEN 'optional' ELSE 'core' END, x.note
      FROM gus270_ing x;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    -- 3. THE SOURCES these rows need. The bundle declares the same rows.
    INSERT INTO public.sources (id, source_type, title, url, year, language, citation_text, source_class) VALUES
    ('be757abd-f44c-5281-ac9c-8e2e4274598d', 'web', $gus270$KBBI, the official dictionary of Indonesian — soto$gus270$, $gus270$https://kbbi.kemendikdasmen.go.id/entri/soto$gus270$, NULL::integer, 'id', $gus270$Kamus Besar Bahasa Indonesia VI Daring: “soto”, “coto”, “sroto”.$gus270$, 'S5'),
    ('e310297a-28f5-5182-8066-5f71bfaecc1b', 'web', $gus270$Serat Centhini$gus270$, $gus270$https://www.sastra.org/kisah-cerita-dan-kronikal/serat-centhini/957-centhini-kamajaya-1985-91-761-jilid-02-pupuh-143-158$gus270$, NULL::integer, 'jv', $gus270$Sêrat Cênthini (Suluk Tambangraras), begun 1814, ed. Kamajaya, 1985–91. Vol. 2, canto 157, stanza 17. Sastra.org.$gus270$, 'S1'),
    ('0e4b64d1-6cf7-5893-befc-b917c786bb0d', 'web', $gus270$Mustikarasa, the Indonesian state cookbook$gus270$, $gus270$https://archive.org/details/Mustikarasa/page/n360$gus270$, 1967, 'id', $gus270$Mustikarasa. 1967. Pp. 137 and 353–357 of the reset edition.$gus270$, 'S1')
    ON CONFLICT (id) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('6b17fb86-65b5-5648-b499-f355e552eb78', 'be757abd-f44c-5281-ac9c-8e2e4274598d', 'dish', c_dish, $gus270$What a soto is: the broth is cooked by itself, the rest goes in when it is about to be served.$gus270$, $gus270$masakan yang kuahnya dimasak tersendiri$gus270$),
    ('1d32dff7-d19f-5be7-bd46-be4cdecc847d', 'e310297a-28f5-5182-8066-5f71bfaecc1b', 'dish', c_dish, $gus270$The oldest mention found, in a Javanese poem begun in 1814.$gus270$, $gus270$bakmi ayam saoto kambangan$gus270$),
    ('ecd01a17-78a3-5872-966f-9edccc24adf2', '0e4b64d1-6cf7-5893-befc-b917c786bb0d', 'dish', c_dish, $gus270$What may go into a soto: glass noodles, potato crisps, bean sprouts, with or without coconut milk.$gus270$, $gus270$Kuah dapat bersantan atau tidak.$gus270$),
    ('18e4a30d-e692-5622-a426-5d40886fbdac', '0e4b64d1-6cf7-5893-befc-b917c786bb0d', 'dish', c_child, $gus270$The ingredients of soto ayam in the state cookbook of 1967.$gus270$, $gus270$Bahan2 : daging ajam 1 ekor, minyak goreng 2 sdm.$gus270$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    -- 4. THE PLACE, and the link to soto-ayam.
    INSERT INTO public.dish_place_associations
      (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
       evidence_status, research_outcome, review_state, publication_state)
    VALUES ('fd6ff2ce-b282-5578-acce-f8ebc077e884', c_dish, 'established_tradition', 'place', v_geo,
       $gus270$The official dictionary of Indonesian defines soto, and the state cookbook of 1967 prints seven kinds.$gus270$, 'editorial',
       'evidenced', 'completed', 'accepted', 'published');
    INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
    VALUES ('fd6ff2ce-b282-5578-acce-f8ebc077e884', '0e4b64d1-6cf7-5893-befc-b917c786bb0d', $gus270$Soto. Hidangan berkuah dengan bahan baku daging. Dapat ditjampurkan padanja soun, keripik kentang, taoge dsb.$gus270$, true);
    INSERT INTO public.dish_relations (id, from_dish_id, to_dish_id, relation_type, relation_type_id, reason, is_symmetric, status, direction_known)
    VALUES ('a2bc42e4-94d9-59ce-9f76-2b9a4b904498', c_dish, c_child, 'regional_variant_of', v_type,
       $gus270$The form with chicken, in a clear broth.$gus270$, false, 'active', true);
    v_changed := v_changed + 3;
  END IF;

  -- 5. TWO TAGS that rested on lemongrass and lime leaves.
  UPDATE public.dish_sensory_profiles SET flavor_tags = array_remove(flavor_tags, 'citrusy'), texture_tags = array_remove(texture_tags, 'citrusy'), updated_at = now()
   WHERE dish_id = c_child AND ('citrusy' = ANY (flavor_tags) OR 'citrusy' = ANY (texture_tags));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dish_sensory_profiles SET flavor_tags = array_remove(flavor_tags, 'herbaceous'), texture_tags = array_remove(texture_tags, 'herbaceous'), updated_at = now()
   WHERE dish_id = c_child AND ('herbaceous' = ANY (flavor_tags) OR 'herbaceous' = ANY (texture_tags));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-270: % row(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF v_new AND (SELECT status FROM public.dishes WHERE id = c_dish) <> 'draft' THEN
    RAISE EXCEPTION 'P1: the new dish is visible';
  END IF;
  v_passed := v_passed + 1;

  IF v_new AND ((SELECT count(*) FROM public.dish_ingredients WHERE dish_id = c_child) <> 17
                OR EXISTS (SELECT 1 FROM public.dish_ingredients WHERE dish_id = c_dish)) THEN
    RAISE EXCEPTION 'P2: the ingredient list is not complete, or stands on the wrong page';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id = c_dish
              AND (d.short_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = c_dish AND s.field::text = 'short' AND s.locale = 'en')
                OR d.long_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = c_dish AND s.field::text = 'long' AND s.locale = 'en'))) THEN
    RAISE EXCEPTION 'P3: the texts disagree with their sentences';
  END IF;
  v_passed := v_passed + 1;

  IF NOT EXISTS (SELECT 1 FROM public.dish_relations WHERE from_dish_id = c_dish AND to_dish_id = c_child AND relation_type = 'regional_variant_of') THEN
    RAISE EXCEPTION 'P4: the link to soto-ayam is missing';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations WHERE dish_id = c_dish AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P5: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  IF v_new AND EXISTS (SELECT 1 FROM public.dishes d WHERE d.id = c_child AND d.short_description IS DISTINCT FROM
       (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s WHERE s.dish_id = c_child AND s.field::text = 'short' AND s.locale = 'en')) THEN
    RAISE EXCEPTION 'P6: the intro of soto-ayam disagrees with its sentence';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS270_SOTO_FAMILY_DRAFT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
