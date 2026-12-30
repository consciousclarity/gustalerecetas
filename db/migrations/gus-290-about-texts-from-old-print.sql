-- gus-290: an "About" for eight more pages that had none, much of it from old print.
--
-- THE DEFECT
-- ----------
-- These eight pages have only their first lines, and Wikipedia as their only
-- source: cacio e pepe, chow mein, kare-kare, khao soi, rawon, satay, sushi, halo-halo.
--
-- WHAT CHANGES
-- ------------
--   * A long text for each of the eight, written from the saved captures and the
--     source briefs. All eight were NULL. No sentence row comes or goes.
--   * 34 new sources and 34 citations with a quote.
--   * The first lines (short_description) stay as they are.
--
-- Rollback: db/migrations/rollback/gus-290-about-texts-from-old-print.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('405a9c69-d62d-470e-992c-6cb4fc61b346', '3f8131d4-2297-460d-b98f-66113cf9c054', '24f7c377-701a-4025-81c7-20820fea08d5', 'c6993f13-509c-5c2a-ab90-3425c26363d0', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', 'b8a5d063-187d-4e64-9f18-204cff40498d', '507eac64-cfb8-4aa3-88c4-262677e3a25e', 'dfd747a8-0b11-41a4-9ecf-624091a730c7');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'b8a5d063-187d-4e64-9f18-204cff40498d') THEN
    RAISE NOTICE 'gus-290: the live satay is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 8 THEN
    RAISE EXCEPTION 'gus-290: found % of the eight dishes', v_n;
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

  -- Everything must be as this file knows it BEFORE anything is written.
  IF (SELECT count(*) FROM gus290_c e JOIN public.dishes d ON d.id = e.dish
          WHERE coalesce(CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END, '') IN (coalesce(e.o, ''), e.n)) <> 8 THEN
    RAISE EXCEPTION 'gus-290: a text was edited; not the one I know';
  END IF;
  INSERT INTO public.sources (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class) VALUES
    ('91e027d4-1b84-50f8-92e4-6bb40cea2d29', 'archive', $gus290$Una partenza rimandata$gus290$, ARRAY[$gus290$Filiberto Scarpelli$gus290$], 1913, $gus290$Nuova Antologia 247$gus290$, $gus290$https://archive.org/details/sim_nuova-antologia-revista-di-lettere-scienze-ed-arti_january-february-1913_247$gus290$, $gus290$Scarpelli, Filiberto. “Una partenza rimandata.” Nuova Antologia 247 (January–February 1913): 623.$gus290$, 'it', 'S1'),
    ('68c8ffcb-513f-5b50-bdea-13356e520e29', 'archive', $gus290$L’Asino, 10 August 1913$gus290$, NULL::text[], 1913, $gus290$L’Asino, Rome$gus290$, $gus290$https://archive.org/details/asino_1913_32.4682$gus290$, $gus290$L’Asino, Rome, 10 August 1913, p. 5.$gus290$, 'it', 'S1'),
    ('c3a919da-d261-50ed-b864-2d8565d76b2b', 'book', $gus290$Guida gastronomica d’Italia$gus290$, NULL::text[], 1931, $gus290$Touring Club Italiano, Milan$gus290$, $gus290$https://archive.org/details/guida-tci-1931$gus290$, $gus290$Touring Club Italiano. Guida gastronomica d’Italia. Milan, 1931, p. 316.$gus290$, 'it', 'S1'),
    ('5d73db6d-8cb2-5cf7-8c68-53043232dcb2', 'book', $gus290$New York’s Chinatown$gus290$, ARRAY[$gus290$Louis J. Beck$gus290$], 1898, $gus290$New York$gus290$, $gus290$https://archive.org/details/newyorkschinato00beckgoog$gus290$, $gus290$Beck, Louis J. New York’s Chinatown. New York, 1898, pp. 49–51, bill of fare.$gus290$, 'en', 'S1'),
    ('b922ca86-3b1e-5dfb-8b13-71e6277122fa', 'archive', $gus290$The Montgomery Advertiser, 27 November 1902$gus290$, NULL::text[], 1902, $gus290$The Montgomery Advertiser, Alabama$gus290$, $gus290$https://archive.org/details/per_montgomery-advertiser_1902-11$gus290$, $gus290$“Chinese Cookery the Fad.” The Montgomery Advertiser, 27 November 1902.$gus290$, 'en', 'S1'),
    ('a9cc82a0-d3a9-50bf-aa8a-ae3e5744dc93', 'book', $gus290$Chinese-Japanese Cook Book$gus290$, ARRAY[$gus290$Sara Bosse$gus290$, $gus290$Onoto Watanna$gus290$], 1914, $gus290$Chicago$gus290$, $gus290$https://archive.org/details/chinesejapanesec00boss_1$gus290$, $gus290$Bosse, Sara, and Onoto Watanna. Chinese-Japanese Cook Book. Chicago, 1914.$gus290$, 'en', 'S1'),
    ('800c2c9b-4d90-50bf-a084-e99a874a13cd', 'article', $gus290$How The Chow Mein Sandwich Claimed A Small Slice Of American History$gus290$, ARRAY[$gus290$Sarah Mizes-Tan$gus290$], 2019, $gus290$NPR$gus290$, $gus290$https://www.npr.org/sections/thesalt/2019/06/24/732028721/how-the-chow-mein-sandwich-claimed-a-small-slice-of-new-england-history$gus290$, $gus290$Mizes-Tan, Sarah. On the chow mein sandwich of Fall River. NPR, The Salt, 24 June 2019.$gus290$, 'en', 'S4'),
    ('6a13c2da-4851-5075-b08f-58fd30df1e01', 'book', $gus290$Plantas medicinales de Filipinas$gus290$, ARRAY[$gus290$T. H. Pardo de Tavera$gus290$], 1892, $gus290$Madrid$gus290$, $gus290$https://archive.org/details/plantasmedicinal00pard$gus290$, $gus290$Pardo de Tavera, T. H. Plantas medicinales de Filipinas. Madrid, 1892.$gus290$, 'es', 'S1'),
    ('4fc0639f-8ff5-59a6-b1e9-a8ab9feb38e4', 'book', $gus290$Condimentos indígenas$gus290$, ARRAY[$gus290$Pura Villanueva Kalaw$gus290$], 1918, $gus290$Manila$gus290$, $gus290$https://archive.org/details/condimentos-indigenas$gus290$, $gus290$Villanueva Kalaw, Pura. Condimentos indígenas. Manila, 1918, p. 66.$gus290$, 'es', 'S1'),
    ('e00c80d8-4125-56f2-b766-3a9faef9b410', 'book', $gus290$Aklat ng Pagluluto$gus290$, ARRAY[$gus290$Rosendo Ignacio$gus290$], 1919, $gus290$Manila$gus290$, $gus290$https://archive.org/details/aklat-ng-pagluluto-hinango$gus290$, $gus290$Ignacio, Rosendo. Aklat ng Pagluluto. 2nd printing. Manila, 1919, p. 90.$gus290$, 'tl', 'S1'),
    ('cc4be86a-6804-5d1f-8556-4ea0a62e5a48', 'article', $gus290$Development and Evaluation of Ready to Khao Soi Sauce$gus290$, ARRAY[$gus290$A. Jainan$gus290$], 2025, $gus290$Future of Food 13 (2)$gus290$, $gus290$https://thefutureoffoodjournal.com/manuscript/index.php/FOFJ/article/view/817$gus290$, $gus290$Jainan, A., and others. “Development and Evaluation of Ready to Khao Soi Sauce.” Future of Food 13, no. 2 (2025).$gus290$, 'en', 'S2'),
    ('dbbca08d-c094-58ca-9007-541f89ca2d9f', 'article', $gus290$Hui Yunnanese Migratory History$gus290$, ARRAY[$gus290$Liulan Wang$gus290$], 2006, $gus290$Southeast Asian Studies 44 (3)$gus290$, $gus290$https://kyoto-seas.org/pdf/44/3/440304.pdf$gus290$, $gus290$Wang, Liulan. “Hui Yunnanese Migratory History.” Southeast Asian Studies 44, no. 3 (2006): 340–341.$gus290$, 'en', 'S2'),
    ('9d7e38fb-0dc2-5994-adfc-d698c6da65ea', 'article', $gus290$On the origin of khao soi$gus290$, ARRAY[$gus290$Tony Boey$gus290$], 2024, $gus290$Johor Kaki$gus290$, $gus290$https://johorkaki.blogspot.com/2024/09/history-where-did-khao-soi-of-chiang.html$gus290$, $gus290$Boey, Tony. On the origin of khao soi. Johor Kaki, 7 September 2024.$gus290$, 'en', 'S5'),
    ('85c752d5-6e34-5510-a1c0-454be2f0c25c', 'archive', $gus290$De Locomotief, 3 April 1876$gus290$, NULL::text[], 1876, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:010288590:mpeg21:a0004$gus290$, $gus290$De Locomotief, Semarang, 3 April 1876.$gus290$, 'nl', 'S1'),
    ('da9b782f-abdb-5484-ada4-4ef3ea511748', 'archive', $gus290$De Woekeraar bedrogen (a play)$gus290$, NULL::text[], 1886, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:011087700:mpeg21:a0007$gus290$, $gus290$Uilkens, J. A. “De Woekeraar bedrogen.” Soerabaijasch Handelsblad, 7 August 1886.$gus290$, 'nl', 'S1'),
    ('62d113ee-ef12-53f8-ade4-813fd8d3c8a7', 'archive', $gus290$Java-bode, 8 April 1887$gus290$, NULL::text[], 1887, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:010497216:mpeg21:a0041$gus290$, $gus290$Java-bode, Batavia, 8 April 1887.$gus290$, 'nl', 'S1'),
    ('1179f043-1725-50f3-a237-32cd5db3d1ec', 'archive', $gus290$Soerabaijasch Handelsblad, 20 April 1903$gus290$, NULL::text[], 1903, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:011138193:mpeg21:a0022$gus290$, $gus290$Soerabaijasch Handelsblad, 20 April 1903.$gus290$, 'nl', 'S1'),
    ('0ade99a7-9bbd-56d2-9194-219e8e8882bd', 'archive', $gus290$Soerabaijasch Handelsblad, 23 January 1908$gus290$, NULL::text[], 1908, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:011088838:mpeg21:a0037$gus290$, $gus290$Soerabaijasch Handelsblad, 23 January 1908.$gus290$, 'nl', 'S1'),
    ('296aecd9-f733-5db7-b1a6-de76a2855c37', 'archive', $gus290$De Avondpost, 24 March 1920$gus290$, NULL::text[], 1920, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=MMKB27:017875152:mpeg21:a00023$gus290$, $gus290$De Avondpost, The Hague, 24 March 1920, recipe for sajor rawon.$gus290$, 'nl', 'S1'),
    ('910f9333-4ada-5a80-9c67-11317a0fbd32', 'web', $gus290$Buah keluak$gus290$, NULL::text[], NULL, $gus290$National Library Board, Singapore$gus290$, $gus290$https://eresources.nlb.gov.sg/infopedia/articles/SIP_2014-12-16_135833.html$gus290$, $gus290$“Buah keluak.” Infopedia, National Library Board Singapore.$gus290$, 'en', 'S3'),
    ('be97d42b-6213-5e98-abc8-53c0ef9a21d6', 'archive', $gus290$De Locomotief, 4 January 1878$gus290$, NULL::text[], 1878, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:010289129:mpeg21:a0007$gus290$, $gus290$De Locomotief, Semarang, 4 January 1878.$gus290$, 'nl', 'S1'),
    ('c3401a20-a16a-5d07-8480-68e49151b573', 'archive', $gus290$Soerabaijasch Handelsblad, 15 June 1889$gus290$, NULL::text[], 1889, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:011129763:mpeg21:a0004$gus290$, $gus290$Soerabaijasch Handelsblad, 15 June 1889.$gus290$, 'nl', 'S1'),
    ('fb0e3b54-fbc8-5079-b055-23d26faff42e', 'archive', $gus290$De Preanger-bode, 27 January 1906$gus290$, NULL::text[], 1906, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=MMKB08:000125802:mpeg21:a0005$gus290$, $gus290$De Preanger-bode, Bandung, 27 January 1906.$gus290$, 'nl', 'S1'),
    ('15b8f45f-e925-56d8-af06-af19876580cb', 'archive', $gus290$Soerabaijasch Handelsblad, 9 September 1933$gus290$, NULL::text[], 1933, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:011109781:mpeg21:a0289$gus290$, $gus290$Soerabaijasch Handelsblad, 9 September 1933, letters from readers.$gus290$, 'nl', 'S1'),
    ('533ca618-760e-57b8-bfc9-eba58c7caca0', 'archive', $gus290$Soerabaijasch Handelsblad, 30 September 1933$gus290$, NULL::text[], 1933, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=ddd:011109799:mpeg21:a0285$gus290$, $gus290$Soerabaijasch Handelsblad, 30 September 1933, “Katjangsaus bij sate”.$gus290$, 'nl', 'S1'),
    ('f6c517f0-c39f-5886-92b7-91154d6f3e0f', 'archive', $gus290$Land en Volk, 9 April 1908$gus290$, NULL::text[], 1908, $gus290$Delpher, National Library of the Netherlands$gus290$, $gus290$https://resolver.kb.nl/resolve?urn=MMKB12:000175084:mpeg21:a00088$gus290$, $gus290$Land en Volk, The Hague, 9 April 1908, a journey in East Java.$gus290$, 'nl', 'S1'),
    ('16a91ba4-d4e8-573d-a2da-8bbcbedeb8b2', 'article', $gus290$馴れずしの伝承$gus290$, ARRAY[$gus290$久保さつき$gus290$], NULL, $gus290$Suzuka International University$gus290$, $gus290$https://suzuka.repo.nii.ac.jp/record/1794/files/KJ00006246859.pdf$gus290$, $gus290$久保さつき「馴れずしの伝承」 (Kubo Satsuki, “The tradition of nare-zushi”). Suzuka International University, pp. 189–191.$gus290$, 'ja', 'S2'),
    ('129bd9d9-e7d3-5f4d-9d87-19a77f8bcd54', 'web', $gus290$にぎり寿司にワサビがつくようになったのはいつ頃か$gus290$, NULL::text[], NULL, $gus290$Collaborative Reference Database, National Diet Library$gus290$, $gus290$https://crd.ndl.go.jp/reference/entry/index.php?page=ref_view&id=1000186188$gus290$, $gus290$Collaborative Reference Database, National Diet Library of Japan, case 1000186188 (Chiba Prefectural Western Library).$gus290$, 'ja', 'S3'),
    ('87be9df0-e30c-58d9-9a07-038fdd44eeae', 'web', $gus290$江戸のにぎりずしの発祥は？$gus290$, NULL::text[], NULL, $gus290$Collaborative Reference Database, National Diet Library$gus290$, $gus290$https://crd.ndl.go.jp/reference/detail?page=ref_view&id=1000013730$gus290$, $gus290$Collaborative Reference Database, National Diet Library of Japan, case 1000013730 (Edo-Tokyo Museum Library).$gus290$, 'ja', 'S3'),
    ('6f1d27cb-b2fa-5744-8097-2512dba86890', 'book', $gus290$The Nightside of Japan$gus290$, ARRAY[$gus290$T. Fujimoto$gus290$], 1914, $gus290$London$gus290$, $gus290$https://archive.org/details/nightsideofjapan00fujirich$gus290$, $gus290$Fujimoto, T. The Nightside of Japan. London, 1914.$gus290$, 'en', 'S1'),
    ('4ade6f7f-8143-5561-8d2f-11a19b6bfc19', 'archive', $gus290$Monthly Bulletin of the Philippine Health Service, vol. I$gus290$, NULL::text[], 1921, $gus290$Manila$gus290$, $gus290$https://archive.org/details/act1875.0001.001.umich.edu/page/n595$gus290$, $gus290$Monthly Bulletin of the Philippine Health Service 1 (1921), “Typhoid Investigation”, pp. 331–338.$gus290$, 'en', 'S1'),
    ('4e5834ed-4182-5d22-b9ef-37d1338d7c91', 'archive', $gus290$Annual Report of the Bureau of Health, 1912–1913$gus290$, NULL::text[], 1913, $gus290$Manila$gus290$, $gus290$https://archive.org/details/acw9791.1912.001.umich.edu/page/n24$gus290$, $gus290$Annual Report of the Bureau of Health for the Philippine Islands, 1 July 1912 to 30 June 1913, p. 23.$gus290$, 'en', 'S1'),
    ('16e31a2d-f903-5ae3-a10f-9934d6d05bd2', 'archive', $gus290$Report of the Philippine Health Service, 1922$gus290$, NULL::text[], 1922, $gus290$Manila$gus290$, $gus290$https://archive.org/details/acw9791.1922.001.umich.edu$gus290$, $gus290$Report of the Philippine Health Service, 1922, “Progress in 1922”.$gus290$, 'en', 'S1'),
    ('1fa9f329-162e-5396-813f-bc3734d0200b', 'article', $gus290$Halo-Halo: The Surprising Origin of Philippines’ Beloved Dessert$gus290$, NULL::text[], NULL, $gus290$FilipiKnow$gus290$, $gus290$https://filipiknow.net/halo-halo-origin-dessert/$gus290$, $gus290$“Halo-Halo: The Surprising Origin of Philippines’ Beloved Dessert.” FilipiKnow, quoting F. Prudente Sta. Maria and Ambeth Ocampo.$gus290$, 'en', 'S5')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes d SET long_description = e.n, updated_at = now() FROM gus290_c e WHERE d.id = e.dish AND e.field = 'long' AND coalesce(d.long_description, '') = coalesce(e.o, '');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.n, updated_at = now() FROM gus290_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('16afce99-5c75-520e-bf7f-82dd9b2ebfaf', '68c8ffcb-513f-5b50-bdea-13356e520e29', 'dish', '405a9c69-d62d-470e-992c-6cb4fc61b346', $gus290$The invented interview with a Swiss Guard, 1913.$gus290$, $gus290$gli spaghetti a cacio e pepe$gus290$),
    ('b00bc9a1-d695-5a11-8e3e-70619f1457d4', '91e027d4-1b84-50f8-92e4-6bb40cea2d29', 'dish', '405a9c69-d62d-470e-992c-6cb4fc61b346', $gus290$Supper at the inn, 1913.$gus290$, $gus290$la cena si compose di paste a cacio e pepe$gus290$),
    ('4b2fb41e-337b-5bbc-a6a4-9a3a26ca0c99', 'c3a919da-d261-50ed-b864-2d8565d76b2b', 'dish', '405a9c69-d62d-470e-992c-6cb4fc61b346', $gus290$The spaghetti of Rome, 1931.$gus290$, $gus290$conditi copiosamente di pepe e pecorino$gus290$),
    ('b6fecf8c-a966-5ec9-bd9f-ba4fb1cbcb43', 'b922ca86-3b1e-5dfb-8b13-71e6277122fa', 'dish', '3f8131d4-2297-460d-b98f-66113cf9c054', $gus290$The golden-brown heap, 1902.$gus290$, $gus290$Chow mein—In English, fried noodles—is one of the Chinese dishes$gus290$),
    ('5db16e83-27c4-5271-836f-72aba466524e', '5d73db6d-8cb2-5cf7-8c68-53043232dcb2', 'dish', '3f8131d4-2297-460d-b98f-66113cf9c054', $gus290$The bill of fare of 1898.$gus290$, $gus290$Chow Mean — (Fried Noodles)$gus290$),
    ('eef285d9-0d24-5371-965f-6029d94c5897', 'a9cc82a0-d3a9-50bf-aa8a-ae3e5744dc93', 'dish', '3f8131d4-2297-460d-b98f-66113cf9c054', $gus290$The recipes of 1914.$gus290$, $gus290$Fry until they are crisp$gus290$),
    ('1d08235a-87c3-506b-b591-7bdd9007cdb2', '800c2c9b-4d90-50bf-a084-e99a874a13cd', 'dish', '3f8131d4-2297-460d-b98f-66113cf9c054', $gus290$The sandwich of Fall River.$gus290$, $gus290$served on a no-frills hamburger bun$gus290$),
    ('4f118a3f-d639-50d5-a1d4-246d2213d237', 'e00c80d8-4125-56f2-b766-3a9faef9b410', 'dish', '24f7c377-701a-4025-81c7-20820fea08d5', $gus290$Cari (a) and cari (b), 1919.$gus290$, $gus290$magkasing dami na bigas at maning binusa$gus290$),
    ('63ab9508-83f3-503e-9427-a5f28df773ed', '4fc0639f-8ff5-59a6-b1e9-a8ab9feb38e4', 'dish', '24f7c377-701a-4025-81c7-20820fea08d5', $gus290$Kari-kari with cow’s foot, 1918.$gus290$, $gus290$KARI-KARI DE PATA DE VACA$gus290$),
    ('871721c6-bccb-5496-b84b-05081cc17a09', '6a13c2da-4851-5075-b08f-58fd30df1e01', 'dish', '24f7c377-701a-4025-81c7-20820fea08d5', $gus290$Curry powder is called cari in Manila, 1892.$gus290$, $gus290$polvo de Curry$gus290$),
    ('6da41a7b-3a2b-58db-9d51-37e246ec01de', '9d7e38fb-0dc2-5994-adfc-d698c6da65ea', 'dish', 'c6993f13-509c-5c2a-ab90-3425c26363d0', $gus290$The clear kinds, the coconut milk, and the open question.$gus290$, $gus290$lack of records and evidence$gus290$),
    ('c3d53e3e-b8e1-51c4-ad15-36ba96a5622f', 'dbbca08d-c094-58ca-9007-541f89ca2d9f', 'dish', 'c6993f13-509c-5c2a-ab90-3425c26363d0', $gus290$The traders at Chang Phuak.$gus290$, $gus290$rested and grazed their horses and mules$gus290$),
    ('4c2a9c01-38fa-5b58-aeb7-3c9d87a7b501', 'cc4be86a-6804-5d1f-8556-4ea0a62e5a48', 'dish', 'c6993f13-509c-5c2a-ab90-3425c26363d0', $gus290$1915, the sellers, the name, and the Burmese dish.$gus290$, $gus290$received permission from the ruler of Chiang Mai to settle$gus290$),
    ('9c2b8773-9260-5fe3-a6bf-566a79ec0086', 'da9b782f-abdb-5484-ada4-4ef3ea511748', 'dish', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', $gus290$The children’s breakfast, 1886.$gus290$, $gus290$Brood krijgen ze maar eenmaal in do week$gus290$),
    ('34cc1540-b383-58cb-9dae-f5fccdf54552', '85c752d5-6e34-5510-a1c0-454be2f0c25c', 'dish', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', $gus290$Nasi rawon in a newspaper of 1876.$gus290$, $gus290$roedjak en nassi rawon$gus290$),
    ('15213c25-dbc3-5b53-9088-eec90add0571', '62d113ee-ef12-53f8-ade4-813fd8d3c8a7', 'dish', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', $gus290$Sold in Batavia, 1887.$gus290$, $gus290$Zij verkoopt nasie rawon$gus290$),
    ('d8f8107d-441a-5054-9afd-6967d844b137', '0ade99a7-9bbd-56d2-9194-219e8e8882bd', 'dish', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', $gus290$The dining cars, 1908.$gus290$, $gus290$oneindig veel beter$gus290$),
    ('94640da0-7d92-5827-9f21-a419549d222b', '296aecd9-f733-5db7-b1a6-de76a2855c37', 'dish', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', $gus290$The recipe of 1920.$gus290$, $gus290$die aan de sajor een bruine kleur geven$gus290$),
    ('32ac7714-c0e9-525e-a36f-57f5bbe6c4f3', '1179f043-1725-50f3-a237-32cd5db3d1ec', 'dish', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', $gus290$The four children, 1903.$gus290$, $gus290$jonge kloewak klaargemaakte visch$gus290$),
    ('e4d874ba-eaa1-5693-8ba4-3a7fc9567dfa', '910f9333-4ada-5a80-9c67-11317a0fbd32', 'dish', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', $gus290$The poison in the seeds, and the 40 days in ash.$gus290$, $gus290$young buah keluak seeds contain more of the poison than ripe seeds$gus290$),
    ('a5f276cd-ba0c-59da-a913-7bdf3fa0a397', '15b8f45f-e925-56d8-af06-af19876580cb', 'dish', 'b8a5d063-187d-4e64-9f18-204cff40498d', $gus290$The question of 1933.$gus290$, $gus290$maar de échte saus werd het niet$gus290$),
    ('26032119-4438-531a-8fed-4ca7ba7bd774', '533ca618-760e-57b8-bfc9-eba58c7caca0', 'dish', 'b8a5d063-187d-4e64-9f18-204cff40498d', $gus290$The answer of 1933.$gus290$, $gus290$niet al te fijn$gus290$),
    ('e2aa5a92-5e42-5bf7-9e5e-5729216d9a92', 'be97d42b-6213-5e98-abc8-53c0ef9a21d6', 'dish', 'b8a5d063-187d-4e64-9f18-204cff40498d', $gus290$The seller in Semarang, 1878.$gus290$, $gus290$Een Javaansch saté-verkooper$gus290$),
    ('9f1bb58c-52c8-5f1f-856d-f4f8a64e9587', 'c3401a20-a16a-5d07-8480-68e49151b573', 'dish', 'b8a5d063-187d-4e64-9f18-204cff40498d', $gus290$The night sellers of Surabaya, 1889.$gus290$, $gus290$snerpend en melancholisch geroep$gus290$),
    ('a34aa9bb-6b71-563c-8bd9-783591d3ca46', 'fb0e3b54-fbc8-5079-b055-23d26faff42e', 'dish', 'b8a5d063-187d-4e64-9f18-204cff40498d', $gus290$The Madurese seller, 1906.$gus290$, $gus290$Een madoereesche satéverkooper$gus290$),
    ('5fb464cc-7a1e-5514-854f-0513948610f6', 'f6c517f0-c39f-5886-92b7-91154d6f3e0f', 'dish', 'b8a5d063-187d-4e64-9f18-204cff40498d', $gus290$Rice, satay and soy sauce, 1908.$gus290$, $gus290$een bord rijst met een paar stokjes saté$gus290$),
    ('65723023-f36c-584f-81f1-660a69696879', '129bd9d9-e7d3-5f4d-9d87-19a77f8bcd54', 'dish', '507eac64-cfb8-4aa3-88c4-262677e3a25e', $gus290$The verse of 1829, and Morisada on wasabi.$gus290$, $gus290$妖術という身で握るすしの飯$gus290$),
    ('770f44f7-9d09-537e-90de-2f48b246e1bb', '16a91ba4-d4e8-573d-a2da-8bbcbedeb8b2', 'dish', '507eac64-cfb8-4aa3-88c4-262677e3a25e', $gus290$The slow sushi, the tax, and how vinegar came in.$gus290$, $gus290$飯は捨てていた$gus290$),
    ('be063460-144b-5cfb-b015-03a1878ddd7b', '87be9df0-e30c-58d9-9a07-038fdd44eeae', 'dish', '507eac64-cfb8-4aa3-88c4-262677e3a25e', $gus290$The two shops in Edo.$gus290$, $gus290$松ヶ鮓・与兵衛鮓$gus290$),
    ('bf82c8e8-af62-51e8-beb6-1114c167c6b9', '6f1d27cb-b2fa-5744-8097-2512dba86890', 'dish', '507eac64-cfb8-4aa3-88c4-262677e3a25e', $gus290$The stall in the Ginza, 1914.$gus290$, $gus290$the lovers of sushi drink tea$gus290$),
    ('26ef5824-6b6c-5f79-b1b1-176a185357c0', '4ade6f7f-8143-5561-8d2f-11a19b6bfc19', 'dish', 'dfd747a8-0b11-41a4-9ecf-624091a730c7', $gus290$The samples, the ban and the Japanese stores, 1921.$gus290$, $gus290$clear evidence of any direct relation of cases$gus290$),
    ('93b52812-8a57-50a4-8eda-38b16e854d28', '4e5834ed-4182-5d22-b9ef-37d1338d7c91', 'dish', 'dfd747a8-0b11-41a4-9ecf-624091a730c7', $gus290$Mongo con hielo at a school, 1912 to 1913.$gus290$, $gus290$mongo con hielo, 3 and 5 centavos a glass$gus290$),
    ('f6270c5d-1faa-50a5-8edc-581e0cd28c80', '16e31a2d-f903-5ae3-a10f-9934d6d05bd2', 'dish', 'dfd747a8-0b11-41a4-9ecf-624091a730c7', $gus290$The ice scrapers, 1922.$gus290$, $gus290$approval of modern, safe, and sanitary$gus290$),
    ('84e2d40c-1563-5bc1-8caa-ee0bc60066cc', '1fa9f329-162e-5396-813f-bc3734d0200b', 'dish', 'dfd747a8-0b11-41a4-9ecf-624091a730c7', $gus290$Kakigori or mitsumame.$gus290$, $gus290$owes its origin to a Japanese sweet treat called the kakigori$gus290$)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-290: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM gus290_c e JOIN public.dishes d ON d.id = e.dish
       WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END = e.n) <> 8 THEN
    RAISE EXCEPTION 'P1: a text is not the new one';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id IN ('405a9c69-d62d-470e-992c-6cb4fc61b346', '3f8131d4-2297-460d-b98f-66113cf9c054', '24f7c377-701a-4025-81c7-20820fea08d5', 'c6993f13-509c-5c2a-ab90-3425c26363d0', '1aa932d7-2e48-5266-b7ec-4bcd53751d17', 'b8a5d063-187d-4e64-9f18-204cff40498d', '507eac64-cfb8-4aa3-88c4-262677e3a25e', 'dfd747a8-0b11-41a4-9ecf-624091a730c7')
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
       WHERE c.id IN ('16afce99-5c75-520e-bf7f-82dd9b2ebfaf', 'b00bc9a1-d695-5a11-8e3e-70619f1457d4', '4b2fb41e-337b-5bbc-a6a4-9a3a26ca0c99', 'b6fecf8c-a966-5ec9-bd9f-ba4fb1cbcb43', '5db16e83-27c4-5271-836f-72aba466524e', 'eef285d9-0d24-5371-965f-6029d94c5897', '1d08235a-87c3-506b-b591-7bdd9007cdb2', '4f118a3f-d639-50d5-a1d4-246d2213d237', '63ab9508-83f3-503e-9427-a5f28df773ed', '871721c6-bccb-5496-b84b-05081cc17a09', '6da41a7b-3a2b-58db-9d51-37e246ec01de', 'c3d53e3e-b8e1-51c4-ad15-36ba96a5622f', '4c2a9c01-38fa-5b58-aeb7-3c9d87a7b501', '9c2b8773-9260-5fe3-a6bf-566a79ec0086', '34cc1540-b383-58cb-9dae-f5fccdf54552', '15213c25-dbc3-5b53-9088-eec90add0571', 'd8f8107d-441a-5054-9afd-6967d844b137', '94640da0-7d92-5827-9f21-a419549d222b', '32ac7714-c0e9-525e-a36f-57f5bbe6c4f3', 'e4d874ba-eaa1-5693-8ba4-3a7fc9567dfa', 'a5f276cd-ba0c-59da-a913-7bdf3fa0a397', '26032119-4438-531a-8fed-4ca7ba7bd774', 'e2aa5a92-5e42-5bf7-9e5e-5729216d9a92', '9f1bb58c-52c8-5f1f-856d-f4f8a64e9587', 'a34aa9bb-6b71-563c-8bd9-783591d3ca46', '5fb464cc-7a1e-5514-854f-0513948610f6', '65723023-f36c-584f-81f1-660a69696879', '770f44f7-9d09-537e-90de-2f48b246e1bb', 'be063460-144b-5cfb-b015-03a1878ddd7b', 'bf82c8e8-af62-51e8-beb6-1114c167c6b9', '26ef5824-6b6c-5f79-b1b1-176a185357c0', '93b52812-8a57-50a4-8eda-38b16e854d28', 'f6270c5d-1faa-50a5-8edc-581e0cd28c80', '84e2d40c-1563-5bc1-8caa-ee0bc60066cc') AND s.source_class IN ('S1','S2','S3','S4','S5')) <> 34 THEN
    RAISE EXCEPTION 'P3: a citation is missing';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS290_ABOUT_TEXTS_FROM_OLD_PRINT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
