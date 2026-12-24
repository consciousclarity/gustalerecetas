-- rollback/0081_ramen_ingredients.down.sql
--
-- Removes the three dish rows and the three catalogue rows 0081 added.
-- A row an editor has changed since is left alone: the values no longer
-- match what 0081 wrote. A catalogue row another dish now uses is kept.

BEGIN;

DO $$
DECLARE
    v_dish constant uuid := '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44';
    v_removed int := 0;
BEGIN
    -- the dish rows, only while they still read exactly as 0081 wrote them
    DELETE FROM public.dish_ingredients di
     USING public.ingredients i
     WHERE di.ingredient_id = i.id
       AND di.dish_id = v_dish
       AND (
            (i.slug = 'wheat-noodles'  AND di.position = 1 AND di.role = 'core'
             AND di.is_optional = false AND di.preparation_note IS NULL)
         OR (i.slug = 'seasoned-broth' AND di.position = 2 AND di.role = 'core'
             AND di.is_optional = false AND di.preparation_note IS NULL)
         OR (i.slug = 'kansui'         AND di.position = 3 AND di.role = 'core'
             AND di.is_optional = false
             AND di.preparation_note = 'Most forms; Kagoshima often without.')
       );
    GET DIAGNOSTICS v_removed = ROW_COUNT;
    RAISE NOTICE '0081 rollback: removed % dish row(s)', v_removed;

    -- the catalogue rows, only while nothing else uses them
    DELETE FROM public.ingredients i
     WHERE i.slug IN ('wheat-noodles', 'seasoned-broth', 'kansui')
       AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients di WHERE di.ingredient_id = i.id)
       AND i.canonical_name IN ('Wheat noodles', 'Seasoned broth', 'Alkaline water (kansui)')
       AND i.category IN ('noodle', 'broth', 'other-regulated-additives')
       AND i.status = 'published';
    GET DIAGNOSTICS v_removed = ROW_COUNT;
    RAISE NOTICE '0081 rollback: removed % catalogue row(s)', v_removed;
END $$;

COMMIT;
