-- rollback/0082_ramen_page_fixes.down.sql
--
-- Puts back the five values 0082 corrected.
--
-- WARNING, READ THIS BEFORE RUNNING IT. Four of the five are put back
-- because that is what a rollback does, and one of them is a sentence
-- that should never have been on the page:
--
--   * the 0077 disambiguation sentence, which is unsourced and puts
--     lamian and ramyeon under ramen;
--   * Onomichi's "dark", which the source page never says;
--   * "the world's first", the museum's claim about itself;
--   * the 30-60 minute preparation window, which no source gives.
--
-- The relation's reason is put back too, and the one 0082 wrote over it
-- is unsourced as well.
--
-- The cook window is NOT put back: it was removed on 2026-12-24, before
-- this migration, and this rollback does not own it.

BEGIN;

DO $$
DECLARE
    v_dish constant uuid := '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44';
    v_changed int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = v_dish) THEN
        RAISE NOTICE '0082 rollback: the ramen dish is not on this database; nothing to undo';
        RETURN;
    END IF;

    -- 1. the 0077 sentence, only while the column is still empty
    UPDATE public.dishes
       SET disambiguation_summary = 'A macro noodle-soup framework centered on alkaline wheat noodles in seasoned broth, spanning Japanese regional broth-and-tare traditions (shoyu, shio, miso, tonkotsu) alongside related Chinese lamian and Korean ramyeon lineages.',
           updated_at = now()
     WHERE id = v_dish AND disambiguation_summary IS NULL;
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    RAISE NOTICE '0082 rollback: restored the disambiguation sentence on % row(s)', v_changed;

    -- 2. Onomichi's "dark", only while the base still reads without it
    UPDATE public.dish_practice_notes
       SET divergence_axes = jsonb_set(
                divergence_axes,
                '{base_thickener}',
                to_jsonb('clear, dark soy soup from chicken bone'::text)),
           updated_at = now()
     WHERE id = '931e0310-28c2-5bfe-8a47-b63288c26560'
       AND divergence_axes->>'base_thickener' = 'clear soy soup from chicken bone';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    RAISE NOTICE '0082 rollback: restored "dark" on % row(s)', v_changed;

    -- 3. the museum's claim, only while the sentence still reads without it
    UPDATE public.dish_practice_notes
       SET difference = replace(
                difference,
                'Founded on March 6, 1994, the Shin-Yokohama Ramen Museum',
                'Founded on March 6, 1994 as the world''s first ramen-themed amusement park, the Shin-Yokohama Ramen Museum'),
           updated_at = now()
     WHERE id = 'b8e6f46d-a020-5b6b-b6b6-c1cb6970e41c'
       AND difference LIKE 'Founded on March 6, 1994, the Shin-Yokohama Ramen Museum%';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    RAISE NOTICE '0082 rollback: restored "the world''s first" on % row(s)', v_changed;

    -- 4. the preparation window, only while the row still carries no time
    UPDATE public.dish_serving_profiles
       SET prep_time_min = 30, prep_time_max = 60, updated_at = now()
     WHERE dish_id = v_dish
       AND prep_time_min IS NULL AND prep_time_max IS NULL
       AND cook_time_min IS NULL AND cook_time_max IS NULL;
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    RAISE NOTICE '0082 rollback: restored the preparation window on % row(s)', v_changed;

    -- 5. the relation's reason, only while it is still the one 0082 wrote
    UPDATE public.dish_relations
       SET reason = 'Both Asian brothy noodle soups that crossed paths via Chinese diaspora'
     WHERE id = '9dbc1b02-5111-5ea2-a96a-ee0a91a971e7'
       AND reason = 'Both are noodles in broth. Phở uses rice noodles, ramen uses wheat noodles.';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    RAISE NOTICE '0082 rollback: restored the relation reason on % row(s)', v_changed;
END $$;

COMMIT;
