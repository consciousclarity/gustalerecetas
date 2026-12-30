-- Rollback of gus-290. Puts back exactly the texts it replaced.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('405a9c69-d62d-470e-992c-6cb4fc61b346', '3f8131d4-2297-460d-b98f-66113cf9c054', '24f7c377-701a-4025-81c7-20820fea08d5', 'c6993f13-509c-5c2a-ab90-3425c26363d0', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', 'b8a5d063-187d-4e64-9f18-204cff40498d', '507eac64-cfb8-4aa3-88c4-262677e3a25e', 'dfd747a8-0b11-41a4-9ecf-624091a730c7');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'b8a5d063-187d-4e64-9f18-204cff40498d') THEN
    RAISE NOTICE 'gus-290 down: the live satay is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 8 THEN
    RAISE EXCEPTION 'gus-290 down: found % of the eight dishes', v_n;
  END IF;

  CREATE TEMP TABLE gus290_c (dish uuid, field text, o text, n text) ON COMMIT DROP;
  INSERT INTO gus290_c VALUES
    ('405a9c69-d62d-470e-992c-6cb4fc61b346', 'long', NULL, $gus290$In August 1913 a satirical paper in Rome, L’Asino, made fun of a mutiny among the Pope’s Swiss Guards. In its invented interview a guard repeats what they had shouted: long live Garibaldi, free thought, the wine of Frascati, the rights of man, “and spaghetti a cacio e pepe!” The paper did not have to explain the dish.

It stands in a short story by Filiberto Scarpelli of the same year. Supper at a village inn is pasta a cacio e pepe, an omelette, a bunch of grapes and a sharp local wine. These are the two oldest mentions we have read, and neither is a recipe.

The food guide of the Touring Club Italiano, of 1931, lists it among the spaghetti of Rome, dressed “copiously with pepper and pecorino”. It says nothing of cream. Many pages tell that shepherds carried the dish along on their treks. We have found no source with a date for that.$gus290$),
    ('3f8131d4-2297-460d-b98f-66113cf9c054', 'long', NULL, $gus290$The name means fried noodles, and in two places it can bring two dishes: soft noodles from the pan, or crisp ones with a sauce on top. The crisp kind is old in the United States. In November 1902 a newspaper in Montgomery, Alabama, describes very thin egg noodles fried in deep fat, a “golden-brown heap” with ham and chicken in tiny strips. It is one of the Chinese dishes, says the paper, that even the most conservative American diner usually likes.

In 1898 it is on a bill of fare from New York’s Chinatown: “Chow Mean (Fried Noodles)”, fifty cents, when chop suey cost fifteen. A cookbook of 1914 has it with meat, with chicken and with lobster. Each time the noodles go into a quart of hot peanut oil until they are crisp.

In Fall River, Massachusetts, it became a sandwich: fried noodles and brown gravy in a hamburger bun. The Chinese restaurants there cooked for mill workers from Poland, Ireland and French Canada, and a sandwich was something they knew. It cost a nickel.$gus290$),
    ('24f7c377-701a-4025-81c7-20820fea08d5', 'long', NULL, $gus290$A cookbook printed in Manila in 1919 has two recipes on one page and calls both of them cari. The first is a curry, with onion, curry powder, coconut milk, and chicken or shrimp. The second is what people now call kare-kare: tripe or oxtail with aubergine and beans, coloured with annatto and thickened with equal parts of ground rice and toasted peanuts. Fried shrimp paste goes with it.

One year earlier Pura Villanueva Kalaw printed a kari-kari of cow’s foot, with banana heart, aubergine and ground peanuts. It is the oldest use of the double name we have read.

So the name and the oldest recipes point to curry. In 1892 a book on medicinal plants says that curry powder is called cari in Manila. How the dish came about is not known. Some people name Indian soldiers of the 1760s, others the province of Pampanga, but we have seen no document for either.

Anyone with an allergy should know that it is made with peanuts and eaten with shrimp paste.$gus290$),
    ('c6993f13-509c-5c2a-ab90-3425c26363d0', 'long', NULL, $gus290$The coconut milk may be the newcomer. In Chiang Rai khao soi is a clear soup with broad rice noodles and spicy pork, and in Laos the broth is clear too. The food blogger Tony Boey looked for records of the change and found few. Old stall owners in Chiang Mai remember that coconut milk came in to please guests from central Thailand. Others think of Malay Muslims who moved north.

Muslim traders from Yunnan came to Chiang Mai with horses and mules. They rested at Chang Phuak, where the animals could graze, and helped to build a mosque there. In 1915, says a Thai study, they were allowed to settle and work in the town, and some of them sold khao soi. The same study explains the name by the way the noodles were made: the dough was pressed into sheets and cut with a knife.

Where the curry bowl comes from is open. Yunnan has no such dish today, writes Boey. The Burmese ohn no khao swe is close to it, and we have found nobody who shows which of the two came first.$gus290$),
    ('1aa932d7-2e48-5266-b7ec-4bcd53751d17', 'long', NULL, $gus290$It was a breakfast for children. In a play printed in a Surabaya newspaper in 1886 a clerk explains to a moneylender why he is broke. In the morning nasi rawon is fetched from the warung for his children, and that is their meal before school. Bread they taste once a week.

Dutch-language newspapers name the dish from 1876 on. In 1887 a woman in Batavia sells it, now and then on credit to people she knows. In 1908 a traveller from West Java finds it in the dining cars of the eastern railways, where he calls the food far better than on the western lines. The oldest recipe we have read was printed in The Hague in 1920: beef with galangal, lemongrass, salam and lime leaves, turmeric, shrimp paste and tamarind, and pounded keluak for the brown colour. All of these are Dutch voices on a Javanese dish.

It is often said that a Javanese inscription of the year 901 names rawon. We have found no scholar’s reading that confirms it.

Never cook with fresh keluak. The seeds hold hydrogen cyanide, young ones most of all. They are boiled first and then fermented in ash for about 40 days. In 1903 four children in Batang, in Central Java, died after they had eaten rice with fish cooked with young keluak.$gus290$),
    ('b8a5d063-187d-4e64-9f18-204cff40498d', 'long', NULL, $gus290$In September 1933 a woman wrote to a newspaper in Surabaya and asked for the recipe of the real peanut sauce for satay. She had tried it in several ways, but it was never the real one. Three weeks later the paper printed an answer: fried peanuts, pounded so that some pieces stay whole, with chilli, tamarind, petis and a little sugar, stock from the same chicken, and at the end butter and soy sauce. It is the oldest peanut sauce for satay we have read.

Satay itself is in print much earlier. In January 1878 a Javanese satay seller in Semarang was robbed of his goods and his money, and beaten. In 1889 Chinese sellers of fried peanuts and satay kept Surabaya awake with their calls, and in 1906 a satay seller there is called Madurese. No single group owns the beginning.

The peanut sauce was not always there. On a journey through East Java in 1908 a traveller buys rice with a few sticks of satay at a stall. The seller pours soy sauce over the rice.$gus290$),
    ('507eac64-cfb8-4aa3-88c4-262677e3a25e', 'long', NULL, $gus290$In 1829 a comic verse laughed at the man who makes sushi: he presses his rice with the gestures of a sorcerer. A Japanese encyclopedia calls it the oldest text on sushi shaped by hand. Before that, sushi was slow. Fish was packed in cooked rice and left to sour. People ate the fish and threw the rice away. In this form it was paid as a tax in Japan in the early eighth century.

Later the rice was eaten as well, and in the end vinegar made it sour at once. This quick sushi is the one that is pressed, rolled, scattered or shaped by hand today. The slow kind lives on in a few places, often as a dish for festivals and the New Year.

Who shaped the first piece by hand is not settled. Japanese reference works name two shops in Edo, today’s Tokyo, in the early 19th century: Matsu ga Sushi in Fukagawa, and the shop of Hanaya Yohei. Kitagawa Morisada, who wrote down the customs of his time from 1837 on, already puts wasabi between the rice and the raw fish.

In 1914 the writer T. Fujimoto walks through the Ginza near midnight. At a stall sushi lies in rows under glass: tuna, egg, shrimp, cuttlefish and mackerel. Young clerks stand there and eat, and “the lovers of sushi drink tea”.$gus290$),
    ('dfd747a8-0b11-41a4-9ecf-624091a730c7', 'long', NULL, $gus290$In 1921 it was banned. Typhoid had broken out in Manila, and the health service tested food and drink. Of its samples of halo-halo and mongo con hielo, 41 in 100 were unfit. The committee had “no clear evidence” that anyone had fallen ill from them, but it had them prohibited, and many Japanese refreshment stores were closed. In 1922 the old ice scrapers were forbidden and clean machines approved. It is the oldest use of the name we have read.

Mongo con hielo, mung beans with ice, is older. A school in Manila sold it at its lunch counter in the school year 1912 to 1913, for 3 and 5 centavos a glass. A third kind, maiz con hielo, was made of mung beans, maize, milk and scraped ice.

Japanese shopkeepers sold it, and historians see a Japanese sweet behind it. They do not agree on which one. Ambeth Ocampo names kakigori, shaved ice with syrup. Felice Prudente Sta. Maria names mitsumame, a sweet with beans, and writes that the fruit preserves and the custard were added in the Philippines.$gus290$);

  DELETE FROM public.citations WHERE id IN ('16afce99-5c75-520e-bf7f-82dd9b2ebfaf', 'b00bc9a1-d695-5a11-8e3e-70619f1457d4', '4b2fb41e-337b-5bbc-a6a4-9a3a26ca0c99', 'b6fecf8c-a966-5ec9-bd9f-ba4fb1cbcb43', '5db16e83-27c4-5271-836f-72aba466524e', 'eef285d9-0d24-5371-965f-6029d94c5897', '1d08235a-87c3-506b-b591-7bdd9007cdb2', '4f118a3f-d639-50d5-a1d4-246d2213d237', '63ab9508-83f3-503e-9427-a5f28df773ed', '871721c6-bccb-5496-b84b-05081cc17a09', '6da41a7b-3a2b-58db-9d51-37e246ec01de', 'c3d53e3e-b8e1-51c4-ad15-36ba96a5622f', '4c2a9c01-38fa-5b58-aeb7-3c9d87a7b501', '9c2b8773-9260-5fe3-a6bf-566a79ec0086', '34cc1540-b383-58cb-9dae-f5fccdf54552', '15213c25-dbc3-5b53-9088-eec90add0571', 'd8f8107d-441a-5054-9afd-6967d844b137', '94640da0-7d92-5827-9f21-a419549d222b', '32ac7714-c0e9-525e-a36f-57f5bbe6c4f3', 'e4d874ba-eaa1-5693-8ba4-3a7fc9567dfa', 'a5f276cd-ba0c-59da-a913-7bdf3fa0a397', '26032119-4438-531a-8fed-4ca7ba7bd774', 'e2aa5a92-5e42-5bf7-9e5e-5729216d9a92', '9f1bb58c-52c8-5f1f-856d-f4f8a64e9587', 'a34aa9bb-6b71-563c-8bd9-783591d3ca46', '5fb464cc-7a1e-5514-854f-0513948610f6', '65723023-f36c-584f-81f1-660a69696879', '770f44f7-9d09-537e-90de-2f48b246e1bb', 'be063460-144b-5cfb-b015-03a1878ddd7b', 'bf82c8e8-af62-51e8-beb6-1114c167c6b9', '26ef5824-6b6c-5f79-b1b1-176a185357c0', '93b52812-8a57-50a4-8eda-38b16e854d28', 'f6270c5d-1faa-50a5-8edc-581e0cd28c80', '84e2d40c-1563-5bc1-8caa-ee0bc60066cc');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.o, updated_at = now() FROM gus290_c e WHERE d.id = e.dish AND e.field = 'long' AND coalesce(d.long_description, '') = coalesce(e.n, '');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.o, updated_at = now() FROM gus290_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  DELETE FROM public.sources s
   WHERE s.id IN ('91e027d4-1b84-50f8-92e4-6bb40cea2d29', '68c8ffcb-513f-5b50-bdea-13356e520e29', 'c3a919da-d261-50ed-b864-2d8565d76b2b', '5d73db6d-8cb2-5cf7-8c68-53043232dcb2', 'b922ca86-3b1e-5dfb-8b13-71e6277122fa', 'a9cc82a0-d3a9-50bf-aa8a-ae3e5744dc93', '800c2c9b-4d90-50bf-a084-e99a874a13cd', '6a13c2da-4851-5075-b08f-58fd30df1e01', '4fc0639f-8ff5-59a6-b1e9-a8ab9feb38e4', 'e00c80d8-4125-56f2-b766-3a9faef9b410', 'cc4be86a-6804-5d1f-8556-4ea0a62e5a48', 'dbbca08d-c094-58ca-9007-541f89ca2d9f', '9d7e38fb-0dc2-5994-adfc-d698c6da65ea', '85c752d5-6e34-5510-a1c0-454be2f0c25c', 'da9b782f-abdb-5484-ada4-4ef3ea511748', '62d113ee-ef12-53f8-ade4-813fd8d3c8a7', '1179f043-1725-50f3-a237-32cd5db3d1ec', '0ade99a7-9bbd-56d2-9194-219e8e8882bd', '296aecd9-f733-5db7-b1a6-de76a2855c37', '910f9333-4ada-5a80-9c67-11317a0fbd32', 'be97d42b-6213-5e98-abc8-53c0ef9a21d6', 'c3401a20-a16a-5d07-8480-68e49151b573', 'fb0e3b54-fbc8-5079-b055-23d26faff42e', '15b8f45f-e925-56d8-af06-af19876580cb', '533ca618-760e-57b8-bfc9-eba58c7caca0', 'f6c517f0-c39f-5886-92b7-91154d6f3e0f', '16a91ba4-d4e8-573d-a2da-8bbcbedeb8b2', '129bd9d9-e7d3-5f4d-9d87-19a77f8bcd54', '87be9df0-e30c-58d9-9a07-038fdd44eeae', '6f1d27cb-b2fa-5744-8097-2512dba86890', '4ade6f7f-8143-5561-8d2f-11a19b6bfc19', '4e5834ed-4182-5d22-b9ef-37d1338d7c91', '16e31a2d-f903-5ae3-a10f-9934d6d05bd2', '1fa9f329-162e-5396-813f-bc3734d0200b')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  RAISE NOTICE 'gus-290 down: % change(s)', v_changed;
END $$;

COMMIT;
