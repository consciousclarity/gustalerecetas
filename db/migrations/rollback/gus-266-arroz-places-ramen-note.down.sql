-- Rollback of gus-266. Puts back exactly the values it replaced, the
-- unsourced Peru row included, so use it only to undo a faulty apply.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_arroz   CONSTANT uuid := '38287f48-3619-4e1b-84ed-77ccdd2a64dd';
  c_ramen   CONSTANT uuid := '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44';
  c_legacy  CONSTANT uuid := '2ef481a0-5f30-44c7-8eb9-9c8817bbbe15'; -- "Associated with Peru", from the import
  c_note    CONSTANT uuid := '6bd70091-04c3-5b9d-80ea-60fc4c7529a2'; -- the ramen note on Kitakata
  c_steam   CONSTANT uuid := 'ffe54acc-931e-42ab-9969-9bd13959d965';
  c_simmer  CONSTANT uuid := 'ce930c4a-9cc7-4d89-8621-4d5e301ae464';
  v_n       integer;
  v_changed integer := 0;
BEGIN
  -- THE GUARD: both live rows by id, or nothing happens. The test databases
  -- have a ramen dish under the same id, but not these two rows.
  SELECT (SELECT count(*) FROM public.dish_place_associations WHERE id = c_legacy AND dish_id = c_arroz)
       + (SELECT count(*) FROM public.dish_practice_notes WHERE id = c_note AND dish_id = c_ramen) INTO v_n;
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-266 down: neither live row is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 2 THEN
    RAISE EXCEPTION 'gus-266 down: found only one of the two live rows';
  END IF;

  DELETE FROM public.dish_place_associations WHERE id IN
    ('e0bb953d-da77-57bb-9bef-ba05511c870c', '7dc7b676-e5ec-5e38-9f12-549a95ec6271',
     'c14e0dae-27a4-5c5c-ae6f-7a36c20a921b', 'd37165cb-41eb-5941-b360-7f736117bd28');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  DELETE FROM public.sources s
   WHERE s.id IN ('4c5d1680-30ee-5950-9850-f1594b621c0f', 'f19eea22-5a75-5fa3-b11c-7d10c532cd54', 'f500ef3c-f34b-5167-89af-92889bad3506')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  UPDATE public.dish_place_associations SET publication_state = 'published', updated_at = now()
   WHERE id = c_legacy AND publication_state = 'withdrawn';

  IF (SELECT count(*) FROM public.dish_dish_techniques WHERE dish_id = c_arroz AND value_id IN (c_steam, c_simmer)) <> 1 THEN
    RAISE EXCEPTION 'gus-266 down: the technique of arroz-con-pollo is not the one I know';
  END IF;
  UPDATE public.dish_dish_techniques SET value_id = c_steam WHERE dish_id = c_arroz AND value_id = c_simmer;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF (SELECT count(*) FROM public.dish_practice_notes WHERE id = c_note AND (label, difference) IN (
        ($gus266$Often named with Sapporo and Hakata$gus266$, $gus266$Kitakata, Sapporo and Hakata are often called Japan’s “Three Great Ramen”, a government magazine reports. Ramen has been made in Kitakata for about a hundred years.$gus266$),
        ($gus266$Kitakata among Japan's Three Great Ramen$gus266$, $gus266$Kitakata City in Fukushima Prefecture has roughly a century of local ramen history and is recognized across Japan as one of the country's Three Great Ramen alongside Sapporo and Hakata.$gus266$))) <> 1 THEN
    RAISE EXCEPTION 'gus-266 down: the ramen note holds a text I do not know';
  END IF;
  UPDATE public.dish_practice_notes
     SET label = $gus266$Kitakata among Japan's Three Great Ramen$gus266$,
         difference = $gus266$Kitakata City in Fukushima Prefecture has roughly a century of local ramen history and is recognized across Japan as one of the country's Three Great Ramen alongside Sapporo and Hakata.$gus266$,
         updated_at = now()
   WHERE id = c_note AND label = $gus266$Often named with Sapporo and Hakata$gus266$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now() WHERE id IN (c_arroz, c_ramen);
  END IF;
  RAISE NOTICE 'gus-266 down: % change(s) landed this run', v_changed;
END $$;

COMMIT;
