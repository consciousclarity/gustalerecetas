-- 0080_editorial_scope_and_locale.sql
--
-- Four data defects behind the dish page's worst sections. The page now
-- guards against each one; this removes them at the source.
--
--   1. LOCALE. A culture item and a venue have English translations for
--      their label and name, but not for their place, period or years. So a
--      translated claim still printed its place and date in Thai. This adds
--      the columns, and the English of tom yum's 10 culture items, 5 venues
--      and 4 journey beats, plus two story credits left half in Chinese. The Thai stays: the culture and venue base rows
--      are untouched, and each beat keeps its Thai quotation in `locator`.
--
--   2. SCOPE. Laksa's dish-wide flavour profile ("creamy", "rich") cited a
--      register entry about Penang laksa, which is sour and has no coconut
--      milk. A source about one form cannot document the whole dish. The
--      profile keeps its tags and loses the citation. The Penang form keeps
--      its own source in dish_practice_notes, where (variant, claim) lives.
--
--   3. NATIVE NAMES. A diagram part was labelled with the DISH's Arabic name.
--      Any part whose native label equals one of its dish's names is cleared.
--
--   4. TECHNIQUE. gus-014-118-dimensions.sql copied the technique from the
--      preparation bucket, so soups filed under "Stew & braise" became
--      braises. Only rows that backfill wrote are retired, never deleted, and
--      a soup left with none gets Simmering (tom yum: Boiling, as its source says).
--
-- REVERSIBLE. Every changed value is logged in gus_0080_changes with its old
-- value. rollback/0080_editorial_scope_and_locale.down.sql reads that log.
-- IDEMPOTENT. A second run changes nothing and logs nothing.
-- It does NOT write public.gus_migrations_applied (Rule 1a).

BEGIN;

ALTER TABLE public.dish_culture_item_translations
  ADD COLUMN IF NOT EXISTS place_label text,
  ADD COLUMN IF NOT EXISTS period_label text;
ALTER TABLE public.dish_venue_translations
  ADD COLUMN IF NOT EXISTS place_label text,
  ADD COLUMN IF NOT EXISTS years_label text;

CREATE TABLE IF NOT EXISTS public.gus_0080_changes (
  id bigserial PRIMARY KEY,
  table_name text NOT NULL,
  row_id uuid NOT NULL,
  column_name text NOT NULL,
  old_value text,
  new_value text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE
  v_tomyum uuid;
  v_laksa uuid;
  v_pass int := 0;
  v_n int;
  v_culture int := 0;
  v_venues int := 0;
  v_beats int := 0;
  v_credits int := 0;
  v_native int := 0;
  v_technique int := 0;
  v_list text;
BEGIN
  SELECT id INTO v_tomyum FROM public.dishes WHERE slug = 'tom-yum';
  SELECT id INTO v_laksa FROM public.dishes WHERE slug = 'laksa';

  -- ── 1a. Culture items ─────────────────────────────────────────────────
  -- Matched on the Thai text itself, so an item edited since is skipped
  -- rather than given a translation of something it no longer says.
  WITH en(source_label, label, scope_note, place_label, period_label) AS (
    VALUES
      ('ต้มยำกุ้ง คือการนำคำมูลสามคำมาประกอบกัน: ต้ม น้ำกับสมุนไพรให้เดือดแล้วใส่เนื้อกุ้ง แล้วปรุงรสจัดแบบยำ ด้วยน้ำมะนาว น้ำปลา และพริก', 'The name joins three words: boil (tom) herbs in water and add the prawns (kung), then season boldly in the style of a yam, with lime juice, fish sauce and chilli.', 'The department explains the name as a description of how the dish is made. It does not say where the dish comes from.', 'Thailand', 'Today'),
      ('ต้มยำกุ้งแบ่งเป็นสองประเภท คือต้มยำกุ้งน้ำใส ซึ่งเป็นต้นตำรับและไม่ใส่กะทิหรือนมสด กับต้มยำกุ้งน้ำข้น ซึ่งเพิ่มความเข้มข้นของน้ำซุปด้วยกะทิหรือนมสด', 'There are two kinds: the clear nam sai, which is the original and takes no coconut milk or fresh milk, and the creamy nam khon, whose broth is thickened with one of them.', 'The department separates tom yum kung into clear and creamy.', 'Thailand', 'Today'),
      ('ตำรากับข้าวที่เก่าแก่ที่สุดสมัยรัชกาลที่ 5 ระบุไว้แต่ต้มยำปลา ได้แก่ต้มยำปลาหมอ ต้มยำปลาช่อน และต้มยำปลากระเบน โดยยังไม่มีบันทึกถึงต้มยำกุ้ง', 'The oldest cookbooks, from the reign of Rama V, list only fish tom yum, made with climbing perch, snakehead or stingray. Tom yum kung is not yet recorded.', 'The department points to a royal cookbook of 1964 as the oldest record of tom yum kung.', 'Thailand', 'Reign of Rama V (1868–1910)'),
      ('หลักฐานที่บันทึกถึงต้มยำกุ้งซึ่งหน้าตาและรสชาติใกล้เคียงต้มยำกุ้งน้ำใสในปัจจุบัน คือต้มยำกุ้งในหนังสือของเสวย พ.ศ. 2507 โดยม.ร.ว.กิตินัดดา กิติยากร ซึ่งเล่าว่าตนดัดแปลงใช้กุ้งทะเลแทนกุ้งแม่น้ำเพื่อจัดทำเป็นของเสวย', 'The recorded tom yum kung closest to today''s clear version is in a royal cookbook of 1964 by M.R. Kitinadda Kitiyakara, who says he used sea prawns in place of river prawns for a royal meal.', 'The book is the oldest record found of a tom yum kung that looks like today''s.', 'Klai Kangwon Palace, Prachuap Khiri Khan', '1962'),
      ('ต้มยำกุ้งเป็นแกงร้อนที่ใช้น้ำเดือดจัดปรุงกับเครื่อง ซึ่งได้แก่รากผักชีทุบ ตะไคร้หั่นเป็นท่อนทุบ ใบมะกรูดฉีกเป็นใบ และเนื้อสัตว์ เช่นกุ้ง ปลา หรือไก่ โดยมีเครื่องปรุงแต่งรสที่สำคัญคือมะนาว น้ำปลา และพริกชี้หนูสวน', 'Tom yum kung is a hot soup built on boiling water and aromatics: crushed coriander root, bruised lengths of lemongrass and torn makrut lime leaf, with prawn, fish or chicken. The main seasonings are lime, fish sauce and bird''s eye chilli.', 'The department names the main aromatics and seasonings.', 'Thailand', 'Today'),
      ('เครื่องปรุงต้มยำแบ่งเป็นเครื่องสด กับเครื่องเผา คือน้ำหอม กระเทียมและพริกแห้งที่นำไปเผาก่อนนำมาปรุงรส', 'The seasonings divide into fresh ones and charred ones: shallot, garlic and dried chilli are charred before they go in.', 'The department separates the fresh seasonings from the charred ones.', 'Thailand', 'Today'),
      ('มิชลินไกด์อธิบายว่าต้มยำปรุงให้ได้รสชาติครบทั้งเปรี้ยว หวาน เผ็ด เค็ม โดยใช้น้ำมะนาวหรือมะขามเปียกให้ความเปรี้ยว น้ำตาลปี๊บให้ความหวาน พริกให้ความเผ็ด และน้ำปลาให้ความเค็ม โดยข่า ตะไคร้ และใบมะกรูดให้กลิ่นหอมสดชื่น', 'The Michelin Guide describes a balance of sour, sweet, hot and salty: lime juice or tamarind for the sour, palm sugar for the sweet, chilli for the heat and fish sauce for the salt, with galangal, lemongrass and makrut lime leaf for the fragrance.', 'The guide sets out which ingredient brings which taste.', 'Thailand', 'Today'),
      ('ตามการวิเคราะห์ของวิทยาลัยรามคำแหง ต้มยำกุ้งมีวิธีปรุงสองแบบ คือแบบตีน้ำมัน และแบบไม่ตีน้ำมัน โดยน้ำข้นเกิดจากน้ำข้าว และน้ำพริกเผาใช้น้ำพริกเผาเครื่องเผา', 'One study of recipes printed between 1890 and 1990 finds two methods, with oil and without. In those recipes the creamy broth comes from rice water, and the chilli paste is made with charred ingredients.', 'An academic article on the two methods. It covers recipes from 1890 to 1990.', 'Thailand', '1890–1990'),
      ('เมื่อวันที่ 3 ธันวาคม 2567 คณะกรรมการระหว่างรัฐบาลว่าด้วยการสงวนรักษามรดกทางวัฒนธรรมที่จับต้องไม่ได้ ครั้งที่ 19 ณ กรุงอาซุนซิออน สาธารณรัฐปารากวัย มีมติให้ขึ้นทะเบียนต้มยำกุ้งในบัญชีรายการตัวแทนมรดกทางวัฒนธรรมที่จับต้องไม่ได้ของมนุษยชาติ ภายใต้อนุสัญญาว่าด้วยการสงวนรักษามรดกทางวัฒนธรรมที่จับต้องไม่ได้ ค.ศ. 2003 ของยูเนสโก', 'On 3 December 2024 the Intergovernmental Committee, at its nineteenth session in Asunción, inscribed tom yum kung on UNESCO''s Representative List of the Intangible Cultural Heritage of Humanity.', 'Thailand''s foreign ministry gives the date and place of the decision.', 'Asunción, Paraguay', '3 December 2024'),
      ('ในอดีตต้มยำกุ้งยังไม่ได้แบ่งเป็นน้ำใสกับน้ำข้น กรมส่งเสริมวัฒนธรรมระบุว่ามีต้มยำกุ้งเพียงประเภทเดียว คือไม่ใส่น้ำพริกเผาและไม่ใส่นมข้นจืด การแยกเป็นสองประเภทนั้นเกิดขึ้นภายหลัง', 'Tom yum kung was once not divided into clear and creamy. There was one kind, with no roasted chilli paste and no evaporated milk, and the division came later.', 'A heritage book describing the past. The same book describes today''s dish as divided in two.', NULL, NULL)
  ), ins AS (
    INSERT INTO public.dish_culture_item_translations
      (culture_item_id, locale, label, scope_note, place_label, period_label)
    SELECT i.id, 'en', en.label, en.scope_note, en.place_label, en.period_label
      FROM en
      JOIN public.dish_culture_items i
        ON i.dish_id = v_tomyum AND i.label = en.source_label
     WHERE NOT EXISTS (
       SELECT 1 FROM public.dish_culture_item_translations t
        WHERE t.culture_item_id = i.id AND t.locale = 'en')
    RETURNING id, label, scope_note, place_label, period_label
  ), log AS (
    -- The text goes in the log, so a rollback can tell it from a later edit.
    INSERT INTO public.gus_0080_changes (table_name, row_id, column_name, new_value)
    SELECT 'dish_culture_item_translations', id, '+',
           jsonb_build_array(label, scope_note, place_label, period_label)::text
      FROM ins
    RETURNING 1
  )
  SELECT count(*) INTO v_culture FROM log;

  -- ── 1b. Venues ────────────────────────────────────────────────────────
  -- The name in its own script stays the name; only the address and the
  -- history line are translated.
  WITH en(gloss, place_label, years_label) AS (
    VALUES
      ('Tom Yum Kung Bang Lamphu', '85 Soi Kraisi, Talat Yot, Phra Nakhon, Bangkok', 'described by Time Out Bangkok in October 2019; no founding year given'),
      ('Mitr Koyuan', 'Sao Chingcha, Phra Nakhon, Bangkok', 'three generations of one family; no founding year given'),
      ('Jay Fai', 'Maha Chai Road, Samran Rat, Phra Nakhon, Bangkok', 'sources disagree: over 30 years, or a family business of over 80'),
      ('AKKEE', 'Bang Talat, Pak Kret, Nonthaburi', 'no founding year given'),
      ('Blue Elephant', 'Sathon, Bangkok', 'first opened in Brussels in 1980; the Bangkok restaurant and cooking school in 2002')
  ), ins AS (
    INSERT INTO public.dish_venue_translations
      (venue_id, locale, name, name_gloss, place_label, years_label)
    SELECT v.id, 'en', v.name, v.name_gloss, en.place_label, en.years_label
      FROM en
      JOIN public.dish_venues v
        ON v.dish_id = v_tomyum AND v.name_gloss = en.gloss
     WHERE NOT EXISTS (
       SELECT 1 FROM public.dish_venue_translations t
        WHERE t.venue_id = v.id AND t.locale = 'en')
    RETURNING id, name, name_gloss, place_label, years_label
  ), log AS (
    INSERT INTO public.gus_0080_changes (table_name, row_id, column_name, new_value)
    SELECT 'dish_venue_translations', id, '+',
           jsonb_build_array(name, name_gloss, place_label, years_label)::text
      FROM ins
    RETURNING 1
  )
  SELECT count(*) INTO v_venues FROM log;

  -- ── 1c. Journey beats ─────────────────────────────────────────────────
  CREATE TEMP TABLE _beats_0080 (
    sequence int, old_title text, title text, place_name text,
    date_label text, scope_note text
  ) ON COMMIT DROP;
  INSERT INTO _beats_0080 VALUES
      (1, 'ตำรากับข้าว records tom yum ปลา only', 'The oldest cookbooks record only fish tom yum', 'Thailand', 'Reign of Rama V (1868–1910)', 'The oldest cookbooks of the reign list only fish tom yum, made with climbing perch, snakehead and stingray. Tom yum kung is not yet among them.'),
      (2, 'หนังสือเสวย calls it ต้มยำกุ้งสด', 'A royal cookbook calls it fresh-prawn tom yum', 'Klai Kangwon Palace, Hua Hin, Prachuap Khiri Khan', '2 April 1962', 'The earliest evidence yet traced for tom yum kung. The book, printed in 1964, describes a sea-prawn adaptation of a river-prawn dish, served at a royal dinner at Klai Kangwon Palace, Hua Hin.'),
      (3, 'ต้มยำกุ้ง enters the Representative List', 'Tom yum kung enters the Representative List', 'Asunción, Paraguay', '3 December 2024', NULL),
      (4, 'ต้มยำกุ้งบางลำพู in Talat Yod', 'A restaurant named after the dish in Talat Yot', 'Bang Lamphu, Bangkok', '22 October 2019', 'A Bangkok restaurant named after the dish, described in a Time Out Bangkok article of 22 October 2019. The source gives its address and opening hours but no founding year and does not confirm whether it still trades.');
  INSERT INTO public.gus_0080_changes (table_name, row_id, column_name, old_value, new_value)
  SELECT 'dish_journey_beats', b.id, c.col, c.old, c.new
    FROM _beats_0080 e
    JOIN public.dish_journey_beats b
      ON b.dish_id = v_tomyum AND b.sequence = e.sequence AND b.title = e.old_title
   CROSS JOIN LATERAL (VALUES
      ('title', b.title, e.title),
      ('place_name', b.place_name, e.place_name),
      ('date_label', b.date_label, e.date_label),
      ('scope_note', b.scope_note, e.scope_note)) AS c(col, old, new)
   WHERE c.old IS DISTINCT FROM c.new;
  UPDATE public.dish_journey_beats b
     SET title = e.title, place_name = e.place_name,
         date_label = e.date_label, scope_note = e.scope_note
    FROM _beats_0080 e
   WHERE b.dish_id = v_tomyum AND b.sequence = e.sequence AND b.title = e.old_title;
  GET DIAGNOSTICS v_beats = ROW_COUNT;

  -- ── 1d. Who told a story ──────────────────────────────────────────────
  -- Two Chongqing hot pot credits are English sentences with the people and
  -- offices left in Chinese. Romanised here; the log keeps the original.
  CREATE TEMP TABLE _credits_0080 (old_credit text, credit text) ON COMMIT DROP;
  INSERT INTO _credits_0080 VALUES
    ('聂赣如, curator of the 九龙坡区 hot pot museum, in an interview by 陈舒 and 刘恩黎 carried by 中国新闻网',
     'Nie Ganru, curator of the Jiulongpo District hot pot museum, in an interview by Chen Shu and Liu Enli carried by China News Service'),
    ('重庆市地方志办公室, 2024, compiled from 重庆市文化和旅游研究院《渝味》',
     'Chongqing Office of Local Chronicles, 2024, compiled from Yuwei by the Chongqing Culture and Tourism Research Institute');
  INSERT INTO public.gus_0080_changes (table_name, row_id, column_name, old_value, new_value)
  SELECT 'dish_journey_stories', s.id, 'attributed_to', s.attributed_to, c.credit
    FROM _credits_0080 c JOIN public.dish_journey_stories s ON s.attributed_to = c.old_credit;
  UPDATE public.dish_journey_stories s SET attributed_to = c.credit
    FROM _credits_0080 c WHERE s.attributed_to = c.old_credit;
  GET DIAGNOSTICS v_credits = ROW_COUNT;

  -- ── 2. Laksa's flavour profile ────────────────────────────────────────
  INSERT INTO public.gus_0080_changes (table_name, row_id, column_name, old_value, new_value)
  SELECT 'dish_sensory_profiles', p.id, c.col, c.old, c.new
    FROM public.dish_sensory_profiles p
    JOIN public.sources s ON s.id = p.source_id AND s.title ILIKE '%LAKSA PENANG%'
   CROSS JOIN LATERAL (VALUES
      ('source_id', p.source_id::text, NULL),
      ('evidence_status', p.evidence_status, 'unverified'),
      ('scope_note', p.scope_note, NULL)) AS c(col, old, new)
   WHERE p.dish_id = v_laksa;
  UPDATE public.dish_sensory_profiles p
     SET source_id = NULL, evidence_status = 'unverified', scope_note = NULL
    FROM public.sources s
   WHERE p.dish_id = v_laksa AND s.id = p.source_id AND s.title ILIKE '%LAKSA PENANG%';

  -- ── 3. Parts named after their dish ───────────────────────────────────
  WITH wrong AS (
    SELECT DISTINCT a.id, a.label_zh
      FROM public.dish_anatomy_parts a
      JOIN public.dishes d ON d.id = a.dish_id
      LEFT JOIN public.dish_names n ON n.dish_id = a.dish_id
     WHERE a.label_zh IS NOT NULL
       AND lower(btrim(a.label_zh)) IN (lower(btrim(n.name)), lower(btrim(d.canonical_name)))
  ), log AS (
    INSERT INTO public.gus_0080_changes (table_name, row_id, column_name, old_value)
    SELECT 'dish_anatomy_parts', id, 'label_zh', label_zh FROM wrong
    RETURNING row_id
  )
  UPDATE public.dish_anatomy_parts a SET label_zh = NULL
    FROM log WHERE a.id = log.row_id;
  GET DIAGNOSTICS v_native = ROW_COUNT;

  -- ── 4. Techniques that contradict the dish's form ─────────────────────
  -- Only rows the backfill wrote (provenance 'preparation'), and for a soup
  -- only the values its buckets produce. A technique an editor recorded for a
  -- soup, such as charring or kneading, is never touched.
  -- DISTINCT: a dish in two matching families must be logged once.
  WITH wrong AS (
    SELECT DISTINCT dt.id
      FROM public.dish_dish_techniques dt
      JOIN public.dish_techniques t ON t.id = dt.value_id
      LEFT JOIN public.dish_dish_families df
             ON df.dish_id = dt.dish_id AND df.status = 'active'
      LEFT JOIN public.dish_families f ON f.id = df.value_id
     WHERE dt.status = 'active' AND dt.provenance = 'preparation'
       AND (
         (f.slug IN ('soup','noodle-soup','fish-soup','broth','chinese-hot-pot','hot-pot')
          AND t.slug IN ('braising','stewing','baking','steaming'))
         OR (f.slug = 'sandwich' AND t.slug IN ('baking','kneading'))
         OR (f.slug = 'pancake' AND t.slug = 'baking')
         OR (t.slug = 'baking' AND EXISTS (
              SELECT 1 FROM public.dish_preparations p
                JOIN public.preparation_methods m ON m.id = p.method_id
               WHERE p.dish_id = dt.dish_id AND m.slug = 'dessert')
             AND EXISTS (
              SELECT 1 FROM public.dishes d
               WHERE d.id = dt.dish_id
                 AND d.short_description ~* '\m(shaved[- ]ice|ice[- ]cream|frozen|chilled)\M'))
       )
  ), log AS (
    INSERT INTO public.gus_0080_changes (table_name, row_id, column_name, old_value, new_value)
    SELECT 'dish_dish_techniques', id, 'status', 'active', 'retired' FROM wrong
    RETURNING row_id
  )
  UPDATE public.dish_dish_techniques dt SET status = 'retired'
    FROM log WHERE dt.id = log.row_id;
  GET DIAGNOSTICS v_technique = ROW_COUNT;

  -- The exact rows, by name, so a dry run shows the owner what he approves.
  SELECT string_agg(d.slug || ':' || t.slug, ', ' ORDER BY d.slug, t.slug) INTO v_list
    FROM public.gus_0080_changes c
    JOIN public.dish_dish_techniques dt ON dt.id = c.row_id
    JOIN public.dishes d ON d.id = dt.dish_id
    JOIN public.dish_techniques t ON t.id = dt.value_id
   WHERE c.table_name = 'dish_dish_techniques' AND c.column_name = 'status';
  RAISE NOTICE '0080: techniques retired: %', coalesce(v_list, 'none');

  -- A soup left with none simmers. Tom yum boils: its own culture item, from
  -- the Thai culture department, says it is built on boiling water.
  WITH bare AS (
    SELECT DISTINCT df.dish_id
      FROM public.dish_dish_families df
      JOIN public.dish_families f ON f.id = df.value_id
     WHERE f.slug IN ('soup','noodle-soup','fish-soup') AND df.status = 'active'
       AND EXISTS (SELECT 1 FROM public.dish_dish_techniques dt
                    WHERE dt.dish_id = df.dish_id AND dt.status = 'retired')
       AND NOT EXISTS (SELECT 1 FROM public.dish_dish_techniques dt
                        WHERE dt.dish_id = df.dish_id AND dt.status = 'active')
  ), ins AS (
    INSERT INTO public.dish_dish_techniques (dish_id, value_id, provenance, status)
    SELECT b.dish_id, t.id, 'family_rule', 'active'
      FROM bare b
      JOIN public.dish_techniques t
        ON t.slug = CASE WHEN b.dish_id = v_tomyum THEN 'boiling' ELSE 'simmering' END
    ON CONFLICT (dish_id, value_id) DO NOTHING
    RETURNING id, value_id, provenance, status
  )
  INSERT INTO public.gus_0080_changes (table_name, row_id, column_name, new_value)
  SELECT 'dish_dish_techniques', id, '+',
         jsonb_build_array(value_id, provenance, status)::text
    FROM ins;

  -- ── Proofs ────────────────────────────────────────────────────────────
  SELECT count(*) INTO v_n FROM public.dish_dish_techniques dt
    JOIN public.dish_techniques t ON t.id = dt.value_id AND t.slug IN ('braising','stewing','baking','steaming')
    JOIN public.dish_dish_families df ON df.dish_id = dt.dish_id
    JOIN public.dish_families f ON f.id = df.value_id AND f.slug IN ('soup','noodle-soup','fish-soup')
   WHERE dt.status = 'active' AND dt.provenance = 'preparation' AND df.status = 'active';
  IF v_n > 0 THEN RAISE EXCEPTION '0080: % soups still carry a technique from the wrong bucket', v_n; END IF;
  v_pass := v_pass + 1;

  SELECT count(*) INTO v_n FROM public.dish_anatomy_parts a
    JOIN public.dish_names n ON n.dish_id = a.dish_id AND lower(btrim(n.name)) = lower(btrim(a.label_zh));
  IF v_n > 0 THEN RAISE EXCEPTION '0080: % parts still carry their dish''s name', v_n; END IF;
  v_pass := v_pass + 1;

  SELECT count(*) INTO v_n FROM public.dish_sensory_profiles p
    JOIN public.sources s ON s.id = p.source_id
   WHERE p.dish_id = v_laksa AND s.title ILIKE '%PENANG%';
  IF v_n > 0 THEN RAISE EXCEPTION '0080: laksa''s dish-wide flavour still cites Penang'; END IF;
  v_pass := v_pass + 1;

  -- Thai is U+0E00 to U+0E7F.
  SELECT count(*) INTO v_n FROM public.dish_journey_beats
   WHERE dish_id = v_tomyum AND sequence <= 4
     AND concat_ws(' ', title, place_name, date_label) ~ '[\u0E00-\u0E7F]';
  IF v_n > 0 THEN RAISE EXCEPTION '0080: % tom yum beats still have Thai display text', v_n; END IF;
  v_pass := v_pass + 1;

  RAISE NOTICE 'EDITORIAL_SCOPE_0080_PROOFS: % passed, 0 failed (culture=%, venues=%, beats=%, credits=%, native=%, techniques=%)',
    v_pass, v_culture, v_venues, v_beats, v_credits, v_native, v_technique;
END
$$;

COMMIT;
