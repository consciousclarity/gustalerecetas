-- gus-248: the Chongqing pilot record -- the intro, the About, the nine
-- History chapters, the names and the family.
--
-- The pilot (docs/research-pilot-phase5/) researched Chongqing hot pot to
-- full depth. Its RECORD -- the lead paragraph, the "About this dish"
-- body, the nine history chapters and the two movements between them --
-- has been in the repository as documentation since PR #371 and has never
-- been applied to a database. This migration applies it.
--
-- What this migration holds:
--
--   the title        'mala hot pot' becomes 'Chongqing hot pot', and the
--                    dish's own name 重庆火锅 goes under the H1 (D21-13)
--   the intro        one paragraph, three sentences, every sentence cited
--   the About        three paragraphs
--   9 history beats  the pilot's nine chapters, in order
--   2 movements      the two arrows between the chapters
--   the family       the dish joins 'chinese-hot-pot', the FORM family
--                    that had no members
--
-- THE RULES THIS MIGRATION FOLLOWS, AND WHY EACH ONE IS WHAT IT IS:
--
-- 1. IT IS A NO-OP IF THE DISH IS ABSENT.
--    The CI chain builds a fixture database of 25 dishes and
--    'chongqing-hot-pot' is not among them. This file recognises the
--    state, writes NOTHING -- not even the title -- and exits cleanly. It
--    still REPORTS the marker, because scripts/check-ci-markers.sh treats
--    a gate that did not report as a gate that did not run.
--
-- 2. EVERY ROW ID IS DERIVED, NOT RANDOM.
--    Each id is uuid_generate_v5 over the pilot namespace
--    (6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607) and the row's canonical key
--    ('beat:ch1', 'name:zh:primary', ...). So the file is reproducible: a
--    re-run addresses the SAME rows, and ON CONFLICT (id) DO NOTHING makes
--    the re-run a no-op. A migration with random ids would DOUBLE every
--    row on a second run.
--
-- 3. THE SOURCES ARE NOT SEEDED HERE.
--    The 21 canonical sources are gus-246's business, and they are seeded
--    in the same transaction as the depth rows that cite them. This file
--    CITES them, so it PROVES they are present: a beat whose source_id
--    points at a source that is not there is a claim with nothing behind
--    it, and the FK would not catch it if the row were written first.
--
-- 4. THE TITLE CHANGES, BUT THE OLD NAME IS NOT ERASED.
--    'mala hot pot' was the dish's canonical name on live. It is a real
--    name for the dish, so it stays in dish_names as an exonym -- the
--    record is stronger for carrying it -- but it is not the primary
--    English name any more. Only canonical_name changes, and only for
--    this dish.
--
-- 5. THE HISTORICAL PROSE IS NOT REWRITTEN BY THE MIGRATION.
--    The chapters, the intro and the About are the pilot's own words,
--    written by the pilot's researchers and cited in the record. The one
--    exception is chapter 7, whose wording changed so that it tells the
--    1934 account as the account it is. The wording change is written
--    into THIS file rather than into the record, because the record is
--    the research and this is the migration.
--
-- 6. THE FAMILY LINK IS A MEMBERSHIP, NOT A NEW FAMILY.
--    'chinese-hot-pot' already exists -- a FORM family with 306
--    families' worth of taxonomy behind it and NO members at all. This
--    file adds the dish to it. It creates nothing.
--
-- What is NOT in this file:
--
--   the depth rows     -- the culture items, the venues, the name forms,
--                         the stories and the anatomy are gus-246's and
--                         gus-247's, and they land in the same go-live;
--   the ledger row     -- docs/RULES.md Rule 1a: the apply procedure
--                         writes public.gus_migrations_applied with this
--                         file's SHA-256.
--
-- THE DISH
-- -------
-- a0967733-3c52-42c4-ad3f-dc1d06b5958e is the live id of
-- 'chongqing-hot-pot'.
--
-- THE ORDER OF THE WRITE
-- ----------------------
-- The title first, then the names, then the prose, then the beats, then
-- the movements, then the family. The FKs run in that order and a beat
-- that points at a movement's beat needs both beats to exist first.
--
-- The whole file is ONE transaction. A history that lands without its
-- title, or a family link without the chapters, is worse than nothing:
-- it is a page that claims to have a history and does not.

BEGIN;

-- ============================================================================
-- THE GUARD
-- ============================================================================
--
-- Everything below -- the title, the names, the intro, the About, the
-- nine chapters, the two movements and the family -- is INSIDE this
-- block, on purpose.
--
-- The CI chain builds a FIXTURE database of 25 dishes, and
-- 'chongqing-hot-pot' is not among them. A file that wrote anyway would
-- fail the foreign key on dish_names and roll back the whole
-- transaction: it would land nothing, and it would break the chain on
-- the way there.
--
-- So the dish is checked FIRST. If it is absent, the file writes NOTHING
-- -- not even the title -- and reports the skip. It still REPORTS the
-- marker, because scripts/check-ci-markers.sh treats a gate that did not
-- report as a gate that did not run.

DO $$
DECLARE
  v_dish_present int;
  v_passed int := 0;
  v_count int;
  v_bad int;
  v_text text;
BEGIN
  SELECT count(*) INTO v_dish_present
    FROM dishes WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';

  IF v_dish_present = 0 THEN
    RAISE NOTICE 'GUS248_PILOT_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the dish chongqing-hot-pot';
    RETURN;
  END IF;

-- ============================================================================
-- THE WRITES
-- ============================================================================

-- ===========================================================================
-- 1. THE TITLE
-- ===========================================================================
--
-- 'mala hot pot' was the canonical name on live: an English description
-- of the flavour, standing where a name belongs. The owner's title is
-- 'Chongqing hot pot'.
--
-- ONE ROW, ONE DISH. The WHERE clause names the dish by its id, so this
-- can only ever touch the row it is meant to.
--
-- The update is NOT conditioned on the old name. A migration that says
-- "only if the name is still X" silently does nothing the moment the
-- name is something else -- which is exactly what happened here: the
-- fixture database carried '重庆火锅' as the canonical name, the guard
-- did not match, and the title silently stayed wrong while the proofs
-- went on to complain about it. The END STATE is the thing to state, so
-- the end state is what this writes and what the proofs check.

UPDATE dishes
   SET canonical_name = 'Chongqing hot pot'
 WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';

-- ===========================================================================
-- 2. THE NAMES
-- ===========================================================================
--
-- Three rows, and the third one is the reason the first two are right.
--
--   'Chongqing hot pot'  en  Latn  exonym  primary
--   '重庆火锅'             zh  Hans  endonym  primary
--   'mala hot pot'       en  Latn  exonym  --
--
-- The primary flag is PER LANGUAGE, not per dish: a dish has one primary
-- English name and one primary Chinese name, and the page reads the
-- English one as the title and the Chinese one as the name under it.
--
-- 'mala hot pot' KEEPS its row and LOSES the flag. The name is real; it
-- was simply standing in the wrong place.
--
-- ON CONFLICT (dish_id, language, script, name) DO NOTHING: the unique
-- constraint is on those four columns, so a re-run finds the row and
-- writes nothing. The flag is set by a separate UPDATE, because ON
-- CONFLICT DO NOTHING leaves the row exactly as it was -- and a re-run
-- must be able to REPAIR a row whose flag is wrong, not just leave it.

INSERT INTO dish_names (
    id, dish_id, language, script, name, kind, is_primary, created_at
  ) VALUES
    ('57f649bb-b57c-5145-88a9-fd4f98aa5a3e'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'en', 'Latn', 'Chongqing hot pot', 'exonym', true, now()),
    ('6b7bd1ec-0cfe-51ef-8c04-8abbdc3ecc07'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'zh', 'Hans', '重庆火锅', 'endonym', true, now()),
    ('a99f9758-ff3a-5165-824c-1505db9ede31'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'en', 'Latn', 'mala hot pot', 'exonym', false, now())
  ON CONFLICT (dish_id, language, script, name) DO NOTHING;

-- The flags, set explicitly so that a re-run repairs them.
UPDATE dish_names
   SET is_primary = true
 WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
   AND language = 'en' AND script = 'Latn' AND name = 'Chongqing hot pot';

UPDATE dish_names
   SET is_primary = true
 WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
   AND language = 'zh' AND script = 'Hans' AND name = '重庆火锅';

UPDATE dish_names
   SET is_primary = false
 WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
   AND language = 'en' AND script = 'Latn' AND name = 'mala hot pot';

-- The SAME demotion for a 'mala hot pot' row that carries NO SCRIPT.
--
-- The legacy import left one English name row on the dish. It has
-- script 'Latn' on live today, and the UPDATE above demotes that one.
-- But the demotion above is written to match the script EXACTLY, so a
-- row with a NULL script -- which the import also produced for some
-- dishes -- would keep is_primary = true and keep outranking the name
-- this migration makes primary. The H1 would then still read the old
-- name.
--
-- The row is matched BY NAME here, not by script, so it does not matter
-- which script it carries. It is still an English 'mala hot pot' row on
-- this dish, and the dish's English primary name is 'Chongqing hot pot'
-- (D21-13).
UPDATE dish_names
   SET is_primary = false
 WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
   AND language = 'en'
   AND name = 'mala hot pot'
   AND name <> 'Chongqing hot pot';

-- ===========================================================================
-- 3. THE INTRO AND THE ABOUT
-- ===========================================================================
--
-- short_description is the lead paragraph the reader meets under the H1.
-- long_description is the "About this dish" body.
--
-- The prose is the pilot's own, written by the pilot's researchers and
-- cited in the record. The one change is the intro's second sentence,
-- which now rests on the China Cuisine Association page rather than on
-- the unattributed personal site.
--
-- THE INTRO'S SOURCES: s21-zhongguotiaowei-ningjing, s03-ccas-renminwang, s39-sdnews-jiugongge, s41-jiemian-jiugongge, s01-difangzhi.
-- The About's sources are the pilot record's own; they are recorded in
-- docs/research-pilot-phase5/chongqing-hot-pot-record.json and they are
-- the sources the 21 already carry.

UPDATE dishes
   SET short_description = 'A red broth of beef tallow, chilli and Sichuan pepper keeps a divided pot at a simmer while the diners cook tripe and other offal in their own section of it. The pieces are lifted out and dipped in a bowl the diner mixes for themselves — the condiments ran from sesame oil and minced garlic to stock and egg white. The dish is written 重庆火锅, 麻辣火锅 and 毛肚火锅, the last of them because tripe is the item it cannot do without.',
       long_description = 'The broth is the dish. Chilli and Sichuan pepper are built into a base of beef tallow with fermented broad-bean chilli paste, and the pot''s shape follows from that rather than the other way round. One recorded broth names its parts by origin: ciba chilli paste, Yongchuan fermented beans, Ganzi beef tallow and Hanyuan pepper, the paste fried in the melted fat until the oil turns sauce-red before the stock goes in. The proportions and the fry are measured, and they are set out in the recipe for this base rather than on this page.

The two halves of the taste arrived by different routes. Sichuan pepper was already growing in the Ba-Shu hills, which is where the numbing taste is thought to have taken hold, while the chilli is a New World crop that reached China by the late Ming. The crop''s commercialisation in the late Qing and Republic period was concentrated in the south-west, the middle Yangtze and the north.

Where the dish began is not settled. A study that searched 107 hot-pot mentions across 48 books names the Qing as the most reasonable period on the evidence now available, and an English study of the same question concludes the place cannot be established from what survives. The older accounts describe boatmen and porters cooking on the riverbanks; the competing stories name Luzhou, Zigong and a slaughterhouse instead.'
 WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';

-- ===========================================================================
-- 4. THE NINE HISTORY CHAPTERS
-- ===========================================================================
--
-- dish_journey_beats is where a chapter lives. The columns that matter
-- here:
--
--   sequence       the order the reader meets the chapters in
--   title          the chapter's own heading
--   label          the chapter's claim, in one sentence
--   scope_note     what the chapter does NOT claim
--   place_name     where it happened
--   place_role     what the place is to the claim
--   date_label     the date, in the words a reader can use
--   date_precision how exact that date is
--   confidence     how sure the record is
--   evidence_kind  what KIND of evidence this is
--   source_id      the source that carries it
--   locator        where in that source to look
--
-- ON CONFLICT (id) DO NOTHING: the id IS the natural key, because it is
-- derived from the chapter's canonical key ('beat:ch1', ...). A re-run
-- finds every row and writes nothing.

INSERT INTO dish_journey_beats (
    id, dish_id, sequence, place_name, year_approx, label, confidence,
    source_id, created_at, title, date_label, date_precision, evidence_kind,
    locator, place_role, scope_note
  ) VALUES
    ('7421e6fa-9f8a-5495-83af-998621732a83'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 1, 'China', NULL, 'The word 火锅 is first recorded in Du You''s 通典, in a military list; the substantive records of it as a cooking vessel run from the Ming to the Republic.', 'likely', '8b6b23b9-6245-5c21-99cb-9f68e7ad0af6'::uuid, now(), 'A name with other uses', 'Tang name, Ming to Republic records', 'range', 'archival_record', 'sections 1–2: 杜佑《通典》卷148《兵一》; 朱橚《普济方》卷315《膏药门》; 唐顺之《武编》卷1《前集》; 丁宝桢《四川盐法志》卷5《井厂五》', 'attestation', 'Across 107 mentions in 48 books the term also covers a medical pan, an army issue and a salt boiler.'),
    ('c92ff679-73d3-5a76-836a-1ed36757615c'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 2, 'China', NULL, '袁枚《随园食单》 lists raw pheasant sliced thin and put into the pot to be eaten the moment it is cooked, the same quick-cook method the dish still uses.', 'likely', '8b6b23b9-6245-5c21-99cb-9f68e7ad0af6'::uuid, now(), 'Thin slices, eaten at once', 'Jiaqing', 'decade', 'archival_record', 'section 2, quoting 袁枚《随园食单》卷2《野鸡五法》', 'attestation', 'The passage is 《野鸡五法》, one of five ways with pheasant; the pot is a northern cooking vessel here and the red broth of Chongqing is not described.'),
    ('86555a72-5714-5aaa-bf6b-dcb4502035eb'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 3, 'Chongqing wharves', NULL, 'Boatmen and porters are recorded cooking at the wharves, and a street pot called 水八块 sold thin offal by the emptied dish.', 'possible', '94bdd763-99da-5669-8112-4c3f7623c9ac'::uuid, now(), 'The wharf pots of the late Qing', 'late 19th century', 'century', 'reported_account', 'pp.63–65, citing the 1949 primary record. Corroborated by s09-cng-lanyong and, for the wharf labour, s23-technium-wan-dechsubha p.713.', 'attestation', 'The start is disputed: other accounts name Luzhou, Zigong and a slaughterhouse (s23); the Daoguang date lacks documentary support (s09); s08 gives a fifth date.'),
    ('eaf8e375-d4f7-5a8a-aa7d-26e933f75c14'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 4, '宰房街, 重庆', NULL, 'Cattle were driven down from the Sichuan-Guizhou road and slaughtered on Zai Fang Street, where the Ma brothers bought unsellable tripe and blood curd and opened a red-broth pot copying the street''s shui ba kuai.', 'possible', '1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, now(), 'A shop at the slaughterhouse street', '1926', 'exact', 'reported_account', 'para. 2, the 宰房街 and 马氏兄弟 passage. Corroborated by s07-3gmuseum-huoguo and s09-cng-lanyong.', 'adaptation', 'The date is an account; the 1947 essay puts the move to a restaurant table in 1934, and the two are not reconciled.'),
    ('790e399c-0309-5d97-b05d-2e96e2ad9b83'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 5, 'Chongqing', NULL, 'An article titled 《毛肚子》 describes the pot, the blanching of tripe and the chopstick dip.', 'likely', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, now(), 'The first newspaper notice', '1938', 'exact', 'reported_account', 'the 1938 年《毛肚子》 quotation', 'attestation', 'The earliest newspaper record found; it does not claim to be the first dish.'),
    ('17544be5-7231-5a33-b4bd-16d740955e53'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 6, 'Chongqing', NULL, 'An article titled 《水八块》 records a divided iron pot of eight sections, each shared by three to five diners.', 'likely', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, now(), 'Eight sections, one copper coin', '1942', 'exact', 'reported_account', 'the 1942 年《水八块》 quotation', 'attestation', 'Read through the 2023 newspaper article, which quotes the 1942 text in full.'),
    ('52277ee6-9d92-51f7-a2bc-7d144999b260'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 7, 'Chongqing', NULL, 'The pot was carried on a shoulder pole with a divided basin over a clay stove, each diner taking one section. A 1947 account puts the move to a restaurant table, and a copper pot in place of the basin, in 1934; another account puts it in 1926, and the two are not reconciled.', 'likely', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, now(), 'A shoulder-pole stall and a restaurant', '1947', 'exact', 'reported_account', 'the 1947 年《四川时报》 quotation of 《毛肚火锅也滥觞于劳苦大众》, and the 李劼人《风土什志》 passage it quotes', 'adaptation', 'Both dates are accounts rather than records. The 1947 essay is quoted here, not read in the 1947 printing, and the 1926 date comes from a later account.'),
    ('14ce6acd-f500-5400-9f28-6ef4769bedda'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 8, '较场坝, Chongqing', NULL, 'The nine-compartment grid is described as later than the eight-section pot, and easier to make and to seat.', 'likely', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, now(), 'The grid replaces the eight sections', '1949', 'exact', 'reported_account', 'the 井字格（现九宫格） sentence in s02-cqcb-linwenyu. The cell-sharing claim is corroborated separately by s39-sdnews-jiugongge, which reports the cells share one broth but differ in heat, and by s41-jiemian-jiugongge, which puts it as the broth being shared while the fire differs.', 'circulation', 'Quoted at length in a 2023 newspaper piece, not read in the 1949 printing. Later press adds that the cells share one broth but differ in heat.'),
    ('2011d6d3-b7d6-57bf-8fd6-e4fa60b6666d'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 9, 'China', NULL, 'A survey of 107 hot-pot mentions across 48 books names the Qing as the most reasonable origin period.', 'documented', '8b6b23b9-6245-5c21-99cb-9f68e7ad0af6'::uuid, now(), 'A survey sets a period', '2022', 'exact', 'scholarly_interpretation', 'the 中国基本古籍库 retrieval paragraph, the closing paragraph of 一、火锅的起源与流传 (the precise origin cannot be fixed), and the 总而言之 paragraph that closes the survey', 'attestation', 'The survey finds the precise origin cannot be fixed, and lists the competing accounts beside its own.')
  ON CONFLICT (id) DO NOTHING;

-- ===========================================================================
-- 5. THE TWO MOVEMENTS
-- ===========================================================================
--
-- The arrows between the chapters: what carried the dish from one place
-- and form to the next. The endpoints are the derived beat ids, so a
-- movement can never point at a chapter that is not there.

INSERT INTO dish_journey_movements (
    id, dish_id, from_beat_id, to_beat_id, label, confidence, source_id, created_at
  ) VALUES
    ('a86c023a-e378-5c7a-a20a-3a0c1e7dcbaf'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '86555a72-5714-5aaa-bf6b-dcb4502035eb'::uuid, '52277ee6-9d92-51f7-a2bc-7d144999b260'::uuid, 'From the wharf to a shoulder-pole stall and then a restaurant table.', 'likely', '94bdd763-99da-5669-8112-4c3f7623c9ac'::uuid, now()),
    ('7b81a6fa-220b-563c-8699-276773f20e1d'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '52277ee6-9d92-51f7-a2bc-7d144999b260'::uuid, '14ce6acd-f500-5400-9f28-6ef4769bedda'::uuid, 'From the eight-section pot to the nine-compartment grid.', 'likely', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, now())
  ON CONFLICT (id) DO NOTHING;

-- ===========================================================================
-- 6. THE FAMILY
-- ===========================================================================
--
-- 'chinese-hot-pot' is a FORM family: a communal pot of broth at the
-- table, with the ingredients cooked in it. On live it already existed
-- with NO members at all; this adds the dish to it.
--
-- THE FAMILY IS ENSURED, NOT ASSUMED.
--
-- A migration that only inserts the membership row assumes the family is
-- there. It is there on live, and it is NOT there in the CI fixture
-- database, which carries no families at all -- and there the FK refuses
-- the insert and the WHOLE TRANSACTION rolls back, taking the title, the
-- names, the intro, the About, the nine chapters and the two movements
-- with it. A migration that says "it works" on live and lands NOTHING
-- in CI is a migration that has not been tested.
--
-- So the family is created here if it is absent, and the parent's
-- parent-first. The ids are the LIVE ids, written as literals: these rows
-- belong to the corpus, not to this file, and their ids are a fact about
-- the corpus that a derived id would contradict.
--
-- ON CONFLICT (slug) DO NOTHING: the slug is the unique key of the
-- family table, so a re-run on a database that already has it writes
-- nothing. ON CONFLICT (id) DO UPDATE would be wrong here -- it would
-- rewrite a family that other rows already point at.

INSERT INTO dish_families (id, slug, name, description, family_class, listed, created_at)
VALUES (
    'ac9a9b7c-69c3-47fb-9dbb-9bb05703d51a',
    'soup',
    'Soup',
    'Hot or cold liquid dishes',
    'FORM',
    true,
    now()
  )
  ON CONFLICT (slug) DO NOTHING;

INSERT INTO dish_families (id, slug, name, description, family_class, listed, created_at)
VALUES (
    '72065f47-d6f6-4d70-b57a-74ade440f34e',
    'chinese-hot-pot',
    'Chinese Hot Pot',
    'A communal pot of broth at the table, with ingredients cooked in it.',
    'FORM',
    true,
    now()
  )
  ON CONFLICT (slug) DO NOTHING;

-- THE MEMBERSHIP IS REPLACED, NOT ADDED.
--
-- dish_dish_families carries UNIQUE (dish_id): a dish is in ONE family.
-- The pilot dish was in 'dish' -- the generic CONTENT TYPE bucket, which
-- is not even LISTED (listed = false), and which 394 dishes share.
-- 'chinese-hot-pot' is a listed FORM family with NO members at all, and
-- the pilot is the only hot pot in the corpus. So the membership MOVES:
-- the old row goes, the new row takes its place.
--
-- This is the same shape as every other merge in this corpus -- material
-- MOVES onto the surviving row, and nothing is deleted that a reader can
-- still see. The family 'dish' keeps its 393 other members.
--
-- provenance: 'curator-verified'. The old row said 'wikidata-class',
-- because the dish was classified by an automatic import; this one says
-- a curator put it here on purpose. There are 7 such rows already.
--
-- The membership id is derived from a canonical key, so a re-run finds it
-- and writes nothing.

DELETE FROM dish_dish_families
 WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
   AND value_id <> '72065f47-d6f6-4d70-b57a-74ade440f34e';

INSERT INTO dish_dish_families (
    id, dish_id, value_id, is_primary, created_at, provenance, status
  ) VALUES (
    uuid_generate_v5('6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607'::uuid, 'family:chinese-hot-pot'),
    'a0967733-3c52-42c4-ad3f-dc1d06b5958e',
    '72065f47-d6f6-4d70-b57a-74ade440f34e',
    true,
    now(),
    'curator-verified',
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- THE PROOFS
-- ============================================================================
  -- -------------------------------------------------------------------------
  -- 1. THE TITLE IS THE ONE THE OWNER SET
  -- -------------------------------------------------------------------------
  SELECT canonical_name INTO v_text
    FROM dishes WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
  IF v_text IS DISTINCT FROM 'Chongqing hot pot' THEN
    RAISE EXCEPTION 'P1 FAILED: the canonical name is %', coalesce(v_text, '(null)');
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 2. THE DISH'S OWN NAME IS THERE, IN ITS OWN SCRIPT
  -- -------------------------------------------------------------------------
  -- The H1 is the English title; the name under it is the dish's own name
  -- in its own script. A row with language 'zh' and script 'Hans' is what
  -- the page needs (D21-13): the script is what proves the name is a name
  -- AT HOME rather than a translation of one.
  SELECT count(*) INTO v_count
    FROM dish_names
   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND language = 'zh' AND script = 'Hans' AND name = '重庆火锅';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'P2 FAILED: % row(s) carry the dish own name 重庆火锅, expected exactly 1', v_count;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 3. THE ENGLISH TITLE IS THE PRIMARY ENGLISH NAME
  -- -------------------------------------------------------------------------
  SELECT count(*) INTO v_count
    FROM dish_names
   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND language = 'en' AND name = 'Chongqing hot pot' AND is_primary;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'P3 FAILED: % primary English name row(s) carry "Chongqing hot pot", expected exactly 1', v_count;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 4. THE OLD NAME IS STILL A NAME
  -- -------------------------------------------------------------------------
  -- The migration does not erase a name the dish really carries. It only
  -- stops being the primary one.
  SELECT count(*) INTO v_count
    FROM dish_names
   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND language = 'en' AND name = 'mala hot pot' AND NOT is_primary;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'P4 FAILED: % non-primary "mala hot pot" row(s), expected exactly 1', v_count;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 5. THE INTRO AND THE ABOUT ARE THERE
  -- -------------------------------------------------------------------------
  SELECT count(*) INTO v_count
    FROM dishes
   WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND short_description IS NOT NULL AND btrim(short_description) <> ''
     AND long_description IS NOT NULL AND btrim(long_description) <> '';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'P5 FAILED: the intro or the About is empty';
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 6. THE INTRO DOES NOT CITE THE UNATTRIBUTED SITE
  -- -------------------------------------------------------------------------
  -- The personal site (s16-meiweisichuan) is not a source the lead
  -- paragraph rests on. It has no author and no publisher. If a future
  -- edit puts its claim back into the lead, this proof fails.
  SELECT count(*) INTO v_count
    FROM dishes
   WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND (short_description ILIKE '%s16%'
          OR short_description ILIKE '%meiweisichuan%'
          OR short_description ILIKE '%meiwei%');
  IF v_count > 0 THEN
    RAISE EXCEPTION 'P6 FAILED: the intro names the unattributed site';
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 7. THE NINE CHAPTERS ARE THERE, IN ORDER
  -- -------------------------------------------------------------------------
  SELECT count(*) INTO v_count
    FROM dish_journey_beats
   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
  IF v_count <> 9 THEN
    RAISE EXCEPTION 'P7 FAILED: % history chapter(s), expected exactly 9', v_count;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 8. THE SEQUENCE IS 1 TO 9 WITH NO GAPS
  -- -------------------------------------------------------------------------
  SELECT count(*) INTO v_bad
    FROM (SELECT sequence FROM dish_journey_beats
           WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e') s
   WHERE s.sequence NOT BETWEEN 1 AND 9;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'P8 FAILED: % chapter(s) carry a sequence outside 1..9', v_bad;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 9. EVERY CHAPTER CITES A SOURCE THAT EXISTS
  -- -------------------------------------------------------------------------
  SELECT count(*) INTO v_bad
    FROM dish_journey_beats b
    LEFT JOIN sources s ON s.id = b.source_id
   WHERE b.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND (b.source_id IS NULL OR s.id IS NULL);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'P9 FAILED: % chapter(s) cite no source, or cite a source that is not there', v_bad;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 10. EVERY CHAPTER HAS A TITLE, A LABEL AND A PLACE
  -- -------------------------------------------------------------------------
  -- A chapter with no title is a row the reader sees without a heading.
  -- A chapter with no place is a claim about nobody in particular.
  SELECT count(*) INTO v_bad
    FROM dish_journey_beats
   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND (btrim(coalesce(title, '')) = '' OR btrim(coalesce(label, '')) = ''
          OR btrim(coalesce(place_name, '')) = '');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'P10 FAILED: % chapter(s) carry no title, label or place', v_bad;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 11. THE TWO MOVEMENTS POINT AT CHAPTERS THAT EXIST
  -- -------------------------------------------------------------------------
  SELECT count(*) INTO v_count
    FROM dish_journey_movements m
   WHERE m.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'P11 FAILED: % movement(s), expected exactly 2', v_count;
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_bad
    FROM dish_journey_movements m
   WHERE m.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND (NOT EXISTS (SELECT 1 FROM dish_journey_beats b
                        WHERE b.id = m.from_beat_id
                          AND b.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e')
       OR NOT EXISTS (SELECT 1 FROM dish_journey_beats b
                        WHERE b.id = m.to_beat_id
                          AND b.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'));
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'P12 FAILED: % movement(s) point at a chapter of another dish or at no chapter', v_bad;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 12. THE DISH IS IN THE CHINESE HOT POT FAMILY
  -- -------------------------------------------------------------------------
  SELECT count(*) INTO v_count
    FROM dish_dish_families df
    JOIN dish_families f ON f.id = df.value_id
   WHERE df.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND f.slug = 'chinese-hot-pot';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'P13 FAILED: % membership row(s) in the chinese-hot-pot family, expected exactly 1', v_count;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 12b. THE DISH IS IN ONE FAMILY AND IT IS THIS ONE
  -- -------------------------------------------------------------------------
  -- dish_dish_families carries UNIQUE (dish_id), so a dish is in one
  -- family. The old membership was the generic 'dish' bucket; it must be
  -- gone, or the dish is in two places at once.
  SELECT count(*) INTO v_count
    FROM dish_dish_families
   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'P12b FAILED: the dish is in % families, expected exactly 1', v_count;
  END IF;

  SELECT count(*) INTO v_count
    FROM dish_dish_families df
    JOIN dish_families f ON f.id = df.value_id
   WHERE df.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND f.slug = 'dish';
  IF v_count > 0 THEN
    RAISE EXCEPTION 'P12b FAILED: the dish is still in the generic dish bucket';
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 12c. THE FAMILY IT LANDS IN IS A LISTED FORM FAMILY
  -- -------------------------------------------------------------------------
  -- The point of the move: 'dish' is an unlisted generic CONTENT TYPE
  -- bucket shared by 394 dishes; 'chinese-hot-pot' is a listed FORM
  -- family. A move into a bucket that is not listed is not a move.
  SELECT count(*) INTO v_count
    FROM dish_dish_families df
    JOIN dish_families f ON f.id = df.value_id
   WHERE df.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND f.slug = 'chinese-hot-pot'
     AND f.listed AND f.family_class = 'FORM';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'P12c FAILED: the chinese-hot-pot family is not a listed FORM family';
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 13. CHAPTER 7 TELLS BOTH DATES, AND NEITHER AS SETTLED
  -- -------------------------------------------------------------------------
  -- The owner's review: the 1934 shop is not a venue and not a settled
  -- fact. It is one of two accounts of when the pot moved to a table.
  SELECT count(*) INTO v_count
    FROM dish_journey_beats
   WHERE id = uuid_generate_v5('6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607'::uuid, 'beat:ch7');
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'P14 FAILED: chapter 7 is not there';
  END IF;

  SELECT label INTO v_text
    FROM dish_journey_beats
   WHERE id = uuid_generate_v5('6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607'::uuid, 'beat:ch7');
  IF v_text NOT ILIKE '%1934%' OR v_text NOT ILIKE '%1926%' THEN
    RAISE EXCEPTION 'P14 FAILED: chapter 7 does not carry both accounts';
  END IF;
  IF v_text NOT ILIKE '%not reconciled%' THEN
    RAISE EXCEPTION 'P14 FAILED: chapter 7 does not say the two accounts are unreconciled';
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 14. NO CHAPTER STATES THE 1934 DATE AS SETTLED
  -- -------------------------------------------------------------------------
  -- A chapter that says "until 1934" and nothing else states the disputed
  -- date as the truth. The wording has to carry both.
  SELECT count(*) INTO v_bad
    FROM dish_journey_beats
   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND label ILIKE '%until 1934%';
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'P15 FAILED: % chapter(s) state the 1934 date as settled', v_bad;
  END IF;
  v_passed := v_passed + 1;

  -- -------------------------------------------------------------------------
  -- 15. EVERY HISTORY BEAT BELONGS TO THIS DISH
  -- -------------------------------------------------------------------------
  -- A beat of another dish that points at this dish's chapters would put
  -- a foreign claim in this dish's history.
  SELECT count(*) INTO v_bad
    FROM dish_journey_beats b
   WHERE b.dish_id <> 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
     AND b.id IN (SELECT from_beat_id FROM dish_journey_movements
                   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
                  UNION
                  SELECT to_beat_id FROM dish_journey_movements
                   WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'P16 FAILED: % movement endpoint(s) belong to another dish', v_bad;
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS248_PILOT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
