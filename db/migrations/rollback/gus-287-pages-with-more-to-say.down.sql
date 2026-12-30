-- Rollback of gus-287. Puts back exactly the texts it replaced.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('edfdcdc6-bc62-5fd2-89fd-21cff974d371', '84d13392-e2e9-457a-99a0-e9e63cd1c65b', '2856c659-8d1a-41fb-857f-72959ba4460b', 'cc75f485-6dbb-4b66-9dc0-b9fce2074112', '7691b9a4-c913-40b1-84aa-d4a8a4466fa8', 'b6cad492-364d-4ea3-823d-17cac6702377', 'ff249384-6aa2-4383-8714-bc46653324dd', 'e20bd95b-4982-4b10-9955-15e74651f949');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = '84d13392-e2e9-457a-99a0-e9e63cd1c65b') THEN
    RAISE NOTICE 'gus-287 down: the live manti is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 8 THEN
    RAISE EXCEPTION 'gus-287 down: found % of the eight dishes', v_n;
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

  DELETE FROM public.citations WHERE id IN ('7086c4a2-f3e3-5af1-a308-29827980e6ef', '3152a3b8-fc2b-550e-b7bb-346bfca99893', '28f0806a-8d10-5722-ab4b-488f4bf52c51', '0e040d38-dfcf-5a00-bd0b-b2b90f63d8f6', 'ba9cd1ef-b67a-5b14-a302-39fecbf21b7f', 'ea9da614-d590-58ed-b43c-e144d05dd603', '29193fa8-f66f-5e1c-ae12-41a85c03b4c4', 'adeeaa9e-ab15-5045-aad8-cf6470ffb092', '981d8715-314c-5da9-bb87-81c37676928e', '8264e5e4-6094-5958-809a-451ff25cde2f', '0698acce-69b9-54d9-8835-fb2f4bd96104', 'f2a70fd7-65ea-5080-b9aa-9a853a61d90b', '5b01f20b-b501-5bdd-9110-59b8485d94fd', '4281025e-f524-5f95-bc0b-77fd941c7d0d', '706c2dfc-2c70-5072-8682-ef621175b8bf', '49e997f7-f5c5-5cd8-b7e0-cd2e9969ddde');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.description_sentences s SET text = e.o FROM gus287_s e WHERE s.id = e.id AND s.text = e.n AND e.n <> e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.o, updated_at = now() FROM gus287_c e WHERE d.id = e.dish AND e.field = 'long' AND d.long_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.o, updated_at = now() FROM gus287_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  DELETE FROM public.sources s
   WHERE s.id IN ('b0acf007-2031-59a6-96fe-95cd7056292c', '3a0b47b3-c07a-5358-b6bc-ff3ad03bd9a8', '49fd128b-de4a-5b4c-bcd7-39a613d971da', '3b936eb1-fe00-563b-a4a5-cfbfb6e97a39', 'dd92c1c3-3736-52eb-bf50-df0e09b87681', 'e8389d39-091a-51a6-840a-668ea100c2c6', '34a950e8-f712-5625-ad08-08c47f6a62f5')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  UPDATE public.sources SET language = 'en' WHERE id = 'e37b1dc1-21ad-5ce3-95fb-1d947a5b8434' AND language = 'id';
  RAISE NOTICE 'gus-287 down: % change(s)', v_changed;
END $$;

COMMIT;
