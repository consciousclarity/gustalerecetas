-- gus-289: an "About" for eight pages that had none.
--
-- THE DEFECT
-- ----------
-- 57 of the 100 pages have only their first lines. These eight are among the
-- thinnest: no notes, no history, and Wikipedia as the only source or none at all.
-- Koldskål was also called a drink; people eat it with a spoon.
--
-- WHAT CHANGES
-- ------------
--   * A long text for each of the eight, written from the saved captures and the
--     source briefs. Seven were NULL, one was empty. No sentence row comes or goes.
--   * The first lines of koldskål. The page has no sentence rows for them.
--   * 24 new sources and 26 citations.
--
-- Rollback: db/migrations/rollback/gus-289-eight-more-about-texts.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('b294e715-2d99-413e-8b70-01c6f44530c2', 'c0b2ca48-fa49-454e-a52d-2fd60ff7a768', 'b01b8b4d-35ab-45b7-991b-cf0549226d7b', 'a7cd55b5-fd07-4be0-949d-703bcb12d663', '383b883c-a9c0-4e5f-9863-7afdf65b2f51', '4fdd73f9-09ed-4a86-b50c-95f2fc98a3bc', '2de9ed87-b7fe-57fa-adef-992034732819', '624c74d5-c2de-4d07-8b32-624e8aa86201');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'b01b8b4d-35ab-45b7-991b-cf0549226d7b') THEN
    RAISE NOTICE 'gus-289: the live mole poblano is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 8 THEN
    RAISE EXCEPTION 'gus-289: found % of the eight dishes', v_n;
  END IF;

  CREATE TEMP TABLE gus289_c (dish uuid, field text, o text, n text) ON COMMIT DROP;
  INSERT INTO gus289_c VALUES
    ('b294e715-2d99-413e-8b70-01c6f44530c2', 'long', NULL, $gus289$In Austria the food code says what it is: veal, turned in flour, beaten egg and breadcrumbs, and fried in fat. Made with pork it is called Schnitzel Wiener Art or Wiener Schnitzel vom Schwein. The meat is beaten to about 6 millimetres. The crust should stand off it in places, by at least the back of a knife.

A well-known story says that Field Marshal Radetzky brought the dish home from Milan in 1857. The name is older. In June 1843 “Wiener-Schnitzeln” stood on the weekly menu of an asylum in Prague, for patients of the first class, and in November 1847 an innkeeper in Posen advertised “the so popular Wiener Schnitzel”. The linguist Heinz Dieter Pohl could trace the Radetzky story only to an Italian food guide of the 1960s.

At first it was food for feast days, for Christmas, New Year and weddings, says the Austrian register of traditional foods. Many people took pork then, because it was cheaper. After 1900 it soon became an ordinary dish in the inns.$gus289$),
    ('c0b2ca48-fa49-454e-a52d-2fd60ff7a768', 'long', NULL, $gus289$In February 1903 the geographical society of the Cher had dinner at the Hôtel Tatin in Lamotte-Beuvron, in the Sologne. At its own request the meal ended with a hot apple tart, the speciality of the house. The society’s bulletin joked that it could be patented, for as long as Miss F. Tatin stood at the stove herself.

Stéphanie, called Fanny, and her sister Caroline ran the hotel from 1894 to 1906. They did not invent the tart. A teacher who was close to them wrote down that the recipe came from the cook of a count who lived near by. The cook’s name is lost. The food historian Pierre Leclercq says that the sisters probably made the tart better, and that they made it known.

That one of them forgot the pastry, or dropped the tart, is a legend, he says: it is hard to imagine an experienced cook who forgets the pastry. The story was told only after both sisters had died.

The local brotherhood of the tart allows apples, butter, sugar and pastry, and nothing else. The sugar turns to caramel while the apples cook, not before.$gus289$),
    ('b01b8b4d-35ab-45b7-991b-cf0549226d7b', 'long', NULL, $gus289$The chocolate came late. A cookbook printed in Mexico City in 1831 has a recipe called mole poblano: turkey and pork with pasilla and ancho chillies, husk tomatoes, cloves, cinnamon, pepper, coriander seed and sesame. There is no chocolate in it. Two recipes of the same name, printed in 1845, have none either, although the same book puts a tablet of chocolate into another mole, mole prieto. Puebla’s own cookbooks still left it out late in the 19th century, writes Ricardo Moreno Botello, who has studied them.

Most people know another story: Sor Andrea de la Asunción, a nun in the convent of Santa Rosa in Puebla, made the first mole in 1681. In a second one a friar stumbles, and the chillies fall into the pot. Three historians whom a Mexican food magazine asked in 2021 call both of them legends. The nun’s story was printed in two newspapers in the 1920s.

The word is much older than this dish. It comes from Nahuatl, and the sauces of that time were made of chillies and herbs, without lard, onions or nuts.$gus289$),
    ('a7cd55b5-fd07-4be0-949d-703bcb12d663', 'long', NULL, $gus289$The walnut sauce will not wait. Make it at the hour of eating, says a Mexican cookbook of 1890, because it turns dark if it stands. The dish also has a season. It begins in late July at the earliest, when the walnuts, pomegranates, apples, pears and peaches from the hills of Puebla are ripe. The traditional filling there is chopped beef and pork with the fruit, and the sauce is made of walnuts and goat’s cheese.

It came together step by step. In 1831 a cookbook covers stuffed chillies with a thick fried sauce of walnuts, ancho chilli, cumin and bread. In 1845 fresh cheese and vinegar go into the sauce, and pomegranate seeds on top. In 1890 there is sugar in it.

The story goes that nuns in Puebla made the dish for Agustín de Iturbide on 28 August 1821. The historian Lilia Martínez searched the city’s archives and found no document of a visit on that day. He did come on 2 August 1822, and was offered sweets, drinks and ices.

Should the chilli be fried in a coat of egg? In Mexico City both kinds are served. In Puebla, says Martínez, it must be.$gus289$),
    ('383b883c-a9c0-4e5f-9863-7afdf65b2f51', 'long', NULL, $gus289$The Lima newspaper El Comercio tells it as a meeting of two kitchens. Chinese immigrants came to Peru from 1849 on and brought the wok with them. In their eating houses, older beef dishes such as lomo a la chorrillana were then tossed over high heat.

How close that older dish was shows a Californian cookbook of 1903. Its Peruvian beefsteak a la chorrillana is beef in slices with tomatoes, onions, green peppers and a little vinegar, cooked in plenty of lard. There is no soy sauce in it. A recipe for lomo saltado from the 1920s, in Sergio Zapata Acha’s dictionary of Peruvian cooking, is plainer still: strips of beef, lard, salt, and fried potatoes beside them.

By 1949 it was an ordinary lunch. A hospital in Lima had it on its ten-day menu, with rice and a salad of tomato and beetroot. The potatoes moved later: the chef Gastón Acurio says that they came on a plate of their own in the 1940s, and joined the beef about fifty years after that.$gus289$),
    ('4fdd73f9-09ed-4a86-b50c-95f2fc98a3bc', 'long', NULL, $gus289$The first seller in Singapore is remembered as a man with two baskets. Wong Yi Guan came from Hainan in the 1930s and carried his kitchen on his shoulders through the streets around Middle Road, writes the food blogger Tony Boey. The rice was pressed into balls and held together with chicken fat, so nobody needed a plate.

The dish is older than his stall. Hainanese cooks brought Wenchang chicken rice with them in the late 19th century, says SG101, a site of the Singapore government, and families kept it for special days until the 1940s. After the war it became street food, and it changed. The cooked chicken is put in cold water, as Cantonese cooks do it, so that the meat stays tender. Lime went into the chilli sauce, and pandan leaves into the rice.

Moh Lee Twee had learned from Wong. He opened Swee Kee in the late 1940s, and stalls all over Singapore copied his way of serving it. In Malaysia the rice may still come in balls. Thailand has khao man gai, with a sauce of chilli, soy sauce, ginger, garlic and vinegar, and Vietnam has cơm gà Hải Nam, with ginger fish sauce.$gus289$),
    ('2de9ed87-b7fe-57fa-adef-992034732819', 'long', NULL, $gus289$In Chengdu you once brought your own meat. Zhou Xun, who lived there as a boy in the late 19th century, wrote down how it was: outside the north gate a woman called Chen Mapo sold tofu for eight coins a bowl, seasoning and work included. Whoever wanted pork or beef in it brought it along, or had someone from the shop buy it. Many did not know the name of the shop, but everybody knew Chen Mapo.

The shop’s own story gives 1862 as the year it began. Hirokazu Nakabayashi, who writes about the history of Chinese food, compared thirteen accounts. They disagree on the year, on the cook’s name and on the meat. About the only thing they share is the place, outside the north gate.

A state cookbook from around 1960 has the shop’s recipe: tofu, beef, ground chilli, Sichuan pepper and fermented black beans, and no chilli bean paste. Nakabayashi thinks that better restaurants added the paste, which was a luxury for ordinary people. In Japan the cook Chen Kenmin changed the dish again. Sweet bean paste went in, and the Sichuan pepper is missing from his recipe.$gus289$),
    ('624c74d5-c2de-4d07-8b32-624e8aa86201', 'short', $gus289$A sweet, cold Danish dairy drink made with buttermilk and varying additions including eggs, sugar, yoghurt, vanilla, and sometimes lemon, eaten chilled as a dessert or snack.$gus289$, $gus289$A sweet, cold Danish summer dish of buttermilk, eggs, sugar and vanilla, sometimes with lemon, eaten with a spoon. Small dry biscuits called kammerjunkere often go on top.$gus289$),
    ('624c74d5-c2de-4d07-8b32-624e8aa86201', 'long', '', $gus289$For a hundred years the bowl held beer or wine. The first printed koldskål, of 1793, was a thin cold soup of beer and wine with sugar, cinnamon and lemon, writes Caroline Nyvang of the Royal Danish Library. A cookbook for Scandinavians in America, printed in Chicago in 1884, translates the word as “cold beer-soup”.

Then Danish farms turned to butter for England, and the dairies were left with the buttermilk. Agnes Werner has the new kind in her handbook of 1903: five whole eggs stirred with sugar, then buttermilk and a piece of vanilla, and whipped cream if you like. Not everybody followed at once. The 1921 edition of Frøken Jensen’s cookbook has six kinds of koldskål, and none with buttermilk.

In the 1950s it moved from the start of the meal to the end, and since 1979 it has been sold ready-mixed. The eggs are raw. The Danish food authority calls the risk from Danish eggs very small. Pasteurised eggs are the safe choice, and the advised one for small children, older people and anyone who is ill.$gus289$);

  -- Everything must be as this file knows it BEFORE anything is written.
  IF (SELECT count(*) FROM gus289_c e JOIN public.dishes d ON d.id = e.dish
          WHERE coalesce(CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END, '') IN (coalesce(e.o, ''), e.n)) <> 9 THEN
    RAISE EXCEPTION 'gus-289: a text was edited; not the one I know';
  END IF;
  INSERT INTO public.sources (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class) VALUES
    ('326338ed-23a2-51ee-82b5-e8ba18b1a796', 'web', $gus289$Wiener Schnitzel (Traditionelle Lebensmittel, Registernummer 169)$gus289$, ARRAY[$gus289$Doris Reinthaler$gus289$, $gus289$Eva Sommer$gus289$], NULL, $gus289$Austrian Federal Ministry of Agriculture (BMLUK)$gus289$, $gus289$https://www.bmluk.gv.at/themen/lebensmittel/trad-lebensmittel/speisen/wiener_schnitzel.html$gus289$, $gus289$Reinthaler, Doris, and Eva Sommer. “Wiener Schnitzel.” Traditionelle Lebensmittel in Österreich, no. 169. BMLUK.$gus289$, 'de', 'S3'),
    ('16d081fd-3807-529c-9aaf-ff802a5e8c35', 'book', $gus289$Die Irrenheil- und Pflegeanstalten Deutschlands, Frankreichs$gus289$, ARRAY[$gus289$M. Viszánik$gus289$], 1845, $gus289$Vienna$gus289$, $gus289$https://archive.org/details/39002086343259.med.yale.edu/page/n33$gus289$, $gus289$Viszánik, M. Die Irrenheil- und Pflegeanstalten Deutschlands, Frankreichs. Vienna, 1845. Weekly menu of the St Catherine asylum, Prague, 25 June 1843.$gus289$, 'de', 'S1'),
    ('a85e7ecc-a284-5a27-acaf-bb23659d5d4f', 'archive', $gus289$Intelligenz-Blatt für das Großherzogthum Posen, 3 November 1847$gus289$, NULL::text[], 1847, $gus289$Posen$gus289$, $gus289$https://archive.org/details/jbc.bj.uj.edu.pl.NDIGCZAS022407_72178472$gus289$, $gus289$Intelligenz-Blatt für das Großherzogthum Posen, 3 November 1847, notice 21.$gus289$, 'de', 'S1'),
    ('4ca2921d-e2ae-527c-9caa-4b1841b2328f', 'article', $gus289$Wiener Schnitzel nicht italienisch$gus289$, NULL::text[], 2007, $gus289$Vienna.at$gus289$, $gus289$https://www.vienna.at/wiener-schnitzel-nicht-italienisch/2469335$gus289$, $gus289$“Wiener Schnitzel nicht italienisch.” Vienna.at, 26 June 2007, on the work of Heinz Dieter Pohl.$gus289$, 'de', 'S4'),
    ('a396a1ff-2fa1-53d8-882b-fcf349cf63cc', 'article', $gus289$Les grands mythes de la gastronomie : La tarte des demoiselles Tatin$gus289$, ARRAY[$gus289$Pierre Leclercq$gus289$], 2018, $gus289$Université de Liège$gus289$, $gus289$https://www.news.uliege.be/cms/c_9917930/fr/les-grands-mythes-de-la-gastronomie-la-tarte-des-demoiselles-tatin$gus289$, $gus289$Leclercq, Pierre. “Les grands mythes de la gastronomie : La tarte des demoiselles Tatin.” Université de Liège, 15 April 2018.$gus289$, 'fr', 'S2'),
    ('d0f75190-1382-52ec-8b7d-ed3f34e4967e', 'article', $gus289$La vraie recette de la tarte Tatin$gus289$, ARRAY[$gus289$Lucie de la Héronnière$gus289$], 2014, $gus289$Slate.fr$gus289$, $gus289$https://www.slate.fr/story/93575/vraie-recette-tarte-tatin$gus289$, $gus289$de la Héronnière, Lucie. “La vraie recette de la tarte Tatin.” Slate.fr, 9 November 2014.$gus289$, 'fr', 'S4'),
    ('5ee5cde4-4bfe-529a-95e3-03675aff41c9', 'book', $gus289$Novísimo arte de cocina$gus289$, NULL::text[], 1831, $gus289$Alejandro Valdés, Mexico City$gus289$, $gus289$https://archive.org/details/14011110R.nlm.nih.gov$gus289$, $gus289$Novísimo arte de cocina. Mexico City: Alejandro Valdés, 1831.$gus289$, 'es', 'S1'),
    ('eafac0db-aa65-5d42-9396-dc7c1ae70210', 'book', $gus289$Diccionario de cocina, o el nuevo cocinero mexicano en forma de diccionario$gus289$, NULL::text[], 1845, $gus289$I. Cumplido, Mexico City$gus289$, $gus289$https://archive.org/details/bub_gb_NdQqAAAAYAAJ$gus289$, $gus289$Diccionario de cocina, o el nuevo cocinero mexicano en forma de diccionario. Mexico City: I. Cumplido, 1845.$gus289$, 'es', 'S1'),
    ('86583abe-8fca-5b79-b354-12a366ae7aa3', 'book', $gus289$La cocinera poblana y el libro de las familias, vol. II$gus289$, NULL::text[], 1890, $gus289$Narciso Bassols, Mexico City$gus289$, $gus289$https://archive.org/details/lacocinerapobla00unkngoog$gus289$, $gus289$La cocinera poblana y el libro de las familias, vol. II. Mexico City: Bassols, 1890.$gus289$, 'es', 'S1'),
    ('bb190ae7-c927-51f6-8385-6fa6469cdbe6', 'article', $gus289$La cocina poblana en sus antiguos recetarios impresos. Siglo XIX$gus289$, ARRAY[$gus289$Ricardo Moreno Botello$gus289$], 2021, $gus289$Elementos 122, BUAP, Puebla$gus289$, $gus289$https://elementos.buap.mx/directus/storage/uploads/00000005934.pdf$gus289$, $gus289$Moreno Botello, Ricardo. “La cocina poblana en sus antiguos recetarios impresos. Siglo XIX.” Elementos 122 (2021): 21–34.$gus289$, 'es', 'S2'),
    ('c27b9a46-bb3b-54c3-930b-e3de5fa91df0', 'article', $gus289$El mole poblano: la historia que es aún más interesante que las leyendas$gus289$, ARRAY[$gus289$Azucena Pacheco$gus289$], 2021, $gus289$Animal Gourmet$gus289$, $gus289$https://grupoanimal.mx/gastronomia/recetas/mole-poblano-historia$gus289$, $gus289$Pacheco, Azucena. “El mole poblano: la historia que es aún más interesante que las leyendas.” Animal Gourmet, 26 November 2021.$gus289$, 'es', 'S4'),
    ('7de68cd7-a32c-5e24-829b-8f8106302ce6', 'article', $gus289$Quizá los chiles en nogada no nacieron donde crees$gus289$, ARRAY[$gus289$Paola Norman$gus289$], 2018, $gus289$Animal Gourmet$gus289$, $gus289$https://www.animalgourmet.com/2018/08/01/chiles-en-nogada-mitos-y-tradiciones/$gus289$, $gus289$Norman, Paola. “Quizá los chiles en nogada no nacieron donde crees.” Animal Gourmet, 1 August 2018.$gus289$, 'es', 'S4'),
    ('dfa98387-b328-5fc1-93e1-51d1bc511fc8', 'book', $gus289$The Landmarks Club Cook Book$gus289$, NULL::text[], 1903, $gus289$Los Angeles$gus289$, $gus289$https://archive.org/details/landmarksclubcoo00land$gus289$, $gus289$The Landmarks Club Cook Book. Los Angeles, 1903. Bifstek a la Chorrillana (Peru).$gus289$, 'en', 'S1'),
    ('8f6428cb-77a3-541a-91ef-8ed1bded5ff6', 'archive', $gus289$Memoria 1949$gus289$, NULL::text[], 1949, $gus289$Hospital Víctor Larco Herrera, Lima$gus289$, $gus289$https://archive.org/details/memorias-institucionales-del-hospital-victor-larco-herrera$gus289$, $gus289$Hospital Víctor Larco Herrera. Memoria 1949. Lima, p. 19, ten-day menu.$gus289$, 'es', 'S1'),
    ('1effe105-5852-5e8a-9ced-522d89dcd900', 'article', $gus289$La jugosa historia del lomo saltado, un plato fruto del mestizaje$gus289$, ARRAY[$gus289$Martín Acosta González$gus289$], 2011, $gus289$El Comercio, Lima$gus289$, $gus289$https://elcomercio.pe/gastronomia/peruana/jugosa-historia-lomo-saltado-plato-fruto-mestizaje-noticia-764063$gus289$, $gus289$Acosta González, Martín. “La jugosa historia del lomo saltado.” El Comercio, 29 May 2011.$gus289$, 'es', 'S4'),
    ('e7ba98ef-b952-557c-8034-0d58f4f29e7b', 'web', $gus289$Hainanese Chicken Rice in Singapore$gus289$, NULL::text[], 2021, $gus289$SG101, Government of Singapore$gus289$, $gus289$https://www.sg101.gov.sg/resources/archives/heritage-hainanese-chicken-rice-in-singapore/$gus289$, $gus289$“Hainanese Chicken Rice in Singapore.” SG101, Government of Singapore, 21 October 2021.$gus289$, 'en', 'S3'),
    ('a17ab280-996a-5752-b078-593c7fa7b87f', 'article', $gus289$Father of Singapore Chicken Rice: Uncle Commie Wong Yi Guan$gus289$, ARRAY[$gus289$Tony Boey$gus289$], 2026, $gus289$Johor Kaki$gus289$, $gus289$https://johorkaki.blogspot.com/2026/04/father-of-singapore-chicken-rice-uncle.html$gus289$, $gus289$Boey, Tony. “Father of Singapore Chicken Rice: Uncle Commie Wong Yi Guan.” Johor Kaki, 30 April 2026.$gus289$, 'en', 'S5'),
    ('8fb8db41-4d26-5554-8727-61f55283a6a6', 'article', $gus289$How Chicken Rice Became Singapore’s National Dish$gus289$, NULL::text[], 2024, $gus289$Eatbook.sg$gus289$, $gus289$https://eatbook.sg/chicken-rice-history/$gus289$, $gus289$“How Chicken Rice Became Singapore’s National Dish.” Eatbook.sg, 8 August 2024.$gus289$, 'en', 'S4'),
    ('a1090130-6b91-5330-929c-aca421a8e272', 'article', $gus289$失われた麻婆豆腐を求めて$gus289$, ARRAY[$gus289$中林広一$gus289$], NULL, $gus289$Kanagawa University repository$gus289$, $gus289$https://kanagawa-u.repo.nii.ac.jp/record/13757/$gus289$, $gus289$中林広一「失われた麻婆豆腐を求めて」 (Nakabayashi Hirokazu, “In search of the lost mapo tofu”). Kanagawa University repository, record 13757.$gus289$, 'ja', 'S2'),
    ('a2ed38ca-f077-5da4-b087-e0aafa5d5551', 'book', $gus289$Husmoderens Haandbog$gus289$, ARRAY[$gus289$Agnes Werner$gus289$], 1903, $gus289$Arnold Jacobs Forlag, Ringe$gus289$, $gus289$https://archive.org/details/BSG_8SCSUP27448NOR$gus289$, $gus289$Werner, Agnes. Husmoderens Haandbog. Ringe: Arnold Jacobs Forlag, 1903, p. 38.$gus289$, 'da', 'S1'),
    ('e4c99228-262b-527f-b820-5d5681f73194', 'book', $gus289$Skandinavisk illustreret Kogebog$gus289$, NULL::text[], 1884, $gus289$Chicago$gus289$, $gus289$https://archive.org/details/skandinaviskillu00chic$gus289$, $gus289$Skandinavisk illustreret Kogebog, udarbeidet for skandinaviske Husholdninger i Amerika. Chicago, 1884.$gus289$, 'da', 'S1'),
    ('10a39008-a3db-54e9-b148-f070d156e0fb', 'book', $gus289$Frøken Jensens Kogebog$gus289$, NULL::text[], 1921, $gus289$Copenhagen$gus289$, $gus289$https://archive.org/details/frkenjensensko00jens$gus289$, $gus289$Frøken Jensens Kogebog. Edition of 1921, nos. 486–491, pp. 120–121.$gus289$, 'da', 'S1'),
    ('4b994fc8-e151-5aa3-96bd-27c85666755a', 'article', $gus289$Hvorfor spiser vi koldskål? 200 års opskrifter viser, hvordan koldskålen blev danskernes sommerret$gus289$, ARRAY[$gus289$Caroline Nyvang$gus289$], 2026, $gus289$videnskab.dk$gus289$, $gus289$https://videnskab.dk/kultur-samfund/hvorfor-spiser-vi-koldskaal-200-aars-opskrifter-viser-hvordan-koldskaalen-blev-danskernes-sommerret/$gus289$, $gus289$Nyvang, Caroline (Royal Danish Library). “Hvorfor spiser vi koldskål?” videnskab.dk, 8 August 2026.$gus289$, 'da', 'S2'),
    ('20d3da88-a853-5bfd-be7f-b1833acfcc38', 'article', $gus289$Hvordan er det egentlig bedst at opbevare æg?$gus289$, NULL::text[], NULL, $gus289$videnskab.dk$gus289$, $gus289$https://videnskab.dk/krop-sundhed/hvordan-er-det-egentlig-bedst-at-opbevare-aeg/$gus289$, $gus289$“Hvordan er det egentlig bedst at opbevare æg?” videnskab.dk, with the advice of Fødevarestyrelsen.$gus289$, 'da', 'S4')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes d SET long_description = e.n, updated_at = now() FROM gus289_c e WHERE d.id = e.dish AND e.field = 'long' AND coalesce(d.long_description, '') = coalesce(e.o, '');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.n, updated_at = now() FROM gus289_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('b5c09f00-ca8b-5373-93a3-9ea4a4ce7376', '326338ed-23a2-51ee-82b5-e8ba18b1a796', 'dish', 'b294e715-2d99-413e-8b70-01c6f44530c2', $gus289$What the food code says, pork, the crust, and the feast days.$gus289$, $gus289$ein mit Mehl, geschlagenem Ei und Semmelbrösel paniertes$gus289$),
    ('1116afd9-04a4-54a3-9994-21c1e76ee6ad', '16d081fd-3807-529c-9aaf-ff802a5e8c35', 'dish', 'b294e715-2d99-413e-8b70-01c6f44530c2', $gus289$The menu of June 1843.$gus289$, $gus289$Wiener-Schnitzeln u$gus289$),
    ('ae06b38f-2fc9-5319-837c-da3303b016e5', 'a85e7ecc-a284-5a27-acaf-bb23659d5d4f', 'dish', 'b294e715-2d99-413e-8b70-01c6f44530c2', $gus289$The advertisement of November 1847.$gus289$, $gus289$beliebten Wiener Schnitzel$gus289$),
    ('00cbaafb-3da7-57c9-9c7d-1dc47d5e345e', '4ca2921d-e2ae-527c-9caa-4b1841b2328f', 'dish', 'b294e715-2d99-413e-8b70-01c6f44530c2', $gus289$Where the Radetzky story comes from.$gus289$, $gus289$erstmals im Jahre 1969 in einem italienischen Gastroführer behauptet$gus289$),
    ('d7ef3774-dfc0-5a51-9150-bb9f886cb7f8', 'a396a1ff-2fa1-53d8-882b-fcf349cf63cc', 'dish', 'c0b2ca48-fa49-454e-a52d-2fd60ff7a768', $gus289$The dinner of 1903, the cook of the count, and the legend.$gus289$, $gus289$les sœurs Tatin n’ont pas inventé la tarte aux pommes renversée$gus289$),
    ('fa4eb67c-db90-51d9-b878-9a464dfe7d25', 'd0f75190-1382-52ec-8b7d-ed3f34e4967e', 'dish', 'c0b2ca48-fa49-454e-a52d-2fd60ff7a768', $gus289$Apples, butter, sugar and pastry, and when the caramel is made.$gus289$, $gus289$la caramélisation se fait en même temps que la cuisson des fruits$gus289$),
    ('67838900-4f18-515a-8c3b-b415ccd5fa95', '5ee5cde4-4bfe-529a-95e3-03675aff41c9', 'dish', 'b01b8b4d-35ab-45b7-991b-cf0549226d7b', $gus289$Mole poblano without chocolate, 1831.$gus289$, $gus289$A un guajolote grande se le ponen dos codillos$gus289$),
    ('44dbfcff-ecbf-5d22-ae27-1b4e0514b528', 'eafac0db-aa65-5d42-9396-dc7c1ae70210', 'dish', 'b01b8b4d-35ab-45b7-991b-cf0549226d7b', $gus289$The recipes of 1845, and the chocolate in mole prieto.$gus289$, $gus289$se agrega una tablilla de$gus289$),
    ('53eddf27-c329-5cc0-bf24-65fdcaba5339', 'bb190ae7-c927-51f6-8385-6fa6469cdbe6', 'dish', 'b01b8b4d-35ab-45b7-991b-cf0549226d7b', $gus289$That Puebla’s cookbooks still had it without chocolate.$gus289$, $gus289$entonces sin chocolate$gus289$),
    ('f3d80775-4250-5a21-ae48-ff7546d52490', 'c27b9a46-bb3b-54c3-930b-e3de5fa91df0', 'dish', 'b01b8b4d-35ab-45b7-991b-cf0549226d7b', $gus289$The two legends, the newspapers, and the word.$gus289$, $gus289$el término mole, está derivado de la voz nahua mulli$gus289$),
    ('7b7dcabb-f4b0-566e-ad46-0d42a5cfe05d', '86583abe-8fca-5b79-b354-12a366ae7aa3', 'dish', 'a7cd55b5-fd07-4be0-949d-703bcb12d663', $gus289$The sauce that turns dark, 1890.$gus289$, $gus289$si se hace mucho tiempo antes se pone prieta$gus289$),
    ('483766f6-c568-584d-a186-985d9372e9e0', '5ee5cde4-4bfe-529a-95e3-03675aff41c9', 'dish', 'a7cd55b5-fd07-4be0-949d-703bcb12d663', $gus289$The fried walnut sauce of 1831.$gus289$, $gus289$se molerán algunas nueces limpias$gus289$),
    ('0cc97e14-6fe6-5e22-a61c-aa218b86c555', 'eafac0db-aa65-5d42-9396-dc7c1ae70210', 'dish', 'a7cd55b5-fd07-4be0-949d-703bcb12d663', $gus289$Fresh cheese, vinegar and pomegranate, 1845.$gus289$, $gus289$chiles rellenos en nogada$gus289$),
    ('5d1ff65f-d02f-55ab-8661-b5d2789d7c56', '7de68cd7-a32c-5e24-829b-8f8106302ce6', 'dish', 'a7cd55b5-fd07-4be0-949d-703bcb12d663', $gus289$The season, the filling, the archives and the coat of egg.$gus289$, $gus289$no existe ningún documento que mencione la visita de Iturbide a Puebla en esa fecha$gus289$),
    ('1c6833bf-2bcb-5e5c-818c-bb39e60563e5', 'dfa98387-b328-5fc1-93e1-51d1bc511fc8', 'dish', '383b883c-a9c0-4e5f-9863-7afdf65b2f51', $gus289$The Peruvian beefsteak of 1903.$gus289$, $gus289$In a smother of tomatos, onions, pepper$gus289$),
    ('6147c583-c4a6-5e96-9da1-84c8b7b3c735', '8f6428cb-77a3-541a-91ef-8ed1bded5ff6', 'dish', '383b883c-a9c0-4e5f-9863-7afdf65b2f51', $gus289$The hospital menu of 1949.$gus289$, $gus289$arroz, lomo saltado, ensalada de tomate y betarraga$gus289$),
    ('f3c6ac6a-fc00-5568-91fe-c85d14511db9', '1effe105-5852-5e8a-9ced-522d89dcd900', 'dish', '383b883c-a9c0-4e5f-9863-7afdf65b2f51', $gus289$The immigrants, the recipe of the 1920s, and the potatoes.$gus289$, $gus289$en 1849 llegaron los primeros inmigrantes chinos$gus289$),
    ('700eaa0d-fea7-51f7-b7e0-01d08d81788f', 'e7ba98ef-b952-557c-8034-0d58f4f29e7b', 'dish', '4fdd73f9-09ed-4a86-b50c-95f2fc98a3bc', $gus289$Wenchang chicken rice, the changes, and the neighbours.$gus289$, $gus289$soaked in cold water to ensure the meat remains tender$gus289$),
    ('b7e5bc90-c7ab-58be-bcc2-4fdd21707e0c', 'a17ab280-996a-5752-b078-593c7fa7b87f', 'dish', '4fdd73f9-09ed-4a86-b50c-95f2fc98a3bc', $gus289$Wong Yi Guan, his baskets and the rice balls.$gus289$, $gus289$held together with grease rendered from chicken fat$gus289$),
    ('bb1555dd-73ab-5136-9b59-73beef211e5c', '8fb8db41-4d26-5554-8727-61f55283a6a6', 'dish', '4fdd73f9-09ed-4a86-b50c-95f2fc98a3bc', $gus289$Moh Lee Twee and Swee Kee.$gus289$, $gus289$copied the specific style and presentation of chicken rice offered by Swee Kee$gus289$),
    ('687957ec-b83c-5137-a081-324ee8ea7707', 'a1090130-6b91-5330-929c-aca421a8e272', 'dish', '2de9ed87-b7fe-57fa-adef-992034732819', $gus289$Eight coins a bowl, the thirteen accounts, the shop’s recipe and Japan.$gus289$, $gus289$北門の外には陳麻婆なる者がいた$gus289$),
    ('34757b24-d9aa-55ff-934a-d2bf088478fd', 'a2ed38ca-f077-5da4-b087-e0aafa5d5551', 'dish', '624c74d5-c2de-4d07-8b32-624e8aa86201', $gus289$Buttermilk koldskål with five eggs, 1903.$gus289$, $gus289$Koldskaal af Kernemælk. 5 hele Æg$gus289$),
    ('916bbaa3-58ac-57f9-93f5-3f2c1d04288b', 'e4c99228-262b-527f-b820-5d5681f73194', 'dish', '624c74d5-c2de-4d07-8b32-624e8aa86201', $gus289$The word explained as cold beer-soup, 1884.$gus289$, $gus289$cold beer-soup$gus289$),
    ('283ee5dd-46fd-5120-85ba-bbfa9cd9a4ef', '10a39008-a3db-54e9-b148-f070d156e0fb', 'dish', '624c74d5-c2de-4d07-8b32-624e8aa86201', $gus289$Six kinds in 1921.$gus289$, $gus289$Annanas-Koldskaal$gus289$),
    ('7bba1e6b-d38c-57d3-9072-73470b141de1', '4b994fc8-e151-5aa3-96bd-27c85666755a', 'dish', '624c74d5-c2de-4d07-8b32-624e8aa86201', $gus289$1793, the butter for England, the 1950s and 1979.$gus289$, $gus289$The article as a whole.$gus289$),
    ('3a945308-055a-5442-a632-1df76bacb0ca', '20d3da88-a853-5bfd-be7f-b1833acfcc38', 'dish', '624c74d5-c2de-4d07-8b32-624e8aa86201', $gus289$The advice on raw eggs.$gus289$, $gus289$Du bør dog bruge pasteuriserede æg$gus289$)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-289: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM gus289_c e JOIN public.dishes d ON d.id = e.dish
       WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END = e.n) <> 9 THEN
    RAISE EXCEPTION 'P1: a text is not the new one';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id IN ('b294e715-2d99-413e-8b70-01c6f44530c2', 'c0b2ca48-fa49-454e-a52d-2fd60ff7a768', 'b01b8b4d-35ab-45b7-991b-cf0549226d7b', 'a7cd55b5-fd07-4be0-949d-703bcb12d663', '383b883c-a9c0-4e5f-9863-7afdf65b2f51', '4fdd73f9-09ed-4a86-b50c-95f2fc98a3bc', '2de9ed87-b7fe-57fa-adef-992034732819', '624c74d5-c2de-4d07-8b32-624e8aa86201')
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
       WHERE c.id IN ('b5c09f00-ca8b-5373-93a3-9ea4a4ce7376', '1116afd9-04a4-54a3-9994-21c1e76ee6ad', 'ae06b38f-2fc9-5319-837c-da3303b016e5', '00cbaafb-3da7-57c9-9c7d-1dc47d5e345e', 'd7ef3774-dfc0-5a51-9150-bb9f886cb7f8', 'fa4eb67c-db90-51d9-b878-9a464dfe7d25', '67838900-4f18-515a-8c3b-b415ccd5fa95', '44dbfcff-ecbf-5d22-ae27-1b4e0514b528', '53eddf27-c329-5cc0-bf24-65fdcaba5339', 'f3d80775-4250-5a21-ae48-ff7546d52490', '7b7dcabb-f4b0-566e-ad46-0d42a5cfe05d', '483766f6-c568-584d-a186-985d9372e9e0', '0cc97e14-6fe6-5e22-a61c-aa218b86c555', '5d1ff65f-d02f-55ab-8661-b5d2789d7c56', '1c6833bf-2bcb-5e5c-818c-bb39e60563e5', '6147c583-c4a6-5e96-9da1-84c8b7b3c735', 'f3c6ac6a-fc00-5568-91fe-c85d14511db9', '700eaa0d-fea7-51f7-b7e0-01d08d81788f', 'b7e5bc90-c7ab-58be-bcc2-4fdd21707e0c', 'bb1555dd-73ab-5136-9b59-73beef211e5c', '687957ec-b83c-5137-a081-324ee8ea7707', '34757b24-d9aa-55ff-934a-d2bf088478fd', '916bbaa3-58ac-57f9-93f5-3f2c1d04288b', '283ee5dd-46fd-5120-85ba-bbfa9cd9a4ef', '7bba1e6b-d38c-57d3-9072-73470b141de1', '3a945308-055a-5442-a632-1df76bacb0ca') AND s.source_class IN ('S1','S2','S3','S4','S5')) <> 26 THEN
    RAISE EXCEPTION 'P3: a citation is missing';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS289_EIGHT_MORE_ABOUT_TEXTS_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
