-- 0082: the live ramen page's fixes.
--
-- THE DEFECTS
-- -----------
-- Seven things on the live ramen page are wrong. Five of them are text
-- that lives in the database, so this migration corrects them there. The
-- other two are the page's own code (the repeat filter that drops one
-- side of a dispute, and the forms count); those are fixed in the same
-- pull request, in apps/web.
--
--   1. `dishes.disambiguation_summary` still carries the sentence
--      migration 0077 wrote: "A macro noodle-soup framework centered on
--      alkaline wheat noodles in seasoned broth, spanning Japanese
--      regional broth-and-tare traditions ... alongside related Chinese
--      lamian ...". It is unsourced, and it puts lamian and ramyeon
--      under ramen. 0077 cannot be edited, so the row is corrected here.
--      The sentence is REMOVED rather than replaced: a replacement would
--      be a new unsourced claim.
--
--   2. The Onomichi form's `divergence_axes.base_thickener` reads
--      "clear, dark soy soup from chicken bone". The bundle's row was cut
--      to "clear soy soup" because the page never says the soup is dark;
--      the axes were not cut with it.
--
--   3. The Shin-Yokohama museum note says the museum was "the world's
--      first ramen-themed amusement park". That is the museum's claim
--      about itself.
--
--   4. The serving profile still shows "Prep 30–60 min", marked
--      Unverified. No source gives a preparation time for any style.
--      (The cook window was removed on 2026-12-24.)
--
--   5. The ramen → phở relation's reason, "Both Asian brothy noodle
--      soups that crossed paths via Chinese diaspora", has no source.
--      The relation stays and the reason is REPLACED by what the sources
--      do say: both are noodles in broth, and the noodles differ.
--
-- NOTHING ELSE IS TOUCHED. Every write is guarded on the value it
-- corrects, so a second run changes nothing, and the whole thing is one
-- transaction.
--
-- THE PROOFS
-- ----------
--   P0: every id this migration writes to belongs to the ramen dish.
--   P1: the ramen dish has no disambiguation_summary.
--   P2: the Onomichi form's base no longer says "dark". (Only that row:
--       Nagaoka and Kyoto legitimately keep the word.)
--   P3: no ramen note says "the world's first".
--   P4: the ramen serving profile carries no time at all.
--   P5: the ramen → phở relation carries the replacement reason.
--
-- P1-P5 run only when the ramen dish is on this database. P0 always
-- runs, so the marker is present on a database without the dish.
--
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;

DO $$
DECLARE
    v_dish constant uuid := '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44';
    v_dish_present boolean;
    v_changed int := 0;
    v_expected int := 0;
    v_passed int := 0;
    v_failed int := 0;
BEGIN
    SELECT EXISTS (SELECT 1 FROM public.dishes WHERE id = v_dish) INTO v_dish_present;

    -- 1. the 0077 sentence
    UPDATE public.dishes
       SET disambiguation_summary = NULL, updated_at = now()
     WHERE id = v_dish AND disambiguation_summary IS NOT NULL;
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    v_expected := v_expected + v_changed;

    -- 2. Onomichi's "dark"
    UPDATE public.dish_practice_notes
       SET divergence_axes = jsonb_set(
                divergence_axes,
                '{base_thickener}',
                to_jsonb('clear soy soup from chicken bone'::text)),
           updated_at = now()
     WHERE id = '931e0310-28c2-5bfe-8a47-b63288c26560'
       AND divergence_axes->>'base_thickener' = 'clear, dark soy soup from chicken bone';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    v_expected := v_expected + v_changed;

    -- 3. the museum's claim about itself
    UPDATE public.dish_practice_notes
       SET difference = replace(
                difference,
                ' as the world''s first ramen-themed amusement park,',
                ','),
           updated_at = now()
     WHERE id = 'b8e6f46d-a020-5b6b-b6b6-c1cb6970e41c'
       AND difference LIKE '%the world''s first ramen-themed amusement park%';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    v_expected := v_expected + v_changed;

    -- 4. the preparation time
    UPDATE public.dish_serving_profiles
       SET prep_time_min = NULL, prep_time_max = NULL, updated_at = now()
     WHERE dish_id = v_dish
       AND (prep_time_min IS NOT NULL OR prep_time_max IS NOT NULL);
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    v_expected := v_expected + v_changed;

    -- 5. the unsourced reason, replaced by what the sources do say
    UPDATE public.dish_relations
       SET reason = 'Both are noodles in broth. Phở uses rice noodles, ramen uses wheat noodles.'
     WHERE id = '9dbc1b02-5111-5ea2-a96a-ee0a91a971e7'
       AND reason IS DISTINCT FROM 'Both are noodles in broth. Phở uses rice noodles, ramen uses wheat noodles.';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    v_expected := v_expected + v_changed;

    -- P0: every id this migration writes to belongs to the ramen dish.
    --     It is the guard against a stale hard-coded id, and it is the
    --     one proof that also holds on a database without the dish.
    IF NOT EXISTS (
        SELECT 1 FROM public.dish_practice_notes
         WHERE id IN ('931e0310-28c2-5bfe-8a47-b63288c26560',
                      'b8e6f46d-a020-5b6b-b6b6-c1cb6970e41c')
           AND dish_id <> v_dish
    ) AND NOT EXISTS (
        SELECT 1 FROM public.dish_relations
         WHERE id = '9dbc1b02-5111-5ea2-a96a-ee0a91a971e7'
           AND from_dish_id <> v_dish
    )
    THEN v_passed := v_passed + 1;
    ELSE v_failed := v_failed + 1;
         RAISE EXCEPTION '0082 P0: a row this migration writes to is not the ramen dish''s';
    END IF;

    RAISE NOTICE '0082: % row(s) changed', v_expected;

    IF v_dish_present THEN
        -- P1
        IF (SELECT disambiguation_summary FROM public.dishes WHERE id = v_dish) IS NULL
        THEN v_passed := v_passed + 1;
        ELSE v_failed := v_failed + 1;
             RAISE EXCEPTION '0082 P1: the 0077 sentence is still on the dish';
        END IF;

        -- P2: the ONOMICHI row only. Other forms legitimately say the
        --     soup is dark -- Nagaoka's is "dark, rich soy soup" and
        --     Kyoto's three soups include a dark soy pork -- so a check
        --     over every form would abort on live.
        IF NOT EXISTS (
            SELECT 1 FROM public.dish_practice_notes
             WHERE id = '931e0310-28c2-5bfe-8a47-b63288c26560'
               AND divergence_axes->>'base_thickener' ILIKE '%dark%'
        )
        THEN v_passed := v_passed + 1;
        ELSE v_failed := v_failed + 1;
             RAISE EXCEPTION '0082 P2: Onomichi still says the soup is dark';
        END IF;

        -- P3
        IF NOT EXISTS (
            SELECT 1 FROM public.dish_practice_notes
             WHERE dish_id = v_dish
               AND concat_ws(' ', what_changes, how_achieved, what_is_perceived,
                             sensory_text, instruction_text, question_text,
                             answer_text, difference, scope_caption)
                   ILIKE '%world''s first%'
        )
        THEN v_passed := v_passed + 1;
        ELSE v_failed := v_failed + 1;
             RAISE EXCEPTION '0082 P3: a note still says "the world''s first"';
        END IF;

        -- P4
        IF NOT EXISTS (
            SELECT 1 FROM public.dish_serving_profiles
             WHERE dish_id = v_dish
               AND (prep_time_min IS NOT NULL OR prep_time_max IS NOT NULL
                    OR cook_time_min IS NOT NULL OR cook_time_max IS NOT NULL)
        )
        THEN v_passed := v_passed + 1;
        ELSE v_failed := v_failed + 1;
             RAISE EXCEPTION '0082 P4: the serving profile still carries a time';
        END IF;

        -- P5
        IF (SELECT reason FROM public.dish_relations
             WHERE id = '9dbc1b02-5111-5ea2-a96a-ee0a91a971e7')
           = 'Both are noodles in broth. Phở uses rice noodles, ramen uses wheat noodles.'
        THEN v_passed := v_passed + 1;
        ELSE v_failed := v_failed + 1;
             RAISE EXCEPTION '0082 P5: the relation does not carry the new reason';
        END IF;
    ELSE
        RAISE NOTICE '0082: the ramen dish is not on this database; nothing to fix';
    END IF;

    IF v_failed > 0 THEN
        RAISE EXCEPTION '0082_RAMEN_PAGE_FIXES_PROOFS: % passed, % failed', v_passed, v_failed;
    END IF;
    RAISE NOTICE '0082_RAMEN_PAGE_FIXES_PROOFS: % passed, % failed', v_passed, v_failed;
END $$;

COMMIT;
