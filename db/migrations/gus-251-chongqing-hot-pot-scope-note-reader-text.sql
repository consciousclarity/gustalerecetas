-- gus-251: remove the RESEARCH KEYS from one reader-facing scope_note.
--
-- THE DEFECT
-- ---------
-- gus-248 wrote the Chongqing pilot's nine journey beats. Beat 3 ("The
-- wharf pots of the late Qing") carried this scope_note:
--
--   "The start is disputed: other accounts name Luzhou, Zigong and a
--    slaughterhouse (s23); the Daoguang date lacks documentary support
--    (s09); s08 gives a fifth date."
--
-- The INTENT was honest attribution. The verify report for that pilot
-- was explicit: the beat's own source (s20) holds NONE of the claims
-- about Luzhou, Zigong, the city-centre slaughterhouse or the Daoguang
-- date. Each of those claims lives in a DIFFERENT capture -- s23 for
-- the three origins, s09 for the unsupported date, s08 for the fifth
-- date -- and the correction wrote each claim next to the capture that
-- carries it. That is the right correction.
--
-- But the FORM used the capture ids. "s23", "s09" and "s08" are keys
-- into the research's own capture directory. A reader has no way to
-- resolve them: no capture directory ships with the site, and no
-- reader-facing text anywhere else on the site names a capture. So the
-- attribution is honest and UNREADABLE -- it tells a reader that some
-- unnamed source says something, and then names that source with an
-- identifier the reader cannot act on.
--
-- The site's own reader-text guard says so in as many words. The guard
-- in scripts/lib/bundle_reader_text.py lists "a research KEY -- s19,
-- s01-jkkn-laksa-penang" as research furniture, and refuses any
-- reader-facing field that carries one: "a reader has no way to resolve
-- it." That guard is wired into the DEPTH-BUNDLE path (scripts/lib/
-- bundle.py and scripts/check-bundle-locators.py). The pilot's beats
-- came through the MIGRATION path, which has no such guard -- so this
-- one row went to production carrying the furniture.
--
-- It is the only such row in the live database. A read-only scan of
-- every reader-facing column of dish_culture_items, dish_venues,
-- dish_journey_beats, dish_journey_movements, dish_ingredients and
-- dishes found exactly one hit, and it is this one.
--
-- THE FIX
-- -------
-- Keep the attribution. Lose only the ids.
--
--   (s23) -> (Technium, 2022)      Yao Wan and Thawascha Dechsubha,
--                                  "A Discussion on Chongqing Hotpot and
--                                  Thumb Fight", Technium Social Sciences
--                                  Journal 32:713-723.
--   (s09) -> (National Geography, 2014)
--                                  蓝勇, 《中国国家地理》2014年第02期.
--   (s08) -> ... Chongqing's culture commission (2024)
--                                  重庆火锅, 重庆市文化和旅游发展委员会.
--
-- Each claim keeps its attribution; the reader gets a source they can
-- look up instead of a key they cannot. The claim about the Daoguang
-- date losing its documentary support is still attributed to the
-- specialist geography magazine that says so, and the fifth date is
-- still attributed to the municipal body that gives it.
--
-- The result is 30 words, which is exactly the budget
-- tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py
-- enforces for "chapter.scope_note" (B["chapter.scope_note"] = 30).
-- The original was 25 words, so the ids were cheap in words and
-- expensive in meaning.
--
-- WHY THIS IS A NEW MIGRATION AND NOT AN EDIT
-- -------------------------------------------
-- gus-248 is APPLIED, and an applied migration is immutable: editing
-- it would change its sha256, and the ledger row records that sha256.
-- The correction is a new number that UPDATEs the one row.
--
-- THE ROW IS RESOLVED BY ITS NATURAL KEY, NEVER BY ITS UUID.
--
-- The beat's uuid (86555a72-...) is a v5 id over the pilot namespace,
-- so it happens to be reproducible. But the dish is resolved by its
-- slug, and the beat by its SEQUENCE and TITLE within the dish. The
-- CI chain builds a fixture database whose dish ids differ from
-- live's, and a file that hardcoded a uuid would write against a row
-- that does not exist there.
--
-- IT IS A NO-OP IF THE DISH OR THE BEAT IS ABSENT.
--
-- The CI chain's 25-dish fixture has no 'chongqing-hot-pot', and a
-- database that predates the pilot has no beat 3. The file recognises
-- both states, writes NOTHING, and still reports its marker: scripts/
-- check-ci-markers.sh treats a gate that did not report as a gate that
-- did not run.
--
-- IT IS IDEMPOTENT.
--
-- The UPDATE is keyed on the row's own id and sets scope_note to a
-- constant, so a second run updates the same row to the same value.
-- A second run must report the same counts.
--
-- THE WHOLE MIGRATION IS ONE TRANSACTION.
--
-- The wrapper goes OUTSIDE the plpgsql block: BEGIN; at the top,
-- COMMIT; at the bottom. A DO block's own BEGIN/END is not a
-- transaction wrapper.

BEGIN;

DO $$
DECLARE
    v_dish_id  uuid;
    v_beat_id  uuid;
    v_beat_ct  int;
    v_fixed_ct int;
    v_old      text;
    v_new      constant text :=
        'The start is disputed: accounts name Luzhou, Zigong and a '
        'slaughterhouse (Technium, 2022); the Daoguang date lacks support '
        '(National Geography, 2014); a fifth date comes from Chongqing''s '
        'culture commission (2024).';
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
       OR to_regclass('public.dish_journey_beats') IS NULL THEN
        RAISE NOTICE
            'GUS251_SCOPE_NOTE_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database carries no dish_journey_beats';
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
            'GUS251_SCOPE_NOTE_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the dish chongqing-hot-pot';
        RETURN;
    END IF;

    ------------------------------------------------------------------
    -- 2. THE BEAT, BY ITS SEQUENCE AND TITLE WITHIN THE DISH.
    ------------------------------------------------------------------
    SELECT id INTO v_beat_id
      FROM dish_journey_beats
     WHERE dish_id = v_dish_id
       AND sequence = 3
       AND title = 'The wharf pots of the late Qing';

    IF v_beat_id IS NULL THEN
        RAISE NOTICE
            'GUS251_SCOPE_NOTE_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database carries no beat 3 for chongqing-hot-pot';
        RETURN;
    END IF;

    ------------------------------------------------------------------
    -- 3. THE ROW THAT CARRIES THE KEYS.
    ------------------------------------------------------------------
    SELECT scope_note INTO v_old
      FROM dish_journey_beats
     WHERE id = v_beat_id;

    SELECT count(*) INTO v_beat_ct
      FROM dish_journey_beats
     WHERE dish_id = v_dish_id
       AND scope_note ~ 's[0-9]{2}|v[0-9]{2}';

    IF v_beat_ct = 0 THEN
        RAISE NOTICE
            'GUS251_SCOPE_NOTE_PROOFS: 0 passed, 0 failed -- skipped cleanly; no research key remains on chongqing-hot-pot';
        RETURN;
    END IF;

    ------------------------------------------------------------------
    -- 4. THE WRITE.
    ------------------------------------------------------------------
    UPDATE dish_journey_beats
       SET scope_note = v_new
     WHERE id = v_beat_id;

    GET DIAGNOSTICS v_fixed_ct = ROW_COUNT;

    RAISE NOTICE 'gus-251: rewrote % row(s) on chongqing-hot-pot.', v_fixed_ct;
    RAISE NOTICE 'gus-251: was -- %', v_old;
    RAISE NOTICE 'gus-251: now -- %', v_new;

    ------------------------------------------------------------------
    -- 5. THE PROOF: NO RESEARCH KEY REMAINS ON THIS DISH.
    ------------------------------------------------------------------
    IF EXISTS (
        SELECT 1
          FROM dish_journey_beats
         WHERE dish_id = v_dish_id
           AND scope_note ~ 's[0-9]{2}|v[0-9]{2}'
    ) THEN
        RAISE EXCEPTION
            'gus-251 FAILED: a research key remains on chongqing-hot-pot.';
    END IF;

    ------------------------------------------------------------------
    -- 6. AND THE NEW TEXT IS INSIDE THE WORD BUDGET.
    ------------------------------------------------------------------
    -- The budget the Atlas checker enforces for a chapter scope_note.
    --
    -- The counter here MUST match the checker's counter, or the check
    -- is worse than no check: it would refuse text the checker
    -- accepts. check_atlas.words() is
    --
    --     len(re.findall(r"[\w°½¼¾⅛⅓⅔]+(?:[-'’][\w]+)*", text))
    --
    -- so a word joined to the next by a hyphen or an apostrophe counts
    -- ONCE: "2014)" is one token, and "Chongqing's" is one token.
    -- Splitting on every non-word character counts those as two and
    -- would refuse a legal 30-word note as a 31-word one.
    --
    -- The token rule below is the checker's rule in SQL: a run of
    -- word characters, optionally joined to the next run by a single
    -- hyphen or apostrophe.
    IF (
        SELECT count(*)
          FROM regexp_matches(
              trim(v_new),
              $q$[[:alnum:]_°½¼¾⅛⅓⅔]+(?:[-'’][[:alnum:]_°½¼¾⅛⅓⅔]+)*$q$,
              'g'
          )
    ) > 30 THEN
        RAISE EXCEPTION
            'gus-251 FAILED: the replacement scope_note is over the 30-word budget.';
    END IF;

    RAISE NOTICE 'gus-251: the replacement is inside the 30-word budget.';

    ------------------------------------------------------------------
    -- 7. THE MARKER. The CI consumers grep for it, so a gate that ran
    --    but did not report is treated as a gate that did not run.
    ------------------------------------------------------------------
    RAISE NOTICE 'GUS251_SCOPE_NOTE_PROOFS: 4 passed, 0 failed';
END
$$;

COMMIT;
