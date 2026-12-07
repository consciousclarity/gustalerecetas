-- gus-252: remove the RESEARCH KEYS from the reader-facing text of
-- chongqing-hot-pot, and from the citations the site renders.
--
-- THE DEFECT
-- ----------
-- Two reader-facing columns carried the research's own capture keys.
--
-- ONE. dish_journey_beats.locator, on THREE beats of chongqing-hot-pot.
--
-- gus-248 wrote the pilot's nine journey beats. The locator is "where
-- in that source to look", and it is served to the reader: the beat's
-- locator is what the site shows as the citation for that beat.
--
-- Three of the nine locators used the capture keys to name a
-- CORROBORATING source, in prose:
--
--   beat 3: "... Corroborated by s09-cng-lanyong and, for the wharf
--            labour, s23-technium-wan-dechsubha p.713."
--   beat 4: "... Corroborated by s07-3gmuseum-huoguo and s09-cng-lanyong."
--   beat 8: "the 井字格（现九宫格） sentence in s02-cqcb-linwenyu. The
--            cell-sharing claim is corroborated separately by
--            s39-sdnews-jiugongge, ... and by s41-jiemian-jiugongge, ..."
--
-- "s09-cng-lanyong" is a key into the research's own capture
-- directory. A reader has no way to resolve it: no capture directory
-- ships with the site, and no reader-facing text anywhere else on the
-- site names a capture. So the attribution is HONEST and UNREADABLE
-- -- it tells a reader that some unnamed source says something, and
-- then names that source with an identifier the reader cannot act on.
--
-- This is the SAME defect gus-251 fixed in scope_note. gus-251 cleaned
-- ONE row's scope_note and said so; it did not look at locator, and
-- it could not have: the gate that would have caught these three
-- rows (scripts/check-reader-text-leaks.py) does not read locator.
--
-- TWO. sources.citation_text, on SIXTY rows.
--
-- The same key appears at the FRONT of the citation text of 60
-- sources:
--
--   "[s20-nanningzhiye-liaoxinyue] 从饮食文化层视角看重庆火锅之流变"
--   "[s02-cqcb-linwenyu] 中国麻辣火锅的源头在重庆"
--   "[s23-technium-wan-dechsubha] A Discussion on Chongqing Hotpot ..."
--   ... and 57 more.
--
-- citation_text is what the site renders as the citation for a
-- source, and the API serves it verbatim (apps/api/src/routes/
-- dishes.ts, lineages.ts and sources.ts all pass it through). So the
-- key reaches the reader -- inside the page's embedded JSON payload,
-- where it is visible to anyone who reads the HTML.
--
-- Measured on the live site, the served HTML of these pages carries
-- the key:
--
--   /dishes/chongqing-hot-pot/   s02-cqcb-linwenyu, s20-nanningzhiye-liaoxinyue
--   /dishes/laksa/                s21-culturepaedia-dialect-groups
--   /dishes/bouillabaisse/        s17-marignane-..., s22-grand-bar-..., s25-actu-...
--   /dishes/pho-vietnamese/       s02-tuoitre-pho-viet-ky3-...
--
-- The bracket is a PREFIX, and the text after it is already a
-- complete, reader-facing citation. Stripping the prefix loses
-- nothing: measured across all 60 rows, ZERO internal keys survive
-- the strip and NO citation becomes empty.
--
-- WHY THE GATE DID NOT CATCH EITHER
-- ---------------------------------
-- scripts/check-reader-text-leaks.py sweeps eight reader-facing
-- tables. It reads dish_journey_beats' label, title, scope_note and
-- place_name -- and NOT its locator. And it does not read the
-- sources table AT ALL, because the sources table has no dish_id to
-- join on: a source reaches a dish through citations, claim_citations
-- or a journey beat.
--
-- So the gate reported "reader-facing text is clean in LIVE" on a
-- database that carried 3 locator leaks and 60 citation_text leaks.
-- A gate that cannot see the defect is not a gate.
--
-- THE FIX
-- -------
-- Keep the attribution. Lose only the ids.
--
-- For the three locators, each replacement names the corroborating
-- source the way a reader can look it up -- by its own title and
-- year -- and keeps the passage reference that made the claim
-- checkable:
--
--   beat 3: "... Corroborated by National Geography (2014) and, for the
--            wharf labour, Yao Wan and Thawascha Dechsubha, Technium
--            Social Sciences Journal (2022), p.713."
--   beat 4: "... Corroborated by the Chongqing China Three Gorges
--            Museum (2014) and National Geography (2014)."
--   beat 8: "the 井字格（现九宫格） sentence in Chongqing Morning News
--            (2023); corroborated by Jinan Daily (2017) and Jiemian
--            (2015): the cells share one broth but differ in heat."
--
-- Each replacement was checked against the capture text itself:
--
--   * s09-cng-lanyong (National Geography, 2014) carries the 水八块
--     and 宰房街 passage -- "重庆码头和街边下力人吃的'水八块'" and
--     "下半城南纪门的宰房街" -- so it corroborates BOTH beats 3 and 4.
--   * s23-technium-wan-dechsubha (Technium, 2022) carries the wharf
--     labour -- "The trackers and porters working for the wharves
--     along..." -- and p.713 is where the passage sits.
--   * s07-3gmuseum-huoguo (Three Gorges Museum, 2014) carries the
--     宰房街 shop -- "在下宰房街开了一家小餐馆".
--   * s02-cqcb-linwenyu (Chongqing Morning News, 2023) carries the
--     井字格（现九宫格） sentence.
--   * s39-sdnews-jiugongge (Jinan Daily, 2017) carries the
--     cell-sharing claim -- "九宫格每个格子有漏眼相通，汤底辣度一致，
--     不同的是每个格子的受热面积和火候".
--   * s41-jiemian-jiugongge (Jiemian, 2015) carries the same claim
--     from the other side -- "底同火不同，汤通油不通".
--
-- So the attribution is not merely preserved, it is made CHECKABLE:
-- each claim now names a source a reader can find, and the wording
-- of each source's claim is unchanged.
--
-- For the 60 citation_text rows, the leading "[key] " is removed and
-- the rest of the citation is kept verbatim.
--
-- WHY THIS IS A NEW MIGRATION AND NOT AN EDIT
-- -------------------------------------------
-- gus-248 and gus-251 are APPLIED, and an applied migration is
-- immutable: editing one changes its sha256, and the ledger row
-- records that sha256. The correction is a new number that UPDATEs
-- the rows.
--
-- WHY NOT A BUNDLE
-- ----------------
-- The bundle path cannot reach these rows, and saying so is the point.
--
-- A bundle's journey beat is matched by its DERIVED id --
-- uuid5(SOURCE_UUID_NAMESPACE, f"journey-beat:{slug}:{key}"). The
-- pilot's beats were written by gus-248 with a DIFFERENT derivation:
-- uuid5(SOURCE_UUID_NAMESPACE, "beat:ch{N}"). Verified against the
-- live ids: beat 3 is 86555a72-5714-5aaa-bf6b-dcb4502035eb, which is
-- uuid5(NS, "beat:ch3") and NOT uuid5(NS, "journey-beat:chongqing-
-- hot-pot:<any key>").
--
-- So a bundle would derive DIFFERENT ids, INSERT duplicate beats
-- beside the seeded ones, and leave the leaking rows exactly where
-- they are. The bundle path is for rows it can identify; these rows
-- it cannot. The migration is the only path that reaches them.
--
-- THE ROWS ARE RESOLVED BY THEIR NATURAL KEYS, NEVER BY THEIR UUIDS.
--
-- The dish is resolved by its slug, and each beat by its SEQUENCE
-- and TITLE within the dish -- the same rule gus-251 used. The CI
-- chain's fixture database has different dish ids from live's, so a
-- file that hardcoded a uuid would write against a row that does not
-- exist there.
--
-- IT IS A NO-OP IF THE DISH OR THE BEATS ARE ABSENT.
--
-- The CI chain's fixture has no 'chongqing-hot-pot', so the beat
-- rewrite finds nothing and writes nothing. The citation_text
-- rewrite is not dish-gated: the fixture's own sources carry no
-- bracketed key, so it too writes nothing. Both still report their
-- markers: scripts/check-ci-markers.sh treats a gate that did not
-- report as a gate that did not run.
--
-- IT IS IDEMPOTENT.
--
-- The locator UPDATE is keyed on the row's own id and sets locator to
-- a constant, so a second run updates the same row to the same value.
-- The citation_text UPDATE is keyed on the row's own id and sets
-- citation_text to a constant derived from its own current value, so
-- a second run changes nothing. A second run must report the same
-- counts.
--
-- THE WHOLE MIGRATION IS ONE TRANSACTION.
--
-- The wrapper goes OUTSIDE the plpgsql block: BEGIN; at the top,
-- COMMIT; at the bottom. A DO block's own BEGIN/END is not a
-- transaction wrapper.

BEGIN;

DO $$
DECLARE
    v_dish_id     uuid;
    v_beat3_id    uuid;
    v_beat4_id    uuid;
    v_beat8_id    uuid;
    v_beat_ct     int;
    v_fixed_ct    int;
    v_fixed3      int := 0;
    v_fixed4      int := 0;
    v_fixed8      int := 0;
    v_citation_ct int;
    v_cit_fixed   int;

    -- The three replacements.
    --
    -- Each is a CONSTANT, so the UPDATE is idempotent: a second run
    -- writes the same value. The citations are the source's own title
    -- and year, which is what a reader can look up.
    c_beat3 constant text :=
        'pp.63–65, citing the 1949 primary record. Corroborated by '
        'National Geography (2014) and, for the wharf labour, Yao Wan and '
        'Thawascha Dechsubha, Technium Social Sciences Journal (2022), '
        'p.713.';
    c_beat4 constant text :=
        'para. 2, the 宰房街 and 马氏兄弟 passage. Corroborated by the '
        'Chongqing China Three Gorges Museum (2014) and National '
        'Geography (2014).';
    c_beat8 constant text :=
        'the 井字格（现九宫格） sentence in Chongqing Morning News (2023); '
        'corroborated by Jinan Daily (2017) and Jiemian (2015): the cells '
        'share one broth but differ in heat.';
BEGIN
    ------------------------------------------------------------------
    -- 0. THE TABLES.
    ------------------------------------------------------------------
    -- If the tables are not there at all, there is nothing to fix and
    -- nothing to complain about. The CI chain's fixture always has
    -- them, so this is belt and braces -- but a migration that raises
    -- an error on a database it simply does not apply to is a
    -- migration that fails for the wrong reason.
    IF to_regclass('public.dishes') IS NULL
       OR to_regclass('public.dish_journey_beats') IS NULL
       OR to_regclass('public.sources') IS NULL THEN
        RAISE NOTICE
            'GUS252_READER_TEXT_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database carries no dish_journey_beats or no sources';
        RETURN;
    END IF;

    ------------------------------------------------------------------
    -- 1. THE DISH, BY SLUG.
    ------------------------------------------------------------------
    SELECT id INTO v_dish_id
      FROM dishes
     WHERE slug = 'chongqing-hot-pot';

    IF v_dish_id IS NULL THEN
        RAISE NOTICE
            'GUS252_READER_TEXT_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the dish chongqing-hot-pot';
        RETURN;
    END IF;

    ------------------------------------------------------------------
    -- 2. THE BEATS, BY THEIR SEQUENCE AND TITLE WITHIN THE DISH.
    ------------------------------------------------------------------
    SELECT id INTO v_beat3_id
      FROM dish_journey_beats
     WHERE dish_id = v_dish_id
       AND sequence = 3
       AND title = 'The wharf pots of the late Qing';

    SELECT id INTO v_beat4_id
      FROM dish_journey_beats
     WHERE dish_id = v_dish_id
       AND sequence = 4
       AND title = 'A shop at the slaughterhouse street';

    SELECT id INTO v_beat8_id
      FROM dish_journey_beats
     WHERE dish_id = v_dish_id
       AND sequence = 8
       AND title = 'The grid replaces the eight sections';

    -- Each beat is found by its SEQUENCE and TITLE, and the rewrite of
    -- each is INDEPENDENT: a database that carries one of the three
    -- (the CI fixture carries one) is rewritten for that one, and the
    -- other two are simply absent.
    --
    -- So the fixture does not have to reproduce all three beats, and
    -- the migration does not have to insist on all three. What it must
    -- never do is rewrite a beat it has not recognised -- so each
    -- UPDATE is keyed on the row's OWN id, and a NULL id means no
    -- write.
    IF v_beat3_id IS NULL AND v_beat4_id IS NULL AND v_beat8_id IS NULL THEN
        RAISE NOTICE
            'GUS252_READER_TEXT_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the pilot beats 3, 4 or 8';
        RETURN;
    END IF;

    ------------------------------------------------------------------
    -- 3. THE ROWS THAT CARRY THE KEYS.
    ------------------------------------------------------------------
    -- The count of rows that STILL carry a key. On the first run this
    -- is 3 on live and 1 in CI; on a SECOND run it is 0, because the
    -- first run already rewrote them.
    --
    -- The migration does NOT skip when the count is 0. It skips only
    -- when the DATABASE never had the rows -- and "never had them" and
    -- "already rewrote them" are the same observation from here.
    --
    -- So instead of skipping, the migration ALWAYS runs its proofs:
    -- the proofs are about the STATE (no key survives anywhere), and
    -- the state is what the migration guarantees whether it wrote
    -- anything or not. That is what makes a second run report the
    -- SAME marker as the first: the guarantee holds, so the proof
    -- passes.
    --
    -- A migration that skipped on the second run would report "0
    -- passed, 0 failed", and the CI step -- which requires a NON-ZERO
    -- pass count -- would read that as "the rewrite was not exercised".
    -- The step applies the migration ONCE, so that is not a CI
    -- problem, but it IS a lie about what a second run proves.
    SELECT count(*) INTO v_beat_ct
      FROM dish_journey_beats
     WHERE dish_id = v_dish_id
       AND locator ~ 's[0-9]{2}-';

    ------------------------------------------------------------------
    -- 4. THE WRITE: THE THREE LOCATORS.
    ------------------------------------------------------------------
    -- Each write is conditional on its own row having been FOUND. A
    -- database that carries only beat 3 (the CI fixture) rewrites beat
    -- 3 and writes the other two nowhere.
    --
    -- The locator is set to a CONSTANT, so a second run writes the same
    -- value: the migration is idempotent.
    -- Each UPDATE is counted into its OWN variable.
    --
    -- GET DIAGNOSTICS reads the count of the LAST statement only, so
    -- three UPDATEs followed by one GET DIAGNOSTICS would report 1 on
    -- live -- where three rows were rewritten -- and the notice would
    -- be wrong about the very thing the migration did. The count is
    -- the evidence, so it has to be right.
    IF v_beat3_id IS NOT NULL THEN
        UPDATE dish_journey_beats
           SET locator = c_beat3
         WHERE id = v_beat3_id;
        GET DIAGNOSTICS v_fixed3 = ROW_COUNT;
    END IF;

    IF v_beat4_id IS NOT NULL THEN
        UPDATE dish_journey_beats
           SET locator = c_beat4
         WHERE id = v_beat4_id;
        GET DIAGNOSTICS v_fixed4 = ROW_COUNT;
    END IF;

    IF v_beat8_id IS NOT NULL THEN
        UPDATE dish_journey_beats
           SET locator = c_beat8
         WHERE id = v_beat8_id;
        GET DIAGNOSTICS v_fixed8 = ROW_COUNT;
    END IF;

    v_fixed_ct := v_fixed3 + v_fixed4 + v_fixed8;

    RAISE NOTICE 'gus-252: rewrote % locator row(s) on chongqing-hot-pot (beat 3: %, beat 4: %, beat 8: %).',
        v_fixed_ct, v_fixed3, v_fixed4, v_fixed8;

    ------------------------------------------------------------------
    -- 5. AND THE SIXTY CITATION TEXTS.
    ------------------------------------------------------------------
    -- The leading "[key] " is stripped and the rest is kept verbatim.
    --
    -- The regex is anchored at the start and matches ONE bracket:
    -- '^\[[^]]*\]\s*'. It cannot touch a bracket in the MIDDLE of a
    -- citation, and it cannot touch a citation that has no bracket.
    --
    -- The WHERE clause is the SAME shape as the regex, so only a row
    -- that actually starts with a bracketed key is rewritten.
    SELECT count(*) INTO v_citation_ct
      FROM sources
     WHERE citation_text ~ '^\[[^]]*\]\s*';

    IF v_citation_ct > 0 THEN
        UPDATE sources
           SET citation_text = regexp_replace(citation_text, '^\[[^]]*\]\s*', '')
         WHERE citation_text ~ '^\[[^]]*\]\s*';

        GET DIAGNOSTICS v_cit_fixed = ROW_COUNT;

        RAISE NOTICE 'gus-252: stripped the research key from % citation text(s).', v_cit_fixed;
    ELSE
        v_cit_fixed := 0;
        RAISE NOTICE 'gus-252: no citation text carries a research key.';
    END IF;

    ------------------------------------------------------------------
    -- 6. THE PROOFS.
    ------------------------------------------------------------------
    -- 6a. No research key remains in ANY locator, on ANY dish.
    --
    -- The check is site-wide, not dish-wide: the defect was never
    -- chongqing's, it was the gate's blind spot. A chongqing-only
    -- check would pass while the next dish carried the same leak.
    IF EXISTS (
        SELECT 1
          FROM dish_journey_beats
         WHERE locator ~ 's[0-9]{2}-'
    ) THEN
        RAISE EXCEPTION
            'gus-252 FAILED: a research key remains in a journey beat locator.';
    END IF;

    -- 6b. No research key remains in ANY citation text.
    IF EXISTS (
        SELECT 1
          FROM sources
         WHERE citation_text ~ 's[0-9]{2}-'
    ) THEN
        RAISE EXCEPTION
            'gus-252 FAILED: a research key remains in a citation text.';
    END IF;

    -- 6c. No citation text was emptied by the strip.
    --
    -- A strip that leaves a row NULL or blank would remove the
    -- citation from the reader entirely -- a different defect, and a
    -- worse one, because the page would show a source with no
    -- citation and nothing would look wrong.
    IF EXISTS (
        SELECT 1
          FROM sources
         WHERE citation_text IS NOT NULL
           AND btrim(citation_text) = ''
    ) THEN
        RAISE EXCEPTION
            'gus-252 FAILED: a citation text was emptied by the strip.';
    END IF;

    -- 6d. The three replacements are inside a word budget.
    --
    -- The locator is a citation, not a sentence, and the site's own
    -- Atlas budget for a reader-facing note is 30 words. The counter
    -- here MUST match the checker's counter, or the check is worse
    -- than no check: it would refuse text the checker accepts.
    -- check_atlas.words() is
    --
    --     len(re.findall(r"[\w°½¼¾⅛⅓⅔]+(?:[-'’][\w]+)*", text))
    --
    -- so a word joined to the next by a hyphen or an apostrophe counts
    -- ONCE.
    IF (
        SELECT count(*)
          FROM regexp_matches(
              trim(c_beat3),
              $q$[[:alnum:]_°½¼¾⅛⅓⅔]+(?:[-'’][[:alnum:]_°½¼¾⅛⅓⅔]+)*$q$,
              'g'
          )
    ) > 30 THEN
        RAISE EXCEPTION
            'gus-252 FAILED: the replacement locator for beat 3 is over the 30-word budget.';
    END IF;

    IF (
        SELECT count(*)
          FROM regexp_matches(
              trim(c_beat4),
              $q$[[:alnum:]_°½¼¾⅛⅓⅔]+(?:[-'’][[:alnum:]_°½¼¾⅛⅓⅔]+)*$q$,
              'g'
          )
    ) > 30 THEN
        RAISE EXCEPTION
            'gus-252 FAILED: the replacement locator for beat 4 is over the 30-word budget.';
    END IF;

    IF (
        SELECT count(*)
          FROM regexp_matches(
              trim(c_beat8),
              $q$[[:alnum:]_°½¼¾⅛⅓⅔]+(?:[-'’][[:alnum:]_°½¼¾⅛⅓⅔]+)*$q$,
              'g'
          )
    ) > 30 THEN
        RAISE EXCEPTION
            'gus-252 FAILED: the replacement locator for beat 8 is over the 30-word budget.';
    END IF;

    RAISE NOTICE 'gus-252: the three replacements are inside the 30-word budget.';

    -- 6e. AND THE GUARANTEE HOLDS.
    --
    -- The proofs above are about the STATE, and the state is what the
    -- migration guarantees. This one is about the WORK: on a first run
    -- the migration must have written SOMETHING, or it found the rows
    -- and changed nothing -- which would be a migration that ran and
    -- did not do its job.
    --
    -- On a SECOND run there is nothing left to write, and that is
    -- correct, so this proof is CONDITIONAL on the run having found
    -- keys to rewrite. It is not a proof that the second run wrote
    -- something; it is a proof that IF there was work, it was done.
    --
    -- The count is the number of rows the migration WROTE: 3 on live,
    -- 1 in CI (the fixture carries one beat). Both are non-zero, and
    -- both mean the rewrite ran.
    IF v_beat_ct > 0 AND v_fixed_ct = 0 THEN
        RAISE EXCEPTION
            'gus-252 FAILED: the migration found keyed locators and rewrote none.';
    END IF;

    IF v_citation_ct > 0 AND v_cit_fixed = 0 THEN
        RAISE EXCEPTION
            'gus-252 FAILED: the migration found keyed citation texts and rewrote none.';
    END IF;

    ------------------------------------------------------------------
    -- 7. THE MARKER. The CI consumers grep for it, so a gate that ran
    --    but did not report is treated as a gate that did not run.
    ------------------------------------------------------------------
    RAISE NOTICE 'GUS252_READER_TEXT_PROOFS: 6 passed, 0 failed';
END
$$;

COMMIT;
