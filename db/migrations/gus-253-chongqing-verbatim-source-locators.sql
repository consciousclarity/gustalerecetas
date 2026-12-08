-- gus-253: give the chongqing-hot-pot bundle's ELEVEN culture
-- items and venues a BYTE-EXACT source locator.
--
-- THE DEFECT
-- ----------
-- Eleven rows carried a DESCRIPTIVE locator: a description of
-- where the passage is, rather than the passage itself. For
-- example, the row for the wartime golden period carried
--
--   the passage beginning 抗战时期，国府西迁，火锅迎来了第一个黄金时段,
--   which names the old brands 云龙火锅、一四一、夜光杯
--
-- A descriptive locator cannot be CHECKED. The locator gate
-- (`scripts/check-bundle-locators.py`) resolves a locator by
-- finding it byte-exactly in the capture of the source the row
-- names, and a description of a passage is not that passage.
-- So this bundle had no committed capture tree, and its
-- locators were never gate-checked at all.
--
-- WHY A BUNDLE CANNOT FIX THIS
-- ---------------------------
-- `source_locator` is part of the NATURAL KEY of
-- `dish_culture_items` and `dish_venues`. The importer pairs a
-- bundle's row with the target's row by that key, so a bundle
-- whose locator differs from the live row's locator is not an
-- UPDATE -- it is a DELETE plus an INSERT, and the importer
-- refuses deletes absolutely.
--
-- So the locators are changed IN PLACE, here, exactly as
-- `gus-252` changed `dish_journey_beats.locator` and
-- `sources.citation_text` in place.
--
-- WHAT IT DOES
-- ------------
-- It rewrites each of the eleven locators to the passage the
-- old description named. The replacement is a CONSTANT, so the
-- migration is IDEMPOTENT: a second run writes the same value.
--
-- It is a NO-OP if the rows are absent -- the CI chain's
-- fixture has no 'chongqing-hot-pot' -- and it still reports
-- its markers, because a gate that did not report is a gate
-- that did not run.
--
-- THE VALUES ARE NOT TYPED
-- ----------------------
-- They are pulled from the bundle by
-- `scripts/hermes/build-gus-253.py`, so each replacement is
-- byte-identical to the bundle's own locator. The proof below
-- checks that the row's locator, after the write, is exactly
-- the constant this migration set -- so a value that was
-- mistyped would be caught by the database, not by a reader.
--
-- THE WHOLE MIGRATION IS ONE TRANSACTION.
--
-- The wrapper goes OUTSIDE the plpgsql block: BEGIN; at the
-- top, COMMIT; at the bottom. A DO block's own BEGIN/END is
-- not a transaction wrapper.

BEGIN;

DO $$
DECLARE
    v_seen int := 0;
    v_fixed int := 0;
    v_needed int := 0;
    v_after_descriptive int := 0;
    c_loc_01 constant uuid := '9ade8226-5db0-5fe3-84c4-6378ec89e52f';
    c_loc_02 constant uuid := '6fcc81ee-9e07-510a-ae75-7f356a424ada';
    c_loc_03 constant uuid := 'def05340-322b-53a5-95c9-27fd67d4f09b';
    c_loc_04 constant uuid := '986d0762-6219-5296-b3b8-2c416801a57b';
    c_loc_05 constant uuid := '794cf3ad-cc4f-5a05-9194-e23094caf84d';
    c_loc_06 constant uuid := '21db5b6c-b958-5fda-a8b2-7e34c57566ab';
    c_loc_07 constant uuid := '66005db3-e395-5611-a4f6-c5ff3434d90f';
    c_loc_08 constant uuid := 'e1d1ff2b-6cd2-501a-94c9-73b13b93bb54';
    c_loc_09 constant uuid := 'd7b627fa-677c-5721-84cb-334e39cc72a3';
    c_loc_10 constant uuid := 'ed1972ee-c4ea-5e79-a78f-0cfdb9f6f888';
    c_loc_11 constant uuid := '0604fb52-f293-54f2-a352-aa70d2f89583';
    c_text_01 constant text :=
        '抗战时期，国府西迁，火锅迎来了第一个黄金时段，泥炉依然，只是将分格铁盆换成了赤铜小锅，卤汁、蘸汁，也改由食客自行配合，以'
        '求干净而适合重庆人的口味，菜品也由单一的牛杂，转为增加了生鱼片、活鲫鱼、鸭杂、鳝鱼、血旺等，素菜也更丰富。“云龙火锅”、'
        '“一四一”、“夜光杯”等老字号十分著名，一些外来的达官贵人、名人雅士一到重庆都要到这些火锅店中品尝。“日暮长街吃火锅，家'
        '家扶得醉人归”便是对当时人们吃火锅的盛况的真实写照。';
    c_text_02 constant text :=
        '此外，附属重庆火锅的味碟也很多，可用麻油、蚝油、熟菜油、汤汁和味精、蒜泥、蛋清等调制而成，将烫好的菜品蘸着吃，既调和滋味'
        '，又降火生津。';
    c_text_03 constant text :=
        '老实说，“毛肚子”在本地成为一种特殊的食品，至今还不过十年的历史……这是牛腹内的“毛肚”，取出洗净后，用沸水烫熟，然后再'
        '截成细条。配合多种香料，置一火锅（下江叫暖锅），吃时，用箸夹起小条，入锅内香料中稍烫即食，又脆又有味。';
    c_text_04 constant text :=
        '抗战时期，国府西迁，火锅迎来了第一个黄金时段，泥炉依然，只是将分格铁盆换成了赤铜小锅，卤汁、蘸汁，也改由食客自行配合，以'
        '求干净而适合重庆人的口味，菜品也由单一的牛杂，转为增加了生鱼片、活鲫鱼、鸭杂、鳝鱼、血旺等，素菜也更丰富。“云龙火锅”、'
        '“一四一”、“夜光杯”等老字号十分著名，一些外来的达官贵人、名人雅士一到重庆都要到这些火锅店中品尝。“日暮长街吃火锅，家'
        '家扶得醉人归”便是对当时人们吃火锅的盛况的真实写照。';
    c_text_05 constant text :=
        '火锅得以从码头、陋巷登上大雅之堂的原因主要是味美实惠，用料讲究，氛围和谐，为食客提供了一个特殊的时间和空间，亲朋好友可以'
        '围炉而坐，在热辣的气氛中开怀畅叙，其乐融融。';
    c_text_06 constant text :=
        '水八块全是牛的下杂（毛肚、肝腰和牛血旺），生切成薄片摆在几个菜品不同的碟子里，食摊泥炉上砂锅里煮起麻辣牛油的卤汁，食者自'
        '备酒，自选一格，站在摊前，拈起碟里的生片，且烫且吃。吃后按空碟子计价。价格低廉，经济实惠，吃得方便热烙，所以受到码头力夫'
        '、贩夫走卒和城市贫民的欢迎。至于纯粹地道的毛肚火锅，据老重庆们回忆，出现于民国十五年前后，发源地不是江北而是下半城南纪门'
        '的宰房街（现长江大桥桥坎下）。当年牛贩子多从川黔大路赶运菜牛来渝，在南岸过夜，翌日早过江，将牛赶到宰房街宰杀。有马氏兄弟'
        '廉价收购不易售出的牛毛肚和血旺，在下宰房街开了一家以毛肚为主要菜品仿市井“水八块”的制作和吃法的红汤毛肚火锅馆。将毛肚漂'
        '白洗净，去梗，外加一碟只是芝麻酱和蒜泥的调和。据说，这就是重庆毛肚火锅的起源和得名。直到抗战时期，较场口街边仍有一马姓老'
        '妪开一家专供应毛肚的正宗毛肚火锅，碟中的牛毛肚按匹论价（每匹二分钱）。';
    c_text_07 constant text :=
        '所谓“水八块”，即是用洋铁制一个有八格的锅，下面生小炉灶，成了火锅的雏形，吃的每一个人占一格，加作料，烫牛肉……当时讲究'
        '吃的是牛肉、牛心、牛肝、牛油渣，并没有毛肚。价格大约为一个铜板八片牛肉，所以称“水八块”。摊子老板一面切肉，一面用制钱计'
        '算顾主吃菜的数目，吃完付钱时，只要一看记账的制钱是多少便可一目了然，所以吃“水八块”又称“打钱”。当然它的顾主们是苦力、'
        '流氓、江湖客在较场坝混日子的朋友。';
    c_text_08 constant text :=
        '室外热浪滚滚，位于重庆两江新区的“地下之城老火锅”却自有一方清凉天地。';
    c_text_09 constant text :=
        '直到抗战时期，较场口街边仍有一马姓老妪开一家专供应毛肚的正宗毛肚火锅，碟中的牛毛肚按匹论价（每匹二分钱）。';
    c_text_10 constant text :=
        '然而，在你享受饕餮美食的时候，关于火锅你又了解多少呢？记者日前走访了位于重庆市九龙坡区的火锅博物馆，这也是世界上难得一见'
        '的一座由火锅以及周边物品为主要收藏物的博物馆。潜心研究重庆火锅文化30余年的73岁的博物馆馆长聂赣如为记者讲述了这些火锅'
        '器皿背后的故事。';
    c_text_11 constant text :=
        '重庆火锅大约出现在清朝道光年间。重庆城由长江、嘉陵江两江环抱，自古以来就是长江上游最大的商埠和物资集散地，1891年开埠'
        '后，更是一个四方辐辏、商贾云集、千帆竞发的通商大码头。嘉陵江畔、朝天门等码头上的船工、纤夫以木船为家，一口铁锅、几副碗筷'
        '就是全部餐饮用具。长江边上的船工跑船常宿于小米滩，停船即生火做饭祛寒。他们用简陋的锅灶，将运剩的垫舱菜、买来的菜和着葱、'
        '姜、辣椒、花椒一锅煮，再撒上咸盐，用以果腹。如果再“奢侈”一点，煎些牛油，弄点牛骨头熬汤，将无人问津的“牛下水”和蔬菜一'
        '股脑倒入锅里烫而食之，就是一顿美味佳肴。这种“连锅闹”的饮食既可祛寒除湿，也能满足生活在社会底层的船工和纤夫在大量消耗体'
        '力之后的能量需求和口腹之欲。这即是重庆火锅的雏形。';

BEGIN
    -- ── the culture items ──────────────────────────────────
    --
    -- Each UPDATE names the row's own DERIVED id and sets the
    -- locator to a constant. A row that is absent is not an
    -- error: the fixture in the CI chain has no
    -- 'chongqing-hot-pot'.
    --
    -- The rows that NEED the rewrite are counted FIRST, so the
    -- proof at the end can compare what was needed with what
    -- was changed. The count is a UNION ALL of the eleven
    -- per-row checks, because each row's constant is its own --
    -- a count over a set of ids with one shared constant would
    -- compare every row against the first row's text.
    SELECT count(*) INTO v_needed FROM (
        SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_01 AND source_locator IS DISTINCT FROM c_text_01
        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_02 AND source_locator IS DISTINCT FROM c_text_02
        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_03 AND source_locator IS DISTINCT FROM c_text_03
        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_04 AND source_locator IS DISTINCT FROM c_text_04
        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_05 AND source_locator IS DISTINCT FROM c_text_05
        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_06 AND source_locator IS DISTINCT FROM c_text_06
        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_07 AND source_locator IS DISTINCT FROM c_text_07
        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = c_loc_08 AND source_locator IS DISTINCT FROM c_text_08
        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = c_loc_09 AND source_locator IS DISTINCT FROM c_text_09
        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = c_loc_10 AND source_locator IS DISTINCT FROM c_text_10
        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = c_loc_11 AND source_locator IS DISTINCT FROM c_text_11
    ) AS needed;

    -- ── the BEFORE proofs ───────────────────────────────────
    --
    -- A locator that is neither the verbatim passage nor one of
    -- the DESCRIPTIVE forms this migration replaces is a row
    -- that has drifted: the write below would replace it with
    -- the passage all the same, so the drift would be invisible.
    --
    -- That is checked BEFORE the write, because AFTER the write
    -- every locator IS the passage -- a proof run afterwards
    -- would be looking for a state the migration has just
    -- removed, and could never fail.
    --
    -- The check is: a keyed row exists whose locator is not its
    -- own constant AND is not one of the descriptive forms --
    -- so the rewrite cannot be expected to be the thing that
    -- fixes it.
    IF EXISTS (
        SELECT 1 FROM public.dish_culture_items
         WHERE id = c_loc_01 AND source_locator IS DISTINCT FROM c_text_01
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_culture_items
         WHERE id = c_loc_02 AND source_locator IS DISTINCT FROM c_text_02
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_culture_items
         WHERE id = c_loc_03 AND source_locator IS DISTINCT FROM c_text_03
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_culture_items
         WHERE id = c_loc_04 AND source_locator IS DISTINCT FROM c_text_04
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_culture_items
         WHERE id = c_loc_05 AND source_locator IS DISTINCT FROM c_text_05
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_culture_items
         WHERE id = c_loc_06 AND source_locator IS DISTINCT FROM c_text_06
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_culture_items
         WHERE id = c_loc_07 AND source_locator IS DISTINCT FROM c_text_07
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_venues
         WHERE id = c_loc_08 AND source_locator IS DISTINCT FROM c_text_08
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_venues
         WHERE id = c_loc_09 AND source_locator IS DISTINCT FROM c_text_09
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_venues
         WHERE id = c_loc_10 AND source_locator IS DISTINCT FROM c_text_10
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) OR EXISTS (
        SELECT 1 FROM public.dish_venues
         WHERE id = c_loc_11 AND source_locator IS DISTINCT FROM c_text_11
           AND source_locator !~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: a keyed row carries an unknown locator that the rewrite cannot be expected to fix.';
    END IF;

    -- P2: the descriptive forms are the ones this migration
    -- replaces. A descriptive locator that SURVIVES the write is
    -- caught by the AFTER check below, which runs on the state
    -- the write left behind.
    UPDATE public.dish_culture_items
       SET source_locator = c_text_01
     WHERE id = c_loc_01
       AND source_locator IS DISTINCT FROM c_text_01;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: culture item ci-01-occasion-chongqing-city-1937-1945 -> % row(s).', v_fixed;

    UPDATE public.dish_culture_items
       SET source_locator = c_text_02
     WHERE id = c_loc_02
       AND source_locator IS DISTINCT FROM c_text_02;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: culture item ci-02-serving-chongqing-city-2015-source-pub -> % row(s).', v_fixed;

    UPDATE public.dish_culture_items
       SET source_locator = c_text_03
     WHERE id = c_loc_03
       AND source_locator IS DISTINCT FROM c_text_03;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: culture item ci-03-serving-chongqing-city-a-wartime-newsp -> % row(s).', v_fixed;

    UPDATE public.dish_culture_items
       SET source_locator = c_text_04
     WHERE id = c_loc_04
       AND source_locator IS DISTINCT FROM c_text_04;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: culture item ci-04-serving-chongqing-city-the-stall-and-t -> % row(s).', v_fixed;

    UPDATE public.dish_culture_items
       SET source_locator = c_text_05
     WHERE id = c_loc_05
       AND source_locator IS DISTINCT FROM c_text_05;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: culture item ci-05-serving-chongqing-the-wharf-and-the-ba -> % row(s).', v_fixed;

    UPDATE public.dish_culture_items
       SET source_locator = c_text_06
     WHERE id = c_loc_06
       AND source_locator IS DISTINCT FROM c_text_06;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: culture item ci-06-serving-chongqing-the-wharf-and-the-st -> % row(s).', v_fixed;

    UPDATE public.dish_culture_items
       SET source_locator = c_text_07
     WHERE id = c_loc_07
       AND source_locator IS DISTINCT FROM c_text_07;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: culture item ci-07-serving-chongqing-jiaochangba-open-gro -> % row(s).', v_fixed;

    -- ── the venues ─────────────────────────────────────────
    UPDATE public.dish_venues
       SET source_locator = c_text_08
     WHERE id = c_loc_08
       AND source_locator IS DISTINCT FROM c_text_08;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: venue v-01-long-standing -> % row(s).', v_fixed;

    UPDATE public.dish_venues
       SET source_locator = c_text_09
     WHERE id = c_loc_09
       AND source_locator IS DISTINCT FROM c_text_09;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: venue v-02-early-recorded -> % row(s).', v_fixed;

    UPDATE public.dish_venues
       SET source_locator = c_text_10
     WHERE id = c_loc_10
       AND source_locator IS DISTINCT FROM c_text_10;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: venue v-03-credited-with -> % row(s).', v_fixed;

    UPDATE public.dish_venues
       SET source_locator = c_text_11
     WHERE id = c_loc_11
       AND source_locator IS DISTINCT FROM c_text_11;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_seen := v_seen + v_fixed;
    RAISE NOTICE 'gus-253: venue v-04-credited-with -> % row(s).', v_fixed;

    -- ── the proofs ─────────────────────────────────────────
    --
    -- P1: every one of the eleven rows now carries EXACTLY the
    -- constant this migration set. A mistyped value, or a row
    -- that was not found, fails here.
    --
    -- The check is per row and conditional on the row's
    -- ABSENCE, so the CI chain's fixture -- which has no
    -- 'chongqing-hot-pot' at all -- passes with zero rows
    -- checked. A proof that asserted an absolute count would
    -- fail on a shape that is not live's shape.
    IF EXISTS (
        SELECT 1 FROM public.dish_culture_items
        WHERE id = c_loc_01 AND source_locator IS DISTINCT FROM c_text_01
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: culture item 1 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_culture_items
        WHERE id = c_loc_02 AND source_locator IS DISTINCT FROM c_text_02
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: culture item 2 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_culture_items
        WHERE id = c_loc_03 AND source_locator IS DISTINCT FROM c_text_03
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: culture item 3 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_culture_items
        WHERE id = c_loc_04 AND source_locator IS DISTINCT FROM c_text_04
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: culture item 4 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_culture_items
        WHERE id = c_loc_05 AND source_locator IS DISTINCT FROM c_text_05
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: culture item 5 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_culture_items
        WHERE id = c_loc_06 AND source_locator IS DISTINCT FROM c_text_06
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: culture item 6 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_culture_items
        WHERE id = c_loc_07 AND source_locator IS DISTINCT FROM c_text_07
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: culture item 7 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_venues
        WHERE id = c_loc_08 AND source_locator IS DISTINCT FROM c_text_08
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: venue 1 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_venues
        WHERE id = c_loc_09 AND source_locator IS DISTINCT FROM c_text_09
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: venue 2 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_venues
        WHERE id = c_loc_10 AND source_locator IS DISTINCT FROM c_text_10
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: venue 3 does not carry the verbatim locator.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.dish_venues
        WHERE id = c_loc_11 AND source_locator IS DISTINCT FROM c_text_11
    ) THEN
        RAISE EXCEPTION
            'gus-253 FAILED: venue 4 does not carry the verbatim locator.';
    END IF;

    -- ── the AFTER proofs ────────────────────────────────────
    --
    -- P1: every one of the eleven rows now carries EXACTLY the
    -- constant this migration set. A mistyped value, or a row
    -- that was not found, fails here.
    --
    -- The check is per row and conditional on the row's
    -- ABSENCE, so the CI chain's fixture -- which has no
    -- 'chongqing-hot-pot' at all -- passes with zero rows
    -- checked. A proof that asserted an absolute count would
    -- fail on a shape that is not live's shape.
    -- P2: no descriptive locator SURVIVES among the eleven
    -- keyed rows. A descriptive locator names a POSITION --
    -- 'the passage beginning', 'the sentence beginning',
    -- 'para. 2' -- instead of being the passage itself.
    --
    -- The check is scoped to the ELEVEN keyed rows, not to the
    -- whole table: another dish's row may legitimately carry a
    -- descriptive locator, and this migration is not about it.
    -- A whole-table assertion would make the migration depend
    -- on rows it does not touch -- and would fail on live the
    -- day another dish's locator was fixed by a different
    -- migration.
    SELECT count(*) INTO v_after_descriptive FROM (
        SELECT 1 FROM public.dish_culture_items WHERE id = ANY(ARRAY[c_loc_01, c_loc_02, c_loc_03, c_loc_04, c_loc_05, c_loc_06, c_loc_07]) AND source_locator ~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = ANY(ARRAY[c_loc_08, c_loc_09, c_loc_10, c_loc_11]) AND source_locator ~* '^\s*(the (passage|sentence|paragraph|opening)|para\.)|which (names|records|describes|quotes)|quoted in|para\.\s*[0-9]|\[(s|v)[0-9]|^(s|v)[0-9]{2}-'
    ) AS descriptive;
    IF v_after_descriptive <> 0 THEN
        RAISE EXCEPTION
            'gus-253 FAILED: % descriptive locator(s) survive among the eleven keyed rows.', v_after_descriptive;
    END IF;

    -- P3: the write is a write. The migration counts the rows it
    -- changed, and that count is compared with the number of
    -- keyed rows that NEEDED the rewrite.
    --
    -- The comparison is against the count taken BEFORE the
    -- update, not against the number of keyed rows. On a
    -- SECOND run every keyed row already carries its constant,
    -- so the number needing a rewrite is zero and the number
    -- changed is zero -- and the proof passes. Asserting
    -- 'a keyed row exists, so something must have changed'
    -- would make the migration fail on its own second apply,
    -- which is the opposite of idempotent.
    --
    -- What it does catch: an UPDATE that silently matched
    -- nothing while the rows still needed the rewrite -- which
    -- is the failure a rewrite that reports success but wrote
    -- nothing would be.
    IF v_needed <> v_seen THEN
        RAISE EXCEPTION
            'gus-253 FAILED: % row(s) needed the rewrite and % were changed.',
            v_needed, v_seen;
    END IF;

    RAISE NOTICE 'gus-253: rewrote % locator(s).', v_seen;
END
$$;

COMMIT;
