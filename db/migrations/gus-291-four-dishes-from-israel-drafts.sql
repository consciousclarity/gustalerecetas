-- gus-291: four dishes from Israel, as DRAFTS: ptitim, sabich, Jerusalem mixed
-- grill and ziva. Alejandro asked for them on 2026-12-30.
--
-- WHAT THIS IS
-- ------------
-- Each dish with its names, texts, ingredients, place and sources. The texts
-- are written from 16 pages that were read and saved (gustale-state, captures/).
--
-- NOTHING BECOMES VISIBLE. The rows are `status = 'draft'`: not in the API, the
-- sitemap or the search. Each goes public with "Publish" in the admin.
--
-- WHERE THE SOURCES DISAGREE, the text says so: the year of ptitim and what it
-- was modelled on, how the first sabich came about, who made the first mixed
-- grill and whether liver belongs in it, the year of ziva.
--
-- THE PLACE is the country, like on most pages; the explanation names the town.
--
-- THE CATALOGUE. An ingredient that live already has under one of the names
-- listed below is used as it is; only a missing one is created, as a draft.
--
-- THE GUARD is the live falafel row, by id and slug. If a dish with one of
-- the four addresses exists that this file did not make, it stops.
--
-- Rollback: db/migrations/rollback/gus-291-four-dishes-from-israel-drafts.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_geo     uuid;
  v_n       integer;
  v_new     boolean;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = '1917ea50-e801-4003-8188-66c5448ce46e' AND slug = 'falafel') THEN
    RAISE NOTICE 'gus-291: the live falafel page is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.dishes WHERE slug IN ('ptitim', 'sabich', 'jerusalem-mixed-grill', 'ziva') AND id NOT IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab')) THEN
    RAISE EXCEPTION 'gus-291: one of the four addresses is taken by another dish';
  END IF;
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab');
  IF v_n NOT IN (0, 4) THEN
    RAISE EXCEPTION 'gus-291: only % of the four dishes are here', v_n;
  END IF;
  v_new := v_n = 0;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_geo FROM public.geo_entities WHERE iso_code = 'IL' AND entity_type = 'country';
  IF v_geo IS NULL
     OR (SELECT count(*) FROM public.dish_courses WHERE slug = 'main-course') <> 1
     OR (SELECT count(*) FROM public.dish_courses WHERE slug = 'side') <> 1
     OR (SELECT count(*) FROM public.dish_courses WHERE slug = 'snack') <> 1
     OR (SELECT count(*) FROM public.dish_cuisines WHERE slug = 'israeli') <> 1
     OR (SELECT count(*) FROM public.dish_families WHERE slug = 'chicken-dish') <> 1
     OR (SELECT count(*) FROM public.dish_families WHERE slug = 'filled-pastry') <> 1
     OR (SELECT count(*) FROM public.dish_families WHERE slug = 'pasta') <> 1
     OR (SELECT count(*) FROM public.dish_families WHERE slug = 'sandwich') <> 1
     OR (SELECT count(*) FROM public.dish_techniques WHERE slug = 'baking') <> 1
     OR (SELECT count(*) FROM public.dish_techniques WHERE slug = 'boiling') <> 1
     OR (SELECT count(*) FROM public.dish_techniques WHERE slug = 'frying') <> 1
     OR (SELECT count(*) FROM public.ingredient_categories WHERE slug IN ('aromatic-herbs', 'brined-cheese-feta-type-and-similar', 'cereal-and-cereal-like-flours', 'cucurbits-fruiting-vegetables', 'eggs-and-egg-products', 'fermented-or-pickled-vegetables', 'fruit-spices', 'leavened-bread-and-similar', 'legumes-nuts-oilseeds-and-spices', 'liquid', 'oil', 'oilseeds', 'onions-and-similar', 'pastry-based-on-laminated-dough', 'potatoes-and-similar', 'poultry', 'poultry-edible-offal-non-muscle-other-than-liver-and-kidney', 'poultry-liver', 'primary-derivatives-from-nuts-and-similar-seeds', 'produce', 'ripened-cheese', 'root-and-rhizome-spices', 'savoury-sauces', 'seasonings', 'seed-spices', 'solanacea', 'whole-eggs')) <> 27 THEN
    RAISE EXCEPTION 'gus-291: the country or a category it needs is missing';
  END IF;

  IF NOT v_new THEN
    RAISE NOTICE 'gus-291: the four dishes are here already; nothing is written over them';
  ELSE
  -- 1. THE DISHES, as drafts.
  INSERT INTO public.dishes
    (id, canonical_name, slug, short_description, long_description, origin_geo_id, origin_location,
     status, content_type, entity_role, divergence_evidence_status)
  SELECT x.id::uuid, x.name, x.slug, x.short, x.long, v_geo, x.pt, 'draft', 'dish', 'CANONICAL', 'unevidenced'
    FROM (VALUES
    ('79736779-9b07-5385-b4a1-ed002154c6c4', $gus291$Ptitim$gus291$, 'ptitim', $gus291$Small grains of toasted wheat pasta, first made in the shape of rice and later also as round pearls. In Israel they are plain family food that children love. Abroad the round ones are sold as Israeli couscous.$gus291$, $gus291$In the early 1950s food was rationed in Israel, and many newcomers from the Middle East missed their rice. The well-known story says that Prime Minister David Ben-Gurion asked Eugen Propper, a founder of the food company Osem, for a substitute made of wheat. The first grains looked like rice, and people called them “Ben-Gurion rice”. Osem’s own timeline puts this in 1950. Others write 1951 or 1953.

Osem told this story for years and printed it on the packets. In 2023 the magazine Time Out Tel Aviv had doubts. The chef Nof Atamna-Ismaeel, an expert on Arab cooking in Israel, told it that ptitim look to her like a copy of shaeriya, a Palestinian pasta in tiny pieces like rice, dried in the sun and lightly fried before it is cooked. Italian orzo was possible too, she said. A columnist of the Forward names a third model: farfel, the small noodles of Eastern European Jews.

The dough is made of hard wheat, like other pasta, and then roasted in a drum. That gives the grains their flavour and keeps them firm in the pot. Couscous is something else: semolina rolled into tiny balls and steamed over a stew. Palestinian maftoul looks similar, but it is made of wholemeal flour and steamed.

The English name comes from New York, or so the story goes. In the early 1990s the chef Don Pintabona was a guest of the Israeli cook Mika Sharon. He tried the ptitim she had made for her little daughter, and soon they were on his menu as “Israeli couscous”.$gus291$, NULL::geometry),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37', $gus291$Sabich$gus291$, 'sabich', $gus291$Pita filled with fried aubergine, a hard-boiled egg, chopped salad, tahini and amba, a sour mango sauce. Boiled potato, hummus or pickles may go in as well.$gus291$, $gus291$On Sabbath mornings the Jews of Iraq ate what had been cooked before the day of rest began: eggs that had turned brown overnight in the pot, aubergine fried in advance, salad and amba. Each person put together a plate. Nobody in Baghdad knew a dish called sabich.

The sandwich comes from a kiosk on Uziel Street in Ramat Gan, next to Tel Aviv. Sabich Tzvi Halabi, born in Baghdad, took it over in 1961 and ran it with his friend Yaakov Sasson. It stood at the last stop of bus line 63. In one account the drivers asked for a proper meal. Sasson’s sons tell it another way: the two friends brought pita with egg and aubergine left over from the Sabbath for themselves, and the customers wanted some too.

The name is his. People called out “make me one too, Sabich”, and the word passed to the food. That it stands for the Hebrew words for salad, egg and “more aubergine” is a later invention. A morning is hidden in it all the same. Another man from Iraq with the same name told his daughter that it means first light.

In the early 1980s the stand moved to Negba Street, where the two families still run it, two weeks each in turn. The amba travelled further. Jewish merchants from Baghdad who traded with Bombay brought pickled mango home to Iraq, and in the 1950s it came to Israel with the immigrants.$gus291$, ST_SetSRID(ST_MakePoint(34.8248, 32.0684), 4326)),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e', $gus291$Jerusalem mixed grill$gus291$, 'jerusalem-mixed-grill', $gus291$Chicken hearts and spleens with pieces of chicken and turkey, seared with onion, cumin and pepper on a very hot iron plate. It comes in a pita or on a plate, with pickles and often amba or tahini.$gus291$, $gus291$The place is not in doubt: it is the Mahane Yehuda market in Jerusalem. Who made it first is another matter: at least four eateries have claimed it. The best-known claim is that of Hatzot, which has it written on its awning. There, the story goes, the founder Avraham Agami ran out of charcoal one day in 1970 and threw the meat on an iron plate over gas. Others name Makam, a grill house on Agrippas Street that has since closed. The writer Joel Haber, who lives next door to Hatzot, looked into it and found that nobody can know.

The iron plate makes the dish. Despite its English name it is not cooked over charcoal. At Hatzot the plate is at 250 degrees. The meat is turned all the time, the onion comes later, and the spices go in at the end because they would burn.

Liver is the great argument. Hatzot leaves it out. Kosher rules ask for liver to be grilled over a fire first, and that slows the cook down. Other kitchens add it. Some recipes also call for lamb, but Haber has never met it in a restaurant in Jerusalem.

It was food for people who bought a chicken and used all of it. That has changed. Many places now sell plain breast meat under the same name, and purists don’t accept it.$gus291$, ST_SetSRID(ST_MakePoint(35.2124, 31.7857), 4326)),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab', $gus291$Ziva$gus291$, 'ziva', $gus291$Flaky pastry rolled around cheese, bent into the shape of a U and baked. It comes with grated tomato and skhug, the hot sauce of the Yemenite Jews, and a hard-boiled egg if you like.$gus291$, $gus291$Ziva is a woman’s name. Ziva Tawil was head waitress at Nargila, a restaurant in Tel Aviv, and the partner of its owner, Neri Avneri. The pastry was her invention, and it got her name. His friends laughed at it, he said later. Shortly before his death he told her: “I am ziva’s father, but you are her mother.”

Nargila served the food of the Yemenite Jews, malawach and jachnun, around the clock, and people came to go out as much as to eat. Avneri opened the first one in 1983, with his mother at the stove, and in the best years there were 22. A cheese pastry was no classic of Yemenite cooking, but it became what he is remembered for. The year 1989 is often given for it. The newspapers that wrote about his life name no year.

The dough is puff pastry, or that of malawach, the flaky flatbread from Yemen. At Nargila the filling was yellow cheese and salty white cheese. Home cooks add olives and scatter sesame on top. One of them calls it a kind of cheese bourekas, only bigger.$gus291$, ST_SetSRID(ST_MakePoint(34.7818, 32.0853), 4326))) AS x(id, name, slug, short, long, pt);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text) VALUES
    ('4fcd3d19-bf07-5841-bd21-1833bcbae032', '79736779-9b07-5385-b4a1-ed002154c6c4', 'short', 'en', 1, $gus291$Small grains of toasted wheat pasta, first made in the shape of rice and later also as round pearls. $gus291$),
    ('c2db59d7-b128-5c95-a026-b8933b367870', '79736779-9b07-5385-b4a1-ed002154c6c4', 'short', 'en', 2, $gus291$In Israel they are plain family food that children love. $gus291$),
    ('8e64058e-e0e0-5950-b968-666dc24cedb6', '79736779-9b07-5385-b4a1-ed002154c6c4', 'short', 'en', 3, $gus291$Abroad the round ones are sold as Israeli couscous.$gus291$),
    ('9607adb2-0b88-596e-8532-15d787b66c57', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 1, $gus291$In the early 1950s food was rationed in Israel, and many newcomers from the Middle East missed their rice. $gus291$),
    ('1386e0da-8042-5896-904a-f789733db83c', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 2, $gus291$The well-known story says that Prime Minister David Ben-Gurion asked Eugen Propper, a founder of the food company Osem, for a substitute made of wheat. $gus291$),
    ('94b773b7-a684-5e80-b012-47ebdb8ae98d', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 3, $gus291$The first grains looked like rice, and people called them “Ben-Gurion rice”. $gus291$),
    ('e89f24d0-db51-5afa-ad0e-e891c7be3b8d', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 4, $gus291$Osem’s own timeline puts this in 1950. $gus291$),
    ('f1a1ed25-ca06-521f-abea-1cae8fdd8a78', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 5, $gus291$Others write 1951 or 1953.

$gus291$),
    ('c7822ea0-6b8f-5063-812a-90f9474aab69', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 6, $gus291$Osem told this story for years and printed it on the packets. $gus291$),
    ('a9e1e4c4-c5b3-5c52-bdbd-e7a499d79da7', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 7, $gus291$In 2023 the magazine Time Out Tel Aviv had doubts. $gus291$),
    ('3f1ec44e-be99-5b42-8137-0920ba983652', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 8, $gus291$The chef Nof Atamna-Ismaeel, an expert on Arab cooking in Israel, told it that ptitim look to her like a copy of shaeriya, a Palestinian pasta in tiny pieces like rice, dried in the sun and lightly fried before it is cooked. $gus291$),
    ('35ae70d4-c72c-5af7-b281-0fd9cd144654', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 9, $gus291$Italian orzo was possible too, she said. $gus291$),
    ('b736c92c-9a85-50c0-a1db-94e68a494c91', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 10, $gus291$A columnist of the Forward names a third model: farfel, the small noodles of Eastern European Jews.

$gus291$),
    ('dcf59ec9-467f-59c0-a107-c3965512ade5', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 11, $gus291$The dough is made of hard wheat, like other pasta, and then roasted in a drum. $gus291$),
    ('dce5bfe0-86c0-5fff-b338-6a228f318a17', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 12, $gus291$That gives the grains their flavour and keeps them firm in the pot. $gus291$),
    ('ccda41ab-4fe2-5620-b3b0-935ee136a1b0', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 13, $gus291$Couscous is something else: semolina rolled into tiny balls and steamed over a stew. $gus291$),
    ('7713a6af-cfb2-555a-a0ff-59b9758146e0', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 14, $gus291$Palestinian maftoul looks similar, but it is made of wholemeal flour and steamed.

$gus291$),
    ('7a439720-46f2-5c5f-8da3-5947a8b82747', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 15, $gus291$The English name comes from New York, or so the story goes. $gus291$),
    ('3d827dba-68d0-5e72-93c0-45939d2c97ee', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 16, $gus291$In the early 1990s the chef Don Pintabona was a guest of the Israeli cook Mika Sharon. $gus291$),
    ('ce2b2708-974a-5ce2-b3bd-0f34dfca7f64', '79736779-9b07-5385-b4a1-ed002154c6c4', 'long', 'en', 17, $gus291$He tried the ptitim she had made for her little daughter, and soon they were on his menu as “Israeli couscous”.$gus291$),
    ('12115010-5983-51e9-a070-4e2176400eae', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'short', 'en', 1, $gus291$Pita filled with fried aubergine, a hard-boiled egg, chopped salad, tahini and amba, a sour mango sauce. $gus291$),
    ('1aaf93a6-f834-52cf-bea4-7dc6529860e3', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'short', 'en', 2, $gus291$Boiled potato, hummus or pickles may go in as well.$gus291$),
    ('23814a53-e01b-5056-bd68-0d1260b0db08', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 1, $gus291$On Sabbath mornings the Jews of Iraq ate what had been cooked before the day of rest began: eggs that had turned brown overnight in the pot, aubergine fried in advance, salad and amba. $gus291$),
    ('c237435e-57b3-5b2c-8e92-0dda681513d4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 2, $gus291$Each person put together a plate. $gus291$),
    ('ed445962-0350-52cb-83da-7a47636884e6', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 3, $gus291$Nobody in Baghdad knew a dish called sabich.

$gus291$),
    ('0b9760ef-3ef4-5cd4-8d13-e9a1595be720', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 4, $gus291$The sandwich comes from a kiosk on Uziel Street in Ramat Gan, next to Tel Aviv. $gus291$),
    ('715ae668-52d6-5e2b-8351-efa30831cd20', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 5, $gus291$Sabich Tzvi Halabi, born in Baghdad, took it over in 1961 and ran it with his friend Yaakov Sasson. $gus291$),
    ('ba9b16be-ae88-51bd-8372-5fa6f180af8d', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 6, $gus291$It stood at the last stop of bus line 63. $gus291$),
    ('2c8c92f4-dcb7-595c-9b3d-8753e4ca6cbd', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 7, $gus291$In one account the drivers asked for a proper meal. $gus291$),
    ('b63e55ab-1049-5c64-b0e1-76f1adbb2951', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 8, $gus291$Sasson’s sons tell it another way: the two friends brought pita with egg and aubergine left over from the Sabbath for themselves, and the customers wanted some too.

$gus291$),
    ('3ff53f4a-9754-5901-8248-375d8d1c8fe9', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 9, $gus291$The name is his. $gus291$),
    ('22084481-f183-538f-a71c-61e572ce7ccf', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 10, $gus291$People called out “make me one too, Sabich”, and the word passed to the food. $gus291$),
    ('1bf3e0e1-a347-5433-a299-6f32e4c52a5e', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 11, $gus291$That it stands for the Hebrew words for salad, egg and “more aubergine” is a later invention. $gus291$),
    ('65130738-164a-5ef6-86b4-98144615cc6a', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 12, $gus291$A morning is hidden in it all the same. $gus291$),
    ('caf114a7-2a2d-5fd7-a1b1-041548e18573', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 13, $gus291$Another man from Iraq with the same name told his daughter that it means first light.

$gus291$),
    ('20714f49-8b43-5d82-8908-1670aeba180b', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 14, $gus291$In the early 1980s the stand moved to Negba Street, where the two families still run it, two weeks each in turn. $gus291$),
    ('816b3538-3042-565c-bad7-7f284a785e59', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 15, $gus291$The amba travelled further. $gus291$),
    ('2f527946-be98-5208-aa97-8aad91523683', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'long', 'en', 16, $gus291$Jewish merchants from Baghdad who traded with Bombay brought pickled mango home to Iraq, and in the 1950s it came to Israel with the immigrants.$gus291$),
    ('e9c3f54c-0c1a-59c1-bd9e-a6772ce8e221', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'short', 'en', 1, $gus291$Chicken hearts and spleens with pieces of chicken and turkey, seared with onion, cumin and pepper on a very hot iron plate. $gus291$),
    ('c720a061-4dc0-5d1b-bfeb-8bbec7fd8812', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'short', 'en', 2, $gus291$It comes in a pita or on a plate, with pickles and often amba or tahini.$gus291$),
    ('c9cce0e9-6576-55d1-ba73-a8c951ec716e', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 1, $gus291$The place is not in doubt: it is the Mahane Yehuda market in Jerusalem. $gus291$),
    ('009c0583-cc6b-58d7-b241-3821c5110ce2', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 2, $gus291$Who made it first is another matter: at least four eateries have claimed it. $gus291$),
    ('d57f1494-2629-5451-abe3-5f581c6fb285', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 3, $gus291$The best-known claim is that of Hatzot, which has it written on its awning. $gus291$),
    ('2bb76432-894e-52ae-aa30-54246069a2e7', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 4, $gus291$There, the story goes, the founder Avraham Agami ran out of charcoal one day in 1970 and threw the meat on an iron plate over gas. $gus291$),
    ('d82bbb13-a23b-5d1b-ac1e-671e2474df58', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 5, $gus291$Others name Makam, a grill house on Agrippas Street that has since closed. $gus291$),
    ('b7f4ecf6-9030-5a7b-b0d7-31a39da5e170', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 6, $gus291$The writer Joel Haber, who lives next door to Hatzot, looked into it and found that nobody can know.

$gus291$),
    ('44bd180f-c412-5531-9d76-3e8f969aa2ae', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 7, $gus291$The iron plate makes the dish. $gus291$),
    ('a097b299-ecf6-553c-82bd-33591e22cf78', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 8, $gus291$Despite its English name it is not cooked over charcoal. $gus291$),
    ('6741760a-5f4a-5a48-8557-fb81e5ab1959', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 9, $gus291$At Hatzot the plate is at 250 degrees. $gus291$),
    ('d2a7b70f-489e-5feb-865d-be17fb20fbdc', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 10, $gus291$The meat is turned all the time, the onion comes later, and the spices go in at the end because they would burn.

$gus291$),
    ('89b3e758-b965-5508-940d-3fa80ae07e0e', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 11, $gus291$Liver is the great argument. $gus291$),
    ('d683cf45-8295-5a85-941c-dfa41dd35cd2', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 12, $gus291$Hatzot leaves it out. $gus291$),
    ('02e204e7-0dcd-53a8-8fa2-e62e442cf29a', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 13, $gus291$Kosher rules ask for liver to be grilled over a fire first, and that slows the cook down. $gus291$),
    ('de47a607-4b90-5771-a498-bd8dbc96a22f', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 14, $gus291$Other kitchens add it. $gus291$),
    ('2c2d756f-387c-5428-8d76-58d2ba595f17', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 15, $gus291$Some recipes also call for lamb, but Haber has never met it in a restaurant in Jerusalem.

$gus291$),
    ('41ca717e-76f8-540c-9abb-892573323315', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 16, $gus291$It was food for people who bought a chicken and used all of it. $gus291$),
    ('e78cd726-f84e-5d7a-a0ff-58aa821bc035', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 17, $gus291$That has changed. $gus291$),
    ('2bb3a95e-a4bb-5437-959d-64bc310d9791', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'long', 'en', 18, $gus291$Many places now sell plain breast meat under the same name, and purists don’t accept it.$gus291$),
    ('c5cffe50-07a0-5898-a7f8-8c7f9b1dc6c9', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'short', 'en', 1, $gus291$Flaky pastry rolled around cheese, bent into the shape of a U and baked. $gus291$),
    ('182fa491-cdb1-55a5-ad96-9e36451792ea', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'short', 'en', 2, $gus291$It comes with grated tomato and skhug, the hot sauce of the Yemenite Jews, and a hard-boiled egg if you like.$gus291$),
    ('0c167b38-3f96-587d-8b39-6103258d1a6e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 1, $gus291$Ziva is a woman’s name. $gus291$),
    ('39004409-eb36-5980-b618-2bf19f955dc9', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 2, $gus291$Ziva Tawil was head waitress at Nargila, a restaurant in Tel Aviv, and the partner of its owner, Neri Avneri. $gus291$),
    ('235e0349-f0d8-5525-8940-72e6592e6707', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 3, $gus291$The pastry was her invention, and it got her name. $gus291$),
    ('1d0cc3ce-07a4-539a-8fa7-29a03df140cd', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 4, $gus291$His friends laughed at it, he said later. $gus291$),
    ('860a125b-76e8-5097-bd16-25deb5a81a20', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 5, $gus291$Shortly before his death he told her: “I am ziva’s father, but you are her mother.”

$gus291$),
    ('8103e9b8-bd3c-57f9-94b2-9fb7c55d87cf', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 6, $gus291$Nargila served the food of the Yemenite Jews, malawach and jachnun, around the clock, and people came to go out as much as to eat. $gus291$),
    ('8cf51af4-d792-5308-90f4-6419da9ffa90', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 7, $gus291$Avneri opened the first one in 1983, with his mother at the stove, and in the best years there were 22. $gus291$),
    ('947bdadb-41b4-5fe8-9864-618a1d434e93', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 8, $gus291$A cheese pastry was no classic of Yemenite cooking, but it became what he is remembered for. $gus291$),
    ('c4e7e800-930e-562b-a953-e93a2bca0e49', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 9, $gus291$The year 1989 is often given for it. $gus291$),
    ('4830d5ef-09cb-5b17-92bd-f81f8b55d1e0', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 10, $gus291$The newspapers that wrote about his life name no year.

$gus291$),
    ('25277bb0-0309-5573-8bd0-490d72f822bb', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 11, $gus291$The dough is puff pastry, or that of malawach, the flaky flatbread from Yemen. $gus291$),
    ('092a2445-2e02-5465-8e8e-4797d2ef52ad', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 12, $gus291$At Nargila the filling was yellow cheese and salty white cheese. $gus291$),
    ('50aadc8d-3b67-56e1-9c66-9e46ba9228d2', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 13, $gus291$Home cooks add olives and scatter sesame on top. $gus291$),
    ('76c8d6e4-4f33-59eb-9b15-bc495c220f7a', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'long', 'en', 14, $gus291$One of them calls it a kind of cheese bourekas, only bigger.$gus291$);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary) VALUES
    ('79736779-9b07-5385-b4a1-ed002154c6c4', 'he', 'Hebr', $gus291$פתיתים$gus291$, 'endonym', true),
    ('79736779-9b07-5385-b4a1-ed002154c6c4', 'he', 'Latn', $gus291$ptitim$gus291$, 'romanization', false),
    ('79736779-9b07-5385-b4a1-ed002154c6c4', 'en', 'Latn', $gus291$Ptitim$gus291$, 'exonym', true),
    ('79736779-9b07-5385-b4a1-ed002154c6c4', 'en', 'Latn', $gus291$Israeli couscous$gus291$, 'exonym', false),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'he', 'Hebr', $gus291$סביח$gus291$, 'endonym', true),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'he', 'Latn', $gus291$sabiḥ$gus291$, 'romanization', false),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'en', 'Latn', $gus291$Sabich$gus291$, 'exonym', true),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'he', 'Hebr', $gus291$מעורב ירושלמי$gus291$, 'endonym', true),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'he', 'Latn', $gus291$me’orav yerushalmi$gus291$, 'romanization', false),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'en', 'Latn', $gus291$Jerusalem mixed grill$gus291$, 'exonym', true),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'he', 'Hebr', $gus291$זיווה$gus291$, 'endonym', true),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'he', 'Latn', $gus291$ziva$gus291$, 'romanization', false),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'en', 'Latn', $gus291$Ziva$gus291$, 'exonym', true);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary) SELECT '79736779-9b07-5385-b4a1-ed002154c6c4', id, true FROM public.dish_families WHERE slug = 'pasta';
  INSERT INTO public.dish_dish_cuisines (dish_id, value_id, is_primary) SELECT '79736779-9b07-5385-b4a1-ed002154c6c4', id, true FROM public.dish_cuisines WHERE slug = 'israeli';
  INSERT INTO public.dish_dish_courses (dish_id, value_id) SELECT '79736779-9b07-5385-b4a1-ed002154c6c4', id FROM public.dish_courses WHERE slug = 'side';
  INSERT INTO public.dish_dish_techniques (dish_id, value_id) SELECT '79736779-9b07-5385-b4a1-ed002154c6c4', id FROM public.dish_techniques WHERE slug = 'boiling';
  INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary) SELECT '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', id, true FROM public.dish_families WHERE slug = 'sandwich';
  INSERT INTO public.dish_dish_cuisines (dish_id, value_id, is_primary) SELECT '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', id, true FROM public.dish_cuisines WHERE slug = 'israeli';
  INSERT INTO public.dish_dish_courses (dish_id, value_id) SELECT '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', id FROM public.dish_courses WHERE slug = 'main-course';
  INSERT INTO public.dish_dish_techniques (dish_id, value_id) SELECT '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', id FROM public.dish_techniques WHERE slug = 'frying';
  INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary) SELECT 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', id, true FROM public.dish_families WHERE slug = 'chicken-dish';
  INSERT INTO public.dish_dish_cuisines (dish_id, value_id, is_primary) SELECT 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', id, true FROM public.dish_cuisines WHERE slug = 'israeli';
  INSERT INTO public.dish_dish_courses (dish_id, value_id) SELECT 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', id FROM public.dish_courses WHERE slug = 'main-course';
  INSERT INTO public.dish_dish_techniques (dish_id, value_id) SELECT 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', id FROM public.dish_techniques WHERE slug = 'frying';
  INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary) SELECT '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', id, true FROM public.dish_families WHERE slug = 'filled-pastry';
  INSERT INTO public.dish_dish_cuisines (dish_id, value_id, is_primary) SELECT '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', id, true FROM public.dish_cuisines WHERE slug = 'israeli';
  INSERT INTO public.dish_dish_courses (dish_id, value_id) SELECT '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', id FROM public.dish_courses WHERE slug = 'snack';
  INSERT INTO public.dish_dish_techniques (dish_id, value_id) SELECT '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', id FROM public.dish_techniques WHERE slug = 'baking';
  v_changed := v_changed + 16;

  -- 2. THE INGREDIENTS.
  CREATE TEMP TABLE gus291_ing (dish uuid, position integer, name text, slugs text[], category text, optional boolean, note text) ON COMMIT DROP;
  INSERT INTO gus291_ing VALUES
    ('79736779-9b07-5385-b4a1-ed002154c6c4'::uuid, 1, $gus291$Durum wheat flour$gus291$, ARRAY['durum-wheat-flour', 'durum-flour'], 'cereal-and-cereal-like-flours', false, $gus291$Flour of hard wheat.$gus291$),
    ('79736779-9b07-5385-b4a1-ed002154c6c4'::uuid, 2, $gus291$Water$gus291$, ARRAY['water', 'drinking-water'], 'liquid', false, NULL::text),
    ('79736779-9b07-5385-b4a1-ed002154c6c4'::uuid, 3, $gus291$Egg yolk$gus291$, ARRAY['egg-yolk', 'egg-yolks'], 'eggs-and-egg-products', true, $gus291$One writer names it; the others do not.$gus291$),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 1, $gus291$Pita bread$gus291$, ARRAY['pita-bread', 'pita'], 'leavened-bread-and-similar', false, $gus291$Or laffa, a large flatbread.$gus291$),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 2, $gus291$Aubergine$gus291$, ARRAY['eggplant', 'aubergine'], 'solanacea', false, $gus291$Sliced and fried.$gus291$),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 3, $gus291$Egg$gus291$, ARRAY['whole-egg', 'egg', 'eggs'], 'whole-eggs', false, $gus291$Hard-boiled, or cooked overnight until brown.$gus291$),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 4, $gus291$Amba$gus291$, ARRAY['amba'], 'savoury-sauces', false, NULL::text),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 5, $gus291$Tahini$gus291$, ARRAY['tahini', 'tahina'], 'primary-derivatives-from-nuts-and-similar-seeds', false, NULL::text),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 6, $gus291$Tomato$gus291$, ARRAY['tomato', 'tomatoes'], 'produce', false, $gus291$Chopped, for the salad.$gus291$),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 7, $gus291$Cucumber$gus291$, ARRAY['cucumber', 'cucumbers'], 'cucurbits-fruiting-vegetables', false, $gus291$Chopped, for the salad.$gus291$),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 8, $gus291$Parsley$gus291$, ARRAY['parsley', 'flat-leaf-parsley'], 'aromatic-herbs', true, NULL::text),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 9, $gus291$Potato$gus291$, ARRAY['potato', 'potatoes'], 'potatoes-and-similar', true, $gus291$Boiled and sliced.$gus291$),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 10, $gus291$Hummus$gus291$, ARRAY['hummus'], 'legumes-nuts-oilseeds-and-spices', true, NULL::text),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 11, $gus291$Pickled vegetables$gus291$, ARRAY['pickled-vegetables', 'pickles'], 'fermented-or-pickled-vegetables', true, NULL::text),
    ('636fd7d9-f1b7-5ede-8d50-99d60da0ae37'::uuid, 12, $gus291$Onion$gus291$, ARRAY['onion', 'onions'], 'onions-and-similar', true, $gus291$In the salad.$gus291$),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 1, $gus291$Chicken hearts$gus291$, ARRAY['chicken-hearts', 'chicken-heart'], 'poultry-edible-offal-non-muscle-other-than-liver-and-kidney', false, $gus291$Halved and cleaned.$gus291$),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 2, $gus291$Chicken spleens$gus291$, ARRAY['chicken-spleens', 'chicken-spleen'], 'poultry-edible-offal-non-muscle-other-than-liver-and-kidney', false, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 3, $gus291$Boneless chicken thigh$gus291$, ARRAY['boneless-chicken-thigh', 'chicken-thigh', 'chicken-thighs'], 'poultry', false, $gus291$In small pieces.$gus291$),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 4, $gus291$Turkey$gus291$, ARRAY['turkey', 'turkey-meat'], 'poultry', false, $gus291$In small pieces.$gus291$),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 5, $gus291$Onion$gus291$, ARRAY['onion', 'onions'], 'onions-and-similar', false, $gus291$Sliced.$gus291$),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 6, $gus291$Cumin$gus291$, ARRAY['cumin', 'ground-cumin'], 'seed-spices', false, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 7, $gus291$Black pepper$gus291$, ARRAY['black-pepper'], 'fruit-spices', false, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 8, $gus291$Salt$gus291$, ARRAY['table-salt', 'salt', 'sea-salt'], 'seasonings', false, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 9, $gus291$Cooking oil$gus291$, ARRAY['cooking-oil', 'vegetable-oil'], 'oil', false, $gus291$Very little.$gus291$),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 10, $gus291$Turmeric$gus291$, ARRAY['turmeric', 'ground-turmeric'], 'root-and-rhizome-spices', true, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 11, $gus291$Sweet paprika$gus291$, ARRAY['sweet-paprika', 'paprika'], 'fruit-spices', true, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 12, $gus291$Chicken liver$gus291$, ARRAY['chicken-liver', 'chicken-livers'], 'poultry-liver', true, $gus291$Disputed. It is grilled over a fire first.$gus291$),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 13, $gus291$Pita bread$gus291$, ARRAY['pita-bread', 'pita'], 'leavened-bread-and-similar', true, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 14, $gus291$Pickled vegetables$gus291$, ARRAY['pickled-vegetables', 'pickles'], 'fermented-or-pickled-vegetables', true, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 15, $gus291$Amba$gus291$, ARRAY['amba'], 'savoury-sauces', true, NULL::text),
    ('b7b9ced2-47a3-578f-a522-e14ce0270c7e'::uuid, 16, $gus291$Tahini$gus291$, ARRAY['tahini', 'tahina'], 'primary-derivatives-from-nuts-and-similar-seeds', true, NULL::text),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab'::uuid, 1, $gus291$Puff pastry$gus291$, ARRAY['puff-pastry'], 'pastry-based-on-laminated-dough', false, $gus291$Or malawach dough.$gus291$),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab'::uuid, 2, $gus291$Yellow cheese$gus291$, ARRAY['yellow-cheese'], 'ripened-cheese', false, NULL::text),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab'::uuid, 3, $gus291$White brined cheese$gus291$, ARRAY['white-brined-cheese', 'bulgarian-cheese', 'feta', 'feta-cheese'], 'brined-cheese-feta-type-and-similar', false, $gus291$Bulgarian cheese, or feta.$gus291$),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab'::uuid, 4, $gus291$Olives$gus291$, ARRAY['olives', 'green-olives'], 'fermented-or-pickled-vegetables', true, $gus291$In many home recipes.$gus291$),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab'::uuid, 5, $gus291$Sesame$gus291$, ARRAY['sesame-seeds', 'sesame-seed', 'sesame'], 'oilseeds', true, $gus291$On top.$gus291$),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab'::uuid, 6, $gus291$Tomato$gus291$, ARRAY['tomato', 'tomatoes'], 'produce', false, $gus291$Grated, at the side.$gus291$),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab'::uuid, 7, $gus291$Skhug$gus291$, ARRAY['skhug', 'zhug'], 'savoury-sauces', false, $gus291$At the side.$gus291$),
    ('36ea7ab0-653f-55bb-9730-bbd8e5d913ab'::uuid, 8, $gus291$Egg$gus291$, ARRAY['whole-egg', 'egg', 'eggs'], 'whole-eggs', true, $gus291$Hard-boiled, at the side; also to brush the dough.$gus291$);
  INSERT INTO public.ingredients (canonical_name, slug, category, status, created_by)
  SELECT DISTINCT x.name, x.slugs[1], x.category, 'draft', 'gus-291' FROM gus291_ing x
   WHERE NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.slug = ANY (x.slugs));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-291: % ingredient(s) added to the catalogue, % found there', v_n, 32 - v_n;
  INSERT INTO public.dish_ingredients (dish_id, ingredient_id, position, is_optional, role, preparation_note)
  SELECT x.dish, (SELECT i.id FROM public.ingredients i WHERE i.slug = ANY (x.slugs) ORDER BY array_position(x.slugs, i.slug) LIMIT 1),
         x.position, x.optional, CASE WHEN x.optional THEN 'optional' ELSE 'core' END, x.note
    FROM gus291_ing x;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. THE SOURCES and what each one supports.
  INSERT INTO public.sources (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class) VALUES
    ('a2d55bca-84c9-524f-b060-bed1290fed50', 'web', $gus291$Osem: history and milestones$gus291$, NULL::text[], NULL::integer, $gus291$Osem USA$gus291$, $gus291$https://osem-nestleusa.com/about-osem$gus291$, $gus291$Osem USA. “History: Osem’s Origin and Milestones.”$gus291$, 'en', 'S3'),
    ('4ee27c76-6b7f-52f0-b4c0-90070875d82a', 'article', $gus291$You Call That Couscous?$gus291$, ARRAY[$gus291$Philologos$gus291$], NULL::integer, $gus291$The Forward$gus291$, $gus291$https://forward.com/culture/168340/you-call-that-couscous$gus291$, $gus291$Philologos. “You Call That Couscous?” The Forward.$gus291$, 'en', 'S5'),
    ('9edc675e-0757-5172-b4ba-4940edcae20e', 'article', $gus291$פתיתים: "הקוסקוס הישראלי" כובש את העולם$gus291$, ARRAY[$gus291$Ronit Penso$gus291$], 2009, $gus291$Mako$gus291$, $gus291$https://www.mako.co.il/food-cooking_magazine/flavors/Article-6f7bcee2341e021004.htm$gus291$, $gus291$Penso, Ronit. “פתיתים: ‘הקוסקוס הישראלי’ כובש את העולם.” Mako, 27 April 2009.$gus291$, 'he', 'S5'),
    ('ebc73498-8dc4-5dc5-94cf-f35edee9a39b', 'article', $gus291$Is Bamba relocating? Osem may be leaving the country$gus291$, NULL::text[], NULL::integer, $gus291$Ynetnews$gus291$, $gus291$https://www.ynetnews.com/business/article/h1qphp8tp$gus291$, $gus291$“Is Bamba relocating? Osem, Israel’s 3rd largest food producer, may be leaving the country.” Ynetnews.$gus291$, 'en', 'S5'),
    ('9fe13486-52e3-5c07-92e0-8e03e011a553', 'article', $gus291$אחמד טיבי טעה: מי המציא את הפתיתים, אנחנו או הפלסטינים?$gus291$, ARRAY[$gus291$Yael Shtokman$gus291$], 2023, $gus291$Time Out Tel Aviv$gus291$, $gus291$https://timeout.co.il/%D7%A4%D7%AA%D7%99%D7%AA%D7%99%D7%9D/$gus291$, $gus291$Shtokman, Yael. “אחמד טיבי טעה: מי המציא את הפתיתים, אנחנו או הפלסטינים?” Time Out Tel Aviv, 19 September 2023.$gus291$, 'he', 'S5'),
    ('85ba0b2b-79ea-5f78-9781-412b3e96c65b', 'article', $gus291$‘People don’t believe my story’: How Israel’s beloved sabich was born$gus291$, ARRAY[$gus291$Tiki Golan$gus291$], 2026, $gus291$Ynetnews$gus291$, $gus291$https://www.ynetnews.com/food/article/b1slrd7mfl$gus291$, $gus291$Golan, Tiki. “‘People don’t believe my story’: How Israel’s beloved sabich was born.” Ynetnews, 3 July 2026.$gus291$, 'en', 'S5'),
    ('220fe5e3-e4c0-5842-a00d-116dfd26d801', 'article', $gus291$מנת הסביח שמחברת בין שתי ערים$gus291$, NULL::text[], 2021, $gus291$Givatayim Plus$gus291$, $gus291$https://givatayimplus.co.il/sab81/$gus291$, $gus291$“מנת הסביח שמחברת בין שתי ערים.” Givatayim Plus, 14 June 2021.$gus291$, 'he', 'S5'),
    ('5eb5a5f8-7980-5409-bef7-177433f2f3c5', 'article', $gus291$מבגדאד לרמת גן: מתכון לסביח עיראקי מסורתי$gus291$, NULL::text[], NULL::integer, $gus291$Walla Food$gus291$, $gus291$https://food.walla.co.il/item/3844897$gus291$, $gus291$“מבגדאד לרמת גן: מתכון לסביח עיראקי מסורתי, כמו אצל סבתא.” Walla Food.$gus291$, 'he', 'S5'),
    ('06a60adc-8916-5286-a364-885c9acb9a09', 'web', $gus291$When Your Father Shares a Name with a National Dish$gus291$, ARRAY[$gus291$Tami Shemtov$gus291$], 2018, $gus291$Jewish Food Society$gus291$, $gus291$https://www.jewishfoodsociety.org/stories/when-your-father-shares-a-name-with-a-national-dish$gus291$, $gus291$“When Your Father Shares a Name with a National Dish.” Shared by Tami Shemtov. Jewish Food Society, 2 May 2018.$gus291$, 'en', 'S4'),
    ('17213e28-89e1-5e9f-8bc6-dffa2703104b', 'article', $gus291$מדריך הבישול: ככה תכינו מעורב ירושלמי אמיתי$gus291$, ARRAY[$gus291$Garda Glazer$gus291$], 2022, $gus291$Walla Food$gus291$, $gus291$https://food.walla.co.il/item/1828022$gus291$, $gus291$Glazer, Garda. “מדריך הבישול: ככה תכינו מעורב ירושלמי אמיתי.” Walla Food, 21 March 2022, with the recipe of Oren Agami of Hatzot.$gus291$, 'he', 'S4'),
    ('4172816b-dcda-557d-bca9-ea7ca61835ac', 'article', $gus291$Adventurous Eaters Love This Jerusalem Street Food$gus291$, ARRAY[$gus291$Joel Haber$gus291$], 2020, $gus291$The Nosher, My Jewish Learning$gus291$, $gus291$https://www.myjewishlearning.com/the-nosher/adventurous-eaters-love-this-jerusalem-street-food/$gus291$, $gus291$Haber, Joel. “Adventurous Eaters Love This Jerusalem Street Food.” The Nosher, 29 September 2020.$gus291$, 'en', 'S5'),
    ('b19bd284-d23e-554d-ae4c-da91b7d31a98', 'web', $gus291$מעורב ירושלמי: המתכון המושלם של אסף גרניט ומסעדת מחניודה בשתי גרסאות$gus291$, NULL::text[], 2020, $gus291$Rex$gus291$, $gus291$https://www.rex.co.il/jerusalem-mixed-grill-recipe-machneyuda/$gus291$, $gus291$“מעורב ירושלמי: המתכון המושלם של אסף גרניט ומסעדת מחניודה בשתי גרסאות.” Rex, 20 June 2020.$gus291$, 'he', 'S4'),
    ('316a06f1-421b-50c4-bd6f-e4cba4d3cddf', 'article', $gus291$נרי אבנרי, שהקים את רשת נרגילה, הלך לעולמו בגיל 72$gus291$, ARRAY[$gus291$Raanan Ben Tzur$gus291$], 2025, $gus291$Ynet$gus291$, $gus291$https://www.ynet.co.il/food/foodnews/article/sjt11ygmkxl$gus291$, $gus291$Ben Tzur, Raanan. “נרי אבנרי, שהקים את רשת נרגילה, הלך לעולמו בגיל 72.” Ynet, 2025.$gus291$, 'he', 'S5'),
    ('cae16aac-56d9-5861-b844-058d99af3464', 'article', $gus291$תם עידן: מייסד רשת נרגילה, נרי אבנרי, הלך לעולמו$gus291$, NULL::text[], 2025, $gus291$Mako$gus291$, $gus291$https://www.mako.co.il/news-entertainment/2025_q3/Article-cece8bf4d33c891026.htm$gus291$, $gus291$“תם עידן: מייסד רשת נרגילה, נרי אבנרי, הלך לעולמו.” Mako, 2025.$gus291$, 'he', 'S5'),
    ('65f8d567-abe5-56b0-baf9-05fea2c50ca4', 'article', $gus291$What Is Malawach and Why Are Jews Obsessed With It?$gus291$, NULL::text[], 2023, $gus291$The Nosher, My Jewish Learning$gus291$, $gus291$https://www.myjewishlearning.com/the-nosher/what-is-malawach-and-why-are-jews-obsessed-with-it/$gus291$, $gus291$“What Is Malawach and Why Are Jews Obsessed With It?” The Nosher, 2 October 2023.$gus291$, 'en', 'S5'),
    ('a57ffd92-8857-5e2e-8d5c-d4dfc4008042', 'web', $gus291$זיוה במילוי גבינות וזיתים$gus291$, NULL::text[], 2021, $gus291$Krutit$gus291$, $gus291$https://www.krutit.co.il/%D7%96%D7%99%D7%95%D7%94-%D7%91%D7%9E%D7%99%D7%9C%D7%95%D7%99-%D7%92%D7%91%D7%99%D7%A0%D7%95%D7%AA-%D7%95%D7%96%D7%99%D7%AA%D7%99%D7%9D/$gus291$, $gus291$“זיוה במילוי גבינות וזיתים.” Krutit, 28 August 2021.$gus291$, 'he', 'S4')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('72ea2850-5545-5ab1-9c0c-60460f3b84c6', 'a2d55bca-84c9-524f-b060-bed1290fed50', 'dish', '79736779-9b07-5385-b4a1-ed002154c6c4', $gus291$Osem’s own account: Ben-Gurion, Propper, and 1950.$gus291$, $gus291$turned to Eugene Propper, one of the founders of Osem, and asked him to find a substitute for the rice$gus291$),
    ('e7d90461-4e30-53d1-b1e7-513e33e5098d', '4ee27c76-6b7f-52f0-b4c0-90070875d82a', 'dish', '79736779-9b07-5385-b4a1-ed002154c6c4', $gus291$Propper thought of farfel; the round form came later; how the English name arose in New York.$gus291$, $gus291$The European-born Propper thought of farfel, and Osem began to manufacture white, rice-shaped grains$gus291$),
    ('d64eecb7-f0dd-57b3-92bb-a86b5eabb56c', '9edc675e-0757-5172-b4ba-4940edcae20e', 'dish', '79736779-9b07-5385-b4a1-ed002154c6c4', $gus291$The year 1951; hard wheat; roasted in a drum.$gus291$, $gus291$קלייה בתוף מיוחד$gus291$),
    ('3c87d30e-a0ca-5eaf-8d40-79ec8579482f', 'ebc73498-8dc4-5dc5-94cf-f35edee9a39b', 'dish', '79736779-9b07-5385-b4a1-ed002154c6c4', $gus291$The year 1953.$gus291$, $gus291$produced at the request of then prime minister David Ben Gurion in 1953$gus291$),
    ('d3b7f969-9a21-5270-98ba-50b555548d2d', '9fe13486-52e3-5c07-92e0-8e03e011a553', 'dish', '79736779-9b07-5385-b4a1-ed002154c6c4', $gus291$The story was printed on the packets; shaeriya and orzo as possible models; how maftoul differs.$gus291$, $gus291$האגדה נדחפה על ידי אוסם במשך שנים, ואף הופיעה על עטיפות המוצר$gus291$),
    ('c0c559c7-06ce-551b-a102-a3c026cb9100', '85ba0b2b-79ea-5f78-9781-412b3e96c65b', 'dish', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', $gus291$The kiosk of 1961, the drivers of line 63, and how the name passed to the food.$gus291$, $gus291$he packed all the ingredients into one pita$gus291$),
    ('ade23ee0-2a13-524a-837f-0b034eabd0aa', '220fe5e3-e4c0-5842-a00d-116dfd26d801', 'dish', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', $gus291$Halabi and Sasson; the version of Sasson’s sons; the move in the early 1980s.$gus291$, $gus291$הם נהגו להביא עבור עצמם פיתה עם ביצה וחציל שנשארה מתבשילי השבת$gus291$),
    ('97646138-4693-5ffd-afbc-75fbe2738840', '5eb5a5f8-7980-5409-bef7-177433f2f3c5', 'dish', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', $gus291$No dish of this name in Baghdad; the merchants who brought amba from India.$gus291$, $gus291$לא תמצאו מנה בשם "סביח" ברחובות בגדד$gus291$),
    ('f1514a53-dc7a-5f08-9cf8-7854c8ec0961', '06a60adc-8916-5286-a364-885c9acb9a09', 'dish', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', $gus291$What goes in, and what the name means.$gus291$, $gus291$he explained that it means dawn, or first light, in the language of the Iraqi Jews$gus291$),
    ('9447bb0c-fcb2-5b77-a897-9e3982e8dcb9', '17213e28-89e1-5e9f-8bc6-dffa2703104b', 'dish', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', $gus291$The story of 1970; the parts that go in; why Hatzot leaves out liver; the method.$gus291$, $gus291$מעורב ירושלמי אמיתי מתבסס על חמישה מרכיבים: חזה הודו, שישליק הודו, טחול, לבבות עוף ופרגיות$gus291$),
    ('aabe941a-d203-5c43-9686-ce396341b187', '4172816b-dcda-557d-bca9-ea7ca61835ac', 'dish', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', $gus291$At least four claims; the iron plate; no lamb in Jerusalem; breast meat today.$gus291$, $gus291$Uncovering which was actually the first is impossible$gus291$),
    ('308986d8-c743-50b3-947d-1211d58bd344', 'b19bd284-d23e-554d-ae4c-da91b7d31a98', 'dish', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', $gus291$Nobody knows who invented it; Makam as another candidate; a version with liver.$gus291$, $gus291$לשאלה מי המציא את המעורב הירושלמי המקורי אין לאף אחד תשובה ודאית$gus291$),
    ('0bf8b657-15a5-5ea6-ba08-c0cf01f47010', '316a06f1-421b-50c4-bd6f-e4cba4d3cddf', 'dish', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', $gus291$Who invented it; the first Nargila in 1983 and 22 branches; the shape.$gus291$, $gus291$אני האבא של זיווה, אבל את האמא שלה$gus291$),
    ('3fb7d473-3b5a-5e20-bb32-d46e8b45a2c3', 'cae16aac-56d9-5861-b844-058d99af3464', 'dish', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', $gus291$Named after the head waitress; the two cheeses, and what came with it.$gus291$, $gus291$זה היה בצק עלים מגולגל שבתוכו גבינה צהובה ובולגרית, שנאפה בתנור והוגש עם סחוג ורסק עגבניות וביצה קשה למי שביקש$gus291$),
    ('66da5be0-95b1-5c4a-8e90-e65c35d7c4fa', '65f8d567-abe5-56b0-baf9-05fea2c50ca4', 'dish', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', $gus291$A filled malawach, named after the owner’s girlfriend and head waitress.$gus291$, $gus291$a rolled up malawach filled with cheese$gus291$),
    ('87ad48a4-acc8-5fe7-819b-4c6f4ec8ca23', 'a57ffd92-8857-5e2e-8d5c-d4dfc4008042', 'dish', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', $gus291$A home recipe with olives and sesame.$gus291$, $gus291$מברישים בביצה טרופה ומפזרים שומשום בנדיבות$gus291$);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 4. THE PLACES, each with its source.
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state) VALUES
    ('647161b1-c0b0-52db-be97-adad4924e1b2', '79736779-9b07-5385-b4a1-ed002154c6c4', 'historical_emergence', 'place', v_geo, $gus291$The food company Osem developed them in Israel in the early 1950s, as a substitute for rice.$gus291$, 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('80cc8773-1d17-5279-9391-7a551721760e', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'historical_emergence', 'place', v_geo, $gus291$The sandwich was first sold at a kiosk on Uziel Street in Ramat Gan, opened in 1961.$gus291$, 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('72d33355-58d8-5f59-a7a6-7ef65a53fad8', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', 'historical_emergence', 'place', v_geo, $gus291$It was first made at the Mahane Yehuda market in Jerusalem. Several eateries there claim it.$gus291$, 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('f5bd8053-2a57-5de1-8b02-2a04f85bde9a', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab', 'historical_emergence', 'place', v_geo, $gus291$Ziva Tawil invented it at Nargila, a restaurant in Tel Aviv.$gus291$, 'editorial', 'evidenced', 'completed', 'accepted', 'published');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary) VALUES
    ('647161b1-c0b0-52db-be97-adad4924e1b2', 'a2d55bca-84c9-524f-b060-bed1290fed50', $gus291$This is how the flakes were born - baked wheat grains in the form of rice.$gus291$, true),
    ('80cc8773-1d17-5279-9391-7a551721760e', '85ba0b2b-79ea-5f78-9781-412b3e96c65b', $gus291$opened a small kiosk that would eventually become the first sabich stand in the world$gus291$, true),
    ('72d33355-58d8-5f59-a7a6-7ef65a53fad8', 'b19bd284-d23e-554d-ae4c-da91b7d31a98', $gus291$מה שבטוח הוא שאת המעורב הירושלמי יצרו כאן, בשוק מחנה יהודה$gus291$, true),
    ('f5bd8053-2a57-5de1-8b02-2a04f85bde9a', '316a06f1-421b-50c4-bd6f-e4cba4d3cddf', $gus291$ההמצאה הגדולה של זוגתו לשעבר$gus291$, true);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  END IF;
  RAISE NOTICE 'gus-291: % row(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF v_new AND (SELECT count(*) FROM public.dishes WHERE id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab') AND status = 'draft') <> 4 THEN
    RAISE EXCEPTION 'P1: a new dish is visible, or missing';
  END IF;
  v_passed := v_passed + 1;

  IF v_new AND (SELECT count(*) FROM public.dish_ingredients WHERE dish_id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab')) <> 39 THEN
    RAISE EXCEPTION 'P2: an ingredient list is not complete';
  END IF;
  v_passed := v_passed + 1;

  IF v_new AND EXISTS (SELECT 1 FROM public.dishes d WHERE d.id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab')
              AND (d.short_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = d.id AND s.field::text = 'short' AND s.locale = 'en')
                OR d.long_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = d.id AND s.field::text = 'long' AND s.locale = 'en'))) THEN
    RAISE EXCEPTION 'P3: a text disagrees with its sentences';
  END IF;
  v_passed := v_passed + 1;

  IF v_new AND ((SELECT count(DISTINCT c.target_id) FROM public.citations c JOIN public.sources s ON s.id = c.source_id
                  WHERE c.target_type = 'dish' AND c.target_id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab') AND s.source_class IN ('S1','S2','S3','S4','S5')) <> 4
       OR (SELECT count(DISTINCT a.dish_id) FROM public.dish_place_associations a JOIN public.association_sources x ON x.association_id = a.id
            WHERE a.dish_id IN ('79736779-9b07-5385-b4a1-ed002154c6c4', '636fd7d9-f1b7-5ede-8d50-99d60da0ae37', 'b7b9ced2-47a3-578f-a522-e14ce0270c7e', '36ea7ab0-653f-55bb-9730-bbd8e5d913ab')) <> 4) THEN
    RAISE EXCEPTION 'P4: a dish has no source, or a place without one';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS291_FOUR_DISHES_FROM_ISRAEL_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
