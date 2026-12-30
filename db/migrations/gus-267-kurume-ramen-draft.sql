-- gus-267: Kurume ramen, the first regional page of ramen, as a DRAFT.
--
-- WHAT THIS IS
-- ------------
-- One new dish, `kurume-ramen`, with its names, texts, ingredients, place,
-- its link to `ramen` and its three main sources. Its history and its
-- disputes come from docs/bundles/kurume-ramen.depth.yaml, applied after it.
--
-- NOTHING BECOMES VISIBLE. The row is `status = 'draft'`: it is not in the
-- API, the sitemap or the search. It goes public in a last, separate step,
-- after the bundle and the picture, with the owner's own yes.
--
-- The text was approved by Alejandro on 2026-12-27, the decision that ramen
-- gets regional pages on the same day.
--
-- WHAT IT DOES NOT DO
-- -------------------
--   * It does not touch the ramen row. The link is one row in
--     `dish_relations` (regional_variant_of, ramen -> kurume-ramen).
--   * It names no origin. The place is an established tradition, from the
--     Agency for Cultural Affairs' list. Where the cloudy soup began is
--     disputed, and the bundle says so.
--   * It invents no quantities, times or serving profile.
--
-- THE CATALOGUE. An ingredient that live already has under one of the names
-- listed below is used as it is; only a missing one is created, as a draft.
-- So `ingredients` grows by at most 12.
--
-- THE GUARD is the live ramen row, by id and slug. If a dish called
-- kurume-ramen exists that this file did not make, it stops.
--
-- Rollback: db/migrations/rollback/gus-267-kurume-ramen-draft.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_ramen CONSTANT uuid := '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44';
  c_dish  CONSTANT uuid := '178b65f9-f2ba-5d2f-98db-c505c5279820';
  v_geo     uuid;
  v_type    uuid;
  v_new     boolean;
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_ramen AND slug = 'ramen') THEN
    RAISE NOTICE 'gus-267: the live ramen page is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.dishes WHERE slug = 'kurume-ramen' AND id <> c_dish) THEN
    RAISE EXCEPTION 'gus-267: a dish called kurume-ramen exists already, under another id';
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_geo FROM public.geo_entities WHERE iso_code = 'JP-40' AND entity_type = 'region';
  SELECT id INTO v_type FROM public.relation_types WHERE slug = 'regional_variant_of';
  IF v_geo IS NULL OR v_type IS NULL
     OR (SELECT count(*) FROM public.dish_families WHERE slug = 'noodle-soup') <> 1
     OR (SELECT count(*) FROM public.dish_cuisines WHERE slug = 'japanese') <> 1
     OR (SELECT count(*) FROM public.dish_courses WHERE slug = 'main-course') <> 1
     OR (SELECT count(*) FROM public.dish_techniques WHERE slug = 'boiling') <> 1 THEN
    RAISE EXCEPTION 'gus-267: Fukuoka, the relation type, or a category it needs is missing';
  END IF;

  -- 1. THE DISH, as a draft. A second run leaves it alone, also when it has
  --    been published in the meantime.
  INSERT INTO public.dishes
    (id, canonical_name, slug, short_description, long_description, origin_geo_id, origin_location,
     status, content_type, entity_role, divergence_evidence_status)
  VALUES (c_dish, 'Kurume ramen', 'kurume-ramen',
     $gus267$Straight wheat noodles, a little thicker than Hakata's, in a cloudy pork-bone soup, often with a sheet of nori on top. The pot is topped up as it boils down, where Hakata's soup is used up each day. Some shops cook it dense and strong-smelling, others keep it light.$gus267$,
     $gus267$Kurume's best-known method is called yobimodoshi, “calling back”. New soup goes into the pot while the old soup is still cooking, and the pot is never emptied. Shops that work this way may use a wide rice cauldron, the hagama, instead of a tall stockpot.

Outside the city the bowl has a name for being heavy. Inside it the range is wide. A regional broadcaster found that many shops use almost no lard and serve a light soup, and the ramen museum also counts a good number of light bowls beside the dense ones.

The noodles were traditionally served soft, to take up the soup, and there was no kaedama, the extra portion of noodles that Hakata's bowls are known for. More shops now offer firm noodles and refills. A common side order is yakimeshi, rice fried with the soy seasoning made for the ramen.$gus267$,
     v_geo, ST_SetSRID(ST_MakePoint(130.51667, 33.31667), 4326), 'draft', 'dish', 'VARIANT', 'unevidenced')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_new := v_n = 1;
  v_changed := v_changed + v_n;

  IF NOT v_new THEN
    RAISE NOTICE 'gus-267: the dish is here already; nothing is written over it';
  ELSE
    INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text) VALUES
    ('716e6a68-21ec-539e-bb0d-1e2e0522809d', c_dish, 'short', 'en', 1, $gus267$Straight wheat noodles, a little thicker than Hakata's, in a cloudy pork-bone soup, often with a sheet of nori on top. $gus267$),
    ('8c459877-af22-559f-a0d4-8e2643a2d6df', c_dish, 'short', 'en', 2, $gus267$The pot is topped up as it boils down, where Hakata's soup is used up each day. $gus267$),
    ('7f7e579b-8136-587b-9ff8-f8fd2d0c102b', c_dish, 'short', 'en', 3, $gus267$Some shops cook it dense and strong-smelling, others keep it light.$gus267$),
    ('a91c1621-ceff-533e-8558-c418f577e043', c_dish, 'long', 'en', 1, $gus267$Kurume's best-known method is called yobimodoshi, “calling back”. $gus267$),
    ('21b70707-9f11-5173-81f0-66bd61b070bb', c_dish, 'long', 'en', 2, $gus267$New soup goes into the pot while the old soup is still cooking, and the pot is never emptied. $gus267$),
    ('04aa8f6e-e3d2-5ff0-a599-bd52f449737b', c_dish, 'long', 'en', 3, $gus267$Shops that work this way may use a wide rice cauldron, the hagama, instead of a tall stockpot.

$gus267$),
    ('3a10f4c8-a79f-510b-8f4f-48880693f22b', c_dish, 'long', 'en', 4, $gus267$Outside the city the bowl has a name for being heavy. $gus267$),
    ('7fce78fe-9e1e-59b2-85d2-2fda607f9ede', c_dish, 'long', 'en', 5, $gus267$Inside it the range is wide. $gus267$),
    ('8ab48967-2e7a-5a55-9604-c2dc938b0a02', c_dish, 'long', 'en', 6, $gus267$A regional broadcaster found that many shops use almost no lard and serve a light soup, and the ramen museum also counts a good number of light bowls beside the dense ones.

$gus267$),
    ('a246129d-7440-58bb-ac6b-f9d1dea4b835', c_dish, 'long', 'en', 7, $gus267$The noodles were traditionally served soft, to take up the soup, and there was no kaedama, the extra portion of noodles that Hakata's bowls are known for. $gus267$),
    ('2f5b935a-c45a-5361-9023-1740d40c1add', c_dish, 'long', 'en', 8, $gus267$More shops now offer firm noodles and refills. $gus267$),
    ('f1a341e1-a6ad-50f0-94e2-df9b473345a9', c_dish, 'long', 'en', 9, $gus267$A common side order is yakimeshi, rice fried with the soy seasoning made for the ramen.$gus267$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary) VALUES
      (c_dish, 'ja', 'Jpan', '久留米ラーメン', 'endonym', true),
      (c_dish, 'ja', 'Latn', 'Kurume rāmen', 'romanization', false),
      (c_dish, 'en', 'Latn', 'Kurume ramen', 'exonym', true);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary) SELECT c_dish, id, true FROM public.dish_families WHERE slug = 'noodle-soup';
    INSERT INTO public.dish_dish_cuisines (dish_id, value_id, is_primary) SELECT c_dish, id, true FROM public.dish_cuisines WHERE slug = 'japanese';
    INSERT INTO public.dish_dish_courses (dish_id, value_id) SELECT c_dish, id FROM public.dish_courses WHERE slug = 'main-course';
    INSERT INTO public.dish_dish_techniques (dish_id, value_id) SELECT c_dish, id FROM public.dish_techniques WHERE slug = 'boiling';
    v_changed := v_changed + 4;

    -- 2. THE INGREDIENTS.
    CREATE TEMP TABLE gus267_ing (position integer, name text, slugs text[], category text, optional boolean, note text) ON COMMIT DROP;
    INSERT INTO gus267_ing VALUES
    (1, $gus267$Pork-bone broth$gus267$, ARRAY['pork-bone-broth', 'tonkotsu-broth'], 'broth', false, NULL::text),
    (2, $gus267$Wheat noodles$gus267$, ARRAY['wheat-noodles'], 'noodle', false, $gus267$Straight, made with little water, a little thicker than Hakata’s.$gus267$),
    (3, $gus267$Salt or light soy seasoning$gus267$, ARRAY['salt-or-light-soy-seasoning'], 'savoury-sauces', false, $gus267$One or the other.$gus267$),
    (4, $gus267$Sliced pork (chāshū)$gus267$, ARRAY['chashu', 'chashu-pork'], 'cooked-cured-or-seasoned-meat', false, NULL::text),
    (5, $gus267$Green onion$gus267$, ARRAY['green-onion', 'spring-onion', 'scallion', 'scallions'], 'spring-onions-and-similar', false, NULL::text),
    (6, $gus267$Wood-ear mushroom$gus267$, ARRAY['wood-ear-mushroom', 'wood-ear', 'wood-ear-mushrooms'], 'fungi', true, NULL::text),
    (7, $gus267$Nori$gus267$, ARRAY['nori'], 'red-algae', true, $gus267$Many shops add it.$gus267$),
    (8, $gus267$Bamboo shoots (menma)$gus267$, ARRAY['menma'], 'fermented-or-pickled-vegetables', true, NULL::text),
    (9, $gus267$Fried pork back fat$gus267$, ARRAY['fried-pork-back-fat'], 'mammals-fat-tissue', true, $gus267$In some old shops.$gus267$),
    (10, $gus267$Garlic$gus267$, ARRAY['garlic'], 'garlic-and-similar', true, $gus267$In the soup at some shops; grated at the table.$gus267$),
    (11, $gus267$Ginger$gus267$, ARRAY['ginger', 'fresh-ginger'], 'root-and-rhizome-spices', true, $gus267$In the soup at some shops.$gus267$),
    (12, $gus267$Red ginger$gus267$, ARRAY['red-pickled-ginger', 'beni-shoga', 'red-ginger'], 'fermented-or-pickled-vegetables', true, $gus267$At the table.$gus267$),
    (13, $gus267$Sesame$gus267$, ARRAY['sesame-seeds', 'sesame-seed', 'sesame'], 'oilseeds', true, $gus267$At the table.$gus267$);
    INSERT INTO public.ingredients (canonical_name, slug, category, status, created_by)
    SELECT g.name, g.slugs[1], g.category, 'draft', 'gus-267' FROM gus267_ing g
     WHERE NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.slug = ANY (g.slugs));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    RAISE NOTICE 'gus-267: % ingredient(s) added to the catalogue, % found there', v_n, 13 - v_n;
    INSERT INTO public.dish_ingredients (dish_id, ingredient_id, position, is_optional, role, preparation_note)
    SELECT c_dish, (SELECT i.id FROM public.ingredients i WHERE i.slug = ANY (g.slugs) ORDER BY array_position(g.slugs, i.slug) LIMIT 1),
           g.position, g.optional, CASE WHEN g.optional THEN 'optional' ELSE 'core' END, g.note
      FROM gus267_ing g;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    -- 3. THE SOURCES these rows need. The bundle declares the same rows.
    INSERT INTO public.sources (id, source_type, title, url, year, language, citation_text, source_class) VALUES
    ('9761b6e6-4df3-53f6-87de-e7f464bfd29c', 'web', $gus267$Kurume Convention & Visitors Bureau — Kurume ramen$gus267$, $gus267$https://welcome-kurume.com/enjoys/gourmet/foods_01.html$gus267$, NULL::integer, 'ja', $gus267$久留米観光コンベンション国際交流協会「久留米ラーメン」久留米公式観光サイト ほとめきの街.$gus267$, 'S3'),
    ('2aa47a09-f06d-5baa-bd54-a8efc35655c6', 'web', $gus267$KBC Kyushu Asahi Broadcasting — Kurume City$gus267$, $gus267$https://kbc.co.jp/wish/article/1403/$gus267$, 2019, 'ja', $gus267$九州朝日放送「福岡絶品ラーメンすすりまくり！第1週久留米市」2019年1月7日.$gus267$, 'S5'),
    ('d6babab1-c901-519b-8404-488f7f149107', 'web', $gus267$Agency for Cultural Affairs — 100-Year Food, Kyushu and Okinawa$gus267$, $gus267$https://www.bunka.go.jp/seisaku/shokubunka/foodculture/hyakunenfood/jirei/list_area06.html$gus267$, 2026, 'ja', $gus267$文化庁「100年フード」九州・沖縄, 久留米ラーメン（令和7年度認定）.$gus267$, 'S3'),
    ('95e07791-538f-5f99-b66c-f865797116d0', 'web', $gus267$Shin-Yokohama Ramen Museum — Kurume ramen$gus267$, $gus267$https://www.raumen.co.jp/rapedia/study_japan/study_raumen_kurume.html$gus267$, NULL::integer, 'ja', $gus267$新横浜ラーメン博物館「久留米ラーメン」.$gus267$, 'S3')
    ON CONFLICT (id) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('323fe011-4372-57e8-b1df-697dd6fa922e', '9761b6e6-4df3-53f6-87de-e7f464bfd29c', 'dish', c_dish, $gus267$Kurume tops up the pot (yobimodoshi) where Hakata uses the soup up each day; the noodles are straight and a little thicker.$gus267$, $gus267$久留米ラーメンは、羽釜で炊き出したスープに減った分を継ぎ足しながら煮込み続ける「呼び戻し」という方法で作られますが、博多・長浜ラーメンでは寸胴鍋で仕込んだスープを日々使い切る「取りきり」という方法で作られます。$gus267$),
    ('d343e065-26fc-518c-b59e-c3648bec0c0c', '95e07791-538f-5f99-b66c-f865797116d0', 'dish', c_dish, $gus267$Toppings, condiments and seasoning; dense and light bowls side by side.$gus267$, $gus267$ネギは万能ネギのみじん切り。チャーシュー、キクラゲ、海苔など。卓上薬味でおろしニンニク、紅生姜、ゴマなどが多い。$gus267$),
    ('ce27ee3e-dec3-59f9-8b38-023ec336b4b6', '2aa47a09-f06d-5baa-bd54-a8efc35655c6', 'dish', c_dish, $gus267$Soft noodles and no refills by tradition; more shops now offer both. Yakimeshi is the usual side order.$gus267$, $gus267$もともと麺にしっかりスープを染み込ませるヤワ麺文化で替え玉もなかったが、近年、カタ麺や替え玉に対応するところも増えた$gus267$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    -- 4. THE PLACE, the side order, and the link to ramen.
    INSERT INTO public.dish_place_associations
      (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
       evidence_status, research_outcome, review_state, publication_state)
    VALUES ('b06b7a45-f6db-5be9-ba15-fa44a72f779c', c_dish, 'established_tradition', 'place', v_geo,
       'The Agency for Cultural Affairs lists the ramen of Kurume, in Fukuoka Prefecture, among its hundred-year foods.', 'editorial',
       'evidenced', 'completed', 'accepted', 'published');
    INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
    VALUES ('b06b7a45-f6db-5be9-ba15-fa44a72f779c', 'd6babab1-c901-519b-8404-488f7f149107', '久留米ラーメンは、昭和12年（1937年）に福岡県久留米市の屋台でその歩みを始めた', true);
    INSERT INTO public.dish_accompaniments
      (id, dish_id, label, label_local, role, frequency, region_note, explanation, sequence, evidence_status, source_id, locator)
    VALUES ('2daaffae-4003-5108-b6e8-932dbd49a9da', c_dish, 'Yakimeshi', '久留米やきめし', 'side', 'typical', 'Kurume', 'Rice fried with the soy seasoning made for the ramen.', 1, 'likely',
       '2aa47a09-f06d-5baa-bd54-a8efc35655c6', '店によりラーメンの醤油ダレで味付けする“久留米やきめし”がテッパンのサイドメニュー。');
    INSERT INTO public.dish_relations (id, from_dish_id, to_dish_id, relation_type, relation_type_id, reason, is_symmetric, status, direction_known)
    VALUES ('c65e6b4e-b975-5ab0-8d7b-0c2612af80e8', c_ramen, c_dish, 'regional_variant_of', v_type,
       'Cloudy pork-bone soup from a pot that is topped up, with straight noodles a little thicker than Hakata''s.', false, 'active', true);
    v_changed := v_changed + 4;
  END IF;
  RAISE NOTICE 'gus-267: % row(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF v_new AND (SELECT status FROM public.dishes WHERE id = c_dish) <> 'draft' THEN
    RAISE EXCEPTION 'P1: the new dish is visible';
  END IF;
  v_passed := v_passed + 1;

  IF (SELECT count(*) FROM public.dish_ingredients WHERE dish_id = c_dish) < 5
     OR (v_new AND (SELECT count(*) FROM public.dish_ingredients WHERE dish_id = c_dish) <> 13) THEN
    RAISE EXCEPTION 'P2: the ingredient list is not complete';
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

  IF NOT EXISTS (SELECT 1 FROM public.dish_relations WHERE from_dish_id = c_ramen AND to_dish_id = c_dish AND relation_type = 'regional_variant_of') THEN
    RAISE EXCEPTION 'P4: the link to ramen is missing';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations WHERE dish_id = c_dish AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P5: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS267_KURUME_RAMEN_DRAFT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
