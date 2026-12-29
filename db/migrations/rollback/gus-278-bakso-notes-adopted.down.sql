-- Rollback of gus-278. Only for use BEFORE the bakso bundle is applied: a note
-- that already has a source is left alone.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_dish   CONSTANT uuid := 'ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60';
  v_n       integer;
  v_changed integer := 0;
BEGIN
  UPDATE public.dish_practice_notes
     SET id = CASE id WHEN '66c155fc-cfc2-588c-b157-0312592ca6c5'::uuid THEN 'e262e81e-2023-4987-bb57-223534d867d4'::uuid ELSE '64885bbf-d4b4-4e9a-8c39-b1b49c93c8dd'::uuid END, updated_at = now()
   WHERE dish_id = c_dish AND source_id IS NULL AND id IN ('66c155fc-cfc2-588c-b157-0312592ca6c5', 'c1b03d61-ed03-5e24-ae74-3f3da053181c');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes
     SET disambiguation_summary = $gus278$Indonesian bakso splits primarily between East Javanese Bakso Malang (an assorted bowl pairing meatballs with fried wontons, steamed siomay, and stuffed tofu) and Central Javanese Bakso Solo (a focused, clear beef-bone broth centered on textured tendon meatballs and noodles).$gus278$, updated_at = now()
   WHERE id = c_dish AND disambiguation_summary = $gus278$Two city styles stand side by side here. A bowl of Bakso Solo keeps to meatballs and warm broth, with noodles or rice vermicelli. A bowl of Bakso Malang holds more: different kinds of bakso, tofu, siomay, pangsit and fried bakso.$gus278$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-278 down: % change(s)', v_changed;
END $$;

COMMIT;
