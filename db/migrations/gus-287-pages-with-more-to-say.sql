-- gus-287: eight pages that said the same thing twice, or almost nothing.
--
-- THE DEFECT
-- ----------
-- The "About" of these pages repeats the first lines (onion ring, java rice,
-- shakshuka, manti), says only that a dish is popular (quattro formaggi, javanese
-- fried rice), begins in the middle of a sentence (es goyobod: "The origin of
-- coconut milk based cold beverage"), or lists thirty cuisines without a source
-- (stuffed leaves). All of it is from the first import.
--
-- WHAT CHANGES
-- ------------
--   * The long text of the eight, written from sources that were read. None of
--     them has sentence rows for it; it is changed in the column.
--   * One doubled first line each of shakshuka and manti (two sentence rows). No
--     row comes or goes.
--   * The source of gus-286, Almanak Sumatera 1969, is marked as Indonesian, not
--     English.
--   * Seven new sources and sixteen citations with a quote. Eight more sources
--     are on live from gus-282 and gus-283.
--
-- Rollback: db/migrations/rollback/gus-287-pages-with-more-to-say.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_sam uuid;
  v_tur uuid;
  v_gol uuid;
  v_foo uuid;
  v_det uuid;
  v_cen uuid;
  v_gam uuid;
  v_rus uuid;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('edfdcdc6-bc62-5fd2-89fd-21cff974d371', '84d13392-e2e9-457a-99a0-e9e63cd1c65b', '2856c659-8d1a-41fb-857f-72959ba4460b', 'cc75f485-6dbb-4b66-9dc0-b9fce2074112', '7691b9a4-c913-40b1-84aa-d4a8a4466fa8', 'b6cad492-364d-4ea3-823d-17cac6702377', 'ff249384-6aa2-4383-8714-bc46653324dd', 'e20bd95b-4982-4b10-9955-15e74651f949');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = '84d13392-e2e9-457a-99a0-e9e63cd1c65b') THEN
    RAISE NOTICE 'gus-287: the live manti is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 8 THEN
    RAISE EXCEPTION 'gus-287: found % of the eight dishes', v_n;
  END IF;

  CREATE TEMP TABLE gus287_s (id uuid PRIMARY KEY, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus287_s VALUES
    ('4a1d3e2b-f265-41cf-8212-6308c3fe2711', $gus287$A Maghrebi dish of eggs poached in tomatoes, olive oil, peppers, onion, and garlic, flavored with cumin, paprika, and cayenne pepper. $gus287$, $gus287$A medical thesis printed in Paris in 1909 already describes it in Tunisia: poached eggs, onions, hot pepper and tomato juice, cooked in oil. $gus287$),
    ('8c9e79b5-3c5d-4c4a-9661-95328b6837bf', $gus287$Spiced lamb or ground beef is wrapped in thin dough, then boiled or steamed.$gus287$, $gus287$A dictionary of the Turki language from 1880 explains the word mantu as “a small meat-dumpling baked in steam”.$gus287$);
  CREATE TEMP TABLE gus287_c (dish uuid, field text, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus287_c VALUES
    ('edfdcdc6-bc62-5fd2-89fd-21cff974d371', 'short', $gus287$Eggs poached in a spiced sauce of tomatoes, peppers, onions, garlic, and chili. The French dictionary Le Robert places its origin in the Maghreb. A Maghrebi dish of eggs poached in tomatoes, olive oil, peppers, onion, and garlic, flavored with cumin, paprika, and cayenne pepper. Popular across North Africa and the Middle East.$gus287$, $gus287$Eggs poached in a spiced sauce of tomatoes, peppers, onions, garlic, and chili. The French dictionary Le Robert places its origin in the Maghreb. A medical thesis printed in Paris in 1909 already describes it in Tunisia: poached eggs, onions, hot pepper and tomato juice, cooked in oil. Popular across North Africa and the Middle East.$gus287$),
    ('edfdcdc6-bc62-5fd2-89fd-21cff974d371', 'long', $gus287$Shakshouka is a popular dish throughout North Africa and the Middle East.$gus287$, $gus287$A travel guide to Tunisia calls it a thick sauce of tomatoes, onions and peppers, crowned with poached eggs. Its close relative ojja leaves out the onion and sometimes has meatballs or pieces of merguez in it.

The oldest recipe read here is the one of 1909, in a thesis about an illness of the stomach. Its author writes that the dish is much used in Tunisia, and the only seasoning he names is pepper and salt.

For a long time it was food for people with little money. In 2026 a newspaper in Tunis wrote that this no longer holds, because tomatoes, peppers and onions have become so dear.$gus287$),
    ('84d13392-e2e9-457a-99a0-e9e63cd1c65b', 'short', $gus287$Small Turkish dumplings filled with seasoned meat, boiled or steamed, and served with garlic yogurt, melted butter, dried mint, and red pepper. Manti are dumplings in Turkish, Uyghur, and Central Asian cuisines, also found in West Asia, the Caucasus, and the Balkans. Spiced lamb or ground beef is wrapped in thin dough, then boiled or steamed.$gus287$, $gus287$Small Turkish dumplings filled with seasoned meat, boiled or steamed, and served with garlic yogurt, melted butter, dried mint, and red pepper. Manti are dumplings in Turkish, Uyghur, and Central Asian cuisines, also found in West Asia, the Caucasus, and the Balkans. A dictionary of the Turki language from 1880 explains the word mantu as “a small meat-dumpling baked in steam”.$gus287$),
    ('84d13392-e2e9-457a-99a0-e9e63cd1c65b', 'long', $gus287$Manti is also consumed throughout post-Soviet countries, where the dish spread from the Central Asian republics. The dumplings typically consist of a spiced meat mixture, usually lamb or ground beef, wrapped in a thin dough sheet which is then boiled or steamed. The size and shape of manti vary significantly depending on geographic location.$gus287$, $gus287$Some manti are steamed, others are boiled. Both ways are old. The food historian Özge Samancı finds the word mantu in a Chinese poem of the 3rd century, and then two recipes in a Chinese medical book of the 14th: one for steamed dumplings, one for small parcels boiled in broth and served with garlic yoghurt.

The oldest recipe in Turkish is from about 1430, says a column on a Turkish news site: Şirvani fills the dough with mutton and pounded chickpeas, leaves it open at the top, steams it from noon until evening, and serves it with garlic yoghurt and sumac.

In 1864 a Turkish cookbook printed in London boils small triangles of dough with minced mutton or beef, and pours butter and curd over them. It calls them Tatar böreği.$gus287$),
    ('2856c659-8d1a-41fb-857f-72959ba4460b', 'long', $gus287$While typically served as a side dish, onion rings are often eaten by themselves.$gus287$, $gus287$A London cookbook of 1894 puts small fried onion rings around a dish of game pastries, as a garnish. In 1908 a cookbook without meat, printed in Cambridge, Massachusetts, gives them a recipe of their own under the name French fried onions: the onion is sliced, pulled apart into rings and fried in smoking fat until it is crisp and brown.

There is no batter in that recipe. When the batter came, no source read here says.$gus287$),
    ('cc75f485-6dbb-4b66-9dc0-b9fce2074112', 'long', $gus287$Variants of the dish add bell peppers, pimiento, paprika, and/or tomato ketchup to season the fried rice. Despite its name, it does not originate from Java or Indonesia in general.$gus287$, $gus287$The name points to Java, but the dish is from the Philippines. Food Network Kitchen calls this yellow rice “proudly and originally Filipino”; the name, it says, hints at the influence of Indonesian cooks there. Who gave it the name, and when, no source read here says.$gus287$),
    ('7691b9a4-c913-40b1-84aa-d4a8a4466fa8', 'long', $gus287$The origin of coconut milk based cold beverage similar to es campur. It is made with shaved ice, coconut milk, sugar syrup, and jellied mung bean starch known as hunkwe. Other ingredients may include avocado and shredded coconut.$gus287$, $gus287$Es goyobod is known as a drink from Garut, in West Java. A news site from the region names what is usually in the glass: flour pudding, pieces of white bread, sago pearls, fermented cassava and the flesh of a coconut, with coconut milk and sweet condensed milk.$gus287$),
    ('b6cad492-364d-4ea3-823d-17cac6702377', 'long', $gus287$This dish can be found in Javanese cuisine and quite popular in Indonesia, especially Java. Commonly, this rice dish uses sambal ulek as seasoning and has a spicy taste.$gus287$, $gus287$Sambal ulek, a paste of ground chillies, makes it hot. Fried rice also has a name in Javanese: sekul goreng. It stands among the rice dishes that a study printed in Yogyakarta in 2014 collected from the Serat Centhini, a classic work of Javanese literature.$gus287$),
    ('ff249384-6aa2-4383-8714-bc46653324dd', 'long', $gus287$It is popular worldwide, including in Italy, and is one of the iconic items from pizzerias' menus.$gus287$, $gus287$The Italian food magazine Gambero Rosso counts it among the classic pizzas. It names the four cheeses: mozzarella, fontina, gorgonzola and Parmigiano. Provola or another cheese that melts well may stand in for the fontina, but the gorgonzola, it says, is what the pizza is about.$gus287$),
    ('e20bd95b-4982-4b10-9955-15e74651f949', 'long', $gus287$It is occasionally known in the English-speaking world by its Turkish name, sarma, which, as a dish of the Ottoman Empire, is also used in Armenian and some Central and Eastern European languages. Since the Ottoman Empire's dissolution, its popularity persists in Turkish, Romanian, Moldovan, Bulgarian, Serbian, Hungarian, Bosnian, Croatian, Kosovan, Albanian, Montenegrin, Slovenian, Macedonian, Greek, Armenian, Uzbek, Persian, Iraqi, Levantine, Egyptian, Indian and Bengali cuisines.$gus287$, $gus287$Alexander Russell’s book on Aleppo of 1756 says that people there were very fond of rice and minced meat wrapped in vine leaves, beet or borage. He gives two names for it, mahshee and, in Turkish, dolmah. In Egypt in the 1830s Edward William Lane describes vine, lettuce and cabbage leaves with the same filling, seasoned with salt, pepper and onions, and boiled.

A Turkish cookbook printed in London in 1864 has two kinds. One is filled with rice, onions fried in olive oil, and mint, without meat, and sour plums lie between the rolls. The other is filled with raw mutton and rice.$gus287$);

  -- Everything must be as this file knows it BEFORE anything is written.
  IF (SELECT count(*) FROM gus287_s e JOIN public.description_sentences s ON s.id = e.id AND s.text IN (e.o, e.n)) <> 2
     OR (SELECT count(*) FROM gus287_c e JOIN public.dishes d ON d.id = e.dish
          WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END IN (e.o, e.n)) <> 10 THEN
    RAISE EXCEPTION 'gus-287: a text was edited; not the one I know';
  END IF;
  SELECT id INTO v_sam FROM public.sources WHERE url = 'https://www.mantipostasi.com/tr/yazi/traces-of-i-manti-i-throughout-history' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_tur FROM public.sources WHERE url = 'https://archive.org/details/b21527830' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_gol FROM public.sources WHERE url = 'https://archive.org/details/b21539686' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_foo FROM public.sources WHERE url = 'https://www.foodnetwork.com/recipes/food-network-kitchen/java-rice-19788589' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_det FROM public.sources WHERE url = 'https://www.detik.com/jabar/kuliner/d-6008859/8-minuman-khas-jawa-barat-paling-populer' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_cen FROM public.sources WHERE url = 'http://kebudayaan.kemdikbud.go.id/bpnbyogyakarta/wp-content/uploads/sites/24/2015/01/Kuliner_Dalam_Serat_Centhini.pdf' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_gam FROM public.sources WHERE url = 'https://www.gamberorossointernational.com/?p=398165' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_rus FROM public.sources WHERE url = 'https://archive.org/details/b3041085x' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  IF v_sam IS NULL
     OR v_tur IS NULL
     OR v_gol IS NULL
     OR v_foo IS NULL
     OR v_det IS NULL
     OR v_cen IS NULL
     OR v_gam IS NULL
     OR v_rus IS NULL THEN
    RAISE EXCEPTION 'gus-287: a source it needs is missing (are gus-282 and gus-283 applied?)';
  END IF;

  INSERT INTO public.sources (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class) VALUES
    ('b0acf007-2031-59a6-96fe-95cd7056292c', 'book', $gus287$De la sténose pylorique consécutive à l’ulcère de l’estomac chez l’Arabe$gus287$, ARRAY[$gus287$G. Ledrain$gus287$], 1909, $gus287$Imprimerie Levé, Paris$gus287$, $gus287$https://archive.org/details/IA41554627_0050$gus287$, $gus287$Ledrain, G. De la sténose pylorique consécutive à l’ulcère de l’estomac chez l’Arabe. Thesis, Faculty of Medicine, Paris: Levé, 1909.$gus287$, 'fr', 'S1'),
    ('3a0b47b3-c07a-5358-b6bc-ff3ad03bd9a8', 'web', $gus287$Découvrez la Tunisie : Gastronomie$gus287$, NULL::text[], NULL, $gus287$Petit Futé$gus287$, $gus287$https://www.petitfute.com/p71-tunisie/decouvrir/d3956-gastronomie/$gus287$, $gus287$“Découvrez la Tunisie : Gastronomie.” Petit Futé.$gus287$, 'fr', 'S4'),
    ('49fd128b-de4a-5b4c-bcd7-39a613d971da', 'article', $gus287$De plat du zawwali à luxe du quotidien$gus287$, ARRAY[$gus287$Meriem Khdimallah$gus287$], 2026, $gus287$La Presse de Tunisie$gus287$, $gus287$https://fr.allafrica.com/stories/202604270682.html$gus287$, $gus287$Khdimallah, Meriem. “De plat du ‘zawwali’ à luxe du quotidien.” La Presse de Tunisie, 26 April 2026, via allAfrica.$gus287$, 'fr', 'S5'),
    ('3b936eb1-fe00-563b-a4a5-cfbfb6e97a39', 'book', $gus287$A Sketch of the Turki Language$gus287$, ARRAY[$gus287$R. B. Shaw$gus287$], 1880, $gus287$Journal of the Asiatic Society of Bengal, Calcutta$gus287$, $gus287$https://archive.org/details/dli.bengal.10689.19683$gus287$, $gus287$Shaw, R. B. A Sketch of the Turki Language, vocabulary. Journal of the Asiatic Society of Bengal 47, part 1. Calcutta, 1880, p. 181.$gus287$, 'en', 'S1'),
    ('dd92c1c3-3736-52eb-bf50-df0e09b87681', 'article', $gus287$Mantının 1400 yıllık Türk yolculuğu$gus287$, ARRAY[$gus287$Reşat Aydın$gus287$], 2026, $gus287$Haberler.com$gus287$, $gus287$https://www.haberler.com/yazarlar/resat-aydin/mantinin-1400-yillik-turk-yolculugu-patlican-dolmasida-manti-miydi-7506/$gus287$, $gus287$Aydın, Reşat. “Mantının 1400 yıllık Türk yolculuğu.” Haberler.com, November 2026.$gus287$, 'tr', 'S5'),
    ('e8389d39-091a-51a6-840a-668ea100c2c6', 'book', $gus287$Recherché Side Dishes$gus287$, ARRAY[$gus287$C. Herman Senn$gus287$], 1894, $gus287$London$gus287$, $gus287$https://archive.org/details/recherchsidedi00senn$gus287$, $gus287$Senn, C. Herman. Recherché Side Dishes. London, 1894.$gus287$, 'en', 'S1'),
    ('34a950e8-f712-5625-ad08-08c47f6a62f5', 'book', $gus287$An Account of the Manners and Customs of the Modern Egyptians$gus287$, ARRAY[$gus287$Edward William Lane$gus287$], 1836, $gus287$London$gus287$, $gus287$https://archive.org/details/accountofmanners00laneuoft$gus287$, $gus287$Lane, Edward William. An Account of the Manners and Customs of the Modern Egyptians. First published 1836; later edition.$gus287$, 'en', 'S1')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.description_sentences s SET text = e.n FROM gus287_s e WHERE s.id = e.id AND s.text = e.o AND e.o <> e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.n, updated_at = now() FROM gus287_c e WHERE d.id = e.dish AND e.field = 'long' AND d.long_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.n, updated_at = now() FROM gus287_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('7086c4a2-f3e3-5af1-a308-29827980e6ef', 'b0acf007-2031-59a6-96fe-95cd7056292c', 'dish', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', $gus287$The recipe of 1909, and that it was much used in Tunisia.$gus287$, $gus287$pare avec des œufs pochés, des oignons, du piment fort$gus287$),
    ('3152a3b8-fc2b-550e-b7bb-346bfca99893', '3a0b47b3-c07a-5358-b6bc-ff3ad03bd9a8', 'dish', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', $gus287$What it is in Tunisia, and what sets ojja apart.$gus287$, $gus287$couronnée d'œufs pochés$gus287$),
    ('28f0806a-8d10-5722-ab4b-488f4bf52c51', '49fd128b-de4a-5b4c-bcd7-39a613d971da', 'dish', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', $gus287$The dish of the poor that has become dear.$gus287$, $gus287$préparer une chakchouka pour une famille de 4 personnes$gus287$),
    ('0e040d38-dfcf-5a00-bd0b-b2b90f63d8f6', '3b936eb1-fe00-563b-a4a5-cfbfb6e97a39', 'dish', '84d13392-e2e9-457a-99a0-e9e63cd1c65b', $gus287$The word mantu in a dictionary of 1880.$gus287$, $gus287$a small meat-dumpling baked in steam$gus287$),
    ('ba9cd1ef-b67a-5b14-a302-39fecbf21b7f', v_sam, 'dish', '84d13392-e2e9-457a-99a0-e9e63cd1c65b', $gus287$The Chinese poem, and the two recipes of the 14th century.$gus287$, $gus287$et suyunda haşlanıp sarımsaklı yoğurtla sunulan minik hamur bohçaları$gus287$),
    ('ea9da614-d590-58ed-b43c-e144d05dd603', 'dd92c1c3-3736-52eb-bf50-df0e09b87681', 'dish', '84d13392-e2e9-457a-99a0-e9e63cd1c65b', $gus287$The recipe of Şirvani, about 1430.$gus287$, $gus287$sarımsaklı süzme yoğurt$gus287$),
    ('29193fa8-f66f-5e1c-ae12-41a85c03b4c4', v_tur, 'dish', '84d13392-e2e9-457a-99a0-e9e63cd1c65b', $gus287$Tatar böreği, boiled, 1864.$gus287$, $gus287$lay half a teaspoonful of fried minced mutton or beef on one corner$gus287$),
    ('adeeaa9e-ab15-5045-aad8-cf6470ffb092', 'e8389d39-091a-51a6-840a-668ea100c2c6', 'dish', '2856c659-8d1a-41fb-857f-72959ba4460b', $gus287$Fried onion rings as a garnish, 1894.$gus287$, $gus287$garnish with small fried onion rings$gus287$),
    ('981d8715-314c-5da9-bb87-81c37676928e', v_gol, 'dish', '2856c659-8d1a-41fb-857f-72959ba4460b', $gus287$French fried onions without batter, 1908.$gus287$, $gus287$then separate the slices into rings$gus287$),
    ('8264e5e4-6094-5958-809a-451ff25cde2f', v_foo, 'dish', 'cc75f485-6dbb-4b66-9dc0-b9fce2074112', $gus287$That it is Filipino, and what the name hints at.$gus287$, $gus287$this style of yellow rice is proudly and originally Filipino$gus287$),
    ('0698acce-69b9-54d9-8835-fb2f4bd96104', v_det, 'dish', '7691b9a4-c913-40b1-84aa-d4a8a4466fa8', $gus287$That it is from Garut, and what is in the glass.$gus287$, $gus287$Minuman segar khas Garut$gus287$),
    ('f2a70fd7-65ea-5080-b9aa-9a853a61d90b', v_cen, 'dish', 'b6cad492-364d-4ea3-823d-17cac6702377', $gus287$Sekul goreng among the rice dishes of the Serat Centhini.$gus287$, $gus287$sekul goreng$gus287$),
    ('5b01f20b-b501-5bdd-9110-59b8485d94fd', v_gam, 'dish', 'ff249384-6aa2-4383-8714-bc46653324dd', $gus287$The four cheeses.$gus287$, $gus287$traditionally topped with mozzarella, fontina$gus287$),
    ('4281025e-f524-5f95-bc0b-77fd941c7d0d', v_rus, 'dish', 'e20bd95b-4982-4b10-9955-15e74651f949', $gus287$Stuffed leaves in Aleppo, 1756.$gus287$, $gus287$Rice, and minced meat, wrapped up in vine-leaves$gus287$),
    ('706c2dfc-2c70-5072-8682-ef621175b8bf', '34a950e8-f712-5625-ad08-08c47f6a62f5', 'dish', 'e20bd95b-4982-4b10-9955-15e74651f949', $gus287$Stuffed leaves in Egypt.$gus287$, $gus287$cabbage-leaf, with a mixture of rice and minced meat$gus287$),
    ('49e997f7-f5c5-5cd8-b7e0-cd2e9969ddde', v_tur, 'dish', 'e20bd95b-4982-4b10-9955-15e74651f949', $gus287$The two recipes of 1864.$gus287$, $gus287$eight or ten sour plums$gus287$)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  -- The almanac of gus-286 is in Indonesian; its row says English.
  UPDATE public.sources SET language = 'id' WHERE id = 'e37b1dc1-21ad-5ce3-95fb-1d947a5b8434' AND language = 'en';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-287: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM gus287_c e JOIN public.dishes d ON d.id = e.dish
       WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END = e.n) <> 10 THEN
    RAISE EXCEPTION 'P1: a text is not the new one';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id IN ('edfdcdc6-bc62-5fd2-89fd-21cff974d371', '84d13392-e2e9-457a-99a0-e9e63cd1c65b', '2856c659-8d1a-41fb-857f-72959ba4460b', 'cc75f485-6dbb-4b66-9dc0-b9fce2074112', '7691b9a4-c913-40b1-84aa-d4a8a4466fa8', 'b6cad492-364d-4ea3-823d-17cac6702377', 'ff249384-6aa2-4383-8714-bc46653324dd', 'e20bd95b-4982-4b10-9955-15e74651f949')
              AND (EXISTS (SELECT 1 FROM public.description_sentences s WHERE s.dish_id = d.id AND s.field::text = 'short' AND s.locale = 'en')
               AND d.short_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = d.id AND s.field::text = 'short' AND s.locale = 'en')
                OR EXISTS (SELECT 1 FROM public.description_sentences s WHERE s.dish_id = d.id AND s.field::text = 'long' AND s.locale = 'en')
               AND d.long_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = d.id AND s.field::text = 'long' AND s.locale = 'en'))) THEN
    RAISE EXCEPTION 'P2: a text disagrees with its sentences';
  END IF;
  v_passed := v_passed + 1;

  IF (SELECT count(*) FROM public.citations c JOIN public.sources s ON s.id = c.source_id
       WHERE c.id IN ('7086c4a2-f3e3-5af1-a308-29827980e6ef', '3152a3b8-fc2b-550e-b7bb-346bfca99893', '28f0806a-8d10-5722-ab4b-488f4bf52c51', '0e040d38-dfcf-5a00-bd0b-b2b90f63d8f6', 'ba9cd1ef-b67a-5b14-a302-39fecbf21b7f', 'ea9da614-d590-58ed-b43c-e144d05dd603', '29193fa8-f66f-5e1c-ae12-41a85c03b4c4', 'adeeaa9e-ab15-5045-aad8-cf6470ffb092', '981d8715-314c-5da9-bb87-81c37676928e', '8264e5e4-6094-5958-809a-451ff25cde2f', '0698acce-69b9-54d9-8835-fb2f4bd96104', 'f2a70fd7-65ea-5080-b9aa-9a853a61d90b', '5b01f20b-b501-5bdd-9110-59b8485d94fd', '4281025e-f524-5f95-bc0b-77fd941c7d0d', '706c2dfc-2c70-5072-8682-ef621175b8bf', '49e997f7-f5c5-5cd8-b7e0-cd2e9969ddde') AND s.source_class IN ('S1','S2','S3','S4','S5')) <> 16
     OR EXISTS (SELECT 1 FROM public.sources WHERE id = 'e37b1dc1-21ad-5ce3-95fb-1d947a5b8434' AND language <> 'id') THEN
    RAISE EXCEPTION 'P3: a citation is missing, or the almanac is not marked as Indonesian';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS287_PAGES_WITH_MORE_TO_SAY_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
