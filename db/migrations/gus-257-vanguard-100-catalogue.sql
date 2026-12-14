-- gus-257: the Vanguard 100 catalogue -- demote every published
-- row that is not one of the hundred.
--
-- WHAT THIS IS
-- ------------
-- The catalogue is being narrowed to a curated hundred. Right now the
-- published catalogue carries 1,427 rows -- 1,419 dishes and 8 drinks --
-- and the editorial decision is that ONE HUNDRED of them are the
-- flagship set that the site, the sitemap and the Open Data export
-- should carry.
--
-- This migration demotes every published row that is not one of those
-- hundred, from 'published' to 'draft'. Nothing is deleted, nothing is
-- rewritten, and no depth row, cover, citation or sentence is touched.
-- The rows stay exactly where they are; only their STATUS moves, and
-- the timestamp moves with it.
--
-- THE HUNDRED
-- ------------
-- The list below is the approved Vanguard 100. It is spelled out here,
-- in the migration, rather than read from a table, because a migration
-- that reads its own target list from the database it is changing
-- cannot be reviewed: the reader has to be able to see, in the diff,
-- exactly which rows will move. The list was approved as it stands.
--
-- It is deliberately NOT the same as the 100 rows that carry a cover, or
-- the 100 rows with the most depth. It is the editorial set, and it
-- includes four drinks -- the ones the site serves as drinks -- because
-- the set is the catalogue's front page, not a filter on one dish type.
--
-- WHY 'draft' AND NOT 'archived'
-- ------------------------------
-- 'archived' means "this slug is retired; it must never come back, and
-- the readers who knew it are being redirected". That is the
-- duplicate-merge's vocabulary, and it is WRONG here: none of these
-- 1,327 rows are wrong. They are good rows that are simply not the
-- hundred.
--
-- 'draft' is the catalogue's own vocabulary for "written, but not
-- published". A row demoted to 'draft' is still one edit away from
-- being published again, which is exactly the state these rows should be
-- in: they stay in the catalogue, they stay complete, and they can be
-- promoted again by a later migration or a bundle when the editorial
-- set grows.
--
-- LOSSLESS AND REVERSIBLE
-- -----------------------
-- The migration DELETES NOTHING. It is one UPDATE, in one transaction,
-- and it moves exactly two columns on exactly the rows it names:
--
--     status      published -> draft
--     updated_at  -> now()
--
-- Every other column on every other row is untouched.
--
-- The change is reversible, and the inverse is this statement:
--
--     UPDATE public.dishes
--        SET status = 'published'
--      WHERE status = 'draft'
--        AND slug <> ALL(<the hundred>);
--
-- That inverse restores EXACTLY the rows this migration demoted --
-- provided the catalogue held no draft rows outside the hundred that
-- this migration did not demote. The migration ASSERTS that rather than
-- assuming it: when it has rows to demote and the catalogue already
-- holds draft rows outside the hundred, it refuses and writes nothing,
-- because the inverse would publish rows this migration never touched.
--
-- The check is made only when there IS work to do. When there is
-- nothing to demote there is nothing to reverse, so the question does
-- not arise -- and that is the re-run of this very migration, which is
-- a no-op.
--
-- WHY updated_at MOVES
-- ---------------------
-- The rebuild timer decides whether to rebuild the static site by
-- reading the site's content version. That version watches the dishes
-- table's row COUNT and its maximum updated_at. This migration does not
-- change the row count -- it moves the status of rows that stay -- so
-- without the timestamp the content version would not move, the timer
-- would decide "nothing changed", and the site would keep serving the
-- old catalogue until some unrelated write happened to move the version.
--
-- With updated_at = now() on the demoted rows, the version moves on
-- its own, the timer sees a change, and the rebuild happens by itself.
--
-- THE TRIGGER ON public.dishes
-- -----------------------------
-- `public.dishes` carries ONE trigger, `description_sentences_guard_
-- short_description_trg`, a BEFORE UPDATE FOR EACH ROW trigger. It fires
-- on this migration's UPDATE, because it fires on every UPDATE.
--
-- It does not refuse it, and the reason is in the trigger's own logic:
-- it returns early when the row is not sentence_managed, and it returns
-- early when short_description is unchanged. This migration does not
-- touch short_description, so the trigger passes the write through
-- untouched. It was MEASURED, not assumed: the rehearsal for this
-- migration ran against a restored copy of live with the real trigger
-- in place, and the write landed on every row.
--
-- THE GUARD: WHY THIS SKIPS ON A DATABASE THAT IS NOT THE CATALOGUE
-- ------------------------------------------------------------------
-- The hundred must ALL be present before anything is demoted. If even
-- one of them is missing, this database is not the catalogue this
-- migration was written for -- it is a fixture, a test copy, or a
-- database that has been trimmed -- and demoting on it would be
-- destroying rows on the strength of a list that does not even apply.
--
-- So the migration checks first, and skips cleanly when the hundred
-- are not all there. It writes NOTHING on that path, and it says so.
--
-- WHY NOT "REFUSE" (AS THE DUPLICATE MERGE DOES)
-- ----------------------------------------------
-- The duplicate-merge refuses on a partial set because merging half a
-- pair is worse than merging none of it: the two rows are the same
-- dish, and half a merge leaves the catalogue claiming two things.
--
-- That reasoning does not transfer here. A partial hundred is not a
-- half-finished merge; it is a different database. And the CI fixture
-- database is exactly that: it carries only a fraction of the hundred
-- nineteen of them, by CI's own measurement -- and it carries PUBLISHED
-- rows that are not among the hundred at all: `dolma` and `hummus`
-- (created by migration 0071), `gazpacho` (seed-journey), and `kuksi`
-- and `luwombo` (seed-c2-content).
--
-- A migration without this guard demotes those rows. The write lands,
-- the fixture's own published dishes become drafts, and the checks that
-- read them see a different database. So this migration SKIPS there,
-- cleanly and loudly, and the CI wiring asserts that it did.
--
-- A database that carries ALL the hundred but has one of them not
-- published is a different case again, and it is neither skipped nor
-- assumed: the migration REFUSES, because that is a broken premise --
-- the catalogue claims to be the hundred and does not deliver it.
--
-- THE PROOFS
-- ----------
-- Four, and they are the migration's own assertions, inside its own
-- transaction. If any of them fails the transaction rolls back and
-- nothing is written.
--
--   P1: every one of the hundred is still here, and still published,
--       and the set of hundred is byte-for-byte what it was. The write
--       must not have touched the hundred, and must not have added or
--       removed a row.
--   P2: no published row remains outside the hundred. This is the
--       migration's actual goal, checked on the state the write left
--       behind.
--   P3: no archived row moved. The archived rows are the retired
--       duplicates; they are not this migration's business, and their
--       identifiers, statuses and timestamps are compared before and
--       after to prove it.
--   P4: the number of rows CHANGED equals the number that NEEDED the
--       change, measured before the write. On a second run both are
--       zero, so the migration is idempotent -- and a write that
--       reported success but changed nothing still fails, because the
--       count is compared against the rows that needed it rather than
--       against a fixed number.
--
-- The whole migration is one transaction, and the wrapper goes OUTSIDE
-- the plpgsql block: BEGIN; at the top, COMMIT; at the bottom. A DO
-- block's own BEGIN/END is not a transaction wrapper.

BEGIN;

DO $$
DECLARE
    -- THE VANGUARD 100. Spelled out, so the diff shows exactly which
    -- rows this migration touches.
    c_vanguard constant text[] := ARRAY[
        'adobo-filipino', 'aloo-gobi', 'american-fried-rice', 'arroz-con-pollo',
        'ayam-pansuh', 'baba-ganoush', 'babi-guling', 'bacalhau-a-bras',
        'bakso', 'bandeja-paisa', 'banh-mi', 'bibimbap',
        'bir-pletok', 'biryani-hyderabadi', 'boeuf-bourguignon', 'bouillabaisse',
        'bubur-ayam', 'bulgur', 'butter-chicken', 'buttermilk-koldskal',
        'cacio-e-pepe', 'ceviche-peruvian', 'char-siu', 'chicken-tikka-masala',
        'chiles-en-nogada', 'chole-bhature', 'chongqing-hot-pot', 'chow-mein',
        'congee', 'dan-dan-noodles', 'doner-kebab', 'doro-wat',
        'empanada', 'es-doger', 'es-goyobod', 'falafel',
        'festival-food', 'fried-rice', 'gado-gado', 'goulash-hungarian',
        'hainanese-chicken-rice', 'halo-halo', 'hamburger-american', 'ikan-bakar',
        'iskender-kebab', 'java-rice', 'javanese-fried-rice', 'jollof-rice',
        'kare-kare', 'khao-soi', 'kimchi-jjigae', 'knife-cut-noodles',
        'kung-pao-chicken', 'laksa', 'lomo-saltado', 'manti',
        'mapo-tofu', 'masala-dosa', 'menemen', 'mole-poblano',
        'moussaka-greek', 'moussaka-levant', 'musakka-turkish', 'nasi-campur-bali',
        'nasi-goreng', 'nasi-padang', 'onion-ring', 'pad-thai',
        'paella-valenciana', 'palak-paneer', 'peking-duck', 'pempek',
        'pho-vietnamese', 'pierogi', 'pizza-margherita', 'pizza-quattro-formaggi',
        'pizza-quattro-stagioni', 'poutine', 'ramen-japanese', 'rawon',
        'rendang', 'risotto-alla-milanese', 'sambal', 'satay',
        'sate-lilit', 'shakshuka', 'shawarma', 'sogan-dolma',
        'soto-ayam', 'stuffed-leaves', 'sushi', 'tacos-al-pastor',
        'tagine-moroccan', 'tarte-tatin', 'tom-yum', 'vada',
        'vindaloo', 'wiener-schnitzel', 'xiaolongbao', 'yin-yang-fried-rice'
    ];

    v_present          int := 0;   -- how many of the hundred are here at all
    v_published_before int := 0;   -- how many of the hundred are published
    v_leaked_before    int := 0;   -- published rows outside the hundred
    v_drafts_outside   int := 0;   -- draft rows outside the hundred
    v_needed           int := 0;   -- published rows outside the hundred, to move
    v_updated          int := 0;   -- rows the write actually changed
    v_leaked           int := 0;   -- published rows outside the hundred, after
    v_not_published    int := 0;   -- of the hundred, how many are not published
    v_present_after    int := 0;   -- of the hundred, how many are here, after
    v_archived_before  int := 0;   -- archived rows, before
    v_archived_after   int := 0;   -- archived rows, after
    v_fp_vanguard_before text := '';  -- fingerprint of the hundred, before
    v_fp_vanguard_after  text := '';  -- fingerprint of the hundred, after
    v_fp_archived_before text := '';  -- fingerprint of the archived rows, before
    v_fp_archived_after  text := '';  -- fingerprint of the archived rows, after
BEGIN
    -- ── BEFORE: what is here, and what needs to move ───────────────
    --
    -- The hundred, by presence and by status. A row of the hundred that
    -- is archived counts as PRESENT but not as PUBLISHED, and the
    -- guard below catches it.
    SELECT count(*),
           count(*) FILTER (WHERE status = 'published')
      INTO v_present, v_published_before
      FROM public.dishes
     WHERE slug = ANY(c_vanguard);

    RAISE NOTICE 'gus-257: % of the 100 Vanguard slugs are present, % of them published.',
                 v_present, v_published_before;

    -- ── THE GUARD ──────────────────────────────────────────────────
    --
    -- If the hundred are not all here, this is not the catalogue. Skip
    -- cleanly: no writes at all, and say so.
    IF v_present <> 100 THEN
        RAISE NOTICE
            'GUS257_VANGUARD_100_PROOFS: skipped cleanly -- this database carries % of the 100 Vanguard slugs, so it is not the catalogue this migration is for; nothing was written.',
            v_present;
        RETURN;
    END IF;

    -- All hundred are here, but one of them is not published. That is a
    -- broken premise, not a different database: the catalogue claims to
    -- be the hundred and does not deliver it. Refuse, and write nothing.
    IF v_published_before <> 100 THEN
        RAISE EXCEPTION
            'the catalogue carries all 100 Vanguard slugs but only % of them are published; refusing to narrow it',
            v_published_before;
    END IF;

    -- ── THE PRECONDITION FOR REVERSIBILITY ─────────────────────────
    --
    -- The inverse of this migration publishes every draft row outside
    -- the hundred. That restores exactly the demoted rows ONLY if the
    -- catalogue held no OTHER draft rows outside the hundred.
    --
    -- The check is made only when there is work to do. When
    -- v_needed is zero there is nothing to demote and nothing to
    -- reverse, so the question does not arise -- that is the re-run
    -- of this very migration, and it is a no-op.
    --
    -- When there IS work to do, the catalogue must hold no draft rows
    -- outside the hundred at all. If it does, those drafts are not
    -- this migration's, the inverse would publish them too, and the
    -- change would not be exactly reversible. So the migration
    -- refuses, and writes nothing.
    SELECT count(*) FILTER (WHERE status = 'published'),
           count(*) FILTER (WHERE status = 'draft')
      INTO v_leaked_before, v_drafts_outside
      FROM public.dishes
     WHERE slug <> ALL(c_vanguard);

    -- The rows this migration will move: published, and not one of the
    -- hundred.
    SELECT count(*)
      INTO v_needed
      FROM public.dishes
     WHERE status = 'published'
       AND slug <> ALL(c_vanguard);

    IF v_needed > 0 AND v_drafts_outside > 0 THEN
        RAISE EXCEPTION
            'the catalogue already holds % draft row(s) outside the Vanguard 100, so demoting now could not be reversed exactly -- the inverse would publish rows this migration did not demote; refusing',
            v_drafts_outside;
    END IF;

    RAISE NOTICE 'gus-257: % published row(s) outside the Vanguard 100 need demoting.', v_needed;

    -- Fingerprints of the two sets this migration must NOT disturb.
    SELECT md5(string_agg(d.slug || ':' || d.status, ',' ORDER BY d.slug))
      INTO v_fp_vanguard_before
      FROM public.dishes d
     WHERE d.slug = ANY(c_vanguard);

    SELECT count(*),
           md5(string_agg(d.id::text || ':' || d.status || ':' || d.updated_at::text, ',' ORDER BY d.id))
      INTO v_archived_before, v_fp_archived_before
      FROM public.dishes d
     WHERE d.status = 'archived';

    -- ── the write ──────────────────────────────────────────────────
    --
    -- ONE UPDATE, two columns. The archived rows cannot match: the
    -- predicate requires status = 'published'.
    --
    -- The updated_at is what moves the site's content version, so the
    -- rebuild happens by itself rather than waiting for an unrelated
    -- write.
    UPDATE public.dishes
       SET status = 'draft',
           updated_at = now()
     WHERE status = 'published'
       AND slug <> ALL(c_vanguard);
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RAISE NOTICE 'gus-257: % row(s) demoted to draft.', v_updated;

    -- ── the proofs ──────────────────────────────────────────────────
    --
    -- P1: every one of the hundred is still here, and still published.
    -- The write must not have touched them, and must not have added or
    -- removed a row.
    SELECT count(*),
           count(*) FILTER (WHERE status <> 'published')
      INTO v_present_after, v_not_published
      FROM public.dishes
     WHERE slug = ANY(c_vanguard);

    IF v_present_after <> 100 OR v_not_published <> 0 THEN
        RAISE EXCEPTION
            'P1 FAILED: % of the 100 Vanguard slugs are present after the write and % of them are not published.',
            v_present_after, v_not_published;
    END IF;

    SELECT md5(string_agg(d.slug || ':' || d.status, ',' ORDER BY d.slug))
      INTO v_fp_vanguard_after
      FROM public.dishes d
     WHERE d.slug = ANY(c_vanguard);

    IF v_fp_vanguard_after IS DISTINCT FROM v_fp_vanguard_before THEN
        RAISE EXCEPTION 'P1 FAILED: the set of Vanguard slugs changed.';
    END IF;

    -- P2: no published row remains outside the hundred. This is the
    -- migration's goal, checked on the state the write left behind.
    SELECT count(*)
      INTO v_leaked
      FROM public.dishes
     WHERE status = 'published'
       AND slug <> ALL(c_vanguard);

    IF v_leaked > 0 THEN
        RAISE EXCEPTION 'P2 FAILED: % published row(s) remain outside the Vanguard 100.', v_leaked;
    END IF;

    -- P3: no archived row moved. The retired duplicates are not this
    -- migration's business, so their identifiers, statuses and
    -- timestamps are compared, row by row, before and after.
    SELECT count(*),
           md5(string_agg(d.id::text || ':' || d.status || ':' || d.updated_at::text, ',' ORDER BY d.id))
      INTO v_archived_after, v_fp_archived_after
      FROM public.dishes d
     WHERE d.status = 'archived';

    IF v_archived_after <> v_archived_before
       OR v_fp_archived_after IS DISTINCT FROM v_fp_archived_before THEN
        RAISE EXCEPTION
            'P3 FAILED: the archived rows moved (% before, % after).',
            v_archived_before, v_archived_after;
    END IF;

    -- P4: the number of rows CHANGED equals the number that NEEDED the
    -- change, measured before the write. On a second run both are zero.
    IF v_updated <> v_needed THEN
        RAISE EXCEPTION 'P4 FAILED: % row(s) needed demoting but % row(s) changed.', v_needed, v_updated;
    END IF;

    RAISE NOTICE 'GUS257_VANGUARD_100_PROOFS: 4 passed, 0 failed';
END
$$;

COMMIT;
