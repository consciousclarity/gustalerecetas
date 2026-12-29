-- gus-278: two bakso notes without a source make room for the sourced ones.
--
-- THE DEFECT
-- ----------
-- Migration 0078 wrote two notes for bakso (Bakso Malang, Bakso Solo) without
-- a source, and a summary that says things no source here supports ("a focused,
-- clear beef-bone broth centered on textured tendon meatballs"). The bundle
-- docs/bundles/bakso.depth.yaml has both styles with a source, but it could
-- never go in: the two old rows hold the same places (dish, kind, dimension,
-- sequence), and the importer does not delete.
--
-- WHAT CHANGES
-- ------------
--   1. The two old rows get the ids of the two notes in the bundle. Nothing a
--      reader sees changes with that. The bundle then UPDATES them: new text,
--      a source, and only the facts that the source states.
--   2. The summary at the top of the page says what the source says (Radio
--      Republik Indonesia, "Bakso Solo and Bakso Malang").
--
-- APPLY THE BUNDLE RIGHT AFTER IT. Without it the page keeps the old notes.
--
-- Rollback: db/migrations/rollback/gus-278-bakso-notes-adopted.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_dish   CONSTANT uuid := 'ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60';
  c_old_m  CONSTANT uuid := 'e262e81e-2023-4987-bb57-223534d867d4'; -- Bakso Malang, as 0078 made it on live
  c_old_s  CONSTANT uuid := '64885bbf-d4b4-4e9a-8c39-b1b49c93c8dd'; -- Bakso Solo
  c_new_m  CONSTANT uuid := '66c155fc-cfc2-588c-b157-0312592ca6c5'; -- practice-note:bakso:p-bakso-malang-wider-variety
  c_new_s  CONSTANT uuid := 'c1b03d61-ed03-5e24-ae74-3f3da053181c'; -- practice-note:bakso:p-bakso-solo-simpler-presentation
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  -- THE GUARD: both live rows, under the old ids or the new ones.
  SELECT count(*) INTO v_n FROM public.dish_practice_notes
   WHERE dish_id = c_dish AND id IN (c_old_m, c_old_s, c_new_m, c_new_s);
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-278: the live bakso notes are not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 2 THEN
    RAISE EXCEPTION 'gus-278: found % of the two bakso notes', v_n;
  END IF;

  UPDATE public.dish_practice_notes
     SET id = CASE id WHEN c_old_m THEN c_new_m ELSE c_new_s END, updated_at = now()
   WHERE dish_id = c_dish AND source_id IS NULL
     AND ((id = c_old_m AND label = 'Bakso Malang (East Java)' AND sequence = 1)
       OR (id = c_old_s AND label = 'Bakso Solo (Central Java)' AND sequence = 2));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes
     SET disambiguation_summary = $gus278$Two city styles stand side by side here. A bowl of Bakso Solo keeps to meatballs and warm broth, with noodles or rice vermicelli. A bowl of Bakso Malang holds more: different kinds of bakso, tofu, siomay, pangsit and fried bakso.$gus278$, updated_at = now()
   WHERE id = c_dish AND disambiguation_summary = $gus278$Indonesian bakso splits primarily between East Javanese Bakso Malang (an assorted bowl pairing meatballs with fried wontons, steamed siomay, and stuffed tofu) and Central Javanese Bakso Solo (a focused, clear beef-bone broth centered on textured tendon meatballs and noodles).$gus278$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-278: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM public.dish_practice_notes WHERE dish_id = c_dish AND id IN (c_new_m, c_new_s)) <> 2 THEN
    RAISE EXCEPTION 'P1: the two notes do not carry the ids of the bundle; were they edited?';
  END IF;
  v_passed := v_passed + 1;

  IF (SELECT disambiguation_summary FROM public.dishes WHERE id = c_dish) IS DISTINCT FROM $gus278$Two city styles stand side by side here. A bowl of Bakso Solo keeps to meatballs and warm broth, with noodles or rice vermicelli. A bowl of Bakso Malang holds more: different kinds of bakso, tofu, siomay, pangsit and fried bakso.$gus278$ THEN
    RAISE EXCEPTION 'P2: the summary of bakso was edited; not the text I know';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS278_BAKSO_NOTES_ADOPTED_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
