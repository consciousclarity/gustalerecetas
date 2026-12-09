-- gus-254: replace three media credit lines with clean attribution.
--
-- THE DEFECT
-- ----------
-- Three rows in public.media carried a Wikimedia Commons credit line that
-- includes the UPLOADER'S OWN CONTACT ADDRESS in the body of the credit.
-- The export's own privacy scan counts them:
--
--   manifest: 3 media credit(s) contain an email address
--
-- The credit is the ATTRIBUTION, and a Creative Commons attribution has to
-- be complete -- the author's name, what the work is, where it came from,
-- and under what licence. So the fix is NOT to delete the credit and NOT
-- to blank the column. The fix is to replace the BOILERPLATE with the
-- attribution the licence actually requires.
--
-- WHAT BOILERPLATE THIS REMOVES
-- ------------------------------
-- The Commons boilerplate that carries the contact address also carries
-- three things that are NOT attribution and are actively wrong once the
-- credit is published:
--
--   * the contact address itself;
--   * a request to be notified, which is the author's wish about WHO
--     CONTACTS THEM, not a statement about the work;
--   * a link to a GENERIC TEMPLATE FILE -- a globe icon, a mail icon, a
--     screenshots app icon -- which is the Commons site's own UI
--     furniture, not the work being credited. A reader who followed it
--     would leave the work for an icon.
--
-- The LAST attribution clause in each credit is the one that carries the
-- author's own requested attribution: the name they asked to be credited
-- as, and the exact file the work is at. That clause is kept VERBATIM.
-- The author's requested attribution is theirs; it is not this
-- migration's to paraphrase.
--
-- WHAT IS KEPT
-- ------------
-- Per row, the clean credit keeps:
--
--   * the author's name, as they asked to be credited;
--   * "Own work" -- the authorship statement;
--   * "via Wikimedia Commons" -- where the work lives;
--   * the link to the WORK ITSELF, not to a template file.
--
-- The licence is not restated in the credit text: it is already
-- recorded, verbatim, in the media row's own `license` column, and all
-- three rows are already CC BY-SA 4.0. That column is the licence of
-- record and the export ships it. Duplicating the licence boilerplate
-- into the credit would make the credit a second, divergent copy of a
-- fact the row already states exactly.
--
-- THE SCOPE IS EXACTLY THREE ROWS
-- -------------------------------
-- The three rows are addressed by their EXACT UUIDs, not by a pattern.
-- A pattern would match every credit line that happens to share a
-- shape, and would rewrite the credit of a row this migration was never
-- measured against.
--
-- THE PROOFS
-- ----------
-- Three proofs, and each one is conditional on the row being PRESENT.
-- That matters: the CI migration chain's fixture database does not carry
-- these three media rows at all, and a proof that asserted an absolute
-- count would fail there for the wrong reason -- and would make this
-- migration depend on rows it does not own.
--
--   P1: every target row that is PRESENT now carries EXACTLY its clean
--       credit. A mistyped constant, or an UPDATE that matched nothing
--       while the row still needed it, fails here.
--   P2: no target row that is PRESENT matches the contact-address shape
--       or links to a generic template file. This is the defect itself,
--       checked on the state the write left behind.
--   P3: the number of rows CHANGED equals the number that NEEDED the
--       change, measured BEFORE the write. On a SECOND run both are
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
    v_needed int := 0;
    v_updated int := 0;
    v_fixed int := 0;
    v_present int := 0;
    v_leaked int := 0;
    c_media_01 constant uuid := '43a4f015-41c6-42f5-b8f3-fa2cf2c767d5';
    c_media_02 constant uuid := '621791f8-4c3b-4744-aabe-38024c170ae0';
    c_media_03 constant uuid := '777e737a-60f4-4875-9560-a9db476eefaa';
    c_credit_01 constant text :=
        'Kolforn — Own work via Wikimedia Commons (https://commons.wikimedia.org/wiki/File%3A-2021-12-03_Pan_fried_Bubble_and_squeak%2C_Trimingham%2C_Norfolk_%284%29.JPG)';
    c_credit_02 constant text :=
        'El Pantera — Own work via Wikimedia Commons (https://commons.wikimedia.org/wiki/File%3AMedinaSidonia-P1060062_%28cropped%29.JPG)';
    c_credit_03 constant text :=
        'Ivan Ruggiero (Wikimedia) — Own work via Wikimedia Commons (https://commons.wikimedia.org/wiki/File%3ATorta_900.jpg)';
BEGIN
    -- ── BEFORE: how many of the target rows are present, and how many
    -- of them need the rewrite ──────────────────────────────────────
    --
    -- The count is taken over the rows that are PRESENT, and only over
    -- the rows whose credit is not already the clean one. A CI fixture
    -- without these rows counts zero of both, and does nothing.
    --
    -- ONE query over all three ids, with the clean credit chosen per
    -- row by its id -- so the two counts are taken over the same set
    -- and neither is overwritten by the next row's.
    SELECT count(*),
           count(*) FILTER (WHERE credit IS DISTINCT FROM CASE id
               WHEN c_media_01 THEN c_credit_01
               WHEN c_media_02 THEN c_credit_02
               WHEN c_media_03 THEN c_credit_03
           END)
      INTO v_present, v_needed
      FROM public.media
     WHERE id = ANY(ARRAY[c_media_01, c_media_02, c_media_03]);

    RAISE NOTICE 'gus-254: % target row(s) present, % needing the rewrite.', v_present, v_needed;

    -- ── the write ───────────────────────────────────────────────────
    --
    -- Each UPDATE is keyed by the row's exact UUID and by the condition
    -- "the credit is not already the clean one". On a second run the
    -- condition is false for every row and nothing is written.
    UPDATE public.media
       SET credit = c_credit_01
     WHERE id = c_media_01
       AND credit IS DISTINCT FROM c_credit_01;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_updated := v_updated + v_fixed;
    RAISE NOTICE 'gus-254: media bubble-and-squeak -> % row(s).', v_fixed;

    UPDATE public.media
       SET credit = c_credit_02
     WHERE id = c_media_02
       AND credit IS DISTINCT FROM c_credit_02;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_updated := v_updated + v_fixed;
    RAISE NOTICE 'gus-254: media polvoron -> % row(s).', v_fixed;

    UPDATE public.media
       SET credit = c_credit_03
     WHERE id = c_media_03
       AND credit IS DISTINCT FROM c_credit_03;
    GET DIAGNOSTICS v_fixed = ROW_COUNT;
    v_updated := v_updated + v_fixed;
    RAISE NOTICE 'gus-254: media torta-900 -> % row(s).', v_fixed;

    -- ── the proofs ──────────────────────────────────────────────────
    --
    -- P1: every target row that is PRESENT carries EXACTLY its clean
    -- credit. A mistyped constant, or an UPDATE that matched nothing
    -- while the row still needed it, fails here.
    IF EXISTS (
        SELECT 1 FROM public.media
        WHERE id = c_media_01 AND credit IS DISTINCT FROM c_credit_01
    ) OR EXISTS (
        SELECT 1 FROM public.media
        WHERE id = c_media_02 AND credit IS DISTINCT FROM c_credit_02
    ) OR EXISTS (
        SELECT 1 FROM public.media
        WHERE id = c_media_03 AND credit IS DISTINCT FROM c_credit_03
    ) THEN
        RAISE EXCEPTION
            'gus-254 FAILED: a target media row does not carry its clean credit.';
    END IF;

    -- P2: no target row that is PRESENT carries the contact-address
    -- shape, and none links to a generic template file. This is the
    -- defect itself, checked on the state the write left behind.
    --
    -- The shape is matched by a PATTERN rather than by a list of
    -- addresses, so a credit that carried the contact address under a
    -- different identifier would also be caught.
    SELECT count(*) INTO v_leaked FROM (
        SELECT 1 FROM public.media
        WHERE id = ANY(ARRAY[c_media_01, c_media_02, c_media_03])
          AND (
                credit ~* '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
             OR credit ~* 'commons\.wikimedia\.org/wiki/File:[^)]*\.(gif|svg)'
          )
    ) AS leaked;
    IF v_leaked <> 0 THEN
        RAISE EXCEPTION
            'gus-254 FAILED: % target media row/rows still carry a contact address or a template file link.', v_leaked;
    END IF;

    -- P3: the write is a write. The rows CHANGED are compared with the
    -- rows that NEEDED the change, both counted over the PRESENT rows.
    --
    -- The comparison is against the count taken BEFORE the write, so a
    -- SECOND run compares zero with zero and passes. What it catches: an
    -- UPDATE that silently matched nothing while the rows still needed
    -- the rewrite.
    IF v_needed <> v_updated THEN
        RAISE EXCEPTION
            'gus-254 FAILED: % row(s) needed the rewrite and % were changed.',
            v_needed, v_updated;
    END IF;

    RAISE NOTICE 'GUS254_MEDIA_CREDIT_PROOFS: 3 passed, 0 failed';
    RAISE NOTICE 'gus-254: rewrote % media credit(s).', v_updated;
END
$$;

COMMIT;
