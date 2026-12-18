-- gus-259: the Vanguard 100 metadata cleanup.
--
-- THE DEFECTS
-- -----------
-- A read-only audit of `public.media` and `public.ingredients` across the
-- Vanguard 100 found four defects, each of them visible to a reader or
-- to the catalogue's integrity rules.
--
-- 1. TWO `public.media` ROWS CARRY A PRIVATE EMAIL ADDRESS IN THEIR
--    `alt_text`. Both are the alt text of a Wikimedia Commons photograph
--    whose original description named the photographer and, in one case,
--    their address. The alt text is served to readers and exported in
--    Open Data, so the address was in a public payload. The `credit`
--    column already carries the Commons attribution for both rows, so
--    the personal sentence in the alt text was a duplicate of an
--    attribution that is already there -- removing it loses nothing.
--    Neither row is on a published dish: both serve DRAFT dishes.
--
-- 2. ONE PUBLISHED COVER'S `alt_text` IS AN UNFILLED TEMPLATE. It reads
--    "Chole bhature: {Wiki Loves Food 2015" -- a placeholder that was
--    never closed and never filled in. The row's `credit` names the
--    Commons file it came from, and that file's own title is the honest
--    description of the photograph.
--
-- 3. `public.ingredients` HAS ONE PUBLISHED ROW WITH NO CATEGORY AND NO
--    DISH. `bechamel-sauce` duplicates the published `bechamel` row
--    ("Béchamel sauce", category `sauce`, used by one published dish).
--    The duplicate carries `category IS NULL` and is referenced by no
--    dish at all, so it is a published catalogue entry with nothing
--    behind it. It is retired to `draft` and given the same category as
--    the row it duplicates, so the catalogue has one published Béchamel
--    sauce and the retired row is still well formed.
--
-- 4. FOUR INGREDIENT CATEGORIES PUT A MADE PRODUCT IN A RAW LEAF.
--    The site's Component Stack treats a category as RAW or as PREPARED
--    (`apps/web/src/lib/preparedComponents.ts`), so a made product in a
--    raw leaf is filed with the raw ingredients of the dish:
--      * `coconut-milk` sat in `coconut`, which is the fruit. Coconut
--        milk is pressed from grated coconut: it is made, and it belongs
--        with the cream-based preparations.
--      * `tomato-paste` sat in `processed-tomato-products`, which is a
--        correct but RAW-reading leaf. Tomato paste is a paste, and the
--        taxonomy has a `paste` leaf.
--      * `fresh-corn-masa` sat in `maize-starch`, which the taxonomy
--        files among the isolated ingredients and additives. Masa is
--        ground dried maize: a cereal flour, and the taxonomy has
--        `cereal-and-cereal-like-flours`.
--      * `huitlacoche` sat in `other-fruiting-vegetables`. Huitlacoche
--        is the corn smut -- a fungus, and the taxonomy has a `fungi`
--        leaf.
--    `coconut-milk` and `tomato-paste` are used by published dishes, so
--    those two moves change what a reader sees. The other two are used
--    by no dish and are corrections to the catalogue only.
--
-- EVERY TARGET CATEGORY IS ALREADY IN THE TAXONOMY
-- -------------------------------------------------
-- `fungi`, `paste`, `cream-and-cream-products` and
-- `cereal-and-cereal-like-flours` all exist in
-- `public.ingredient_categories`, and all four are in the app's leaf
-- list (`apps/web/src/lib/anatomyStack.ts`). Nothing new is invented
-- here: this migration only moves rows onto leaves that already exist.
--
-- THE FIX
-- -------
-- Three `public.media` rows get their `alt_text` rewritten, and five
-- `public.ingredients` rows get their `category` (and, for the
-- duplicate, its `status`) corrected. No row is added and no row is
-- deleted.
--
-- The media rewrites are guarded on the DEFECT, not on the old string:
-- a row is rewritten only while its `alt_text` still holds an email
-- address or an unfilled placeholder. So the migration cannot overwrite
-- a human's later edit of the same row, and it is idempotent -- the
-- second run finds nothing to rewrite and changes nothing.
--
-- THE PROOFS
-- ----------
-- Five proofs, each conditional on the rows it talks about being
-- present, so the migration is safe on live and on any fixture database
-- that does not carry these rows:
--
--   P1: no targeted media row still holds an email address or an
--       unfilled `{...}` placeholder.
--   P2: the media rows rewritten equal the media rows that needed the
--       rewrite (idempotent: 3=3 on the first run, 0=0 on a re-run).
--   P3: every category this migration moves a row onto exists in
--       `public.ingredient_categories`.
--   P4: every targeted ingredient carries the category it was moved to,
--       and the retired duplicate carries `status = 'draft'` and a
--       category.
--   P5: the ingredient rows updated equal the ingredient rows that
--       needed the update (idempotent: 5=5 on the first run, 0=0 on a
--       re-run).
--
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;

-- The regexes below are written without a backslash -- the placeholder is
-- matched as a character class -- so they mean the same thing whatever the
-- session's `standard_conforming_strings` setting is. The setting is pinned
-- anyway, because a session setting is something an operator can change and
-- the proof below must not be able to change meaning underneath itself.
SET standard_conforming_strings = on;

DO $$
DECLARE
    v_media_present   int := 0;
    v_media_needed    int := 0;
    v_media_updated   int := 0;
    v_ing_present     int := 0;
    v_ing_needed      int := 0;
    v_ing_updated     int := 0;
BEGIN
    -- ── the media rows this migration rewrites ──────────────────────────
    --
    -- The three rows are addressed by their ids. The `alt_text` is
    -- rewritten only while it still carries the defect, so a row a
    -- human has since edited is left alone.
    SELECT count(*),
           count(*) FILTER (
               WHERE alt_text ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
                  OR alt_text ~ '[{][^}]*$'
           )
      INTO v_media_present, v_media_needed
      FROM public.media
     WHERE id IN (
         'da3fcc9d-e042-48ce-8bd9-793ab463b878',  -- two of these rows
         'a2b523a5-ce42-468c-add1-d609086075e2',  -- carry an email
         '462ceff1-8f03-4e2a-8dd1-3b3112393920'   -- this one a placeholder
     );

    RAISE NOTICE 'gus-259: % targeted media row(s) present, % needing a rewrite.',
        v_media_present, v_media_needed;

    -- ── the ingredient rows this migration corrects ────────────────────
    --
    -- Five rows: four category moves and the retired duplicate.
    SELECT count(*),
           count(*) FILTER (
               WHERE (slug = 'coconut-milk'  AND category IS DISTINCT FROM 'cream-and-cream-products')
                  OR (slug = 'tomato-paste' AND category IS DISTINCT FROM 'paste')
                  OR (slug = 'fresh-corn-masa' AND category IS DISTINCT FROM 'cereal-and-cereal-like-flours')
                  OR (slug = 'huitlacoche'    AND category IS DISTINCT FROM 'fungi')
                  OR (slug = 'bechamel-sauce' AND (status IS DISTINCT FROM 'draft' OR category IS DISTINCT FROM 'sauce'))
           )
      INTO v_ing_present, v_ing_needed
      FROM public.ingredients
     WHERE slug IN ('coconut-milk', 'tomato-paste', 'fresh-corn-masa',
                    'huitlacoche', 'bechamel-sauce');

    RAISE NOTICE 'gus-259: % targeted ingredient row(s) present, % needing a correction.',
        v_ing_present, v_ing_needed;

    -- P3 (BEFORE THE WRITE): every category this migration moves a row
    -- onto has to exist. A migration that invents a category the
    -- taxonomy does not have would file the row under a label the app
    -- cannot render, so this is checked before anything is written.
    IF EXISTS (
        SELECT 1 FROM public.ingredients i
         WHERE i.slug IN ('coconut-milk', 'tomato-paste', 'fresh-corn-masa', 'huitlacoche')
           AND NOT EXISTS (
               SELECT 1
                 FROM public.ingredient_categories c
                WHERE c.slug = CASE i.slug
                        WHEN 'coconut-milk'    THEN 'cream-and-cream-products'
                        WHEN 'tomato-paste'    THEN 'paste'
                        WHEN 'fresh-corn-masa' THEN 'cereal-and-cereal-like-flours'
                        WHEN 'huitlacoche'     THEN 'fungi'
                   END
           )
    ) THEN
        RAISE EXCEPTION 'P3 FAILED: a target category does not exist in public.ingredient_categories.';
    END IF;

    -- ── the media rewrites ─────────────────────────────────────────────
    --
    -- The two rows that carry an address keep their description and lose
    -- the personal sentence that repeated an attribution the `credit`
    -- column already holds. The cover with the unfilled placeholder
    -- gets the photograph's own title.
    UPDATE public.media
       SET alt_text = CASE id
             WHEN 'da3fcc9d-e042-48ce-8bd9-793ab463b878'
               THEN 'po'' boy: Shrimp Po Boy from Crabby Jack''s Rastaurant in New Orleans, Louisiana.'
             WHEN 'a2b523a5-ce42-468c-add1-d609086075e2'
               THEN 'rougail: Assiette de rougail saucisse'
             WHEN '462ceff1-8f03-4e2a-8dd1-3b3112393920'
               THEN 'Chole bhature from Nagpur'
           END
     WHERE id IN (
         'da3fcc9d-e042-48ce-8bd9-793ab463b878',
         'a2b523a5-ce42-468c-add1-d609086075e2',
         '462ceff1-8f03-4e2a-8dd1-3b3112393920'
     )
       AND (alt_text ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
            OR alt_text ~ '[{][^}]*$');
    GET DIAGNOSTICS v_media_updated = ROW_COUNT;

    RAISE NOTICE 'gus-259: % media row(s) rewritten.', v_media_updated;

    -- ── the ingredient corrections ─────────────────────────────────────
    UPDATE public.ingredients
       SET category = CASE slug
             WHEN 'coconut-milk'    THEN 'cream-and-cream-products'
             WHEN 'tomato-paste'    THEN 'paste'
             WHEN 'fresh-corn-masa' THEN 'cereal-and-cereal-like-flours'
             WHEN 'huitlacoche'     THEN 'fungi'
             WHEN 'bechamel-sauce'  THEN 'sauce'
           END,
           status = CASE WHEN slug = 'bechamel-sauce' THEN 'draft' ELSE status END,
           updated_at = now()
     WHERE (slug = 'coconut-milk'  AND category IS DISTINCT FROM 'cream-and-cream-products')
        OR (slug = 'tomato-paste' AND category IS DISTINCT FROM 'paste')
        OR (slug = 'fresh-corn-masa' AND category IS DISTINCT FROM 'cereal-and-cereal-like-flours')
        OR (slug = 'huitlacoche'    AND category IS DISTINCT FROM 'fungi')
        OR (slug = 'bechamel-sauce' AND (status IS DISTINCT FROM 'draft' OR category IS DISTINCT FROM 'sauce'));
    GET DIAGNOSTICS v_ing_updated = ROW_COUNT;

    RAISE NOTICE 'gus-259: % ingredient row(s) corrected.', v_ing_updated;

    -- P1: no targeted media row still carries an address or an unfilled
    -- placeholder.
    IF EXISTS (
        SELECT 1
          FROM public.media
         WHERE id IN (
             'da3fcc9d-e042-48ce-8bd9-793ab463b878',
             'a2b523a5-ce42-468c-add1-d609086075e2',
             '462ceff1-8f03-4e2a-8dd1-3b3112393920'
         )
           AND (alt_text ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
                OR alt_text ~ '[{][^}]*$')
    ) THEN
        RAISE EXCEPTION 'P1 FAILED: a targeted media row still holds an address or an unfilled placeholder.';
    END IF;

    -- P2: the media rows rewritten equal the media rows that needed it.
    IF v_media_updated <> v_media_needed THEN
        RAISE EXCEPTION 'P2 FAILED: % media row(s) needed a rewrite but % were rewritten.',
            v_media_needed, v_media_updated;
    END IF;

    -- P4: every targeted ingredient carries the category it was moved to,
    -- and the retired duplicate is a draft with a category.
    IF EXISTS (
        SELECT 1
          FROM public.ingredients
         WHERE (slug = 'coconut-milk'  AND category IS DISTINCT FROM 'cream-and-cream-products')
            OR (slug = 'tomato-paste' AND category IS DISTINCT FROM 'paste')
            OR (slug = 'fresh-corn-masa' AND category IS DISTINCT FROM 'cereal-and-cereal-like-flours')
            OR (slug = 'huitlacoche'    AND category IS DISTINCT FROM 'fungi')
            OR (slug = 'bechamel-sauce' AND (status IS DISTINCT FROM 'draft' OR category IS DISTINCT FROM 'sauce'))
    ) THEN
        RAISE EXCEPTION 'P4 FAILED: a targeted ingredient row does not carry its expected value.';
    END IF;

    -- P5: the ingredient rows updated equal the ingredient rows that
    -- needed the update.
    IF v_ing_updated <> v_ing_needed THEN
        RAISE EXCEPTION 'P5 FAILED: % ingredient row(s) needed a correction but % were corrected.',
            v_ing_needed, v_ing_updated;
    END IF;

    RAISE NOTICE 'GUS259_VANGUARD_METADATA_CLEANUP_PROOFS: 5 passed, 0 failed';
END
$$;

COMMIT;
