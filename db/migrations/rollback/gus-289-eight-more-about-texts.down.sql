-- Rollback of gus-289. Puts back exactly the texts it replaced.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('b294e715-2d99-413e-8b70-01c6f44530c2', 'c0b2ca48-fa49-454e-a52d-2fd60ff7a768', 'b01b8b4d-35ab-45b7-991b-cf0549226d7b', 'a7cd55b5-fd07-4be0-949d-703bcb12d663', '383b883c-a9c0-4e5f-9863-7afdf65b2f51', '4fdd73f9-09ed-4a86-b50c-95f2fc98a3bc', '2de9ed87-b7fe-57fa-adef-992034732819', '624c74d5-c2de-4d07-8b32-624e8aa86201');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'b01b8b4d-35ab-45b7-991b-cf0549226d7b') THEN
    RAISE NOTICE 'gus-289 down: the live mole poblano is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 8 THEN
    RAISE EXCEPTION 'gus-289 down: found % of the eight dishes', v_n;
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

  DELETE FROM public.citations WHERE id IN ('b5c09f00-ca8b-5373-93a3-9ea4a4ce7376', '1116afd9-04a4-54a3-9994-21c1e76ee6ad', 'ae06b38f-2fc9-5319-837c-da3303b016e5', '00cbaafb-3da7-57c9-9c7d-1dc47d5e345e', 'd7ef3774-dfc0-5a51-9150-bb9f886cb7f8', 'fa4eb67c-db90-51d9-b878-9a464dfe7d25', '67838900-4f18-515a-8c3b-b415ccd5fa95', '44dbfcff-ecbf-5d22-ae27-1b4e0514b528', '53eddf27-c329-5cc0-bf24-65fdcaba5339', 'f3d80775-4250-5a21-ae48-ff7546d52490', '7b7dcabb-f4b0-566e-ad46-0d42a5cfe05d', '483766f6-c568-584d-a186-985d9372e9e0', '0cc97e14-6fe6-5e22-a61c-aa218b86c555', '5d1ff65f-d02f-55ab-8661-b5d2789d7c56', '1c6833bf-2bcb-5e5c-818c-bb39e60563e5', '6147c583-c4a6-5e96-9da1-84c8b7b3c735', 'f3c6ac6a-fc00-5568-91fe-c85d14511db9', '700eaa0d-fea7-51f7-b7e0-01d08d81788f', 'b7e5bc90-c7ab-58be-bcc2-4fdd21707e0c', 'bb1555dd-73ab-5136-9b59-73beef211e5c', '687957ec-b83c-5137-a081-324ee8ea7707', '34757b24-d9aa-55ff-934a-d2bf088478fd', '916bbaa3-58ac-57f9-93f5-3f2c1d04288b', '283ee5dd-46fd-5120-85ba-bbfa9cd9a4ef', '7bba1e6b-d38c-57d3-9072-73470b141de1', '3a945308-055a-5442-a632-1df76bacb0ca');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.o, updated_at = now() FROM gus289_c e WHERE d.id = e.dish AND e.field = 'long' AND coalesce(d.long_description, '') = coalesce(e.n, '');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.o, updated_at = now() FROM gus289_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  DELETE FROM public.sources s
   WHERE s.id IN ('326338ed-23a2-51ee-82b5-e8ba18b1a796', '16d081fd-3807-529c-9aaf-ff802a5e8c35', 'a85e7ecc-a284-5a27-acaf-bb23659d5d4f', '4ca2921d-e2ae-527c-9caa-4b1841b2328f', 'a396a1ff-2fa1-53d8-882b-fcf349cf63cc', 'd0f75190-1382-52ec-8b7d-ed3f34e4967e', '5ee5cde4-4bfe-529a-95e3-03675aff41c9', 'eafac0db-aa65-5d42-9396-dc7c1ae70210', '86583abe-8fca-5b79-b354-12a366ae7aa3', 'bb190ae7-c927-51f6-8385-6fa6469cdbe6', 'c27b9a46-bb3b-54c3-930b-e3de5fa91df0', '7de68cd7-a32c-5e24-829b-8f8106302ce6', 'dfa98387-b328-5fc1-93e1-51d1bc511fc8', '8f6428cb-77a3-541a-91ef-8ed1bded5ff6', '1effe105-5852-5e8a-9ced-522d89dcd900', 'e7ba98ef-b952-557c-8034-0d58f4f29e7b', 'a17ab280-996a-5752-b078-593c7fa7b87f', '8fb8db41-4d26-5554-8727-61f55283a6a6', 'a1090130-6b91-5330-929c-aca421a8e272', 'a2ed38ca-f077-5da4-b087-e0aafa5d5551', 'e4c99228-262b-527f-b820-5d5681f73194', '10a39008-a3db-54e9-b148-f070d156e0fb', '4b994fc8-e151-5aa3-96bd-27c85666755a', '20d3da88-a853-5bfd-be7f-b1833acfcc38')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  RAISE NOTICE 'gus-289 down: % change(s)', v_changed;
END $$;

COMMIT;
