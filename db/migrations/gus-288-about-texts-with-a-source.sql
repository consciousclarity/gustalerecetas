-- gus-288: eight "About" texts that no read source supported.
--
-- THE DEFECT
-- ----------
-- After gus-284 to gus-287 these eight long texts still rested on Wikipedia alone,
-- or on nothing. Sogan dolma told of dolma in general. Butter chicken was "a worldwide
-- phenomenon" and "in informal polls" the national dish of India. American fried
-- rice said only that pineapple is optional, bouillabaisse only where the word
-- comes from.
--
-- WHAT CHANGES
-- ------------
--   * The long text of the eight, written from sources that were read. Three of
--     them (butter chicken, bubur ayam, ikan bakar) have sentence rows: the rows
--     are changed in place, none comes or goes.
--   * Seven new sources and sixteen citations with a quote. Nine more sources
--     are on live already.
--   * The first lines (short_description) stay as they are.
--
-- Rollback: db/migrations/rollback/gus-288-about-texts-with-a-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_ind uuid;
  v_mun uuid;
  v_gni uuid;
  v_dja uuid;
  v_mus uuid;
  v_ofm uuid;
  v_zoo uuid;
  v_nat uuid;
  v_pbs uuid;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('613854a6-d989-44e7-b03f-01ca1ee6feec', '311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b', '5e456dee-50cd-465b-859f-81b7199eb2e2', '58ca9c09-8873-4eaf-b7bb-6ae0294ba240', 'db5e7007-3a9c-40a3-bb46-6923ebe3038c', 'df1bb0c6-0742-41de-96c1-2003a371a99b', '58c77fb2-8c11-40c5-8dcc-b878117f4621', 'f828cca2-32e7-4165-b946-cf208d470b76');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = '311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b') THEN
    RAISE NOTICE 'gus-288: the live butter chicken is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 8 THEN
    RAISE EXCEPTION 'gus-288: found % of the eight dishes', v_n;
  END IF;

  CREATE TEMP TABLE gus288_s (id uuid PRIMARY KEY, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus288_s VALUES
    ('92833365-0d08-4645-a27b-37eea928b12c', $gus288$Butter chicken (murgh makhani, "chicken with butter") is a North Indian curry of chicken cooked in a rich, creamy tomato-and-butter gravy. $gus288$, $gus288$Butter chicken is also called murgh makhani, “chicken with butter”. $gus288$),
    ('255653f6-6a75-498f-93b1-7b9ce9a2c24a', $gus288$The sauce is built from tomato purée, butter (or ghee), cream, and cashew paste, seasoned with ginger, garlic, garam masala, fenugreek leaves (kasuri methi), and a touch of honey or sugar for sweetness. $gus288$, $gus288$Tandoori chicken goes into a gravy of tomatoes, butter and cream. $gus288$),
    ('877c1f3d-19bb-4bbf-b604-d981f9208123', $gus288$The result is a mild, velvety, deeply savory dish, typically orange-red in color.

$gus288$, $gus288$A cookbook by Mrs Balbir Singh, printed in London in 1961, already lists it as makhani murgh.

$gus288$),
    ('81b72dec-c1ce-40bd-b54a-8d7ec093ff89', $gus288$It became a worldwide phenomenon partly through the spread of Punjabi cuisine, and is often cited (along with chicken tikka masala) as one of the most internationally recognized Indian dishes. $gus288$, $gus288$The Gujral family says it was in Peshawar, the Jaggi family says in Delhi. $gus288$),
    ('c727597c-85a2-4e06-87dd-85bf28e975cd', $gus288$Today it is a staple of Indian restaurants globally and a beloved comfort food across South Asia.

$gus288$, $gus288$The food writer Vir Sanghvi finds it almost impossible to decide between them.

$gus288$),
    ('7e177551-e1ec-47ac-abc1-6bf26fc4d5dc', $gus288$The dish's signature richness comes from a combination of butter and cream added near the end of cooking, which gives the sauce a velvety mouthfeel without the sharpness of tomato or the heaviness of straight cream. $gus288$, $gus288$On one point, he writes, both sides agree: the first butter chicken had no onion paste. $gus288$),
    ('cf269a62-f873-4b00-b252-c0be2bb20365', $gus288$A pinch of kasuri methi (dried fenugreek leaves) added at the end provides an earthy, slightly bitter aroma that balances the sweetness. $gus288$, $gus288$They differ on whether there was more cream or more butter in it. $gus288$),
    ('fecb87d4-bbdf-4d08-a596-89a762b6b8d1', $gus288$Butter chicken is typically eaten with naan, roti, or jeera rice, and is often ordered alongside dal makhani at Indian restaurants to provide a creamy, tomato-rich contrast. $gus288$, $gus288$In 2016 he described the old recipe as one with hardly any spices: a little cumin, a spoonful of ground chilli, and salt. $gus288$),
    ('d10c2aaf-64e9-43f2-a4fd-fb7e36f19147', $gus288$It is sometimes called the "national dish of India" in informal polls, reflecting its popularity both domestically and abroad.

$gus288$, $gus288$Today many restaurants thicken the sauce with cashew paste, and some sweeten it with honey or sugar.$gus288$),
    ('9c1acf7b-6eb0-49bd-abdd-b6d6d1d24fd0', $gus288$Bubur ayam is the Indonesian and Malay name for chicken congee: rice porridge with shredded chicken, served with condiments including chopped scallion, crispy fried shallot, celery, preserved vegetables (tongcay or chai poh), fried soybean, crullers (youtiao, locally called cakwe), salty and sweet soy sauce, and sometimes a yellow chicken broth poured over the top, with kerupuk (Indonesian crackers) on the side. $gus288$, $gus288$Bubur ayam is rice porridge with shredded chicken. In Indonesia it is a favourite breakfast, and food for people who are ill. $gus288$),
    ('cee09d8e-3f00-4eb5-b45b-419c16ff36f9', $gus288$Unlike many Indonesian dishes, the porridge itself is not spicy; sambal is served separately for those who want heat. $gus288$, $gus288$It changes from city to city. The writer Lina Yasmin describes three kinds: in Bandung the seasoning is only pepper, salty and sweet soy sauce; in Cianjur a fresh broth with spring onion goes over it; in Jakarta it is a spiced broth, close to a curry. $gus288$),
    ('c612ed86-1447-4a0c-a6d7-7502ad8ab5d3', $gus288$It is sold from travelling carts in residential streets in the morning, from warung, from fast-food chains, and from five-star hotel restaurants.$gus288$, $gus288$On top go fried soybeans, crackers, fried shallots, celery and often slices of cakwe, a fried dough stick.

People ate it at night, too. In 1965 a Jakarta weekly told travellers what they could eat in the evening in Teluk Betung, in the south of Sumatra: bubur ayam was on the list.$gus288$),
    ('6e19ebd7-99ad-49e5-b178-54d845f3aeef', $gus288$Ikan bakar is the Indonesian and Malay name for charcoal-grilled fish or other seafood; the term literally means "grilled fish" in both languages. $gus288$, $gus288$Ikan bakar means grilled fish. $gus288$),
    ('73a1ffa5-4819-4b6b-a35d-e94ff2b6e2d5', $gus288$The dish differs from other grilled-fish preparations in the seasonings used: a flavouring paste (bumbu), sweet soy sauce (kecap manis), and sambal, with the fish wrapped in a banana leaf and cooked on a charcoal fire. $gus288$, $gus288$The state cookbook Mustikarasa of 1967 has a recipe from Makassar. The cleaned fish goes over glowing coals without a marinade and is turned until it is done. The taste comes from the sambal: half-ripe tomatoes, grilled candlenuts, fried sesame, chilli and salt, with sweet soy sauce poured over.

$gus288$),
    ('a6b0bf8d-0ab0-4d32-b060-873cc7341d45', $gus288$The dish is found across Indonesia and Malaysia.$gus288$, $gus288$In the east of Indonesia a raw sambal often goes with it: colo-colo in Maluku, made of shallots, chillies, tomatoes and lime juice, and dabu-dabu in Manado.$gus288$);
  CREATE TEMP TABLE gus288_c (dish uuid, field text, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus288_c VALUES
    ('613854a6-d989-44e7-b03f-01ca1ee6feec', 'long', $gus288$It mainly includes vegetables and leaves, and occasionally seafood, offal, fruits, and meats, that are hollowed out or wrapped, then filled with a mixture of rice, minced meat, herbs, and spices. The leaf-wrapped type can be specifically known as sarma, but colloquially dolma is used for both.$gus288$, $gus288$Sogan is the Turkish word for onion. A Croatian news site says that the dish comes from Turkey and has long been a firm part of Bosnian cooking. In its recipe whole onions boil for about 15 minutes in water with vinegar, until the cook can pull them apart into layers. Each layer is filled with minced beef, rice, chopped onion, tomato paste and egg.

The layers are not filled to the top, because the rice swells and could split them. They stand close together in a wide pot, a plate on top keeps them in place, and they simmer for about 40 minutes. In this recipe a spoonful of sour cream goes with them.$gus288$),
    ('311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b', 'long', $gus288$Butter chicken (murgh makhani, "chicken with butter") is a North Indian curry of chicken cooked in a rich, creamy tomato-and-butter gravy. The sauce is built from tomato purée, butter (or ghee), cream, and cashew paste, seasoned with ginger, garlic, garam masala, fenugreek leaves (kasuri methi), and a touch of honey or sugar for sweetness. The result is a mild, velvety, deeply savory dish, typically orange-red in color.

The dish comes from the Moti Mahal restaurants. The families of two former partners, Gujral and Jaggi, each say that theirs created it, and since 2024 the question has been before the Delhi High Court. In both stories, roasted tandoori chicken goes into a sauce of tomato and butter. It became a worldwide phenomenon partly through the spread of Punjabi cuisine, and is often cited (along with chicken tikka masala) as one of the most internationally recognized Indian dishes. Today it is a staple of Indian restaurants globally and a beloved comfort food across South Asia.

The dish's signature richness comes from a combination of butter and cream added near the end of cooking, which gives the sauce a velvety mouthfeel without the sharpness of tomato or the heaviness of straight cream. A pinch of kasuri methi (dried fenugreek leaves) added at the end provides an earthy, slightly bitter aroma that balances the sweetness. Butter chicken is typically eaten with naan, roti, or jeera rice, and is often ordered alongside dal makhani at Indian restaurants to provide a creamy, tomato-rich contrast. It is sometimes called the "national dish of India" in informal polls, reflecting its popularity both domestically and abroad.

$gus288$, $gus288$Butter chicken is also called murgh makhani, “chicken with butter”. Tandoori chicken goes into a gravy of tomatoes, butter and cream. A cookbook by Mrs Balbir Singh, printed in London in 1961, already lists it as makhani murgh.

The dish comes from the Moti Mahal restaurants. The families of two former partners, Gujral and Jaggi, each say that theirs created it, and since 2024 the question has been before the Delhi High Court. In both stories, roasted tandoori chicken goes into a sauce of tomato and butter. The Gujral family says it was in Peshawar, the Jaggi family says in Delhi. The food writer Vir Sanghvi finds it almost impossible to decide between them.

On one point, he writes, both sides agree: the first butter chicken had no onion paste. They differ on whether there was more cream or more butter in it. In 2016 he described the old recipe as one with hardly any spices: a little cumin, a spoonful of ground chilli, and salt. Today many restaurants thicken the sauce with cashew paste, and some sweeten it with honey or sugar.$gus288$),
    ('5e456dee-50cd-465b-859f-81b7199eb2e2', 'long', $gus288$Bubur ayam is the Indonesian and Malay name for chicken congee: rice porridge with shredded chicken, served with condiments including chopped scallion, crispy fried shallot, celery, preserved vegetables (tongcay or chai poh), fried soybean, crullers (youtiao, locally called cakwe), salty and sweet soy sauce, and sometimes a yellow chicken broth poured over the top, with kerupuk (Indonesian crackers) on the side. Unlike many Indonesian dishes, the porridge itself is not spicy; sambal is served separately for those who want heat. It is sold from travelling carts in residential streets in the morning, from warung, from fast-food chains, and from five-star hotel restaurants.$gus288$, $gus288$Bubur ayam is rice porridge with shredded chicken. In Indonesia it is a favourite breakfast, and food for people who are ill. It changes from city to city. The writer Lina Yasmin describes three kinds: in Bandung the seasoning is only pepper, salty and sweet soy sauce; in Cianjur a fresh broth with spring onion goes over it; in Jakarta it is a spiced broth, close to a curry. On top go fried soybeans, crackers, fried shallots, celery and often slices of cakwe, a fried dough stick.

People ate it at night, too. In 1965 a Jakarta weekly told travellers what they could eat in the evening in Teluk Betung, in the south of Sumatra: bubur ayam was on the list.$gus288$),
    ('58ca9c09-8873-4eaf-b7bb-6ae0294ba240', 'long', $gus288$Ikan bakar is the Indonesian and Malay name for charcoal-grilled fish or other seafood; the term literally means "grilled fish" in both languages. The dish differs from other grilled-fish preparations in the seasonings used: a flavouring paste (bumbu), sweet soy sauce (kecap manis), and sambal, with the fish wrapped in a banana leaf and cooked on a charcoal fire. The dish is found across Indonesia and Malaysia.$gus288$, $gus288$Ikan bakar means grilled fish. The state cookbook Mustikarasa of 1967 has a recipe from Makassar. The cleaned fish goes over glowing coals without a marinade and is turned until it is done. The taste comes from the sambal: half-ripe tomatoes, grilled candlenuts, fried sesame, chilli and salt, with sweet soy sauce poured over.

In the east of Indonesia a raw sambal often goes with it: colo-colo in Maluku, made of shallots, chillies, tomatoes and lime juice, and dabu-dabu in Manado.$gus288$),
    ('db5e7007-3a9c-40a3-bb46-6923ebe3038c', 'long', $gus288$It is often eaten as a main dish or as an accompaniment to another dish. Fried rice is a popular component of East Asian, Southeast Asian, South Asian and American Chinese cuisines. As a homemade dish, fried rice is typically made with ingredients left over from other dishes, leading to countless variations. A legend says that Emperor Yang of the Sui dynasty brought it to Yangzhou; others point to Guangzhou. Its history remains vague. It spread across the world through the migration of the Chinese diaspora.$gus288$, $gus288$The best-known kind carries the name of a city, Yangzhou. A set of rules of 2002 for Yangzhou fried rice lists sea cucumber, chicken, ham, scallops, shrimp, mushrooms, bamboo shoots and green peas, with egg and rice, and asks for four colours: red, green, yellow and white. A student in the city told a reporter that it is just egg fried rice.

The story of the emperor is not the only one. Others say that the dish comes from Guangzhou, in the Cantonese south, and from the time of the Qing dynasty.$gus288$),
    ('df1bb0c6-0742-41de-96c1-2003a371a99b', 'long', $gus288$Other ingredients like pineapples and croutons are optional.$gus288$, $gus288$In spite of its name the dish comes from Thailand. Who made it first is not settled. The novelist Sureepan Maneewat managed a restaurant at Bangkok’s Don Mueang airport that also cooked for airlines. She told a Thai magazine that a cancelled flight left her with American breakfasts: sausages, fried eggs and ham. She fried them with leftover rice, and when an American soldier asked what it was, she said “American fried rice”.

There are other stories. One names a Thai-Chinese cook who worked for American soldiers during the Vietnam War, another the fried rice that was served on Thai trains. By the 1970s the dish was firmly established.$gus288$),
    ('58c77fb2-8c11-40c5-8dcc-b878117f4621', 'long', $gus288$It is a specialty of Bandung, West Java. The main, or base, part is sugared sweet coconut milk-based ice in pink syrup, served with pacar cina merah delima, avocado, cassava tapai, ketan hitam tapai, jackfruit, diced bread and condensed milk. The condensed milk can be plain (white) or chocolate-flavoured. Es doger gains its pinkish color from rozen (rose) syrup, cocopandan syrup, or pink food coloring. Es doger is commonly sold by travelling vendor carts in major Indonesian cities, mainly in Bandung, Jakarta, Malang and Surabaya.$gus288$, $gus288$Es doger is a cold drink made with coconut milk, and it is often found in Bandung, in West Java. The website Good News From Indonesia explains the name as short for dorong gerobak, “push the cart”.$gus288$),
    ('f828cca2-32e7-4165-b946-cf208d470b76', 'long', $gus288$The word is originally a compound of the two Provençal verbs bouillir and baisser.$gus288$, $gus288$The name comes from Provençal and tells the cook what to do: when it boils, lower the heat. It began, says the tourist office of Marseille, as a dish of the fishermen. They kept back some of the fish they sorted for sale and cooked it for themselves and their families.

The first handwritten recipes date from 1768, writes the journalist Pierre Psaltis. Both are by women of the educated middle class, who wrote about cooking for good health.

Restaurants in Marseille signed a charter for the dish in 1980. Broth and fish come in two separate dishes, and the fish is cut up in front of the guests. The soup needs at least four kinds of fish from a fixed list. Potatoes are a matter of place: not in Marseille, but yes in Toulon, decided Dr Raoulx, who wrote a standard work on the cooking of Provence.$gus288$);

  -- Everything must be as this file knows it BEFORE anything is written.
  IF (SELECT count(*) FROM gus288_s e JOIN public.description_sentences s ON s.id = e.id AND s.text IN (e.o, e.n)) <> 15
     OR (SELECT count(*) FROM gus288_c e JOIN public.dishes d ON d.id = e.dish
          WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END IN (e.o, e.n)) <> 8 THEN
    RAISE EXCEPTION 'gus-288: a text was edited; not the one I know';
  END IF;
  SELECT id INTO v_ind FROM public.sources WHERE url = 'https://www.index.hr/food/clanak/ako-volite-sarmu-morate-probati-jos-jedan-turski-i-bosanski-specijalitet/2726859.aspx' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_mun FROM public.sources WHERE url = 'https://munchies.vice.com/en/articles/the-highs-and-lows-of-chinas-fried-rice-capital' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_gni FROM public.sources WHERE url = 'https://www.goodnewsfromindonesia.id/2018/06/28/ini-lho-singkatan-kuliner-kuliner-di-indonesia' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_dja FROM public.sources WHERE url = 'https://archive.org/details/MingguanDjaja' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_mus FROM public.sources WHERE url = 'https://archive.org/details/Mustikarasa' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_ofm FROM public.sources WHERE url = 'https://www.marseille-tourisme.com/decouvrez-marseille/gastronomie/specialitees-culinaires-marseillaises/la-bouillabaisse' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_zoo FROM public.sources WHERE url = 'https://www.marseilletourisme.fr/fr/blog/zoom-sur/la-bouillabaisse-de-marseille' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_nat FROM public.sources WHERE url = 'https://www.nationthailand.com/thailand/general/40031146' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_pbs FROM public.sources WHERE url = 'https://www.thaipbsworld.com/lifestyle/fried-rice-gets-a-superstar-boost' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  IF v_ind IS NULL
     OR v_mun IS NULL
     OR v_gni IS NULL
     OR v_dja IS NULL
     OR v_mus IS NULL
     OR v_ofm IS NULL
     OR v_zoo IS NULL
     OR v_nat IS NULL
     OR v_pbs IS NULL THEN
    RAISE EXCEPTION 'gus-288: a source it needs is missing (are the bundles of bouillabaisse and american fried rice, gus-279 and gus-283 applied?)';
  END IF;

  INSERT INTO public.sources (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class) VALUES
    ('a9f7a31c-5ba6-5b80-bcb0-0fa02f66682e', 'article', $gus288$Who really invented Butter Chicken?$gus288$, ARRAY[$gus288$Vir Sanghvi$gus288$], 2019, $gus288$virsanghvi.com$gus288$, $gus288$https://virsanghvi.com/Article-Details.aspx?key=1564$gus288$, $gus288$Sanghvi, Vir. “Who really invented Butter Chicken?” virsanghvi.com, 10 August 2019.$gus288$, 'en', 'S3'),
    ('0323277c-f03e-5658-8df5-af1f85076cd2', 'article', $gus288$The beauty of butter chicken is in the sauce$gus288$, ARRAY[$gus288$Vir Sanghvi$gus288$], 2016, $gus288$virsanghvi.com$gus288$, $gus288$https://virsanghvi.com/Article-Details.aspx?key=1272$gus288$, $gus288$Sanghvi, Vir. “The beauty of butter chicken is in the sauce.” virsanghvi.com, 25 June 2016.$gus288$, 'en', 'S3'),
    ('fe763587-64ba-516e-8ee0-7e8f3a6e3668', 'article', $gus288$Who invented butter chicken? A court in India will decide$gus288$, NULL::text[], 2024, $gus288$NBC News$gus288$, $gus288$https://www.nbcnews.com/news/world/invented-butter-chicken-court-india-will-decide-rcna153870$gus288$, $gus288$“Who invented butter chicken? A court in India will decide.” NBC News, 31 May 2024.$gus288$, 'en', 'S3'),
    ('c01ccf51-2d77-5e2e-a274-2bd861dea91a', 'book', $gus288$Indian Cookery$gus288$, ARRAY[$gus288$Mrs Balbir Singh$gus288$], 1961, $gus288$Mills & Boon, London$gus288$, $gus288$https://archive.org/details/bwb_S0-EKX-198$gus288$, $gus288$Singh, Mrs Balbir. Indian Cookery. London: Mills & Boon, 1961. Read only in the search of the lending copy: the line that lists makhani murgh.$gus288$, 'en', 'S1'),
    ('1da69e4f-deda-585b-9336-43ce676a0338', 'article', $gus288$Perbedaan Bubur Ayam Khas Bandung, Cianjur, dan Jakarta yang Perlu Dipahami Tim Diaduk dan Nggak Diaduk$gus288$, ARRAY[$gus288$Lina Yasmin$gus288$], 2021, $gus288$Terminal Mojok$gus288$, $gus288$https://mojok.co/terminal/perbedaan-bubur-ayam-khas-bandung-cianjur-dan-jakarta-yang-perlu-dipahami-tim-diaduk-dan-nggak-diaduk/$gus288$, $gus288$Yasmin, Lina. “Perbedaan Bubur Ayam Khas Bandung, Cianjur, dan Jakarta.” Terminal Mojok, 27 July 2021.$gus288$, 'id', 'S5'),
    ('8e6e4b07-c1dc-55a4-bd4a-6dd6e0888862', 'article', $gus288$Sambal Colo Colo Khas Maluku yang Sedap, Begini Cara Membuatnya$gus288$, NULL::text[], NULL, $gus288$Liputan6$gus288$, $gus288$https://www.liputan6.com/hot/read/5953843/sambal-colo-colo-khas-maluku-yang-sedap-begini-cara-membuatnya$gus288$, $gus288$“Sambal Colo Colo Khas Maluku yang Sedap, Begini Cara Membuatnya.” Liputan6.$gus288$, 'id', 'S5'),
    ('4b5c972e-647f-585b-bdb1-2ef2131e8a49', 'article', $gus288$La bouillabaisse$gus288$, ARRAY[$gus288$Pierre Psaltis$gus288$], 2017, $gus288$My Provence$gus288$, $gus288$https://www.myprovence.fr/ca-s-agite-dans-le-local/passez-a-table/reportage/marseille/la-bouillabaisse$gus288$, $gus288$Psaltis, Pierre. “La bouillabaisse.” My Provence, 2 March 2017, updated 11 February 2025.$gus288$, 'fr', 'S4')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.description_sentences s SET text = e.n FROM gus288_s e WHERE s.id = e.id AND s.text = e.o AND e.o <> e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.n, updated_at = now() FROM gus288_c e WHERE d.id = e.dish AND e.field = 'long' AND d.long_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.n, updated_at = now() FROM gus288_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('7b0330d5-59fe-520f-b7a5-4aec3904e546', v_ind, 'dish', '613854a6-d989-44e7-b03f-01ca1ee6feec', $gus288$What the name means, where the dish comes from, and the recipe.$gus288$, $gus288$Riječ je o glavicama luka punjenima smjesom od mljevenog mesa i riže$gus288$),
    ('65a7b675-4bcc-54e8-ac52-ce59bd00f76a', 'c01ccf51-2d77-5e2e-a274-2bd861dea91a', 'dish', '311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b', $gus288$Makhani murgh in a cookbook of 1961.$gus288$, $gus288$tandoori chicken cooked in butter and tomato sauce$gus288$),
    ('91c4a163-6247-5975-8259-1b322608399a', 'fe763587-64ba-516e-8ee0-7e8f3a6e3668', 'dish', '311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b', $gus288$The two places the families name.$gus288$, $gus288$invented the dish back in Peshawar$gus288$),
    ('1ac8faa1-408e-5c91-81e8-fb2e444f8cf4', 'a9f7a31c-5ba6-5b80-bcb0-0fa02f66682e', 'dish', '311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b', $gus288$No onion paste, and that it is almost impossible to decide.$gus288$, $gus288$The original Butter Chicken had no onion paste.$gus288$),
    ('1cc62c9b-9fcd-5c59-8b38-91ab7612d5ab', '0323277c-f03e-5658-8df5-af1f85076cd2', 'dish', '311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b', $gus288$The old recipe with hardly any spices, and how others change it.$gus288$, $gus288$called for hardly any spices$gus288$),
    ('30159ba4-52f2-595b-a3b8-bf9db99ad613', '1da69e4f-deda-585b-9336-43ce676a0338', 'dish', '5e456dee-50cd-465b-859f-81b7199eb2e2', $gus288$The three kinds, and what goes on top.$gus288$, $gus288$lada bubuk, kecap asin, dan kecap manis$gus288$),
    ('26626c5f-55fc-5b5e-9986-006af2bdb89b', v_dja, 'dish', '5e456dee-50cd-465b-859f-81b7199eb2e2', $gus288$Bubur ayam in the evening, 1965.$gus288$, $gus288$atau makan bubur ajam$gus288$),
    ('1e248190-43a7-512b-be59-9699e54e1698', v_mus, 'dish', '58ca9c09-8873-4eaf-b7bb-6ae0294ba240', $gus288$The recipe from Makassar, 1967.$gus288$, $gus288$dibakar diatas bara api, dibolak-balik sampai masak$gus288$),
    ('c93b54ec-1870-5f2c-955a-61d2a26ee3a2', '8e6e4b07-c1dc-55a4-bd4a-6dd6e0888862', 'dish', '58ca9c09-8873-4eaf-b7bb-6ae0294ba240', $gus288$Colo-colo and dabu-dabu.$gus288$, $gus288$colo-colo dari Maluku dan dabu-dabu dari Manado$gus288$),
    ('a94906ce-f9af-5a4c-bf90-a2db982b141c', v_mun, 'dish', 'db5e7007-3a9c-40a3-bb46-6923ebe3038c', $gus288$The rules of 2002, and the second story.$gus288$, $gus288$The colors should be red, green, yellow, and white.$gus288$),
    ('689db223-e402-528e-b762-ddfc6ca7dc8a', v_nat, 'dish', 'df1bb0c6-0742-41de-96c1-2003a371a99b', $gus288$The story of Sureepan Maneewat.$gus288$, $gus288$left with a glut of American breakfasts$gus288$),
    ('1a2ed458-4bc3-59ed-8516-5c7fb8e58cbc', v_pbs, 'dish', 'df1bb0c6-0742-41de-96c1-2003a371a99b', $gus288$That it is Thai, the other stories, and the 1970s.$gus288$, $gus288$by the 1970s, it was a firmly established dish$gus288$),
    ('577128d1-1b8d-52ee-9b46-5fd2e349288b', v_gni, 'dish', '58c77fb2-8c11-40c5-8dcc-b878117f4621', $gus288$What it is, where it is found, and the name.$gus288$, $gus288$singkatan dari dua kata yaitu kata dorong gerobak$gus288$),
    ('3fa417eb-96f0-591f-ba31-9290b02598d4', v_ofm, 'dish', 'f828cca2-32e7-4165-b946-cf208d470b76', $gus288$The name, the fishermen, the two dishes and the four kinds of fish.$gus288$, $gus288$en triant le poisson destiné à la vente$gus288$),
    ('69a3deaf-7845-5cb9-a323-cbe70272f840', v_zoo, 'dish', 'f828cca2-32e7-4165-b946-cf208d470b76', $gus288$The charter of 1980, and the potatoes.$gus288$, $gus288$Charte de la bouillabaisse en 1980$gus288$),
    ('95af6882-7156-5d70-91fe-ad24266ec743', '4b5c972e-647f-585b-bdb1-2ef2131e8a49', 'dish', 'f828cca2-32e7-4165-b946-cf208d470b76', $gus288$The recipes of 1768.$gus288$, $gus288$les premiers textes manuscrits détaillant la recette$gus288$)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-288: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM gus288_c e JOIN public.dishes d ON d.id = e.dish
       WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END = e.n) <> 8 THEN
    RAISE EXCEPTION 'P1: a text is not the new one';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id IN ('613854a6-d989-44e7-b03f-01ca1ee6feec', '311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b', '5e456dee-50cd-465b-859f-81b7199eb2e2', '58ca9c09-8873-4eaf-b7bb-6ae0294ba240', 'db5e7007-3a9c-40a3-bb46-6923ebe3038c', 'df1bb0c6-0742-41de-96c1-2003a371a99b', '58c77fb2-8c11-40c5-8dcc-b878117f4621', 'f828cca2-32e7-4165-b946-cf208d470b76')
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
       WHERE c.id IN ('7b0330d5-59fe-520f-b7a5-4aec3904e546', '65a7b675-4bcc-54e8-ac52-ce59bd00f76a', '91c4a163-6247-5975-8259-1b322608399a', '1ac8faa1-408e-5c91-81e8-fb2e444f8cf4', '1cc62c9b-9fcd-5c59-8b38-91ab7612d5ab', '30159ba4-52f2-595b-a3b8-bf9db99ad613', '26626c5f-55fc-5b5e-9986-006af2bdb89b', '1e248190-43a7-512b-be59-9699e54e1698', 'c93b54ec-1870-5f2c-955a-61d2a26ee3a2', 'a94906ce-f9af-5a4c-bf90-a2db982b141c', '689db223-e402-528e-b762-ddfc6ca7dc8a', '1a2ed458-4bc3-59ed-8516-5c7fb8e58cbc', '577128d1-1b8d-52ee-9b46-5fd2e349288b', '3fa417eb-96f0-591f-ba31-9290b02598d4', '69a3deaf-7845-5cb9-a323-cbe70272f840', '95af6882-7156-5d70-91fe-ad24266ec743') AND s.source_class IN ('S1','S2','S3','S4','S5')) <> 16 THEN
    RAISE EXCEPTION 'P3: a citation is missing';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS288_ABOUT_TEXTS_WITH_A_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
