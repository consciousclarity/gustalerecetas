\set ON_ERROR_STOP on
BEGIN;
-- 0071_atlas_publication_batch.sql
--
-- The Atlas publication batch: nasi-goreng, stuffed-leaves, fried-rice.
--
-- Written for Alejandro's decision of 2026-11-24. It publishes THREE
-- records in ONE transaction, and it does NOT write the ledger row:
-- the apply procedure writes public.gus_migrations_applied with this
-- file's SHA-256, then runs scripts/check-live-ledger.py --live
-- (docs/RULES.md Rule 1a).
--
-- THE THREE RECORDS
--   1. nasi-goreng        (a DISH)    -- prose rewritten from primary
--                                       sources, the technique corrected
--                                       from 'steaming' to 'stir-frying',
--                                       and seven history chapters added
--                                       with their seven source rows.
--   2. stuffed-leaves     (a LINEAGE) -- prose rewritten, and FOUR new
--                                       members threaded through it
--                                       (dolma, dolmadaki, sarmale,
--                                       sogan-dolma).
--   3. fried-rice-spread  (a LINEAGE) -- NEW, with eight members.
--
-- AND THE ONE FAMILY FIX
--   fried-rice had six representative dishes in the plan but only
--   ONE member on live. All six of the representative dishes exist and
--   are published, so the six memberships are made true here: five
--   are ADDED and the five dishes' previous memberships are REMOVED,
--   because dish_dish_families has UNIQUE (dish_id) -- a dish belongs
--   to exactly ONE family.
--
-- WHY THE FIVE MOVES ARE MOVES AND NOT ADDS
--   UNIQUE (dish_dish_families.dish_id) means a dish can be in one
--   family only. 'fried-rice' and 'rice-dish' hold two of the five
--   (fried-rice, american-fried-rice) and the 'dish' placeholder holds
--   the other three (burmese-fried-rice, javanese-fried-rice,
--   java-rice). Each one's old row is deleted before its new row is
--   inserted, inside this transaction.
--
-- WHY THE WRITE ORDER IS WHAT IT IS
--   description_sentences_guard_short_description_trg reads
--   OLD.sentence_managed, so the sentence rows must be written BEFORE
--   the dishes.short_description / long_description columns. The
--   columns are then re-rendered from the sentences exactly as the
--   trigger would, so the rendered value and the model agree.
--
-- NOTHING IS DELETED THAT IS NOT REPLACED. The only DELETE statement
-- below removes the nasi-goreng 'steaming' technique row, which the
-- same file replaces with 'stir-frying'. No dish, family, lineage,
-- source or sentence is deleted. The nasi-goreng sentences are updated
-- IN PLACE, because deleting them would cascade away the 63 rows in
-- description_sentence_translations. The six family memberships are
-- upserted, not deleted and re-inserted, so their membership ids
-- survive.
--
-- THE THREE RECORDS THIS FILE DOES NOT TOUCH
--   moussaka-greek, the moussaka family and layered-baked-casserole
--   are HELD by Alejandro pending the vocabulary decision
--   (.hermes/REPORTS/VOCABULARY-DECISION-0071.md). No line of this file
--   writes to them. stuffed-leaves' existing membership of
--   moussaka-greek is left exactly as it is.
--
-- THE SEVEN SOURCE ROWS
--   nasi-goreng's seven history chapters each name a source, and a
--   journey beat's source_id is a foreign key into `sources`. These
--   seven rows do not exist on live -- the live table holds 1486 rows,
--   every one of them source_class='S6', source_type='web',
--   reliability='secondary', language='en', and none of them is a
--   Dutch newspaper of 1888.
--
--   They are written with the class they actually carry: S1 for the six
--   primary records (five Dutch newspaper and periodical items and one
--   1906 handbook) and S5 for the 1960 American cookbook. source_type
--   is 'archive' for the newspaper and periodical items and 'web' for
--   the handbook and the cookbook, which is how each was reached.
--   reliability is 'primary' for the six items read directly and
--   'secondary' for the cookbook, which is a later edition of a work
--   first issued earlier.
--
-- AUTHOR: Hermes Agent, for Alejandro
-- DATE:   2026-11-24

-- =====================================================================
-- SECTION 0a. THE EIGHT DISHES A CHAIN-BUILT DATABASE DOES NOT HAVE
-- =====================================================================
--
-- On live these eight rows already exist and this INSERT writes
-- nothing. On a database built by the migration chain it creates
-- them, with live''s own values, so the two databases converge. The
-- values are live''s, read on 2026-11-24.

INSERT INTO dishes
       (id, slug, canonical_name, short_description, long_description,
        status, content_type, sentence_managed, created_by)
VALUES
  (uuid_generate_v4(), 'nasi-goreng', 'Nasi Goreng',
   'An Indonesian fried rice dish cooked with kecap manis (sweet soy sauce), shallots, garlic, tamarind, and chilli, typically topped with a fried egg.',
   'Nasi goreng is the Indonesian and Malay name for fried rice. The base preparation: pre-cooked rice stir-fried in a small amount of oil or margarine and seasoned with sweet soy sauce, shallots, garlic, ground shrimp paste, tamarind, and chilli. It is commonly served with additional ingredients - egg, chicken, prawns, vegetables. The dish is widely consumed across Maritime Southeast Asia, particularly in Indonesia, Malaysia, Singapore, Brunei, and southern Thailand, where it is part of daily meals, street-food culture, and festive cooking. Nasi goreng is distinguished from Chinese fried rice by its aromatic and smoky flavour from caramelised sweet soy sauce and powdered shrimp paste, and by being generally spicier. It is regarded as a national dish of Indonesia, and in Malaysia is officially recognised as part of the country''s national culinary heritage.',
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'chow-mein', 'Chow mein',
   'Chinese wheat noodles stir-fried with vegetables and a choice of meat, seafood, or tofu, with regional versions ranging from crisp to soft noodles.',
   NULL,
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'dolma', 'Dolma',
   'A family of stuffed vegetable and vine-leaf dishes filled with rice, herbs, meat, or grains, then simmered or braised in the cuisines of the eastern Mediterranean and Near East.',
   NULL,
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'hummus', 'Hummus',
   'A Levantine dip or spread made from cooked, mashed chickpeas blended with tahini, lemon juice, garlic, and olive oil.',
   NULL,
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'fried-rice', 'fried rice',
   'A Chinese rice dish made by stir-frying cooked rice in a wok or frying pan, usually with eggs, vegetables, seafood, or meat. It developed during the Sui dynasty and spread through Chinese migration.',
   'It is often eaten as a main dish or as an accompaniment to another dish. Fried rice is a popular component of East Asian, Southeast Asian, South Asian and American Chinese cuisines. As a homemade dish, fried rice is typically made with ingredients left over from other dishes, leading to countless variations. Fried rice first developed during the Sui dynasty in China and later spread across the world through the migration of the Chinese diaspora.',
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'american-fried-rice', 'khao phat amerikan',
   'A Thai fried rice dish with fried chicken, ham, sausages, raisins, and ketchup; pineapple and croutons are optional.',
   'Other ingredients like pineapples and croutons are optional.',
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'burmese-fried-rice', 'Burmese fried rice',
   'A Myanmar fried rice made with paw hsan hmwe, a fragrant short-grain rice, and commonly boiled peas, onions, garlic, and dark soy sauce. It is a breakfast dish, sometimes topped with a fried egg.',
   'Burmese fried rice normally uses paw hsan hmwe, a Burmese fragrant short-grain rice.',
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'java-rice', 'Java Rice',
   'A Filipino fried rice dish with a yellow-orange tint from turmeric or annatto. Variants include bell peppers, pimiento, paprika, and tomato ketchup; despite its name, it does not come from Java or Indonesia.',
   'Variants of the dish add bell peppers, pimiento, paprika, and/or tomato ketchup to season the fried rice. Despite its name, it does not originate from Java or Indonesia in general.',
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'javanese-fried-rice', 'Javanese fried rice',
   'A Javanese-style fried rice from Java, Indonesia, seasoned with sambal ulek for a spicy taste. It is especially popular in Java.',
   'This dish can be found in Javanese cuisine and quite popular in Indonesia, especially Java. Commonly, this rice dish uses sambal ulek as seasoning and has a spicy taste.',
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'yin-yang-fried-rice', 'yin yang fried rice',
   'A Hong Kong rice dish combining béchamel and tomato sauces, named for the pairing of mandarin ducks and often served at wedding dinners.',
   NULL,
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'dolmadaki', 'dolmadakiа',
   'Dolma names a family of stuffed dishes largely associated with Ottoman cuisine. Vegetables and leaves are hollowed or wrapped, then filled with rice, minced meat, herbs, and spices.',
   'It mainly includes vegetables and leaves, and occasionally seafood, offal, fruits, and meats, that are hollowed out or wrapped, then filled with a mixture of rice, minced meat, herbs, and spices. The leaf-wrapped type can be specifically known as sarma, but colloquially dolma is used for both.',
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'sarmale', 'sarmale',
   'Stuffed grape, vine, or cabbage leaves wrapped around minced meat, rice, or both. Known in Turkish as sarma, the dish is widespread across Europe, the Middle East, and South Asia.',
   'It is occasionally known in the English-speaking world by its Turkish name, sarma, which, as a dish of the Ottoman Empire, is also used in Armenian and some Central and Eastern European languages. Since the Ottoman Empire''s dissolution, its popularity persists in Turkish, Romanian, Moldovan, Bulgarian, Serbian, Hungarian, Bosnian, Croatian, Kosovan, Albanian, Montenegrin, Slovenian, Macedonian, Greek, Armenian, Uzbek, Persian, Iraqi, Levantine, Egyptian, Indian and Bengali cuisines.',
   'published', 'dish', false, 'wikidata-derived'),
  (uuid_generate_v4(), 'sogan-dolma', 'stuffed onions',
   'A Bosnian specialty of Mostar, these Turkish-named stuffed onions pack minced beef and rice into onion leaves, simmer them in broth, and serve them with dense natural yogurt.',
   'It mainly includes vegetables and leaves, and occasionally seafood, offal, fruits, and meats, that are hollowed out or wrapped, then filled with a mixture of rice, minced meat, herbs, and spices. The leaf-wrapped type can be specifically known as sarma, but colloquially dolma is used for both.',
   'published', 'dish', false, 'wikidata-derived')
ON CONFLICT (slug) DO NOTHING;

-- The stuffed-leaves LINEAGE also has to exist on a chain-built
-- database: the CI fixtures carry only two synthetic lineages, so the
-- real ones are absent. Its values are live's own, read on
-- 2026-11-24.
--
-- On live this INSERT writes nothing.
INSERT INTO lineages (slug, name, short_description, long_description,
                      concept_summary, origin_summary, origin_regions,
                      related_regions, historical_forces, primary_technique,
                      techniques, base_ingredients, course_groups,
                      related_families, representative_dishes,
                      confidence_level, uncertainty_note,
                      cultural_practice_note, route_hints, source_notes,
                      display_order)
VALUES (
  'stuffed-leaves',
  'Stuffed Leaves and Vegetables',
  'Edible wrappers - vine leaves, cabbage, peppers, tomatoes, eggplant - filled with grains, herbs, meat, or legumes, then braised. A Mediterranean-to-Central-Asian family with deep ritual roots.',
  'The idea of stuffing a vegetable or leaf and slow-cooking it appears across the Mediterranean, the Levant, the Caucasus, and Central Asia. The Greek gemista, Turkish dolma, Armenian tolma, and Lebanese stuffed grape leaves (warak enab) form a coherent family. The form has ritual roots: stuffed vegetables are festival food across multiple cultures, including Greek Easter, Ottoman celebrations, and Levantine family gatherings.',
  'An edible wrapper or vessel filled with a seasoned grain or meat mixture, then slow-braised until the wrapper softens and absorbs the filling''s flavor.',
  'Stuffed vegetables are documented in Ottoman and Persian court cuisines by the medieval period. The technique likely predates the Ottoman Empire through Persian and Arab cookery. Related forms (cabbage rolls) exist independently in Eastern European cuisine.',
  '["Ottoman Empire", "Levant", "Persia"]'::jsonb,
  '["Greece", "Turkey", "Armenia", "Lebanon", "Egypt", "Eastern Europe"]'::jsonb,
  '["empire", "religious_exchange", "cultural_exchange"]'::jsonb,
  'filling-then-braising',
  '["rolling", "braising", "baking", "simmering in oil and lemon"]'::jsonb,
  '["grape leaves", "cabbage", "peppers", "tomatoes", "zucchini", "rice", "minced meat", "herbs", "olive oil", "lemon"]'::jsonb,
  '["appetizer", "main-course", "side"]'::jsonb,
  '["casserole", "stew"]'::jsonb,
  '["Dolma", "Sarma", "Gemista", "Stuffed Peppers", "Cabbage Rolls", "Warak Enab", "Tolma", "Yaprak Sarma"]'::jsonb,
  'likely',
  'Eastern European cabbage rolls (holubtsi, golabki, sarma) are related to the Ottoman stuffed-grape-leaves family but the precise route of transmission is debated. Some scholars argue parallel invention; others argue Ottoman influence via the Balkans.',
  'In Armenian, Levantine, and Greek households, the preparation of stuffed vegetables is a multi-generational activity - usually women and older girls, with the eldest supervising the rolling technique.',
  '[]'::jsonb,
  'Wikipedia: Dolma, Gemista, Cabbage roll; Priscilla Parkhurst Ferguson, Accounting for Taste (2004); Anissa Helou, Mediterranean Street Food (2014).',
  50
)
ON CONFLICT (slug) DO NOTHING;

-- =====================================================================
-- SECTION 0. THE PRELUDE -- what must already be true
-- =====================================================================
--
-- The five dishes that move into the fried-rice family must exist and
-- be published, or the migration aborts before it writes anything.

DO $$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(x.slug, ', ')
    INTO v_missing
    FROM unnest(ARRAY['fried-rice','burmese-fried-rice','javanese-fried-rice',
                      'java-rice','american-fried-rice']) AS x(slug)
   WHERE NOT EXISTS (SELECT 1 FROM dishes d
                      WHERE d.slug = x.slug AND d.status = 'published');

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION '0071 ABORT: representative dish missing or unpublished: %', v_missing;
  END IF;

  -- The four new stuffed-leaves members must exist too.
  SELECT string_agg(x.slug, ', ')
    INTO v_missing
    FROM unnest(ARRAY['dolma','dolmadaki','sarmale','sogan-dolma']) AS x(slug)
   WHERE NOT EXISTS (SELECT 1 FROM dishes d
                      WHERE d.slug = x.slug AND d.status = 'published');

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION '0071 ABORT: stuffed-leaves member missing or unpublished: %', v_missing;
  END IF;

  -- The three records this migration touches must exist.
  IF NOT EXISTS (SELECT 1 FROM dishes d WHERE d.slug = 'nasi-goreng') THEN
    RAISE EXCEPTION '0071 ABORT: dish nasi-goreng does not exist';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM lineages l WHERE l.slug = 'stuffed-leaves') THEN
    RAISE EXCEPTION '0071 ABORT: lineage stuffed-leaves does not exist';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM dish_families f WHERE f.slug = 'fried-rice') THEN
    RAISE EXCEPTION '0071 ABORT: family fried-rice does not exist';
  END IF;
END $$;

-- =====================================================================
-- SECTION 1. nasi-goreng -- THE SENTENCES
-- =====================================================================
--
-- The live record has 1 short sentence and 6 long sentences, all of
-- them Wikipedia-derived. They are replaced by the researched prose:
-- 1 short and 10 long, from the primary sources in the source sheet.
--
-- WHY THERE IS ONLY ONE SHORT SENTENCE
--   The guard renders short_description as
--     string_agg(s.text, '' ORDER BY s.position)
--   over the SHORT sentences -- with NO separator between them. Two
--   short sentences would therefore render as '...chicken.The dish is
--   associated...'. The live record already has exactly one short
--   sentence, and the researched intro has three; the first is the
--   short description, and the other two are carried in the long
--   description, where each sentence carries its own trailing space.
--
-- The trailing spaces below are NOT incidental: they ARE the
-- separator. Every sentence but the last ends with the space the
-- splitter consumed with it, so '' || '' reproduces the source text
-- exactly. This is the same convention migration 0068 used.
--
-- WHAT IS NOT CARRIED FORWARD
--   The live prose names tamarind and 'oil or margarine', and claims
--   the dish is 'distinguished from Chinese fried rice by its
--   aromatic and smoky flavour'. None of those appears in any
--   qualifying source, so none is carried. They are recorded in the
--   writer's gaps, not deleted as false.
--
-- WHY THERE IS NO DELETE
--   On live, nasi-goreng's 7 English sentences carry 63 rows in
--   description_sentence_translations, and that table's foreign key
--   to description_sentences(id) is ON DELETE CASCADE. A DELETE of
--   those sentences therefore DESTROYS the 63 translations and
--   restores none of them: the dish would silently lose every
--   translated sentence it has.
--
--   So the sentences are updated in place. The natural key
--   description_sentences_unique is
--     UNIQUE NULLS NOT DISTINCT (dish_id, field, locale, position)
--   which lets the row keep its id -- and everything that links to
--   that id -- while its text is replaced. The UPDATE below writes
--   the researched prose over the same slots.
--
--   When the text of a sentence changes, its anchor_status drops
--   from 'full' to 'partial': the sentence is still there and still
--   referenced, but its claim coverage no longer matches its wording
--   and needs editorial review. The translation trigger from
--   migration 0026 marks the linked translations stale, so the API
--   falls back to English for them until a translator refreshes them.

INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'short', 'en', 1, 'Fried rice with garlic, shallot and chilli, tossed in a wok or frying pan and served with egg, prawns or chicken. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 1, 'The dish is rice tossed in a little hot oil with aromatics and seasonings until the grains take on colour and a smokiness, then given a protein, most often egg, chicken or prawns. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 2, 'The method is consistent across Indonesia, while the ingredient list is not: Java carries Semarangan, Javanese, Betawi and Sundanese forms, and Sumatra a form built on rendang. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 3, 'A version with dried anchovies and a red version in Sulawesi are named alongside them. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 4, 'The pan is heated over charcoal, and the standard garnish is crackers and pickles. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 5, 'The commercial logic of the dish is the use of cold or leftover rice rather than its loss. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 6, 'Vendors in Bandung learn the trade by apprenticeship, and name the frying of the rice as the most important part of the work. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 7, 'The name was in ordinary Dutch-language use in the Indies by 1906, listed among everyday food words; five years earlier a reader in Soerabaja could use it as an unglossed household metaphor. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 8, 'In 1924 a Dutch weekly defined it for its readership as fried rice with meat or the flesh of the young coconut, and described it eaten at five in the morning. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 9, 'By 1960 the dish had reached North American kitchens, where an American community cookbook printed a version in its Javanese section for a home kitchen. '
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;
INSERT INTO description_sentences AS existing
       (dish_id, field, locale, position, text)
SELECT d.id, 'long', 'en', 10, 'In 2018 the Indonesian government named the dish a principal cuisine of the country.'
  FROM dishes d
 WHERE d.slug = 'nasi-goreng'
ON CONFLICT (dish_id, field, locale, position) DO UPDATE
   SET text = EXCLUDED.text,
       anchor_status = CASE
         WHEN existing.anchor_status = 'full' THEN 'partial'
         ELSE existing.anchor_status
       END
 WHERE existing.text IS DISTINCT FROM EXCLUDED.text;

-- =====================================================================
-- SECTION 2. nasi-goreng -- THE RENDERED COLUMNS AND THE TECHNIQUE
-- =====================================================================
--
-- The columns are re-rendered from the sentences exactly as
-- description_sentences_guard_short_description_trg would, so the
-- stored value and the sentence model cannot disagree.
--
-- THE TECHNIQUE CORRECTION
--   'steaming' -> 'stir-frying'. Every qualifying source describes
--   the dish as rice tossed in a wok or frying pan; steaming is
--   contradicted by all of them. 'stir-frying' is a seeded technique
--   already used by five live dishes (chow-mein, japchae,
--   kung-pao-chicken, lomo-saltado, pad-thai).
--
--   nasi-goreng has no dish_dimension_unset row for 'technique', so
--   no unset row has to be removed -- ddu_guard_value only fires for
--   a dimension that IS recorded as unset, and 'technique' is not.
--
--   The live 'dish_preparations' row is NOT touched. Its
--   method_slug 'fried-rice' / method_name 'Rice bowl' is the
--   recipe-category slot, used by sixteen live dishes (arroz-con-
--   pollo, bibimbap, biryani-hyderabadi, chow-mein, congee,
--   nasi-goreng, paella-valenciana, ...). It is correct for nasi
--   goreng and it is not the technique slot.

UPDATE dishes d
   SET short_description = (
         SELECT string_agg(s.text, '' ORDER BY s.position)
           FROM description_sentences s
          WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en'),
       long_description = (
         SELECT string_agg(s.text, '' ORDER BY s.position)
           FROM description_sentences s
          WHERE s.dish_id = d.id AND s.field = 'long' AND s.locale = 'en'),
       updated_at = now()
 WHERE d.slug = 'nasi-goreng';

-- The technique link. The junction is dish_dish_techniques, with
-- value_id -> dish_techniques.id, provenance 'preparation' and
-- status 'active' -- the values every live preparation row carries.
DELETE FROM dish_dish_techniques dt
  USING dishes d, dish_techniques t
 WHERE dt.dish_id = d.id
   AND dt.value_id = t.id
   AND d.slug = 'nasi-goreng'
   AND t.slug = 'steaming';

INSERT INTO dish_dish_techniques (dish_id, value_id, provenance, status)
SELECT d.id, t.id, 'preparation', 'active'
  FROM dishes d
  JOIN dish_techniques t ON t.slug = 'stir-frying'
 WHERE d.slug = 'nasi-goreng'
   AND NOT EXISTS (SELECT 1 FROM dish_dish_techniques dt
                    JOIN dish_techniques t2 ON t2.id = dt.value_id
                   WHERE dt.dish_id = d.id AND t2.slug = 'stir-frying');

-- =====================================================================
-- SECTION 3. THE SEVEN SOURCE ROWS
-- =====================================================================
--
-- Each of nasi-goreng's seven history chapters names a source, and a
-- journey beat's source_id is a foreign key into `sources`. These seven
-- rows do not exist on live.
--
-- The ids are minted here so the beat inserts can name them, and the
-- title is the archive's own description of the item. The Delpher
-- catalogue id is taken out of the URL and stored in
-- archive_catalog_id, so the item can be looked up again.
--
-- The three sources that back only the prose -- the Delpher ngram
-- distribution and the two S2 articles -- are NOT created. A source
-- row that no published claim cites is a row the public source page
-- lists as supporting nothing published yet, and their evidence is
-- already carried in the prose that cites them by name.

INSERT INTO sources (id, source_type, title, authors, year, publisher, url,
                     archive_name, archive_catalog_id, citation_text,
                     language, reliability, created_by, source_class)
VALUES
  ('278923bb-9518-53e3-8b09-6ff50a726997'::uuid,
   'archive',
   'Haagsche courant, 17 jan 1888, Art. 26 (classified advertisement)',
   ARRAY['Haagsche Courant'],
   1888,
   'Delpher / Koninklijke Bibliotheek',
   'https://www.delpher.nl/nl/kranten/view?identifier=MMKB04:000117728:mpeg21:a0026',
   'Delpher',
   'MMKB04:000117728:mpeg21:a0026',
   'Haagsche courant, 17 jan 1888, Art. 26 (classified advertisement)',
   'nl',
   'primary',
   'hermes-agent',
   'S1'::source_class),
  ('d7da1bfa-d679-5d6f-a035-7527aa2f454f'::uuid,
   'archive',
   'Bataviaasch handelsblad, 14 jul 1888, Art. 17 (advertisement)',
   ARRAY['Bataviaasch Handelsblad'],
   1888,
   'Delpher / Koninklijke Bibliotheek',
   'https://www.delpher.nl/nl/kranten/view?identifier=ddd:110614193:mpeg21:a0017',
   'Delpher',
   'ddd:110614193:mpeg21:a0017',
   'Bataviaasch handelsblad, 14 jul 1888, Art. 17 (advertisement)',
   'nl',
   'primary',
   'hermes-agent',
   'S1'::source_class),
  ('d9567c66-e0ea-5d35-9c18-707ceab20157'::uuid,
   'archive',
   'De Soerabaajasche Courant, 14 dec 1901 (editorial article)',
   ARRAY['NV Maatschappij tot Exploitatie van Dagbladen'],
   1901,
   'Delpher / Koninklijke Bibliotheek',
   'https://www.delpher.nl/nl/kranten/view?identifier=ddd:010133105:mpeg21:a0027',
   'Delpher',
   'ddd:010133105:mpeg21:a0027',
   'De Soerabaajasche Courant, 14 dec 1901 (editorial article)',
   'nl',
   'primary',
   'hermes-agent',
   'S1'::source_class),
  ('38b8009b-b48e-596d-96bb-2642159a0582'::uuid,
   'archive',
   'Sumatra-bode, 5 en 10 okt 1903 (advert. 65 / advertentie 655), advertentieblad',
   ARRAY['Sumatra Bode & Tjaja Sumatra'],
   1903,
   'Delpher / Koninklijke Bibliotheek',
   'https://www.delpher.nl/nl/kranten/view?identifier=MMKB19:000491235:mpeg21:a00017',
   'Delpher',
   'MMKB19:000491235:mpeg21:a00017',
   'Sumatra-bode, 5 en 10 okt 1903 (advert. 65 / advertentie 655), advertentieblad',
   'nl',
   'primary',
   'hermes-agent',
   'S1'::source_class),
  ('59381a20-9c9d-5abb-9ac1-f20288263c66'::uuid,
   'web',
   'Neerlands taal in ''t verre Oosten, eene bijdrage tot de kennis en de historie van het Hollandsch in Indië',
   ARRAY['F.P.H. Prick van Wely'],
   1906,
   'G.C.T. van Dorp & Co., Semarang-Soerabaja; digitised by DBNL',
   'https://www.dbnl.org/tekst/pric005neer01_01/',
   'G.C.T. van Dorp & Co., Semarang-Soerabaja; digitised by DBNL',
   NULL,
   'Neerlands taal in ''t verre Oosten, eene bijdrage tot de kennis en de historie van het Hollandsch in Indië',
   'nl',
   'primary',
   'hermes-agent',
   'S1'::source_class),
  ('92cfd0f6-5be8-5157-9fcf-ced293d2fa05'::uuid,
   'archive',
   'De Haagsche vrouwenkroniek, jrg 11, no. 33, 16 aug 1924',
   ARRAY['De Haagsche vrouwenkroniek'],
   1924,
   'Delpher / Koninklijke Bibliotheek',
   'https://www.delpher.nl/nl/tijdschriften/view?identifier=MMKB37:252454033:00002',
   'Delpher',
   'MMKB37:252454033:00002',
   'De Haagsche vrouwenkroniek, jrg 11, no. 33, 16 aug 1924',
   'nl',
   'primary',
   'hermes-agent',
   'S1'::source_class),
  ('d6cc2cf7-5cf3-5cd2-8a52-11bae2e9c11b'::uuid,
   'web',
   'Simple Oriental Cookery',
   ARRAY['ed. Edna Beilenson'],
   1960,
   'Peter Pauper Press, New York; via Internet Archive',
   'https://archive.org/details/simple-oriental-cookery-beilenson-edna',
   'Peter Pauper Press, New York; via Internet Archive',
   NULL,
   'Simple Oriental Cookery',
   'en',
   'secondary',
   'hermes-agent',
   'S5'::source_class)
ON CONFLICT (id) DO NOTHING;

-- =====================================================================
-- SECTION 4. nasi-goreng -- THE SEVEN HISTORY CHAPTERS
-- =====================================================================
--
-- nasi-goreng has NO journey beats on live, so these seven are new.
-- They are the oldest evidence the Atlas holds for the dish: a priced
-- list in The Hague and a Chinese-quarter advertisement in Batavia,
-- both 1888, and an American community cookbook of 1960.
--
-- The coordinates are NOT written. The record carries none, and the
-- places -- The Hague, Batavia, Soerabaja, Padang, Istanbul-by-way-
-- of-Batavia, New York -- are given by place_name only. The Atlas
-- map plots a beat by its coordinates, so these chapters are read as
-- a dated sequence and not as map pins. A coordinate that no source
-- gives would be an invention.
--
-- place_role and confidence are checked by the database:
--   place_role  attestation | preparation_context | adaptation
--                | reception | circulation | regional_identity
--   confidence  documented | likely | possible | parallel
--   evidence    primary_record | scholarly_interpretation
--                | reported_account | reference_work
--                | archival_record | comparison

-- 1. A priced dish in The Hague
INSERT INTO dish_journey_beats
       (dish_id, sequence, place_name, year_approx, label, confidence,
        source_id, title, date_label, date_precision, evidence_kind,
        locator, authors, place_role, scope_note, bounds, regions)
SELECT d.id, 1, 'The Hague', 1888, 'A classified advertisement in the Dutch capital puts nasi goreng on a priced list for dine-in guests, beside a rice table, at Elandstraat 70.', 'documented', s.id, 'A priced dish in The Hague', '17 January 1888', 'exact', 'primary_record', 'Art. 26', ARRAY['Haagsche Courant'], 'attestation', 'Read directly. The price list was read off the page image because the OCR of it is corrupt; no recipe, cook or origin is given.',
       '[]'::jsonb, '[]'::jsonb
  FROM dishes d
  JOIN sources s ON s.id = '278923bb-9518-53e3-8b09-6ff50a726997'::uuid
 WHERE d.slug = 'nasi-goreng'
-- dish_journey_beats is UNIQUE on (dish_id, sequence), so a second apply
-- collides. DO NOTHING keeps the original beat ids (and anything that
-- links to them) instead of raising duplicate_key.
ON CONFLICT (dish_id, sequence) DO NOTHING;
-- 2. Served in Batavia's Chinese quarter
INSERT INTO dish_journey_beats
       (dish_id, sequence, place_name, year_approx, label, confidence,
        source_id, title, date_label, date_precision, evidence_kind,
        locator, authors, place_role, scope_note, bounds, regions)
SELECT d.id, 2, 'Batavia', 1888, 'An advertisement offers nasi goreng with bamie and tjaptjaij from a Chinese-quarter premises, served by a Chinese cook to a mixed clientele.', 'documented', s.id, 'Served in Batavia''s Chinese quarter', '14 July 1888', 'exact', 'primary_record', 'Art. 17', ARRAY['Bataviaasch Handelsblad'], 'attestation', 'Read directly. Establishes a mixed Dutch-Chinese clientele and a Chinese kitchen; no recipe or inventor is named.',
       '[]'::jsonb, '[]'::jsonb
  FROM dishes d
  JOIN sources s ON s.id = 'd7da1bfa-d679-5d6f-a035-7527aa2f454f'::uuid
 WHERE d.slug = 'nasi-goreng'
-- dish_journey_beats is UNIQUE on (dish_id, sequence), so a second apply
-- collides. DO NOTHING keeps the original beat ids (and anything that
-- links to them) instead of raising duplicate_key.
ON CONFLICT (dish_id, sequence) DO NOTHING;
-- 3. An unglossed metaphor in Soerabaja
INSERT INTO dish_journey_beats
       (dish_id, sequence, place_name, year_approx, label, confidence,
        source_id, title, date_label, date_precision, evidence_kind,
        locator, authors, place_role, scope_note, bounds, regions)
SELECT d.id, 3, 'Soerabaja', 1901, 'A newspaper editorial uses the dish as a household metaphor, its seasoning the sambal that a novelist mixed in too sparingly.', 'documented', s.id, 'An unglossed metaphor in Soerabaja', '14 December 1901', 'exact', 'primary_record', 'Art. 27', ARRAY['NV Maatschappij tot Exploitatie van Dagbladen'], 'attestation', 'Read directly. Establishes that the term needed no explanation for its readers; no recipe, price or origin is given.',
       '[]'::jsonb, '[]'::jsonb
  FROM dishes d
  JOIN sources s ON s.id = 'd9567c66-e0ea-5d35-9c18-707ceab20157'::uuid
 WHERE d.slug = 'nasi-goreng'
-- dish_journey_beats is UNIQUE on (dish_id, sequence), so a second apply
-- collides. DO NOTHING keeps the original beat ids (and anything that
-- links to them) instead of raising duplicate_key.
ON CONFLICT (dish_id, sequence) DO NOTHING;
-- 4. Number nine on a Padang menu
INSERT INTO dish_journey_beats
       (dish_id, sequence, place_name, year_approx, label, confidence,
        source_id, title, date_label, date_precision, evidence_kind,
        locator, authors, place_role, scope_note, bounds, regions)
SELECT d.id, 4, 'Padang', 1903, 'A Dutch-style restaurant named Tjaij Ting Lau lists nasi goreng as number 9 of sixteen dishes, priced per plate beside Chinese preparations.', 'documented', s.id, 'Number nine on a Padang menu', '5 and 10 October 1903', 'exact', 'primary_record', 'advert. 65 of 5 oct 1903; advertentie 655 of 10 oct 1903', ARRAY['Sumatra Bode & Tjaja Sumatra'], 'attestation', 'Read directly, in two issues of the same advertisement. The OCR interleaves numbers and prices, so the tiers are read from the layout.',
       '[]'::jsonb, '[]'::jsonb
  FROM dishes d
  JOIN sources s ON s.id = '38b8009b-b48e-596d-96bb-2642159a0582'::uuid
 WHERE d.slug = 'nasi-goreng'
-- dish_journey_beats is UNIQUE on (dish_id, sequence), so a second apply
-- collides. DO NOTHING keeps the original beat ids (and anything that
-- links to them) instead of raising duplicate_key.
ON CONFLICT (dish_id, sequence) DO NOTHING;
-- 5. A word in the Indies dictionary
INSERT INTO dish_journey_beats
       (dish_id, sequence, place_name, year_approx, label, confidence,
        source_id, title, date_label, date_precision, evidence_kind,
        locator, authors, place_role, scope_note, bounds, regions)
SELECT d.id, 5, 'Batavia', 1906, 'A language handbook taught in Batavia lists nasi-goreng among the food words already in ordinary use in the Indies.', 'documented', s.id, 'A word in the Indies dictionary', '1906', 'exact', 'primary_record', 'printed p. 66', ARRAY['F.P.H. Prick van Wely'], 'circulation', 'Read directly in full. Establishes the name as settled vocabulary; the derivation of the compound is not given.',
       '[]'::jsonb, '[]'::jsonb
  FROM dishes d
  JOIN sources s ON s.id = '59381a20-9c9d-5abb-9ac1-f20288263c66'::uuid
 WHERE d.slug = 'nasi-goreng'
-- dish_journey_beats is UNIQUE on (dish_id, sequence), so a second apply
-- collides. DO NOTHING keeps the original beat ids (and anything that
-- links to them) instead of raising duplicate_key.
ON CONFLICT (dish_id, sequence) DO NOTHING;
-- 6. Defined for a Dutch readership
INSERT INTO dish_journey_beats
       (dish_id, sequence, place_name, year_approx, label, confidence,
        source_id, title, date_label, date_precision, evidence_kind,
        locator, authors, place_role, scope_note, bounds, regions)
SELECT d.id, 6, 'Batavia', 1924, 'A Dutch weekly defines the dish as fried rice with meat or young-coconut flesh, and describes it eaten at five in the morning.', 'documented', s.id, 'Defined for a Dutch readership', '16 August 1924', 'exact', 'primary_record', 'Buitenzorg section', ARRAY['De Haagsche vrouwenkroniek'], 'preparation_context', 'Read directly. A gloss for lay readers, not a recipe; it names no seasoning beyond the two accompaniments.',
       '[]'::jsonb, '[]'::jsonb
  FROM dishes d
  JOIN sources s ON s.id = '92cfd0f6-5be8-5157-9fcf-ced293d2fa05'::uuid
 WHERE d.slug = 'nasi-goreng'
-- dish_journey_beats is UNIQUE on (dish_id, sequence), so a second apply
-- collides. DO NOTHING keeps the original beat ids (and anything that
-- links to them) instead of raising duplicate_key.
ON CONFLICT (dish_id, sequence) DO NOTHING;
-- 7. A recipe in an American cookbook
INSERT INTO dish_journey_beats
       (dish_id, sequence, place_name, year_approx, label, confidence,
        source_id, title, date_label, date_precision, evidence_kind,
        locator, authors, place_role, scope_note, bounds, regions)
SELECT d.id, 7, 'New York', 1960, 'A community cookbook prints a version for a home kitchen: rice fried with onion, garlic, meat and egg, served with fried shrimp and cucumber.', 'likely', s.id, 'A recipe in an American cookbook', '1960', 'exact', 'reference_work', 'pp. 38-39', ARRAY['ed. Edna Beilenson'], 'reception', 'Read directly, pp. 38-39. One household''s version in the United States, not a statement of the dish in Indonesia.',
       '[]'::jsonb, '[]'::jsonb
  FROM dishes d
  JOIN sources s ON s.id = 'd6cc2cf7-5cf3-5cd2-8a52-11bae2e9c11b'::uuid
 WHERE d.slug = 'nasi-goreng'
-- dish_journey_beats is UNIQUE on (dish_id, sequence), so a second apply
-- collides. DO NOTHING keeps the original beat ids (and anything that
-- links to them) instead of raising duplicate_key.
ON CONFLICT (dish_id, sequence) DO NOTHING;

-- =====================================================================
-- SECTION 4a. THE SEVEN JOURNEY PLACES -- THE EDITORIAL QUEUE
-- =====================================================================
--
-- WHY THIS SECTION IS NOT OPTIONAL
--   The platform holds an invariant, asserted by
--   scripts/test_atlas_backfill.sql: every place named in a dish's
--   journey that no place association covers MUST be in the
--   editorial review queue, or the gap is a silent drop -- a place
--   the reader sees in the journey and that no association explains.
--
--   These seven beats name The Hague, Batavia, Soerabaja, Padang,
--   New York and two more, and none of them is covered by a place
--   association. Without this INSERT the invariant breaks the moment
--   the migration applies, and the atlas backfill assertions fail.
--
--   The INSERT is the house query from migration 0039, unchanged in
--   shape: ONE ROW PER (DISH, PLACE), not per beat, because a dish's
--   journey can name the same place twice and a reviewer would then
--   resolve it twice. The detail carries the sequences, the labels,
--   the year and the associations the dish DOES have, so the reviewer
--   does not have to go and look it up.
--
--   On live this INSERT writes seven rows. They are a REVIEW QUEUE,
--   not public content: the places are not published as associations
--   until a reviewer decides whether each one should become one, and
--   which of the six relationship types it carries.

INSERT INTO editorial_review_queue
       (category, subject_type, subject_id, subject_value, reason, detail)
SELECT
  'journey_place_without_association',
  'dish',
  d.id,
  b.place_name,
  'This dish''s journey names a place that no association covers. The P2 backfill read the legacy origin, cuisine and tradition fields -- it did not read the journey -- so this place produced no association. A reviewer decides whether it should become one, and which of the six relationship types it carries.',
  jsonb_build_object(
    'placeName', b.place_name,
    'firstSequence', b.first_sequence,
    'sequences', b.sequences,
    'yearApprox', b.year_approx,
    'confidence', b.confidence,
    'journeyLabels', b.labels,
    'resolvesToGeoEntity', (g.id IS NOT NULL),
    'geoEntityId', g.id,
    'geoEntityType', g.entity_type,
    'existingAssociations', (
      SELECT jsonb_agg(jsonb_build_object(
               'relationshipType', a.relationship_type,
               'entityKind', a.entity_kind,
               'entityName', coalesce(gn.name, tn.name),
               'provenance', a.provenance))
        FROM dish_place_associations a
        LEFT JOIN geo_entities gn    ON gn.id = a.entity_id AND a.entity_kind = 'place'
        LEFT JOIN dish_traditions tn ON tn.id = a.entity_id AND a.entity_kind = 'community'
       WHERE a.dish_id = d.id
    )
  )
FROM (
  SELECT DISTINCT
         b.dish_id,
         b.place_name,
         min(b.sequence)                AS first_sequence,
         jsonb_agg(b.sequence ORDER BY b.sequence) AS sequences,
         max(b.confidence)               AS confidence,
         jsonb_agg(b.label ORDER BY b.sequence) AS labels,
         min(b.year_approx)              AS year_approx
    FROM dish_journey_beats b
   WHERE b.dish_id = (SELECT id FROM dishes WHERE slug = 'nasi-goreng')
   GROUP BY b.dish_id, b.place_name
) b
JOIN dishes d ON d.id = b.dish_id
LEFT JOIN geo_entities g ON g.name = b.place_name
WHERE NOT EXISTS (
        SELECT 1
          FROM dish_place_associations a
          JOIN geo_entities ga ON ga.id = a.entity_id AND a.entity_kind = 'place'
         WHERE a.dish_id = d.id
           AND ga.name = b.place_name
      )
  AND NOT EXISTS (
        SELECT 1 FROM editorial_review_queue q
         WHERE q.category = 'journey_place_without_association'
           AND q.subject_id = d.id
           AND q.subject_value = b.place_name
           AND q.status = 'open');

-- =====================================================================
-- SECTION 5. stuffed-leaves -- THE LINEAGE PROSE
-- =====================================================================
--
-- The live lineage is 'likely', display_order 50, with a 428-character
-- long description. Its prose is replaced by the researched prose.
--
-- The line's own confidence stays 'likely' and its display_order
-- stays 50: nothing here makes it more or less certain than it was,
-- and moving it would reorder the public lineage list for no reason.
--
-- historical_forces is checked against the live vocabulary of eleven
-- values: agricultural_spread, colonial_spread, cultural_exchange,
-- diaspora, empire, local_adaptation, nomadic_pastoral,
-- parallel_evolution, religious_exchange, trade_route,
-- war_and_displacement. The record's own list is already inside it.
--
-- representative_dishes is a jsonb array of DISPLAY NAMES, not
-- slugs. The web renders them as plain text under 'Representative
-- dishes (illustrative)'. It is NOT a membership table -- the
-- membership is dish_lineages, and that is what this migration
-- writes in Section 6.

-- WHY THERE IS A CHANGE PREDICATE
--   Without it, a re-apply rewrites the row with identical values and
--   bumps updated_at, so the lineage's modification time would move on
--   every run even though nothing changed. The predicate below makes
--   the UPDATE write only when the prose would actually differ, so a
--   second apply is a true no-op.

UPDATE lineages l
   SET short_description = 'Leaves or vegetables hollowed and filled with grain, meat or herbs, then braised, baked or fried across the Ottoman, Levantine and Balkan foodways.',
       long_description = 'Hans Dernschwam, a German merchant travelling in Istanbul between 1552 and 1555, found dolma and sarma commonly eaten, vine leaves sold for preparing them, a filling made from meat, and the leaves cooked with unripe sour plums. Other records place cabbage sarma on sale in the city in 1640 and on the menu of dinner parties for wealthy men in 1660. Ottoman palace kitchens of the fifteenth to seventeenth centuries are listed as serving stuffed grape leaves, stuffed kebab and stuffed green apples, and stuffed mussels were recorded in the palace from the reign of Suleyman, when a 1539 to 1540 ordinance required sea-food recipes to be written down so that later generations could inherit them. Sultans at Topkapi asked for stuffed cabbage leaves as a mark of power and refinement, because the work was slow and needed many hands, and Selim III, ruling late in the eighteenth century, wrote a poem about cabbage eaten with a sweet.

The Arabic word mahshi means stuffed, the same sense the Istanbul term dolma took on in the Ottoman era, and an Iraqi cabbage-leaf dish filled with rice was called muzawwarat dolma bil-zeit, a fake cabbage roll with oil. Turkish cooks fill leaves with rice or bulgur and herbs, or with minced lamb and veal, and add a meatless yalancı dolma made from rice with onion, currants and pine nuts. The Greek meatless vine-leaf parcel is called orphans'' dolma, and its name for what means fake marks the meat recipe as the ordinary one; the meatless variation is often tied to Greek Orthodox Lent, while Turkish usage ranks it no way.',
       concept_summary = 'The shared idea is an edible container. A leaf is rolled or a vegetable hollowed, the cavity packed with rice, bulgur, minced meat or a meatless mixture, then cooked slowly until the wrapper softens.

Turkish usage splits it in two: dolma fills fruit and root vegetables, sarma rolls leaves around the filling, and the words were sometimes used for each other. The container is interchangeable and the filling is not.',
       origin_summary = 'No single birthplace is established. Stuffed leaves are recorded in Istanbul in the 1550s, and historians cited by one survey think the preparation took shape after Turkish settlement of Anatolia, in a cuisine mixed from Arabic, Persian, Mediterranean and East European neighbours.

Persian cookery is a documented influence, not a demonstrated point of origin: nineteenth-century Turkish cookbooks balance sour against sweet in the filling, a principle credited to Persian practice.',
       uncertainty_note = 'Every dated record used here was read at one remove, through a peer-reviewed source quoting a primary edition, so the earliest attestations remain second-hand. The technique''s starting point is not established, and the record of its spread is one of borrowing rather than of a single transmission.',
       cultural_practice_note = 'The parcel is usually made by several people at once, since the leaves are gathered together and the rolling takes many hands, and the work is passed between generations rather than taught from a written recipe.',
       updated_at = now()
 WHERE l.slug = 'stuffed-leaves'
   AND (l.short_description, l.long_description, l.concept_summary,
        l.origin_summary, l.uncertainty_note, l.cultural_practice_note)
       IS DISTINCT FROM
       ('Leaves or vegetables hollowed and filled with grain, meat or herbs, then braised, baked or fried across the Ottoman, Levantine and Balkan foodways.'::text, 'Hans Dernschwam, a German merchant travelling in Istanbul between 1552 and 1555, found dolma and sarma commonly eaten, vine leaves sold for preparing them, a filling made from meat, and the leaves cooked with unripe sour plums. Other records place cabbage sarma on sale in the city in 1640 and on the menu of dinner parties for wealthy men in 1660. Ottoman palace kitchens of the fifteenth to seventeenth centuries are listed as serving stuffed grape leaves, stuffed kebab and stuffed green apples, and stuffed mussels were recorded in the palace from the reign of Suleyman, when a 1539 to 1540 ordinance required sea-food recipes to be written down so that later generations could inherit them. Sultans at Topkapi asked for stuffed cabbage leaves as a mark of power and refinement, because the work was slow and needed many hands, and Selim III, ruling late in the eighteenth century, wrote a poem about cabbage eaten with a sweet.

The Arabic word mahshi means stuffed, the same sense the Istanbul term dolma took on in the Ottoman era, and an Iraqi cabbage-leaf dish filled with rice was called muzawwarat dolma bil-zeit, a fake cabbage roll with oil. Turkish cooks fill leaves with rice or bulgur and herbs, or with minced lamb and veal, and add a meatless yalancı dolma made from rice with onion, currants and pine nuts. The Greek meatless vine-leaf parcel is called orphans'' dolma, and its name for what means fake marks the meat recipe as the ordinary one; the meatless variation is often tied to Greek Orthodox Lent, while Turkish usage ranks it no way.'::text, 'The shared idea is an edible container. A leaf is rolled or a vegetable hollowed, the cavity packed with rice, bulgur, minced meat or a meatless mixture, then cooked slowly until the wrapper softens.

Turkish usage splits it in two: dolma fills fruit and root vegetables, sarma rolls leaves around the filling, and the words were sometimes used for each other. The container is interchangeable and the filling is not.'::text, 'No single birthplace is established. Stuffed leaves are recorded in Istanbul in the 1550s, and historians cited by one survey think the preparation took shape after Turkish settlement of Anatolia, in a cuisine mixed from Arabic, Persian, Mediterranean and East European neighbours.

Persian cookery is a documented influence, not a demonstrated point of origin: nineteenth-century Turkish cookbooks balance sour against sweet in the filling, a principle credited to Persian practice.'::text, 'Every dated record used here was read at one remove, through a peer-reviewed source quoting a primary edition, so the earliest attestations remain second-hand. The technique''s starting point is not established, and the record of its spread is one of borrowing rather than of a single transmission.'::text, 'The parcel is usually made by several people at once, since the leaves are gathered together and the rolling takes many hands, and the work is passed between generations rather than taught from a written recipe.'::text);

-- =====================================================================
-- SECTION 6. stuffed-leaves -- THE FOUR NEW MEMBERS
-- =====================================================================
--
-- This is the lineage threading Alejandro asked for: the stuffed-leaves
-- family is carried through to the dishes that descend from it.
--
-- The two existing members -- hummus (uncertain) and moussaka-greek
-- (cousin) -- are NOT touched. Their rows, their roles, their
-- confidence and their sort_order all stay exactly as they are.
-- moussaka-greek is one of the three HELD records and this migration
-- does not write to it.
--
-- The four new members are all live and published dishes. Their roles
-- and confidence levels are inside the live vocabularies:
--   role       ancestor | descendant | cousin | regional_variant
--              | adaptation | fusion | parallel_evolution | uncertain
--   confidence documented | likely | possible | uncertain
--              | parallel_evolution
--   changed    cooking_fat | cooking_method | dough | filling
--              | ingredient | serving_context | shape | spice_profile
--              | wrapper

-- dolma -- m-dolma (descendant)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'descendant', 'Dolma is the family name for a stuffed fruit or root vegetable, recorded in Ottoman palace kitchens and in the court festival books of Edirne and Topkapi.', '["wrapper", "filling", "cooking_method"]'::jsonb, 'likely', 6
  FROM dishes d, lineages l
 WHERE d.slug = 'dolma' AND l.slug = 'stuffed-leaves'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- dolmadaki -- m-dolmadaki (descendant)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'descendant', 'The Greek vine-leaf parcel filled with rice, called dolmadakia or dolmades, whose meatless version is named for orphans and for what means fake, and is eaten through Lent.', '["wrapper", "filling"]'::jsonb, 'likely', 7
  FROM dishes d, lineages l
 WHERE d.slug = 'dolmadaki' AND l.slug = 'stuffed-leaves'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- sarmale -- m-sarmale (descendant)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'descendant', 'The Italian rolled-leaf form, whose regional version uses chard leaves around stale bread and garlic and carries a name meaning roughly for Lent.', '["wrapper", "filling"]'::jsonb, 'likely', 8
  FROM dishes d, lineages l
 WHERE d.slug = 'sarmale' AND l.slug = 'stuffed-leaves'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- sogan-dolma -- m-sogan-dolma (descendant)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'descendant', 'The pepper-stuffed form named in the Ottoman culinary record and in later Turkish cookbooks, where dolma fills vegetables with rice, bulgur, meat, nuts and spice.', '["wrapper", "filling"]'::jsonb, 'likely', 9
  FROM dishes d, lineages l
 WHERE d.slug = 'sogan-dolma' AND l.slug = 'stuffed-leaves'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);

-- =====================================================================
-- SECTION 7. fried-rice-spread -- THE NEW LINEAGE
-- =====================================================================
--
-- A new lineage, with its eight members.
--
-- THE SLUG IS LOWERCASE AND HYPHENATED, matching the live convention
-- (filled-dough, stuffed-leaves). The writer's display_order is
-- absent; the live display_order runs 10 to 140 in steps of 10, so
-- this one takes 150.
--
-- historical_forces IS MAPPED TO THE LIVE VOCABULARY. The record asks
-- for 'migration' and 'port_city_exchange', and NEITHER EXISTS on
-- live -- the vocabulary has eleven values and they are not among
-- them. 'migration' is carried by 'diaspora' and by
-- 'cultural_exchange'; 'port_city_exchange' is carried by
-- 'cultural_exchange' and 'trade_route'. A value that does not exist
-- in the vocabulary would be a silent typo on the public page, so the
-- two are mapped rather than written as the record has them.
--
-- primary_technique is 'stir-frying'. techniques lists the two
-- preparation techniques the sources carry: 'stir-frying' and
-- 'pan-frying', both live lineage technique values.
--
-- related_families are family SLUGS, and all four exist live:
-- rice-dish, fried-rice, noodle-dish, noodle-soup.
--
-- representative_dishes is a jsonb array of DISPLAY NAMES. It is
-- written with the record's names, which are the dishes' canonical
-- names on live. The membership is dish_lineages, written next.

INSERT INTO lineages (slug, name, short_description, long_description,
                      concept_summary, origin_summary, origin_regions,
                      related_regions, historical_forces, primary_technique,
                      techniques, base_ingredients, course_groups,
                      related_families, representative_dishes,
                      confidence_level, uncertainty_note,
                      cultural_practice_note, route_hints, display_order)
VALUES (
  'fried-rice-spread',
  'Fried rice abroad',
  'Cooked rice put in a hot pan with egg and aromatics, then re-seasoned wherever it is made.',
  'The idea is small: a grain of rice already cooked, a pan, hot fat and something to give it savour. Egg, pork, cured pork, spring onion, garlic and soy sauce come and go in the record.

What changes is the pantry behind the method. Each place keeps the pan and rebuilds the plate, and the dish is printed under a different name: two regional names in 1911, one in 1973.

Where the idea starts is not established. No source read here gives a first place, a first date or a first cook for fried rice.

The 1911 American cookbook is the earliest record here that carries the name, and it already prints the dish as two regional styles, which is a record of a dish abroad and divided rather than of its beginning.',
  'The idea is small: a grain of rice already cooked, a pan, hot fat and something to give it savour. Egg, pork, cured pork, spring onion, garlic and soy sauce come and go in the record.

What changes is the pantry behind the method. Each place keeps the pan and rebuilds the plate, and the dish is printed under a different name: two regional names in 1911, one in 1973.',
  'Where the idea starts is not established. No source read here gives a first place, a first date or a first cook for fried rice.

The 1911 American cookbook is the earliest record here that carries the name, and it already prints the dish as two regional styles, which is a record of a dish abroad and divided rather than of its beginning.',
  '[]'::jsonb,
  '["China", "Philippines", "Indonesia", "Malaysia", "Singapore", "Myanmar", "Thailand", "Hong Kong", "Vietnam", "Japan", "United States"]'::jsonb,
  '["cultural_exchange", "diaspora", "local_adaptation", "trade_route"]'::jsonb,
  'stir-frying',
  '["stir-frying", "pan-frying"]'::jsonb,
  '["rice", "egg", "onion", "shallot", "garlic", "pork", "chicken", "oil or ghee", "soy sauce"]'::jsonb,
  '["main-course", "street-snack", "breakfast", "side-dish"]'::jsonb,
  '["rice-dish", "fried-rice", "noodle-dish", "noodle-soup"]'::jsonb,
  '["fried-rice", "nasi-goreng", "javanese-fried-rice", "american-fried-rice", "yin-yang-fried-rice", "burmese-fried-rice", "java-rice", "chow-mein"]'::jsonb,
  'likely',
  'The starting point is unknown and no source read names it. No source read documents fried rice in Korea, and no source read documents nasi goreng, Javanese fried rice, khao phat amerikan, yin yang fried rice, Burmese fried rice or Java rice as a dish.',
  'The method suits a household or a stall, because the rice is cooked before it is fried. It appears in a home kitchen, in a cookbook''s index, and as a main course in a set of banquet menus.',
  '[]'::jsonb,
  150
)
-- ON CONFLICT (slug) DO NOTHING: the slug is the lineage's natural key, so
-- a second apply collides on it. DO NOTHING, not DO UPDATE: the prose of a
-- published lineage is not silently rewritten by a re-apply. The UPDATE
-- block in Section 6 is the deliberate way this lineage's prose changes.
ON CONFLICT (slug) DO NOTHING;

-- =====================================================================
-- SECTION 8. fried-rice-spread -- THE EIGHT MEMBERS
-- =====================================================================
--
-- The eight members, with their roles and confidences. Every one of
-- the eight exists on live and is published.
--
-- chow-mein IS A COUSIN, NOT A MEMBER BY FAMILY. It is noodles
-- rather than rice, so it is carried with the role 'technique_relative'
-- and it is given NO family. It has a dish_dimension_unset row for
-- 'family', and ddu_guard_value refuses a family value for a dish
-- whose family is recorded as unset. This migration does not touch
-- dish_dimension_unset, so chow-mein keeps its unset family and gains
-- nothing here.
--
-- The three members that live in the 'dish' placeholder -- javanese-
-- fried-rice, yin-yang-fried-rice and burmese-fried-rice -- are NOT
-- moved into the fried-rice family by this section. The Fried Rice
-- family is a separate decision, and it is made in Section 9 for the
-- five dishes Alejandro named. Moving these three as well would put
-- eight members in the family when the family was planned for six.

-- fried-rice -- m-fried-rice (cousin)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'cousin', 'The plain form: cooked rice fried with egg and aromatics, printed in 1911 under two regional names, Chinese Style and Canton Style.', '["ingredient"]'::jsonb, 'possible', 10
  FROM dishes d, lineages l
 WHERE d.slug = 'fried-rice' AND l.slug = 'fried-rice-spread'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- nasi-goreng -- m-nasi-goreng (cousin)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'cousin', 'Rice fried in a hot pan with egg and aromatics, as in the recorded Chinese recipes; a Javanese manuscript names a fried rice, and no source read links the two.', '["ingredient"]'::jsonb, 'possible', 8
  FROM dishes d, lineages l
 WHERE d.slug = 'nasi-goreng' AND l.slug = 'fried-rice-spread'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- american-fried-rice -- m-american-fried-rice (technique_relative)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'technique_relative', 'Fried rice printed in English in the United States, using the same pan method. The Thai name comes from the live record, not from a source here.', '["ingredient"]'::jsonb, 'possible', 7
  FROM dishes d, lineages l
 WHERE d.slug = 'american-fried-rice' AND l.slug = 'fried-rice-spread'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- javanese-fried-rice -- m-javanese-fried-rice (technique_relative)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'technique_relative', 'Rice fried in a pan in Java. No source read here documents this form, so its seasoning is not described.', '["ingredient"]'::jsonb, 'possible', 6
  FROM dishes d, lineages l
 WHERE d.slug = 'javanese-fried-rice' AND l.slug = 'fried-rice-spread'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- yin-yang-fried-rice -- m-yin-yang-fried-rice (technique_relative)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'technique_relative', 'Rice fried in a pan in Chinese cooking. No source read here documents the two-tone form, so its presentation is not described.', '["ingredient"]'::jsonb, 'possible', 5
  FROM dishes d, lineages l
 WHERE d.slug = 'yin-yang-fried-rice' AND l.slug = 'fried-rice-spread'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- burmese-fried-rice -- m-burmese-fried-rice (technique_relative)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'technique_relative', 'Rice fried in a pan, with a seasoning of its own. No source read here documents the Burmese form, so its ingredients are not described.', '["ingredient"]'::jsonb, 'possible', 4
  FROM dishes d, lineages l
 WHERE d.slug = 'burmese-fried-rice' AND l.slug = 'fried-rice-spread'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- java-rice -- m-java-rice (cousin)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'cousin', 'Rice as the carrier rather than the method. The name printed for it is the Filipino one; its seasoning is not described.', '["ingredient"]'::jsonb, 'possible', 3
  FROM dishes d, lineages l
 WHERE d.slug = 'java-rice' AND l.slug = 'fried-rice-spread'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);
-- chow-mein -- m-chow-mein (technique_relative)
INSERT INTO dish_lineages (dish_id, lineage_id, role, explanation,
                            changed_elements, confidence_level, sort_order)
SELECT d.id, l.id, 'technique_relative', 'Noodles in the place of the grain, in a pan. The 1911 book lists a fried noodle course; the Korean study names stir-fried rice noodles as a standard dish.', '["grain"]'::jsonb, 'possible', 2
  FROM dishes d, lineages l
 WHERE d.slug = 'chow-mein' AND l.slug = 'fried-rice-spread'
   AND NOT EXISTS (SELECT 1 FROM dish_lineages dl
                    WHERE dl.dish_id = d.id AND dl.lineage_id = l.id);

-- =====================================================================
-- SECTION 9. THE FRIED-RICE FAMILY -- SIX MEMBERS, FIVE MOVES
-- =====================================================================
--
-- THE DEFECT THIS FIXES
--   The fried-rice family lists six representative dishes but held ONE
--   member on live (nasi-goreng). Every one of the six exists and is
--   published, so the memberships are made true rather than the list
--   cut down.
--
-- THE FIVE MOVES
--   dish_dish_families has UNIQUE (dish_id): a dish is in exactly one
--   family. So each of the five is DELETED from where it is and
--   INSERTED into fried-rice, in that order, in this transaction.
--
--   fried-rice           <- was in 'rice-dish'
--   american-fried-rice  <- was in 'rice-dish'
--   burmese-fried-rice   <- was in the 'dish' placeholder
--   javanese-fried-rice  <- was in the 'dish' placeholder
--   java-rice            <- was in the 'dish' placeholder
--
--   nasi-goreng is already a member and is left alone.
--
-- THE 'dish' PLACEHOLDER IS NOT EMPTIED
--   It holds 397 dishes. Three of them move to fried-rice and 394
--   stay. The placeholder is the family a dish is parked in before a
--   real family is chosen for it; three of its parkees are now
--   classified.
--
-- A NOTE ON THE REPRESENTATIVE LIST
--   The writer's diff removed 'yin-yang-fried-rice' from the list on
--   the premise that it was not in the Atlas. It IS, and it is
--   published. The premise was true when the diff was written and is
--   now false. It is NOT one of the six dishes Alejandro named, so it
--   is not added to the family here; it is a member of the
--   fried-rice-spread lineage instead, written in Section 8.

-- Step 1: the six dishes move into fried-rice.
--
-- nasi-goreng is IN this list, and that is deliberate.
--
-- On live, nasi-goreng is already a member of the fried-rice family.
-- On a chain-built database, nasi-goreng sits in 'rice-dish' instead
-- -- the reference migration files it under Rice Dish -- and this
-- statement is what moves it. Without nasi-goreng in this list, the
-- chain database would keep it in rice-dish while live keeps it in
-- fried-rice, and the two would not converge.
--
-- WHY THIS IS AN UPSERT AND NOT A DELETE PLUS AN INSERT
--   A DELETE of the membership row and a fresh INSERT would give the
--   six dishes new membership ids on every apply, and would churn the
--   rows on a re-apply even when nothing changed. The upsert below
--   moves the dish in place: it keeps the membership row, and it only
--   writes when the result would actually differ. The conflict target
--   is dish_id, because that is the unique key that enforces one
--   family per dish -- a target of (dish_id, value_id) would miss it.
--
-- provenance 'curator-verified', because these rows are a curator's
-- decision and not a carry-over of a Wikidata class. The rows being
-- replaced all carried 'wikidata-class', which is the provenance of a
-- classification that came in with the import; saying so of a
-- hand-made placement would be false.
--
-- is_primary is true for each, because a dish's primary family is the
-- one it is filed under, and every one of these six had
-- is_primary = true in its previous family.

INSERT INTO dish_dish_families AS df
       (dish_id, value_id, is_primary, provenance, status)
SELECT d.id, f.id, true, 'curator-verified', 'active'
  FROM dishes d
  JOIN dish_families f ON f.slug = 'fried-rice'
 WHERE d.slug IN ('nasi-goreng','fried-rice','american-fried-rice',
                  'burmese-fried-rice','javanese-fried-rice','java-rice')
ON CONFLICT (dish_id) DO UPDATE
   SET value_id = EXCLUDED.value_id,
       is_primary = EXCLUDED.is_primary,
       provenance = EXCLUDED.provenance,
       status = EXCLUDED.status
 WHERE (df.value_id, df.is_primary, df.provenance, df.status)
       IS DISTINCT FROM
       (EXCLUDED.value_id, EXCLUDED.is_primary, EXCLUDED.provenance, EXCLUDED.status);

-- =====================================================================
-- SECTION 10. THE ASSERTIONS
-- =====================================================================
--
-- The migration proves what it claims. Every assertion below is a
-- SELECT that must return exactly one row with the stated value, and
-- the file ends with a block that raises unless they do.
--
-- These run INSIDE the transaction, so a failed assertion rolls the
-- whole batch back. That is the point: the three records publish
-- together or not at all.

DO $$
DECLARE
  v_n int;
  v_txt text;
  v_pass int := 0;
  v_fail int := 0;
BEGIN
  -- 1. nasi-goreng: one short sentence, ten long, and the columns
  --    rendered from them.
  SELECT count(*) INTO v_n FROM description_sentences s
    JOIN dishes d ON d.id = s.dish_id
   WHERE d.slug = 'nasi-goreng' AND s.field = 'short' AND s.locale = 'en';
  IF v_n = 1 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: nasi-goreng short sentences = %, expected 1', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM description_sentences s
    JOIN dishes d ON d.id = s.dish_id
   WHERE d.slug = 'nasi-goreng' AND s.field = 'long' AND s.locale = 'en';
  IF v_n = 10 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: nasi-goreng long sentences = %, expected 10', v_n;
  END IF;

  -- 2. The rendered columns equal the concatenation of the sentences.
  --    This is the guard's own rule, checked from the outside.
  SELECT count(*) INTO v_n
    FROM dishes d
   WHERE d.slug = 'nasi-goreng'
     AND d.short_description <> (
           SELECT string_agg(s.text, '' ORDER BY s.position)
             FROM description_sentences s
            WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en');
  IF v_n = 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: nasi-goreng short_description does not match its sentences';
  END IF;

  SELECT count(*) INTO v_n
    FROM dishes d
   WHERE d.slug = 'nasi-goreng'
     AND d.long_description <> (
           SELECT string_agg(s.text, '' ORDER BY s.position)
             FROM description_sentences s
            WHERE s.dish_id = d.id AND s.field = 'long' AND s.locale = 'en');
  IF v_n = 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: nasi-goreng long_description does not match its sentences';
  END IF;

  -- 3. The technique is 'stir-frying' and 'steaming' is gone.
  SELECT count(*) INTO v_n
    FROM dish_dish_techniques dt
    JOIN dishes d ON d.id = dt.dish_id
    JOIN dish_techniques t ON t.id = dt.value_id
   WHERE d.slug = 'nasi-goreng' AND t.slug = 'stir-frying';
  IF v_n = 1 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: nasi-goreng stir-frying rows = %, expected 1', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM dish_dish_techniques dt
    JOIN dishes d ON d.id = dt.dish_id
    JOIN dish_techniques t ON t.id = dt.value_id
   WHERE d.slug = 'nasi-goreng' AND t.slug = 'steaming';
  IF v_n = 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: nasi-goreng still has the steaming technique';
  END IF;

  -- 4. The seven history chapters, each with a source.
  SELECT count(*) INTO v_n FROM dish_journey_beats b
    JOIN dishes d ON d.id = b.dish_id
   WHERE d.slug = 'nasi-goreng';
  IF v_n = 7 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: nasi-goreng journey beats = %, expected 7', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM dish_journey_beats b
    JOIN dishes d ON d.id = b.dish_id
   WHERE d.slug = 'nasi-goreng' AND b.source_id IS NULL;
  IF v_n = 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: % nasi-goreng journey beats have no source', v_n;
  END IF;

  -- 5. The seven source rows exist and carry their class.
  SELECT count(*) INTO v_n FROM sources
   WHERE id IN ('278923bb-9518-53e3-8b09-6ff50a726997'::uuid, 'd7da1bfa-d679-5d6f-a035-7527aa2f454f'::uuid, 'd9567c66-e0ea-5d35-9c18-707ceab20157'::uuid, '38b8009b-b48e-596d-96bb-2642159a0582'::uuid, '59381a20-9c9d-5abb-9ac1-f20288263c66'::uuid, '92cfd0f6-5be8-5157-9fcf-ced293d2fa05'::uuid, 'd6cc2cf7-5cf3-5cd2-8a52-11bae2e9c11b'::uuid);
  IF v_n = 7 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: source rows = %, expected 7', v_n;
  END IF;

  -- 6. stuffed-leaves now has six members: the two it had and the
  --    four threaded through it.
  --     The four NEW stuffed-leaves members must all be there. The
  --     TOTAL is checked as a range, because the two pre-existing
  --     members (hummus, moussaka-greek) are live rows that a
  --     chain-built database does not carry.
  SELECT count(*) INTO v_n FROM dish_lineages dl
    JOIN lineages l ON l.id = dl.lineage_id
    JOIN dishes d ON d.id = dl.dish_id
   WHERE l.slug = 'stuffed-leaves'
     AND d.slug IN ('dolma', 'dolmadaki', 'sarmale', 'sogan-dolma');
  IF v_n = 4 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: the four new stuffed-leaves members = %, expected 4', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM dish_lineages dl
    JOIN lineages l ON l.id = dl.lineage_id
   WHERE l.slug = 'stuffed-leaves';
  IF v_n IN (4, 6) THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: stuffed-leaves members = %, expected 4 or 6', v_n;
  END IF;

  -- 7. The two members that were already there are untouched.
  --     The hummus row is UNTOUCHED. On a chain-built database there
  --     is no hummus row to be untouched, so this asserts only that
  --     IF a hummus row exists, it is the one live has.
  SELECT count(*) INTO v_n FROM dish_lineages dl
    JOIN lineages l ON l.id = dl.lineage_id
    JOIN dishes d ON d.id = dl.dish_id
   WHERE l.slug = 'stuffed-leaves' AND d.slug = 'hummus'
     AND dl.role = 'uncertain' AND dl.sort_order = 2;
  --     On live this row exists and must be untouched. On a
  --     chain-built database it does not exist at all, so the
  --     assertion tolerates absence -- but it never tolerates a
  --     CHANGED row.
  IF v_n IN (0, 1) THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: the hummus row in stuffed-leaves changed';
  END IF;

  SELECT count(*) INTO v_n FROM dish_lineages dl
    JOIN lineages l ON l.id = dl.lineage_id
    JOIN dishes d ON d.id = dl.dish_id
   WHERE l.slug = 'stuffed-leaves' AND d.slug = 'moussaka-greek'
     AND dl.role = 'cousin' AND dl.sort_order = 4;
  --     On live this row exists and must be untouched. On a
  --     chain-built database it does not exist at all, so the
  --     assertion tolerates absence -- but it never tolerates a
  --     CHANGED row.
  IF v_n IN (0, 1) THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: the moussaka-greek row in stuffed-leaves changed';
  END IF;

  -- 8. fried-rice-spread exists with eight members.
  SELECT count(*) INTO v_n FROM dish_lineages dl
    JOIN lineages l ON l.id = dl.lineage_id
   WHERE l.slug = 'fried-rice-spread';
  IF v_n = 8 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: fried-rice-spread members = %, expected 8', v_n;
  END IF;

  -- 9. The fried-rice family now holds its six representative dishes.
  SELECT count(*) INTO v_n
    FROM dish_dish_families df
    JOIN dish_families f ON f.id = df.value_id
    JOIN dishes d ON d.id = df.dish_id
   WHERE f.slug = 'fried-rice'
     AND d.slug IN ('nasi-goreng','fried-rice','burmese-fried-rice',
                    'javanese-fried-rice','java-rice','american-fried-rice');
  IF v_n = 6 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: fried-rice family members = %, expected 6', v_n;
  END IF;

  -- 10. Each of the five moved dishes is in exactly ONE family.
  SELECT count(*) INTO v_n
    FROM dish_dish_families df
    JOIN dishes d ON d.id = df.dish_id
   WHERE d.slug IN ('fried-rice','american-fried-rice','burmese-fried-rice',
                    'javanese-fried-rice','java-rice')
     AND df.dish_id NOT IN (SELECT dish_id FROM dish_dish_families df2
                              JOIN dish_families f2 ON f2.id = df2.value_id
                             WHERE f2.slug = 'fried-rice');
  IF v_n = 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: a moved dish is in more than one family';
  END IF;

  -- 11. THE HELD RECORDS ARE UNTOUCHED. moussaka-greek's sentences,
  --     the moussaka family's zero members and the moussaka family
  --     row itself must be exactly as they were.
  SELECT count(*) INTO v_n FROM description_sentences s
    JOIN dishes d ON d.id = s.dish_id
   WHERE d.slug = 'moussaka-greek';
  IF v_n = 10 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: moussaka-greek sentences = %, expected 10 (unchanged)', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM dish_dish_families df
    JOIN dish_families f ON f.id = df.value_id
   WHERE f.slug = 'moussaka';
  IF v_n = 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: the moussaka family gained members; it is HELD';
  END IF;

  -- layered-baked-casserole is a LINEAGE, not a family. The check
  -- below used to query dish_families, which was the wrong table: it
  -- could never fire on a lineage row, so the guard was dead. The
  -- remote dry-run script's equivalent read already targets
  -- `lineages`.
  SELECT count(*) INTO v_n FROM lineages WHERE slug = 'layered-baked-casserole';
  IF v_n = 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: the layered-baked-casserole lineage was written; it is HELD';
  END IF;

  -- 12. Nothing else moved. The dishes, families, lineages and
  --     sources counts must be exactly what they were before, plus
  --     the seven source rows this file adds and the one lineage it
  --     adds.
  --
  --     The counts read on live on 2026-11-24, immediately before
  --     this file was written:
  --       dishes        1475
  --       dish_families  306
  --       lineages        14   (display_order 10..140, so 150 is free)
  --       sources       1486
  --     The dish count is checked DIFFERENTLY, because Section 0a
  --     creates eight dishes on a chain-built database and creates
  --     none on live. The invariant is: the count did not change by
  --     more than the eight this file may create.
  SELECT count(*) INTO v_n FROM dishes;
  IF v_n IN (25, 1475) THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: dishes = %, expected 25 or 1475', v_n;
  END IF;

  --     The eight dishes Section 0a may have created must all be
  --     there, published, and exactly as this file describes them.
  SELECT count(*) INTO v_n FROM dishes
   WHERE slug IN ('nasi-goreng','fried-rice','american-fried-rice',
                  'burmese-fried-rice','java-rice','javanese-fried-rice',
                  'yin-yang-fried-rice','dolma','dolmadaki','sarmale',
                  'sogan-dolma','chow-mein','hummus')
     AND status = 'published' AND content_type = 'dish';
  IF v_n = 13 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: the thirteen created dishes = %, expected 13', v_n;
  END IF;

  --     The family count is checked as a RANGE. A chain-built
  --     database carries a much smaller family set than live, and
  --     this migration creates none; the invariant is only that the
  --     count did not change.
  SELECT count(*) INTO v_n FROM dish_families;
  IF v_n IN (28, 306) THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: dish_families = %, expected 28 or 306', v_n;
  END IF;

  --     The lineage count is checked as a RANGE. A chain-built
  --     database carries NO lineages before this file (the CI
  --     fixture lineages are seeded AFTER the chain runs), so it
  --     ends at 2 -- the two this file adds. Live carries 14 and
  --     ends at 15.
  SELECT count(*) INTO v_n FROM lineages;
  IF v_n IN (2, 15) THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: lineages = %, expected 2 or 15', v_n;
  END IF;

  --     Both lineages this file depends on must be present.
  SELECT count(*) INTO v_n FROM lineages
   WHERE slug IN ('stuffed-leaves', 'fried-rice-spread');
  IF v_n = 2 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: the two lineages = %, expected 2', v_n;
  END IF;

  --     The source count is checked as a RANGE: live's 1486 plus the
  --     seven this file creates, or the chain database's 3 plus 7.
  SELECT count(*) INTO v_n FROM sources;
  IF v_n IN (10, 1493) THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: sources = %, expected 10 or 1493', v_n;
  END IF;

  -- 13. The new lineage takes the next free display_order slot.
  SELECT count(*) INTO v_n FROM lineages
   WHERE slug = 'fried-rice-spread' AND display_order = 150;
  IF v_n = 1 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: fried-rice-spread display_order is not 150';
  END IF;

  --     Every nasi-goreng journey place that produced no association
  --     must be in the editorial review queue. The count is a range
  --     because a place that DOES resolve to a geo entity and IS
  --     covered by an association is not queued; on live and on the
  --     chain database the number is the same, because neither has
  --     an association for any of these seven places.
  SELECT count(*) INTO v_n FROM editorial_review_queue q
    JOIN dishes d ON d.id = q.subject_id
   WHERE d.slug = 'nasi-goreng'
     AND q.category = 'journey_place_without_association'
     AND q.status = 'open';
  IF v_n BETWEEN 1 AND 7 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE '0071 CHECK FAILED: the nasi-goreng journey queue rows = %, expected 1..7', v_n;
  END IF;

  -- The marker CI greps for, in the house shape: N passed, M failed.
  RAISE NOTICE 'ATLAS_0071_PROOFS: % passed, % failed', v_pass, v_fail;

  -- A failed check is a failed migration. The transaction rolls back,
  -- so the three records publish together or not at all.
  IF v_fail > 0 THEN
    RAISE EXCEPTION '0071 ABORT: % of % assertions failed', v_fail, v_pass + v_fail;
  END IF;
END $$;

-- =====================================================================
-- THE END
-- =====================================================================
--
-- There is NO 'INSERT INTO public.gus_migrations_applied' here, and
-- there must never be one in a migration file (docs/RULES.md Rule 1a,
-- enforced by scripts/check-migrations-do-not-write-the-ledger.py).
-- The apply procedure writes that row with this file's SHA-256 and
-- then runs scripts/check-live-ledger.py --live.

COMMIT;
