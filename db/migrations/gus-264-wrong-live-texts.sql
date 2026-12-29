-- gus-264: wrong statements in the texts of seven live dishes.
--
-- THE DEFECT
-- ----------
-- The second readings of the dossiers (gustale-state #38, 2026-12-29)
-- compared the live pages with the sources. Seven dishes tell the reader
-- something that no source supports, or that the sources contradict:
--
--   ceviche-peruvian    technique "Boiling" on a dish of raw fish; a list
--                       of twelve countries without a source; no word that
--                       lime does not kill parasites.
--   tagine-moroccan     "named after the conical clay pot" -- the word is
--                       far older and means a frying pan; Algerian dishes
--                       listed as Moroccan.
--   arroz-con-pollo     "A Latin American dish" -- the oldest text found is
--                       from Madrid, 1853.
--   nasi-campur-bali    peanut sauce, "sega campur", Singapore, Brunei and
--                       southern Thailand: in no source we have.
--   bir-pletok          four of fifteen ingredients.
--   hamburger-american  the same thing said twice, no origin of the name.
--   goulash-hungarian   the same thing said twice; soup and stew mixed up.
--
-- WHAT CHANGES
-- ------------
-- The English short and long texts of these dishes: the sentence rows
-- where live has them, and the description columns. One technique link is
-- removed (ceviche-peruvian -> boiling; curing stays). updated_at on the
-- seven dishes, so that the rebuild notices. No sentence row is added or
-- deleted. The trigger marks existing translations of a changed sentence
-- as stale; that is wanted.
--
-- NOT DONE, on purpose: arroz-con-pollo still has Peru as its place, and
-- the "Three Great Ramen" row on the ramen page is untouched. Both hang on
-- other tables and belong to the rebuild of those pages.
--
-- THE GUARD
-- ---------
-- The seven dishes by live id AND slug, or nothing happens. Every text is
-- compared with the exact text that stood on live on 2026-12-29; a text
-- that somebody has edited since then stops the whole migration.
--
-- Rollback: db/migrations/rollback/gus-264-wrong-live-texts.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_ceviche CONSTANT uuid := '7cd32cc0-b366-414e-ab2c-a766320c2d6f';
  c_boiling CONSTANT uuid := '30fc9d6e-9e19-49ed-8e9f-d3c0f4be0c39';
  c_curing  CONSTANT uuid := '0982bbc0-5a81-4c31-aaad-98590b37c1ff';
  v_present integer;
  v_n       integer;
  v_link    integer;
  v_changed integer := 0;
  v_links_before integer;
  v_passed  integer := 0;
BEGIN
  -- THE GUARD: all 7 dishes, by live id AND slug, or nothing happens.
  SELECT count(*) INTO v_present
    FROM (VALUES
      ('7cd32cc0-b366-414e-ab2c-a766320c2d6f'::uuid, 'ceviche-peruvian'),
      ('3b521d38-14e7-41e4-8a67-269941745dd5'::uuid, 'tagine-moroccan'),
      ('38287f48-3619-4e1b-84ed-77ccdd2a64dd'::uuid, 'arroz-con-pollo'),
      ('afa8bdd2-25a1-5a81-9ee7-236c7fa1bffe'::uuid, 'nasi-campur-bali'),
      ('097a1f0b-1fa7-4e03-b863-5b31807bf539'::uuid, 'bir-pletok'),
      ('3295bf34-bf16-43c7-a898-16ea2c321517'::uuid, 'hamburger-american'),
      ('3ec1ea8c-a3e3-4b85-93dc-d36d2111980f'::uuid, 'goulash-hungarian')) AS t(id, slug)
    JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug;
  IF v_present <> 7 THEN
    RAISE NOTICE 'gus-264: % of the 7 live dishes are in this database -- skipped cleanly', v_present;
    RETURN;
  END IF;

  -- THE BEFORE PICTURE, for the "nothing else moved" proofs.
  CREATE TEMP TABLE gus264_before_sentences ON COMMIT DROP AS
    SELECT id, dish_id, field, locale, position, text FROM public.description_sentences;
  CREATE TEMP TABLE gus264_before_dishes ON COMMIT DROP AS
    SELECT d.id, to_jsonb(d) AS row FROM public.dishes d;
  SELECT count(*) INTO v_links_before FROM public.dish_dish_techniques;

  -- 1. THE SENTENCES, by live row id: what stands there, what will stand there.
  CREATE TEMP TABLE gus264_sentences (id uuid PRIMARY KEY, old_text text NOT NULL, new_text text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus264_sentences VALUES
    -- tagine-moroccan short 1
    ('45376fa5-44ee-40ea-8376-2f830206e7d2'::uuid,
     $gus264$A slow-cooked North African stew named after the conical clay pot in which it is cooked. $gus264$,
     $gus264$A Moroccan stew that cooks slowly in a two-part clay pot. $gus264$),
    -- tagine-moroccan short 2
    ('7383963c-c2cd-45c3-b635-f885460b0f57'::uuid,
     $gus264$Combines meat (typically lamb or chicken) with vegetables, fruits, and warming spices. $gus264$,
     $gus264$Meat, poultry or fish goes in with vegetables or fruit and little water, and the tall lid keeps the moisture in. $gus264$),
    -- tagine-moroccan short 3
    ('c455676d-5a73-4a8e-9a05-b82524e14ac6'::uuid,
     $gus264$A Maghrebi stew named for its two-part clay pot, whose conical cover returns condensation so spiced meat, poultry, or fish braises with vegetables or fruit in minimal water.$gus264$,
     $gus264$In Morocco the word names both the pot and the stew; in early Arabic texts it also means a frying pan.$gus264$),
    -- arroz-con-pollo short 1
    ('4410473b-d677-4b6c-b502-d3a158172e51'::uuid,
     $gus264$A Latin American rice-and-chicken dish in which rice is cooked with sofrito, stock, herbs, and vegetables around browned chicken pieces.$gus264$,
     $gus264$Rice and pieces of chicken cooked together, a dish of Spain, the Caribbean and Latin America. The oldest text found so far is a poem printed in Madrid in 1853, in which a hungry traveller asks for it at an inn. Each country has its own version: in Peru the rice is often green with coriander.$gus264$),
    -- nasi-campur-bali short 1
    ('a666668a-54fe-4422-bc2c-3cb45982b2e9'::uuid,
     $gus264$A Balinese rice plate featuring a small mound of white rice surrounded by several small portions: a meat or fish, vegetables, peanut sauce, fried shallots, shredded coconut, sambal, and a small portion of lawar. $gus264$,
     $gus264$A Balinese plate of steamed rice with small portions of several side dishes, such as shredded chicken, sate lilit, egg, vegetables with coconut, fried peanuts and sambal. $gus264$),
    -- nasi-campur-bali short 2
    ('8a7a0da4-1d79-4920-acb0-b00bea3e4c39'::uuid,
     $gus264$An Indonesian and Malay rice dish pairing a scoop of nasi putih with small portions of meats, vegetables, peanuts, eggs, and fried-shrimp krupuk. $gus264$,
     $gus264$There is no fixed list: every stall makes its own choice. $gus264$),
    -- nasi-campur-bali short 3
    ('dec27b00-a00b-4ac1-91b8-fd2de3d684ea'::uuid,
     $gus264$In Java, it is also called nasi rames or sega campur.$gus264$,
     $gus264$Nasi campur means “mixed rice”; in Java a similar plate is called nasi rames.$gus264$),
    -- nasi-campur-bali long 1
    ('421e6be8-5833-4f69-94e3-daff8b1c17fa'::uuid,
     $gus264$Nasi campur (Indonesian and Malay for "mixed rice"), also called nasi rames or sega campur in Java, is a single-scoop plate of nasi putih (white rice) accompanied by small portions of several other dishes, including meats, vegetables, peanuts, eggs, and fried-shrimp krupuk. $gus264$,
     $gus264$Nasi campur means “mixed rice” in Indonesian and Malay, and plates of this kind are eaten across Indonesia and in Malaysia. $gus264$),
    -- nasi-campur-bali long 2
    ('58c05ee4-6024-47f7-8590-9a16a3ee12e4'::uuid,
     $gus264$The Balinese form, "nasi campur Bali", follows this template with a specifically Balinese choice of sides. $gus264$,
     $gus264$In Bali the side dishes are seasoned with basa genep, the island’s spice paste, and some stalls leave out pork on purpose, so that guests who do not eat it can eat there too. $gus264$),
    -- nasi-campur-bali long 3
    ('866b1bee-2d6f-4a0d-be87-ea43e7be91e3'::uuid,
     $gus264$The dish is a staple across Indonesia, Malaysia, Singapore, Brunei, and southern Thailand, and the Indonesian and Malay form is the most widely recognised name for the "mixed rice" plate across the region.$gus264$,
     $gus264$The Javanese name, sega rames, appears in a dictionary of 1901; the oldest advertisement found so far for nasi campur is from Bandung, in 1947.$gus264$),
    -- hamburger-american short 1
    ('0589146d-0273-4825-9f6d-b4da1017d7e0'::uuid,
     $gus264$A sandwich consisting of a cooked ground-meat patty (usually beef) between two pieces of bread or a bun. $gus264$,
     $gus264$A flat patty of minced meat, usually beef, fried or grilled and served hot in a sliced bun. $gus264$),
    -- hamburger-american short 2
    ('f2dd6280-05c3-4f52-a909-a6675e8182ca'::uuid,
     $gus264$The modern form is most associated with the United States. $gus264$,
     $gus264$Its name comes from the Hamburg steak, which American cookbooks of the 1880s describe as a dish without bread. $gus264$),
    -- hamburger-american short 3
    ('f252c62a-96ee-4bf2-bf1b-263cdeb68fd0'::uuid,
     $gus264$A burger combines a panfried or grilled ground-meat patty, usually beef, with a sliced bun or bread roll, often adding lettuce, tomato, onion, pickles, bacon, chilis, ketchup, mustard, mayonnaise, or relish.$gus264$,
     $gus264$Several people are said to have invented the hamburger, but none of these claims is proven.$gus264$),
    -- goulash-hungarian short 1
    ('91894a16-195b-441c-8db2-0b9a834b123b'::uuid,
     $gus264$A Hungarian soup or stew of meat and vegetables seasoned with paprika and other spices. $gus264$,
     $gus264$A Hungarian soup of meat, onion, paprika and potatoes, often with small pieces of pasta called csipetke. $gus264$),
    -- goulash-hungarian short 2
    ('e1fec295-2522-46b7-a469-bdac7cbbd83c'::uuid,
     $gus264$The name derives from the Hungarian word gulyás, meaning 'herdsman'. $gus264$,
     $gus264$The name comes from gulyás, the Hungarian word for a cattle herdsman. $gus264$),
    -- goulash-hungarian short 3
    ('2faf198f-f3fa-4482-899e-a9d1a2797628'::uuid,
     $gus264$Goulash is a Hungarian meal of meat and vegetables seasoned with paprika and other spices. $gus264$,
     $gus264$Herdsmen cooked meat in a cauldron over an open fire; the soup is known by this name from the 1880s on. $gus264$),
    -- goulash-hungarian short 4
    ('c873d16a-7e1a-45e9-aea2-03bfc5ee8bb8'::uuid,
     $gus264$Common across Central Europe, it is a national dish and symbol of Hungary.$gus264$,
     $gus264$Outside Hungary, goulash is usually a thick stew.$gus264$);

  -- 2. THE DESCRIPTION COLUMNS. Some long texts have no sentence rows on
  --    live (has_sentences = false); there the column is the only copy.
  CREATE TEMP TABLE gus264_columns (
    dish_id uuid NOT NULL, field text NOT NULL, has_sentences boolean NOT NULL,
    old_text text NOT NULL, new_text text NOT NULL, PRIMARY KEY (dish_id, field)) ON COMMIT DROP;
  INSERT INTO gus264_columns VALUES
    -- ceviche-peruvian long
    ('7cd32cc0-b366-414e-ab2c-a766320c2d6f'::uuid, 'long', false,
     $gus264$Different versions of ceviche are part of the culinary cultures of various Latin American countries along the Pacific Ocean where each iteration is considered native, including Chile, Colombia, Costa Rica, Ecuador, El Salvador, Guatemala, Honduras, Mexico, Puerto Rico, Nicaragua, Panama, and Peru. Most notably, ceviche is considered the national dish of Peru and is recognized by UNESCO as an expression of Peruvian traditional cuisine and an Intangible Cultural Heritage of Humanity.$gus264$,
     $gus264$Ceviche is eaten in many countries of Latin America, and each has its own way of making it. The oldest texts found so far describe it in 19th-century Lima; researchers who looked for the dish in writings of the 16th, 17th and 18th centuries found no mention of it. In those early recipes the fish lay for hours in the juice of sour oranges. Today many cooks use lime and serve it within minutes. Lime juice does not kill the parasites that raw fish can carry, which is why food authorities recommend freezing the fish first. In 2023 UNESCO added the ceviche traditions of Peru to its heritage list.$gus264$),
    -- tagine-moroccan short
    ('3b521d38-14e7-41e4-8a67-269941745dd5'::uuid, 'short', true,
     $gus264$A slow-cooked North African stew named after the conical clay pot in which it is cooked. Combines meat (typically lamb or chicken) with vegetables, fruits, and warming spices. A Maghrebi stew named for its two-part clay pot, whose conical cover returns condensation so spiced meat, poultry, or fish braises with vegetables or fruit in minimal water.$gus264$,
     $gus264$A Moroccan stew that cooks slowly in a two-part clay pot. Meat, poultry or fish goes in with vegetables or fruit and little water, and the tall lid keeps the moisture in. In Morocco the word names both the pot and the stew; in early Arabic texts it also means a frying pan.$gus264$),
    -- tagine-moroccan long
    ('3b521d38-14e7-41e4-8a67-269941745dd5'::uuid, 'long', false,
     $gus264$The pot consists of two parts: a shallow, circular clay skillet and a tall cone- or dome-shaped cover. This cover captures and returns condensation during cooking, so the ingredients are braised with minimal water. The stew typically combines spiced meat, poultry or fish with vegetables or fruit. Tagine recipes include tajine zitoun, tajine mtewem, and tajine lham-lahlou.$gus264$,
     $gus264$The pot has two parts: a shallow, round clay pan and a tall lid shaped like a cone or a dome. The lid catches the steam and returns it to the food, so the dish needs little water.

The word is used far beyond Morocco. In Algeria, a phrasebook of 1847 explains it simply as “dish” and names an omelette and a tagine of meat with chestnuts and raisins. In Tunisia, a tagine is closer to a quiche.$gus264$),
    -- arroz-con-pollo short
    ('38287f48-3619-4e1b-84ed-77ccdd2a64dd'::uuid, 'short', true,
     $gus264$A Latin American rice-and-chicken dish in which rice is cooked with sofrito, stock, herbs, and vegetables around browned chicken pieces.$gus264$,
     $gus264$Rice and pieces of chicken cooked together, a dish of Spain, the Caribbean and Latin America. The oldest text found so far is a poem printed in Madrid in 1853, in which a hungry traveller asks for it at an inn. Each country has its own version: in Peru the rice is often green with coriander.$gus264$),
    -- nasi-campur-bali short
    ('afa8bdd2-25a1-5a81-9ee7-236c7fa1bffe'::uuid, 'short', true,
     $gus264$A Balinese rice plate featuring a small mound of white rice surrounded by several small portions: a meat or fish, vegetables, peanut sauce, fried shallots, shredded coconut, sambal, and a small portion of lawar. An Indonesian and Malay rice dish pairing a scoop of nasi putih with small portions of meats, vegetables, peanuts, eggs, and fried-shrimp krupuk. In Java, it is also called nasi rames or sega campur.$gus264$,
     $gus264$A Balinese plate of steamed rice with small portions of several side dishes, such as shredded chicken, sate lilit, egg, vegetables with coconut, fried peanuts and sambal. There is no fixed list: every stall makes its own choice. Nasi campur means “mixed rice”; in Java a similar plate is called nasi rames.$gus264$),
    -- nasi-campur-bali long
    ('afa8bdd2-25a1-5a81-9ee7-236c7fa1bffe'::uuid, 'long', true,
     $gus264$Nasi campur (Indonesian and Malay for "mixed rice"), also called nasi rames or sega campur in Java, is a single-scoop plate of nasi putih (white rice) accompanied by small portions of several other dishes, including meats, vegetables, peanuts, eggs, and fried-shrimp krupuk. The Balinese form, "nasi campur Bali", follows this template with a specifically Balinese choice of sides. The dish is a staple across Indonesia, Malaysia, Singapore, Brunei, and southern Thailand, and the Indonesian and Malay form is the most widely recognised name for the "mixed rice" plate across the region.$gus264$,
     $gus264$Nasi campur means “mixed rice” in Indonesian and Malay, and plates of this kind are eaten across Indonesia and in Malaysia. In Bali the side dishes are seasoned with basa genep, the island’s spice paste, and some stalls leave out pork on purpose, so that guests who do not eat it can eat there too. The Javanese name, sega rames, appears in a dictionary of 1901; the oldest advertisement found so far for nasi campur is from Bandung, in 1947.$gus264$),
    -- bir-pletok short
    ('097a1f0b-1fa7-4e03-b863-5b31807bf539'::uuid, 'short', false,
     $gus264$A non-alcoholic drink of Jakarta’s Betawi people, made with ginger, pandan leaves, boiled sappan wood, and lemongrass, and known as a “beer” despite containing no alcohol.$gus264$,
     $gus264$A red, spiced drink of Jakarta’s Betawi people, served cold or warm. Ginger, lemongrass and spices such as clove, cardamom, cinnamon and pepper are boiled together, and sappan wood gives the colour. It is called a beer, but it contains no alcohol.$gus264$),
    -- bir-pletok long
    ('097a1f0b-1fa7-4e03-b863-5b31807bf539'::uuid, 'long', false,
     $gus264$Pletok beer is made from several spices, namely ginger, pandan leaves, boiled sappan wood, and lemongrass.$gus264$,
     $gus264$Jakarta’s official description of 2017 lists water, sugar, cinnamon, ginger, lemongrass, clove, sappan wood, nutmeg, mace, pepper, cardamom, long pepper, makrut lime leaves, pandan leaves and salt.

Several stories explain the name. Pletok may be the sound of a cork, of cardamom pods bursting in the pot, or of a shaken bottle being opened. None of them is proven. Indonesia put the drink on its national heritage list in 2014.$gus264$),
    -- hamburger-american short
    ('3295bf34-bf16-43c7-a898-16ea2c321517'::uuid, 'short', true,
     $gus264$A sandwich consisting of a cooked ground-meat patty (usually beef) between two pieces of bread or a bun. The modern form is most associated with the United States. A burger combines a panfried or grilled ground-meat patty, usually beef, with a sliced bun or bread roll, often adding lettuce, tomato, onion, pickles, bacon, chilis, ketchup, mustard, mayonnaise, or relish.$gus264$,
     $gus264$A flat patty of minced meat, usually beef, fried or grilled and served hot in a sliced bun. Its name comes from the Hamburg steak, which American cookbooks of the 1880s describe as a dish without bread. Several people are said to have invented the hamburger, but none of these claims is proven.$gus264$),
    -- hamburger-american long
    ('3295bf34-bf16-43c7-a898-16ea2c321517'::uuid, 'long', false,
     $gus264$These patties are often served with lettuce, tomato, onion, pickles, bacon, or chilis, together in the bun or roll. The filling of the burger can be topped with condiments such as ketchup, mustard, mayonnaise, relish, or a "special sauce", often a variation of Thousand Island dressing. A burger with the patty topped with cheese is called a cheeseburger. Under some definitions, a hamburger is considered a sandwich.$gus264$,
     $gus264$In the 1880s one name stood for two dishes. A Chicago cookbook of 1883 chops the beef, shapes it into flat cakes and fries them. A Boston cookbook of 1884 pounds a whole slice of round steak, folds it around fried onions and broils it.

In 1896 a pie wagon in Bisbee, Arizona, offered hamburger sandwiches, and a year later one appears in a St. Louis police-court report. Today onion, lettuce, tomato, pickles, ketchup and mustard are common additions. With a slice of cheese it becomes a cheeseburger.$gus264$),
    -- goulash-hungarian short
    ('3ec1ea8c-a3e3-4b85-93dc-d36d2111980f'::uuid, 'short', true,
     $gus264$A Hungarian soup or stew of meat and vegetables seasoned with paprika and other spices. The name derives from the Hungarian word gulyás, meaning 'herdsman'. Goulash is a Hungarian meal of meat and vegetables seasoned with paprika and other spices. Common across Central Europe, it is a national dish and symbol of Hungary.$gus264$,
     $gus264$A Hungarian soup of meat, onion, paprika and potatoes, often with small pieces of pasta called csipetke. The name comes from gulyás, the Hungarian word for a cattle herdsman. Herdsmen cooked meat in a cauldron over an open fire; the soup is known by this name from the 1880s on. Outside Hungary, goulash is usually a thick stew.$gus264$),
    -- goulash-hungarian long
    ('3ec1ea8c-a3e3-4b85-93dc-d36d2111980f'::uuid, 'long', false,
     $gus264$Originating in Hungary, goulash is a common meal predominantly eaten in Central Europe but also in other parts of Europe. It is one of the national dishes of Hungary and a symbol of the country.$gus264$,
     $gus264$Several early descriptions have no paprika. In a poem of 1790 a herdsman seasons his cauldron of meat with pepper and onion and turns it with a single shake; a dictionary of 1831 names caraway, onion and pepper. But meat with paprika is recorded in Szeged as early as 1786, and during the 19th century paprika became a fixed part of the dish.

Vienna, more than Budapest, carried goulash through Europe. In 2017 Hungary added goulash soup to its national collection, the Hungarikums.$gus264$);

  -- 3. A text that is neither the old one nor the new one means that
  --    somebody edited it after this file was written. Then stop.
  IF (SELECT count(*) FROM gus264_sentences e JOIN public.description_sentences s
        ON s.id = e.id AND s.text IN (e.old_text, e.new_text)) <> 17 THEN
    RAISE EXCEPTION 'gus-264: a sentence is missing or holds a text I do not know';
  END IF;
  IF (SELECT count(*) FROM gus264_columns e JOIN public.dishes d ON d.id = e.dish_id
       WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END
             IN (e.old_text, e.new_text)) <> 12 THEN
    RAISE EXCEPTION 'gus-264: a description column holds a text I do not know';
  END IF;
  IF EXISTS (SELECT 1 FROM gus264_columns e
              WHERE e.has_sentences <> EXISTS (SELECT 1 FROM public.description_sentences s
                      WHERE s.dish_id = e.dish_id AND s.field::text = e.field AND s.locale = 'en')) THEN
    RAISE EXCEPTION 'gus-264: sentence rows have come or gone since this file was written';
  END IF;

  -- 4. THE WRITES. A second run finds the new texts and writes nothing.
  UPDATE public.description_sentences s SET text = e.new_text
    FROM gus264_sentences e WHERE s.id = e.id AND s.text = e.old_text;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes d SET short_description = e.new_text
    FROM gus264_columns e
   WHERE d.id = e.dish_id AND e.field = 'short' AND d.short_description = e.old_text;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.new_text
    FROM gus264_columns e
   WHERE d.id = e.dish_id AND e.field = 'long' AND d.long_description = e.old_text;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF NOT EXISTS (SELECT 1 FROM public.dish_dish_techniques
                  WHERE dish_id = c_ceviche AND value_id = c_curing) THEN
    RAISE EXCEPTION 'gus-264: ceviche-peruvian has no curing link -- it would be left without a technique';
  END IF;
  DELETE FROM public.dish_dish_techniques WHERE dish_id = c_ceviche AND value_id = c_boiling;
  GET DIAGNOSTICS v_link = ROW_COUNT;
  v_changed := v_changed + v_link;

  -- 5. The rebuild notice, only when this run changed something.
  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (SELECT dish_id FROM gus264_columns);
  END IF;
  RAISE NOTICE 'gus-264: % change(s) landed this run', v_changed;

  -- P1. Every sentence holds its new text, and none its old one.
  IF (SELECT count(*) FROM gus264_sentences e JOIN public.description_sentences s
        ON s.id = e.id AND s.text = e.new_text) <> 17 THEN
    RAISE EXCEPTION 'P1: a sentence does not hold its new text';
  END IF;
  v_passed := v_passed + 1;

  -- P2. Every description column holds its new text.
  IF (SELECT count(*) FROM gus264_columns e JOIN public.dishes d ON d.id = e.dish_id
       WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END = e.new_text) <> 12 THEN
    RAISE EXCEPTION 'P2: a description column does not hold its new text';
  END IF;
  v_passed := v_passed + 1;

  -- P3. Where a field has sentence rows, the column equals their sum.
  IF EXISTS (
       SELECT 1 FROM gus264_columns e JOIN public.dishes d ON d.id = e.dish_id
        WHERE e.has_sentences
          AND CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END
              IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position)
                                  FROM public.description_sentences s
                                 WHERE s.dish_id = e.dish_id AND s.field::text = e.field AND s.locale = 'en')) THEN
    RAISE EXCEPTION 'P3: a description column disagrees with its sentences';
  END IF;
  v_passed := v_passed + 1;

  -- P4. Ceviche is cured, not boiled.
  IF EXISTS (SELECT 1 FROM public.dish_dish_techniques WHERE dish_id = c_ceviche AND value_id = c_boiling)
     OR NOT EXISTS (SELECT 1 FROM public.dish_dish_techniques WHERE dish_id = c_ceviche AND value_id = c_curing) THEN
    RAISE EXCEPTION 'P4: the technique of ceviche-peruvian is wrong';
  END IF;
  v_passed := v_passed + 1;

  -- P5. No other sentence row changed, and none came or went.
  IF EXISTS (
       SELECT 1 FROM public.description_sentences n
         FULL JOIN gus264_before_sentences b ON b.id = n.id
        WHERE (n.id IS NULL OR b.id IS NULL
               OR n.dish_id IS DISTINCT FROM b.dish_id OR n.field IS DISTINCT FROM b.field
               OR n.locale IS DISTINCT FROM b.locale OR n.position IS DISTINCT FROM b.position
               OR (n.text IS DISTINCT FROM b.text
                   AND NOT EXISTS (SELECT 1 FROM gus264_sentences e WHERE e.id = n.id)))) THEN
    RAISE EXCEPTION 'P5: another sentence row changed';
  END IF;
  v_passed := v_passed + 1;

  -- P6. No other dish changed: outside these columns of these dishes,
  --     every dish row is the row it was.
  IF EXISTS (
       SELECT 1 FROM public.dishes n
         FULL JOIN gus264_before_dishes b ON b.id = n.id
        WHERE n.id IS NULL OR b.id IS NULL
           OR (to_jsonb(n) - 'short_description' - 'long_description' - 'updated_at')
              IS DISTINCT FROM (b.row - 'short_description' - 'long_description' - 'updated_at')
           OR (to_jsonb(n) IS DISTINCT FROM b.row
               AND NOT EXISTS (SELECT 1 FROM gus264_columns e WHERE e.dish_id = n.id))) THEN
    RAISE EXCEPTION 'P6: another dish, or another column, changed';
  END IF;
  v_passed := v_passed + 1;

  -- P7. The technique links moved by exactly the one that was removed.
  IF (SELECT count(*) FROM public.dish_dish_techniques) <> v_links_before - v_link THEN
    RAISE EXCEPTION 'P7: another technique link changed';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS264_WRONG_LIVE_TEXTS_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
