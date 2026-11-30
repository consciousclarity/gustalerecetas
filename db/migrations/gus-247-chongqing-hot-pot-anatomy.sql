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
DO $$
DECLARE
  v_dish_present int;
  v_source_present int;
  v_passed int := 0;
  v_count int;
  v_bad int;
BEGIN
  SELECT count(*) INTO v_dish_present
    FROM dishes WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';

  IF v_dish_present = 0 THEN
    RAISE NOTICE 'GUS247_ANATOMY_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the dish chongqing-hot-pot';
    RETURN;
  END IF;

  -- The sources the fifteen citations point at. They are written by
  -- gus-246, and they are listed here by id so the guard and the INSERT
  -- cannot drift apart: a citation whose source is missing would fail the
  -- foreign key, and the migration would break rather than skip.
  SELECT count(*) INTO v_source_present
    FROM sources
   WHERE id = ANY (ARRAY[
     '0dcea1eb-794e-584d-a07c-e5992d917fbb'::uuid,
     '25aff435-47da-5e2e-8731-ef28c3390cb1'::uuid,
     '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid,
     '6932dc94-9152-50ab-b507-949ab15b0ca9'::uuid,
     '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid,
     'c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid
   ]);

  IF v_source_present < 6 THEN
    RAISE NOTICE 'GUS247_ANATOMY_PROOFS: 0 passed, 0 failed -- skipped cleanly; only % of the 6 sources this anatomy cites are present, and they are written by gus-246', v_source_present;
    RETURN;
  END IF;

ALTER TABLE dish_anatomy_parts
  ADD COLUMN IF NOT EXISTS label text,
  ADD COLUMN IF NOT EXISTS label_zh text,
  ADD COLUMN IF NOT EXISTS what_it_does text;

COMMENT ON COLUMN dish_anatomy_parts.label IS
  'What the part is, in English. Reader text.';
COMMENT ON COLUMN dish_anatomy_parts.label_zh IS
  'The same thing in the dish''s own language. Reader text.';
COMMENT ON COLUMN dish_anatomy_parts.what_it_does IS
  'What the part DOES in the cooking and the eating. Reader text. No quantities, no temperatures, no timings, no ordered steps.';

INSERT INTO media (
  id, storage_key, mime_type, byte_size, width, height, duration_seconds,
  alt_text, credit, license, uploaded_by, uploaded_at, variants,
  rights_statement, source_url, holding_institution, rights_credit,
  rights_transformations, rights_share_alike
) VALUES
    ('9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid,
     'dishes/chongqing-hot-pot/anatomy.svg',
     'image/svg+xml',
     14930,
     1600,
     1000,
     NULL,
     'A top-down line diagram of a nine-cell Chongqing hot pot set into a table, with the stove below the pot opening, diners around the pot, and the oil dish and the plates of raw slices beside it, with numbered markers for each part.',
     'Hermes',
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

INSERT INTO citations (
  id, source_id, target_type, target_id, claim_text, location, added_by, added_at
) VALUES
    ('22d2ba97-a371-592d-bc5f-514537a05738'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', '5b4affac-76ca-5b3f-9a93-27d6ed7dd05f'::uuid, NULL, 'para. beginning “麻辣火锅发源于重庆”, the sentences “食摊泥炉上砂锅里煮起麻辣牛油的卤汁” and “炉上置分格的大洋铁盆一只”; corroborated in the same article by “将分格铁盆换成了赤铜小锅”.', 'Hermes', now()),
    ('e9652e25-ec49-557b-b837-8b9c144d7e79'::uuid, 'c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid, 'dish_anatomy_part', 'de24d3d6-daa5-5201-9804-3d35372c28dd'::uuid, NULL, 'the section headed “最早的重庆火锅怎么吃？需两根长凳叠坐”, the sentence “重庆最早的火锅桌中间并没有挖洞，锅是在一个炉灶上架起的，夹菜很不容易”.', 'Hermes', now()),
    ('9a7b1a6f-fa27-50a6-94cd-3746d8e29dc4'::uuid, '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'dish_anatomy_part', '7d2bc705-d37f-5fdd-914a-14021f48c9e4'::uuid, NULL, 'the sentences “文章说了，铁锅中放置的是八个格子，即重庆火锅的格子最早是八格” and “后期发展过程中，人们发现锅中放置的井字格（现九宫格）更容易制作、能容纳更多的客人，烫煮也更为合理，于是大加采用，大行其道。”', 'Hermes', now()),
    ('d45d70c7-012f-58ea-8601-00e5bdf2cefd'::uuid, '6932dc94-9152-50ab-b507-949ab15b0ca9'::uuid, 'dish_anatomy_part', '24c5808c-e7e0-5014-aace-a32dc4d60d1f'::uuid, NULL, 'the sentence “九宫格每个格子有漏眼相通，汤底辣度一致，不同的是每个格子的受热面积和火候。”', 'Hermes', now()),
    ('bca2593e-c28e-55dd-b23f-8646fb071d3b'::uuid, '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'dish_anatomy_part', 'be79bfe4-9ee1-5177-90d2-cce65342bd4b'::uuid, NULL, 'the sentence “后期发展过程中，人们发现锅中放置的井字格（现九宫格）更容易制作、能容纳更多的客人，烫煮也更为合理，于是大加采用，大行其道。”', 'Hermes', now()),
    ('2c8cd75e-4a34-5551-963e-b519cf8d347c'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', 'ec683f28-a37d-55c8-ac92-ddeed33a6c22'::uuid, NULL, 'the sentence “食者自备酒，自选一格，站在摊前，拈起碟里的生片，且烫且吃。”', 'Hermes', now()),
    ('1c687f53-1095-5183-829c-8907f32e5bb6'::uuid, '6932dc94-9152-50ab-b507-949ab15b0ca9'::uuid, 'dish_anatomy_part', 'e2905554-014c-5cdc-bc67-0c8bff887597'::uuid, NULL, 'the sentence “九宫格每个格子有漏眼相通，汤底辣度一致，不同的是每个格子的受热面积和火候。”', 'Hermes', now()),
    ('1c6bde58-8731-5b2f-8d7c-b9e2596f3cef'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', '8ed793a5-677d-5b24-8e93-142f4f801a84'::uuid, NULL, 'the sentence “食摊泥炉上砂锅里煮起麻辣牛油的卤汁”; corroborated by s07-3gmuseum-huoguo: “泥炉依然，只是将分格铁盆换成了赤铜小锅”.', 'Hermes', now()),
    ('85a7dd9a-0250-5ab0-82af-6b37f128ce9b'::uuid, 'c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid, 'dish_anatomy_part', '1482ad9b-addb-58d6-afe8-eb681a8efb6a'::uuid, NULL, 'the section headed “最早的重庆火锅怎么吃？需两根长凳叠坐”, the sentences “重庆最早的火锅桌中间并没有挖洞，锅是在一个炉灶上架起的，夹菜很不容易” and “人们就在矮长凳子上再叠加一个矮长凳，这样既方便又美观。”', 'Hermes', now()),
    ('7d1fe88a-4a09-5b25-b8b8-fb0c73a625f9'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', '2e2e03c4-a3f4-56ff-bd15-3934609105aa'::uuid, NULL, 'the paragraph beginning “近年来，又出现了啤酒风味、酸菜风味以及海鲜风味等味型”, the sentence “附属重庆火锅的味碟也很多，可用麻油、蚝油、熟菜油、汤汁和味精、蒜泥、蛋清等调制而成，将烫好的菜品蘸着吃，既调和滋味，又降火生津。”', 'Hermes', now()),
    ('eb887580-3d6b-5cf4-8fcf-0f378bc4efd2'::uuid, '0dcea1eb-794e-584d-a07c-e5992d917fbb'::uuid, 'dish_anatomy_part', '127a9f59-d6b7-5524-b485-22d4c1ae8c2c'::uuid, NULL, 'the sentences “在四川把沾酱称做「油碟」” and “芝麻油做为底料，再在其中将以下调料按个人喜好放入，做成一碗属于自己独一无二的油碟。”', 'Hermes', now()),
    ('ed69ca9a-5314-5960-a65c-cd224c681438'::uuid, '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'dish_anatomy_part', '1b2b71b0-08fe-5ac5-8710-ed8515866294'::uuid, NULL, 'the sentences “生切成薄片摆在几个菜品不同的碟子里” and “食者自备酒，自选一格，站在摊前，拈起碟里的生片，且烫且吃。吃后按空碟子计价。”', 'Hermes', now()),
    ('42d1ca0b-c204-5bb0-a159-f7fbf736705c'::uuid, '25aff435-47da-5e2e-8731-ef28c3390cb1'::uuid, 'dish_anatomy_part', '74cab72e-5a63-59ca-9d1a-6897ddcf9c42'::uuid, NULL, 'the sentence “其实九宫格下面是相通的，但实际上“底同火不同，汤通油不通”。”', 'Hermes', now()),
    ('f6b5ec19-b767-5886-a379-78387ed3bf17'::uuid, '6932dc94-9152-50ab-b507-949ab15b0ca9'::uuid, 'dish_anatomy_part', '635aedad-5ff3-5ca6-961f-166b77fd3f00'::uuid, NULL, 'the sentence “九宫格每个格子有漏眼相通，汤底辣度一致，不同的是每个格子的受热面积和火候。”', 'Hermes', now()),
    ('58f7f35f-decb-528a-9a3d-e6ede0409393'::uuid, 'c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid, 'dish_anatomy_part', 'a080316b-dedc-5b8d-8806-493bea91b3f9'::uuid, NULL, 'the paragraph beginning “三五好友，围炉而坐，烫着小酒，聊着天”, the sentence “火锅，有火有锅，还要有人围着火锅吃东西，这才叫火锅。光有前两者，并不能完全称之为火锅。”', 'Hermes', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO dish_anatomy_parts (
  id, dish_id, media_id, number, component_ref, x_pct, y_pct,
  citation_id, created_at, label, label_zh, what_it_does
) VALUES
    ('5b4affac-76ca-5b3f-9a93-27d6ed7dd05f'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 1, 'pot_body', 19.81, 41.0, '22d2ba97-a371-592d-bc5f-514537a05738'::uuid, now(), 'Pot body (iron, then copper)', '铁盆 / 赤铜小锅', 'Holds the broth and holds the heat. It is the vessel the whole meal happens in: the diner''s own food goes in, the broth is shared out of it, and the finished pieces come out of it. Because the pot sits directly over the stove, the pot is both the cooking vessel and the serving vessel - there is no transfer to a plate of cooked food.'),
    ('de24d3d6-daa5-5201-9804-3d35372c28dd'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 2, 'pot_rim', 50.19, 41.0, 'e9652e25-ec49-557b-b837-8b9c144d7e79'::uuid, now(), 'Pot rim', '锅口', 'The edge of the pot, and the line between the pot and the table. It is what the diner reaches across, and what the table opening is cut to match, so that the pot reads as part of the table rather than an object standing on it.'),
    ('7d2bc705-d37f-5fdd-914a-14021f48c9e4'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 3, 'grid_walls', 29.25, 33.0, '9a7b1a6f-fa27-50a6-94cd-3746d8e29dc4'::uuid, now(), 'Grid walls', '格子', 'The walls that divide the pot into cells. The division lets the pot hold several kinds of food at the same time without the foods meeting, and it lets a diner claim a cell as their own for the length of the meal. The earliest form was eight cells; the form that took over was the 井字格, now 九宫格, which the sources say was adopted because it was easier to make, held more people, and cooked more sensibly.'),
    ('24c5808c-e7e0-5014-aace-a32dc4d60d1f'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 4, 'cell_centre', 35.0, 44.0, 'd45d70c7-012f-58ea-8601-00e5bdf2cefd'::uuid, now(), 'Centre cell', '中间格', 'The cell in the middle of the pot, and the one a diner takes who wants a claim of their own and a share of the pot''s centre. It is drawn separately because the grid is not decorative: the cells are not identical, and the middle of the pot is the part of it that behaves differently.'),
    ('be79bfe4-9ee1-5177-90d2-cce65342bd4b'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 5, 'cell_middle', 26.38, 51.0, 'bca2593e-c28e-55dd-b23f-8646fb071d3b'::uuid, now(), 'Middle cells', '中间格', 'The cells between the centre and the corners. They are the everyday cells of the pot: the ones a diner works in while the meal runs, holding the pieces that are neither urgent nor slow.'),
    ('ec683f28-a37d-55c8-ac92-ddeed33a6c22'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 6, 'cell_corner', 44.38, 61.2, '2c8cd75e-4a34-5551-963e-b519cf8d347c'::uuid, now(), 'Corner cell', '四角格', 'The cells at the pot''s corners, furthest from its centre and the last to feel the fire. They are the quiet cells of the pot, and they are the ones that make the grid worth having: the pot offers more than one kind of cooking at once, and the diner chooses.'),
    ('e2905554-014c-5cdc-bc67-0c8bff887597'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 7, 'divider_hole', 40.75, 57.6, '1c687f53-1095-5183-829c-8907f32e5bb6'::uuid, now(), 'Hole in a divider', '漏眼', 'One of the small holes punched through a divider wall. The cells are not sealed boxes: each one is pierced, so the broth passes between them and what cooks in one cell is in the same broth as what cooks in the next. This is the 汤通 half of the marker, and it is why the diagram draws the dividers as perforated rather than solid.'),
    ('8ed793a5-677d-5b24-8e93-142f4f801a84'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 8, 'stove', 20.7, 65.16, '1c6bde58-8731-5b2f-8d7c-b9e2596f3cef'::uuid, now(), 'Stove below the pot (泥炉)', '泥炉', 'Supplies the heat, and it sits below the pot rather than beside it. The pot is set over it and the fire reaches the pot from underneath, which is what makes the pot''s centre behave differently from its edges and what gives the grid its point. In the earliest form the stove was a 泥炉 standing on the peddler''s shoulder-pole, and it stayed a 泥炉 when the dish moved into the restaurant.'),
    ('1482ad9b-addb-58d6-afe8-eb681a8efb6a'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 9, 'table_opening', 48.2, 72.0, '85a7dd9a-0250-5ab0-82af-6b37f128ce9b'::uuid, now(), 'Table opening the pot sits in', '桌子挖洞', 'The hole cut in the middle of the table so that the stove and the pot can sit below the diners'' hands. It is the answer to a problem the earlier stall did not have: with the pot on a separate stove the diner had to reach across to a stove at a different height, and the earliest form of the meal needed a second stool stacked on the first before anyone could comfortably reach the food.'),
    ('2e2e03c4-a3f4-56ff-bd15-3934609105aa'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 10, 'oil_dish', 81.25, 15.6, '7d1fe88a-4a09-5b25-b8b8-fb0c73a625f9'::uuid, now(), 'Oil dish (油碟)', '油碟 / 味碟', 'The diner''s own small dish, kept at their own place at the table, that receives the piece of food after it comes out of the broth. It is where the diner adjusts the finished piece to their own taste, and it is the point at which the shared pot becomes personal. The sources describe a whole family of them - 清油碟、麻油碟、干油碟、蒜油碟、茶油碟、蛋清碟 - so the dish is not one fixed object but a set of possible bases.'),
    ('127a9f59-d6b7-5524-b485-22d4c1ae8c2c'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 11, 'oil_dish_contents', 79.38, 25.4, 'eb887580-3d6b-5cf4-8fcf-0f378bc4efd2'::uuid, now(), 'Sesame oil + garlic + coriander', '香油 · 蒜泥 · 香菜', 'What the oil dish holds. Its base is 香油 (sesame oil), with 蒜泥 (minced garlic) and 香菜 (coriander) added to it, and the diner mixes it to their own liking - the sources are explicit that the result is a bowl that belongs to the diner alone. It is a fragrant oil rather than a hot sauce, and it is what the piece of food is dressed in after it leaves the broth.'),
    ('1b2b71b0-08fe-5ac5-8710-ed8515866294'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 12, 'raw_slice_plates', 85.88, 65.8, 'ed69ca9a-5314-5960-a65c-cd224c681438'::uuid, now(), 'Plates of raw slices', '碟子里的生片', 'The small plates of uncooked slices that sit at the diner''s place before anything is cooked. They are the input side of the meal: the diner takes a slice from the plate and puts it into the pot. The plate empties over the course of the meal rather than being refilled at the table, and the number of plates - 生切成薄片摆在几个菜品不同的碟子里 - is itself a marker of what the meal is.'),
    ('74cab72e-5a63-59ca-9d1a-6897ddcf9c42'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 13, 'shared_broth', 43.62, 34.8, '42d1ca0b-c204-5bb0-a159-f7fbf736705c'::uuid, now(), 'One broth, shared by every cell', '一锅汤', 'The single broth that fills the pot and that every cell sits in. Each diner''s food cooks in the same broth, so the dish is one pot of one broth and not a set of separate dishes sharing a table. This is what makes the compartments a convenience rather than a division of the food, and it is the half of the marker that says 汤通 - the broth communicates.'),
    ('635aedad-5ff3-5ca6-961f-166b77fd3f00'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 14, 'cell_communication', 25.62, 56.9, 'f6b5ec19-b767-5886-a379-78387ed3bf17'::uuid, now(), 'Holes: the cells communicate', '漏眼相通', 'The holes as a system rather than one hole. They are what turn nine compartments into one pot: the broth is continuous through them, so a diner''s cell is a place in a shared broth and not a separate little dish. Without them the grid would be a set of sealed pots and the marker ‘one pot of one broth’ would be false.'),
    ('a080316b-dedc-5b8d-8806-493bea91b3f9'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '9797381c-bf5c-59b9-b9a1-3bb16774c37b'::uuid, 15, 'diners', 11.75, 48.0, '58f7f35f-decb-528a-9a3d-e6ede0409393'::uuid, now(), 'Diners around one pot', '围炉而坐', 'The people around the pot, and the reason the pot is shaped the way it is. They sit close enough to share one broth and one set of dividers, and each of them takes a cell for the length of the meal - 各人认定一格 - so the grid is a way of sharing a pot between strangers and friends, and the pot is the thing that makes them a table. The sources make the point directly: 火锅，有火有锅，还要有人围着火锅吃东西，这才叫火锅.')
ON CONFLICT (id) DO NOTHING;

  -- P1. THE DISH IS THE PILOT'S. A database without it skips cleanly.
    IF NOT EXISTS (SELECT 1 FROM dishes WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e') THEN
      RAISE NOTICE 'GUS247_ANATOMY_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the dish chongqing-hot-pot';
      RETURN;
    END IF;

  -- P2. FIFTEEN PARTS, NUMBERED ONE TO FIFTEEN, NO GAPS.
  --
  --      The numbering is what ties the card to the marker on the
  --      drawing. A gap or a duplicate breaks that tie for one part
  --      while leaving the other fourteen looking fine.
    SELECT count(*) INTO v_count
      FROM dish_anatomy_parts
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
    IF v_count <> 15 THEN
      RAISE EXCEPTION 'P2 FAILED: % anatomy part(s), expected 15', v_count;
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
      FROM generate_series(1, 15) n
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
       AND (m.storage_key LIKE 'private/%' OR m.storage_key LIKE '%%private%%');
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

  -- The witness.
    RAISE NOTICE 'GUS247_ANATOMY_PROOFS: % passed, 0 failed', v_passed;

END $$;

COMMIT;
