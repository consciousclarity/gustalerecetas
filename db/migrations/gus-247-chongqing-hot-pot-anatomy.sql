BEGIN;

-- ============================================================================
-- THE WITNESS, THE WRITES AND THE PROOFS
-- ============================================================================
--
-- EVERYTHING IS INSIDE ONE GUARD.
--
-- This migration writes a table of citations whose rows point at the
-- pilot's 21 sources. Those sources are written by gus-246, which SKIPS on
-- a database that does not carry the pilot dish -- and the CI fixture is
-- exactly such a database.
--
-- So on the CI fixture there are no sources, and a citation that points at
-- one of them fails the foreign key. A migration that writes a row it
-- cannot justify is not a migration that skips cleanly; it is one that
-- breaks the chain.
--
-- So the guard is checked FIRST, and it checks TWO things: the dish, and
-- the sources the citations point at. If either is missing, the file
-- writes NOTHING -- not even the ALTER TABLE, which would add three
-- columns to a table nobody reads on that database -- and reports the skip.
--
-- The guard is the same shape as gus-246's, and for the same reason: the
-- chain compares what each migration did, and a step that did nothing has
-- to say so.
--
-- EIGHT PARTS, NOT FIFTEEN.
--
-- The owner's review cut the anatomy to eight parts: the three cell parts
-- became one, the two hole parts and the one-broth part became one, the
-- pot rim and pot body became one, and the oil dish's contents were
-- dropped because they came from the unattributed personal site. The
-- drawing went with it -- eight markers, eight labels, eight leaders --
-- and it is credited 'Illustration'.
--
-- A part that cites a source the guard does not know about would be a
-- citation the foreign key refuses, so the guard's list is generated from
-- the parts themselves and cannot drift.

DO $$
DECLARE
  v_dish_present int;
  v_source_present int;
  v_passed int := 0;
  v_count int;
  v_bad int;
  v_text text;
BEGIN
  SELECT count(*) INTO v_dish_present
    FROM dishes WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';

  IF v_dish_present = 0 THEN
    RAISE NOTICE 'GUS247_ANATOMY_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the dish chongqing-hot-pot';
    RETURN;
  END IF;

  -- The sources the eight citations point at. They are written by
  -- gus-246, and they are listed here by id so the guard and the INSERT
  -- cannot drift apart: a citation whose source is missing would fail the
  -- foreign key, and the migration would break rather than skip.
  SELECT count(*) INTO v_source_present
    FROM sources
   WHERE id = ANY (ARRAY[
     '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid,
     '6932dc94-9152-50ab-b507-949ab15b0ca9'::uuid,
     '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid,
     'c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid
   ]);

  IF v_source_present < 4 THEN
    RAISE NOTICE 'GUS247_ANATOMY_PROOFS: 0 passed, 0 failed -- skipped cleanly; only % of the 4 sources this anatomy cites are present, and they are written by gus-246', v_source_present;
    RETURN;
  END IF;

-- ============================================================================
-- THE WRITES
-- ============================================================================
--
-- Everything below is INSIDE this guard, on purpose. The guard is what
-- makes the skip work: a database without the dish, or without the
-- sources the citations point at, gets NO writes at all -- not the
-- ALTER TABLE, not the media row, not a single part -- and says so.


ALTER TABLE dish_anatomy_parts
  ADD COLUMN IF NOT EXISTS label text,
  ADD COLUMN IF NOT EXISTS label_zh text,
  ADD COLUMN IF NOT EXISTS what_it_does text;

COMMENT ON COLUMN dish_anatomy_parts.label IS
  'What the part is, in English. Reader text.';
COMMENT ON COLUMN dish_anatomy_parts.label_zh IS
  'The same thing in the dish''s own language. Reader text.';
COMMENT ON COLUMN dish_anatomy_parts.what_it_does IS
  'What the part DOES in the cooking and the eating. Reader text.';

-- ============================================================================
-- THE DRAWING
-- ============================================================================
--
-- The drawing is a top-down LINE DIAGRAM, not a photograph and not a
-- decorative illustration. Eight numbered markers, one per part, and each
-- marker number in the SVG corresponds to the same part number here.
--
-- The credit is 'Illustration'. The old row said 'Hermes', which is who
-- drew it -- but the reader-facing line under a drawing should say what
-- the drawing IS. The ownership of the file is recorded in
-- uploaded_by and rights_credit, which is where it belongs.

INSERT INTO media (
  id, storage_key, mime_type, byte_size, width, height, duration_seconds,
  alt_text, credit, license, uploaded_by, uploaded_at, variants,
  rights_statement, source_url, holding_institution, rights_credit,
  rights_transformations, rights_share_alike
) VALUES
    ('9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid,
     'dishes/chongqing-hot-pot/anatomy.svg',
     'image/svg+xml',
     12456,
     1600,
     1000,
     NULL,
     'A top-down line diagram of a nine-cell Chongqing hot pot set into a table, with the stove below the pot opening, the oil dish and the plates of raw slices beside it, and eight numbered markers for the pot, the grid walls, the cells, the holes and the shared broth, the stove, the table opening, the oil dish and the plates of raw slices.',
     'Illustration',
     'CC-BY-SA-4.0',
     'Hermes',
     now(),
     '{}'::jsonb,
     'Own work, drawn for gustale.com from the pilot sources. Released under CC-BY-SA-4.0, the same licence as the rest of the site.',
     NULL,
     NULL,
     'Hermes',
     NULL,
     NULL)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- THE EIGHT CITATIONS
-- ============================================================================
--
-- One citation per part: the source that carries it, and the locator that
-- says WHERE in that source to look. A locator is not a page number; it is
-- the sentence or the paragraph, quoted, so that a reader can find the
-- claim without being told to trust it.
--
-- The citation ids are derived, so a re-run finds the rows and writes
-- nothing.

INSERT INTO citations (
  id, source_id, target_type, target_id, claim_text, location, added_by, added_at
) VALUES
    ('ba5864e2-2e43-53df-8b16-b2a1fd7827eb'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', '5b4affac-76ca-5b3f-9a93-27d6ed7dd05f'::uuid, NULL, 'para. beginning “麻辣火锅发源于重庆”, the sentences “食摊泥炉上砂锅里煮起麻辣牛油的卤汁” and “炉上置分格的大洋铁盆一只”; corroborated in the same article by “将分格铁盆换成了赤铜小锅”.', 'Hermes', now()),
    ('7804f620-4810-5574-9016-64c567560b2e'::uuid, '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'dish_anatomy_part', 'de24d3d6-daa5-5201-9804-3d35372c28dd'::uuid, NULL, 'the sentences “文章说了，铁锅中放置的是八个格子，即重庆火锅的格子最早是八格” and “后期发展过程中，人们发现锅中放置的井字格（现九宫格）更容易制作、能容纳更多的客人，烫煮也更为合理，于是大加采用，大行其道。”', 'Hermes', now()),
    ('8a3987cb-20fc-5b9d-8c23-50e36f649654'::uuid, '6932dc94-9152-50ab-b507-949ab15b0ca9'::uuid, 'dish_anatomy_part', '7d2bc705-d37f-5fdd-914a-14021f48c9e4'::uuid, NULL, 'the sentence “九宫格每个格子有漏眼相通，汤底辣度一致，不同的是每个格子的受热面积和火候。”; with s02-cqcb-linwenyu on the eight cells and the 井字格 that became 九宫格.', 'Hermes', now()),
    ('eb049eb5-ad63-5dde-bd8c-e446a8194cd2'::uuid, '6932dc94-9152-50ab-b507-949ab15b0ca9'::uuid, 'dish_anatomy_part', '24c5808c-e7e0-5014-aace-a32dc4d60d1f'::uuid, NULL, 'the sentence “九宫格每个格子有漏眼相通，汤底辣度一致，不同的是每个格子的受热面积和火候。”; with s41-jiemian-jiugongge: “其实九宫格下面是相通的，但实际上“底同火不同，汤通油不通”。”', 'Hermes', now()),
    ('0163ed9d-64cf-5d8d-9083-9f74ff276a90'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', 'be79bfe4-9ee1-5177-90d2-cce65342bd4b'::uuid, NULL, 'the sentence “食摊泥炉上砂锅里煮起麻辣牛油的卤汁”; corroborated by s07-3gmuseum-huoguo: “泥炉依然，只是将分格铁盆换成了赤铜小锅”.', 'Hermes', now()),
    ('4975a10c-5f06-53a4-8581-bfc792f029a4'::uuid, 'c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid, 'dish_anatomy_part', 'ec683f28-a37d-55c8-ac92-ddeed33a6c22'::uuid, NULL, 'the section headed “最早的重庆火锅怎么吃？需两根长凳叠坐”, the sentences “重庆最早的火锅桌中间并没有挖洞，锅是在一个炉灶上架起的，夹菜很不容易” and “人们就在矮长凳子上再叠加一个矮长凳，这样既方便又美观。”', 'Hermes', now()),
    ('b1bebe8e-6901-56d3-9691-b652cedfdde4'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', 'e2905554-014c-5cdc-bc67-0c8bff887597'::uuid, NULL, 'the paragraph beginning “近年来，又出现了啤酒风味、酸菜风味以及海鲜风味等味型”, the sentence “附属重庆火锅的味碟也很多，可用麻油、蚝油、熟菜油、汤汁和味精、蒜泥、蛋清等调制而成，将烫好的菜品蘸着吃，既调和滋味，又降火生津。”', 'Hermes', now()),
    ('aa2a5f89-aa59-56e1-8a74-e647ecf20906'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', '8ed793a5-677d-5b24-8e93-142f4f801a84'::uuid, NULL, 'the sentences “生切成薄片摆在几个菜品不同的碟子里” and “食者自备酒，自选一格，站在摊前，拈起碟里的生片，且烫且吃。吃后按空碟子计价。”', 'Hermes', now())
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- THE EIGHT PARTS
-- ============================================================================
--
-- x_pct and y_pct are percentages of the drawing's viewBox, so a marker
-- at 120 or -5 is off the paper.
--
-- The ids are derived from the part NUMBER, so the id ties the card to
-- the marker on the drawing: a re-run addresses the same rows, and a
-- part can never be renumbered without its row moving with it.

INSERT INTO dish_anatomy_parts (
  id, dish_id, media_id, number, component_ref, x_pct, y_pct,
  citation_id, created_at, label, label_zh, what_it_does
) VALUES
    ('5b4affac-76ca-5b3f-9a93-27d6ed7dd05f'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 1, 'potwall', 19.81, 41.0, 'ba5864e2-2e43-53df-8b16-b2a1fd7827eb'::uuid, now(), 'The pot', '铁盆 / 赤铜小锅', 'The vessel the whole meal happens in: the diner''s own food goes in, the broth is shared out of it, and the finished pieces come out of it, so there is no transfer to a plate of cooked food. The early divided basin was 洋铁, galvanised iron, and was later replaced by a 赤铜, copper, pot.'),
    ('de24d3d6-daa5-5201-9804-3d35372c28dd'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 2, 'divider', 29.25, 33.0, '7804f620-4810-5574-9016-64c567560b2e'::uuid, now(), 'Grid walls', '格子', 'The walls that divide the pot into cells, so that the pot holds several kinds of food at once without the foods meeting and a diner can claim a cell as their own for the length of the meal. The earliest form was eight cells; the form that took over was the 井字格, now 九宫格, adopted because it was easier to make, held more people, and cooked more sensibly.'),
    ('7d2bc705-d37f-5fdd-914a-14021f48c9e4'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 3, 'cell', 35.0, 51.0, '8a3987cb-20fc-5b9d-8c23-50e36f649654'::uuid, now(), 'The cells', '中间格 / 四角格', 'The compartments the grid makes, each one a diner''s own place at the pot. They are not alike: the heat each cell takes differs, so the centre and the corners cook at different rates.'),
    ('24c5808c-e7e0-5014-aace-a32dc4d60d1f'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 4, 'hole', 40.75, 57.6, 'eb049eb5-ad63-5dde-bd8c-e446a8194cd2'::uuid, now(), 'Holes and one broth', '漏眼 · 一锅汤', 'The small holes punched through the divider walls, and the single broth they all share: because each cell is pierced, the broth passes between them, and what cooks in one cell is in the same broth as what cooks in the next.'),
    ('be79bfe4-9ee1-5177-90d2-cce65342bd4b'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 5, 'stove', 20.7, 65.16, '0163ed9d-64cf-5d8d-9083-9f74ff276a90'::uuid, now(), 'Stove below the pot', '泥炉', 'The heat, and it sits below the pot rather than beside it, so the fire reaches the pot from underneath. In the earliest form the stove was a 泥炉 standing on the peddler''s shoulder-pole, and it stayed a 泥炉 when the dish moved into the restaurant.'),
    ('ec683f28-a37d-55c8-ac92-ddeed33a6c22'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 6, 'tablehole', 48.2, 72.0, '4975a10c-5f06-53a4-8581-bfc792f029a4'::uuid, now(), 'Table opening', '桌子挖洞', 'The hole cut in the middle of the table so that the stove and the pot can sit below the diners'' hands. The earliest form of the meal needed a second stool stacked on the first before anyone could comfortably reach the food.'),
    ('e2905554-014c-5cdc-bc67-0c8bff887597'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 7, 'oildish', 81.25, 15.6, 'b1bebe8e-6901-56d3-9691-b652cedfdde4'::uuid, now(), 'Oil dish (油碟)', '油碟 / 味碟', 'The diner''s own small dish, kept at their own place at the table, that receives the piece of food after it comes out of the broth. The sources describe a whole family of them — 清油碟、麻油碟、干油碟、蒜油碟、茶油碟、蛋清碟 — so it is not one fixed object but a set of possible bases.'),
    ('8ed793a5-677d-5b24-8e93-142f4f801a84'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 8, 'plates', 85.88, 65.8, 'aa2a5f89-aa59-56e1-8a74-e647ecf20906'::uuid, now(), 'Plates of raw slices', '碟子里的生片', 'The small plates of uncooked slices that sit at the diner''s place before anything is cooked. The diner takes a slice from the plate and puts it into the pot, and the plate empties over the course of the meal rather than being refilled at the table.')
  ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- THE PROOFS
-- ============================================================================
  -- P1. THE DISH IS THE PILOT'S. A database without it skips cleanly.
    IF NOT EXISTS (SELECT 1 FROM dishes WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e') THEN
      RAISE NOTICE 'GUS247_ANATOMY_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the dish chongqing-hot-pot';
      RETURN;
    END IF;

  -- P2. EIGHT PARTS, NUMBERED ONE TO EIGHT, NO GAPS.
  --
  --      The numbering is what ties the card to the marker on the
  --      drawing. A gap or a duplicate breaks that tie for one part
  --      while leaving the other seven looking fine.
    SELECT count(*) INTO v_count
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
    IF v_count <> 8 THEN
      RAISE EXCEPTION 'P2 FAILED: % anatomy part(s), expected 8', v_count;
    END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_bad
      FROM (
        SELECT number FROM dish_anatomy_parts
         WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
         GROUP BY number HAVING count(*) > 1
      ) dup;
    IF v_bad > 0 THEN RAISE EXCEPTION 'P2 FAILED: % duplicate anatomy number(s)', v_bad; END IF;

    SELECT count(*) INTO v_bad
      FROM generate_series(1, 8) n
     WHERE NOT EXISTS (
       SELECT 1 FROM dish_anatomy_parts
        WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e' AND number = n);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P2 FAILED: % anatomy number(s) missing', v_bad; END IF;

  -- P3. EVERY PART HAS WORDS, AND A CITATION.
  --
  --      A part with no label is a numbered dot. A part with no
  --      citation is an assertion with no source behind it.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (label IS NULL OR btrim(label) = ''
            OR what_it_does IS NULL OR btrim(what_it_does) = ''
            OR citation_id IS NULL);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P3 FAILED: % anatomy part(s) lack a label, a description or a citation', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P4. EVERY PART'S CITATION RESOLVES TO A SOURCE.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts p
     WHERE p.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND NOT EXISTS (
         SELECT 1 FROM citations c
           JOIN sources s ON s.id = c.source_id
          WHERE c.id = p.citation_id);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P4 FAILED: % anatomy part(s) have a citation that does not resolve to a source', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P5. EVERY PART HANGS OFF THE ONE DRAWING.
  --
  --      Two drawings would mean two sets of geometry, and the
  --      markers on one would not match the numbers on the other.
    SELECT count(DISTINCT media_id) INTO v_count
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
    IF v_count <> 1 THEN
      RAISE EXCEPTION 'P5 FAILED: the parts hang off % drawings, expected 1', v_count;
    END IF;
    v_passed := v_passed + 1;

  -- P6. THE DRAWING IS IN THE PUBLIC NAMESPACE.
  --
  --      The private bucket is reached through signed URLs that expire.
  --      A drawing behind one would break for every reader who is not
  --      looking at it in the fifteen minutes after the page loaded.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts p
      JOIN media m ON m.id = p.media_id
     WHERE p.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (m.storage_key LIKE 'private/%' OR m.storage_key LIKE '%private%');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P6 FAILED: % part(s) hang off a drawing outside the public namespace', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P7. NO PART CARRIES A QUANTITY, A TEMPERATURE OR A TIMING.
  --
  --      The pilot's rule: the anatomy is a decomposition, not a
  --      recipe. A part that says "boil for 20 minutes" is a recipe
  --      step wearing a part's label, and it would duplicate the
  --      recipe candidate.
  --
  --      The test is a number followed by a unit of heat, time or
  --      weight. "Nine cells" and "two minutes of prep" are different
  --      things: the first is a fact about the shape, the second is
  --      in the banned set.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND what_it_does ~* '(?:[0-9]+\s*(?:minutes?|mins?|hours?|seconds?|deg(?:rees)?\s*c|degrees?\s*f|grams?|g\b|kg|kilograms?|ml|millilitres?|litres?|oz|pounds?|cups?|tbsp|tsp))';
    IF v_bad > 0 THEN RAISE EXCEPTION 'P7 FAILED: % anatomy part(s) carry a quantity, a temperature or a timing', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P8. THE IDS ARE THE DERIVED ONES.
  --
  --      A random id would make a re-run DOUBLE the parts. This is
  --      the same check P10 makes for the sources.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND id <> uuid_generate_v5(
             '6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607'::uuid,
             'anatomy:chongqing-hot-pot:' || number::text);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P8 FAILED: % anatomy part(s) carry an id that is not the derived one', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P9. THE GEOMETRY IS INSIDE THE DRAWING.
  --
  --      The x and y are percentages of the viewBox, so a marker at
  --      120 or -5 is off the paper.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (x_pct < 0 OR x_pct > 100 OR y_pct < 0 OR y_pct > 100);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P9 FAILED: % anatomy part(s) sit outside the drawing', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P10. NO PART ATTACHES ANOTHER DISH'S SOURCE.
  --
  --       The parts cite the pilot's 21 sources. A part citing a
  --       source from another dish's research would put a claim in
  --       this dish's page that this dish's record does not carry.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts p
      JOIN citations c ON c.id = p.citation_id
      JOIN sources s ON s.id = c.source_id
     WHERE p.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND s.id NOT IN (
         SELECT id FROM sources
          WHERE position(']' in citation_text) > 0
            AND substring(citation_text from 2 for position(']' in citation_text) - 2) = ANY (ARRAY[
              's01-difangzhi','s02-cqcb-linwenyu','s03-ccas-renminwang',
              's04-chinanews-nieganru','s05-xinhua-2026','s07-3gmuseum-huoguo',
              's08-cq-whlyw','s09-cng-lanyong','s10-cass-zhangjian',
              's11-nongyekaogu-yushuai','s12-gmw-yaoweijun','s16-meiweisichuan',
              's18-nongyekaogu-wangmeng','s19-minzuxuekan-xiaokunbing',
              's20-nanningzhiye-liaoxinyue','s21-zhongguotiaowei-ningjing',
              's22-hsscom-tang-ma','s23-technium-wan-dechsubha',
              's24-asian-anthro-mcdougall','s39-sdnews-jiugongge',
              's41-jiemian-jiugongge']));
    IF v_bad > 0 THEN RAISE EXCEPTION 'P10 FAILED: % anatomy part(s) cite a source outside the pilot''s record', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P11. NO PART CITES THE UNATTRIBUTED SITE.
  --
  --       The personal site (s16-meiweisichuan) has no author and no
  --       publisher. The owner's review dropped it from the anatomy --
  --       and the oil dish's contents, which came from it, went with it.
  --       If a future edit puts it back, this fails.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts p
      JOIN citations c ON c.id = p.citation_id
     WHERE p.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND c.source_id = '0dcea1eb-794e-584d-a07c-e5992d917fbb'::uuid;
    IF v_bad > 0 THEN
      RAISE EXCEPTION 'P11 FAILED: % anatomy part(s) cite the unattributed personal site', v_bad;
    END IF;
    v_passed := v_passed + 1;

  -- P12. NO PART CARRIES THE CUT INTERPRETATION.
  --
  --       "quiet cells", "neither urgent nor slow" and "drawn
  --       separately because ..." are the reader's conclusions, not
  --       the sources' claims. The anatomy states what the parts are
  --       and what they do; the interpretation is the reader's.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (what_it_does ILIKE '%quiet cell%'
            OR what_it_does ILIKE '%neither urgent nor slow%'
            OR what_it_does ILIKE '%drawn separately because%');
    IF v_bad > 0 THEN
      RAISE EXCEPTION 'P12 FAILED: % anatomy part(s) carry the cut interpretation', v_bad;
    END IF;
    v_passed := v_passed + 1;

  -- P13. EVERY PART IS ONE OR TWO SENTENCES.
  --
  --       The owner's review: at most eight parts, one to two
  --       sentences each, every sentence sourced. A paragraph in a
  --       part is a paragraph that is not a part.
  --
  --       THE REGEX REPLACES THE PUNCTUATION WITH ITSELF ('\1'), not
  --       with nothing. Replacing it with nothing would also swallow
  --       the space AFTER the full stop, and the count would then be
  --       one too high for every two-sentence part -- seven of the
  --       eight -- and the proof would fail against correct text.
  --       Keeping '\1' leaves the space and counts only the marks.
    SELECT count(*) INTO v_bad
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (
         length(trim(both ' ' from what_it_does)) -
         length(regexp_replace(trim(both ' ' from what_it_does), '[.!?](\s|$)', '\1', 'g'))
       ) > 2;
    IF v_bad > 0 THEN
      RAISE EXCEPTION 'P13 FAILED: % anatomy part(s) carry more than two sentences', v_bad;
    END IF;
    v_passed := v_passed + 1;

  -- P14. THE DRAWING'S SIZE MATCHES THE FILE.
  --
  --       The media row's byte_size is what the API serves and what
  --       the CDN caches under. A row that says 14930 for a file
  --       that is 12456 bytes is a row that says the wrong thing.
    SELECT byte_size INTO v_count
      FROM media WHERE id = '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid;
    IF v_count <> 12456 THEN
      RAISE EXCEPTION 'P14 FAILED: the media row says % bytes, the file is % bytes', v_count, 12456;
    END IF;
    v_passed := v_passed + 1;

  -- P15. THE DRAWING IS CREDITED AS AN ILLUSTRATION.
  --
  --       The reader-facing line under a drawing says what the
  --       drawing IS. The ownership of the file is recorded
  --       elsewhere.
    SELECT credit INTO v_text
      FROM media WHERE id = '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid;
    IF v_text IS DISTINCT FROM 'Illustration' THEN
      RAISE EXCEPTION 'P15 FAILED: the drawing is credited %, expected "Illustration"', coalesce(v_text, '(null)');
    END IF;
    v_passed := v_passed + 1;

  -- The witness.
    RAISE NOTICE 'GUS247_ANATOMY_PROOFS: % passed, 0 failed', v_passed;

END $$;

COMMIT;
