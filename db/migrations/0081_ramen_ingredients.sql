-- 0081: the three ingredients of the ramen page.
--
-- THE GAP
-- -------
-- The ramen page's ingredients section is empty: `public.dish_ingredients`
-- has no row for the dish (`4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44`), and the
-- catalogue has no wheat-noodle, broth or kansui entry either, so a depth
-- bundle cannot write them. The nearest catalogue row is `wheat-flour`.
--
-- THE FIX
-- -------
-- Three catalogue rows and three dish rows. The categories are read from
-- `public.ingredient_categories`: `noodle` for the wheat noodles, `broth`
-- for the seasoned broth, and `other-regulated-additives` for kansui,
-- which is a regulated food additive rather than a noodle. No new
-- category is created.
--
-- The three rows are `status = 'published'`. That is not decoration:
-- `apps/api/src/routes/ingredients.ts` filters every ingredient lookup on
-- `status = 'published'`, so a draft row has no API data and its page
-- cannot render. A published ingredient serves (verified: `tomato` 200);
-- a draft one does not (`coconut-milk` 404, "No published ingredient").
--
-- Kansui is NOT optional. It is `role = 'core'`, `is_optional = false`, and
-- the exception is carried by the preparation note rather than by a flag:
-- 'Most forms; Kagoshima often without.'
--
-- NOTHING ELSE IS TOUCHED:
--   * no existing ingredient or dish row is modified;
--   * the dish rows are written only when the ramen dish is on this
--     database, so the chain is safe on a database without it;
--   * every insert is `ON CONFLICT DO NOTHING`, so a second run changes
--     nothing at all.
--
-- THE PROOFS
-- ----------
--   P1: the three catalogue rows exist.
--   P2: each carries the category this migration names.
--   P3: when the dish is present, it has exactly three ingredient rows, in
--       positions 1, 2 and 3.
--   P4: when the dish is present, kansui is core, not optional, and carries
--       its note.
--   P5: all three catalogue rows are published.
--
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;

DO $$
DECLARE
    v_dish   constant uuid := '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44';
    v_dish_present boolean;
    v_noodles uuid;
    v_broth   uuid;
    v_kansui  uuid;
    v_passed  int := 0;
    v_failed  int := 0;
BEGIN
    SELECT EXISTS (SELECT 1 FROM public.dishes WHERE id = v_dish) INTO v_dish_present;

    INSERT INTO public.ingredients (canonical_name, slug, category, status)
    VALUES ('Wheat noodles',          'wheat-noodles',  'noodle',                    'published'),
           ('Seasoned broth',         'seasoned-broth', 'broth',                     'published'),
           ('Alkaline water (kansui)', 'kansui',         'other-regulated-additives', 'published')
    ON CONFLICT (slug) DO NOTHING;

    -- P1: the three catalogue rows exist.
    IF (SELECT count(*) FROM public.ingredients
         WHERE slug IN ('wheat-noodles', 'seasoned-broth', 'kansui')) = 3
    THEN v_passed := v_passed + 1;
    ELSE v_failed := v_failed + 1;
         RAISE EXCEPTION '0081 P1: expected 3 catalogue rows';
    END IF;

    -- P2: each carries the category this migration names.
    IF (SELECT count(*) FROM public.ingredients
         WHERE (slug = 'wheat-noodles'  AND category = 'noodle')
            OR (slug = 'seasoned-broth' AND category = 'broth')
            OR (slug = 'kansui'         AND category = 'other-regulated-additives')) = 3
    THEN v_passed := v_passed + 1;
    ELSE v_failed := v_failed + 1;
         RAISE EXCEPTION '0081 P2: a catalogue row carries the wrong category';
    END IF;

    -- P5: all three are published, so the API and the ingredient pages
    -- can serve them.
    IF (SELECT count(*) FROM public.ingredients
         WHERE slug IN ('wheat-noodles', 'seasoned-broth', 'kansui')
           AND status = 'published') = 3
    THEN v_passed := v_passed + 1;
    ELSE v_failed := v_failed + 1;
         RAISE EXCEPTION '0081 P5: an ingredient is not published';
    END IF;

    IF v_dish_present THEN
        SELECT id INTO v_noodles FROM public.ingredients WHERE slug = 'wheat-noodles';
        SELECT id INTO v_broth   FROM public.ingredients WHERE slug = 'seasoned-broth';
        SELECT id INTO v_kansui  FROM public.ingredients WHERE slug = 'kansui';

        INSERT INTO public.dish_ingredients
            (dish_id, ingredient_id, position, is_optional, role, preparation_note)
        VALUES (v_dish, v_noodles, 1, false, 'core', NULL),
               (v_dish, v_broth,   2, false, 'core', NULL),
               (v_dish, v_kansui,  3, false, 'core',
                'Most forms; Kagoshima often without.')
        ON CONFLICT DO NOTHING;

        -- P3: exactly three rows, in positions 1, 2 and 3.
        IF (SELECT count(*) FROM public.dish_ingredients di
              JOIN public.ingredients i ON i.id = di.ingredient_id
             WHERE di.dish_id = v_dish
               AND ((i.slug = 'wheat-noodles'  AND di.position = 1)
                 OR (i.slug = 'seasoned-broth' AND di.position = 2)
                 OR (i.slug = 'kansui'         AND di.position = 3))) = 3
           AND (SELECT count(*) FROM public.dish_ingredients WHERE dish_id = v_dish) = 3
        THEN v_passed := v_passed + 1;
        ELSE v_failed := v_failed + 1;
             RAISE EXCEPTION '0081 P3: the dish does not carry exactly the three rows';
        END IF;

        -- P4: kansui is core, not optional, and carries its note.
        IF (SELECT count(*) FROM public.dish_ingredients di
              JOIN public.ingredients i ON i.id = di.ingredient_id
             WHERE di.dish_id = v_dish
               AND i.slug = 'kansui'
               AND di.role = 'core'
               AND di.is_optional = false
               AND di.preparation_note = 'Most forms; Kagoshima often without.') = 1
        THEN v_passed := v_passed + 1;
        ELSE v_failed := v_failed + 1;
             RAISE EXCEPTION '0081 P4: kansui must be core, not optional, and carry its note';
        END IF;
    ELSE
        RAISE NOTICE '0081: the ramen dish is not on this database; catalogue rows only';
    END IF;

    IF v_failed > 0 THEN
        RAISE EXCEPTION '0081_RAMEN_INGREDIENTS_PROOFS: % passed, % failed', v_passed, v_failed;
    END IF;
    RAISE NOTICE '0081_RAMEN_INGREDIENTS_PROOFS: % passed, % failed', v_passed, v_failed;
END $$;

COMMIT;
