-- Rollback of gus-276. Puts back exactly the values it replaced, the unsourced
-- country rows included, so use it only to undo a faulty apply.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_tatin   CONSTANT uuid := 'c0b2ca48-fa49-454e-a52d-2fd60ff7a768';
  c_poutine CONSTANT uuid := '32fcfbcd-4292-42da-bb93-96197e733017';
  v_n       integer;
  v_changed integer := 0;
BEGIN
  -- THE GUARD: the five unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('d6025ad5-5efc-4cbf-be98-401ef11c697c', '965f50c7-6e5e-4c06-a378-119d71053a0a', '47fae2c4-e50f-4d69-a214-a034aa4edc39', '7ae72ff3-d687-4c10-b294-c1e386f25e51', '9701797d-a6c1-486e-82ce-bc1e297aebc2')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-276 down: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 5 THEN
    RAISE EXCEPTION 'gus-276 down: found % of the five live rows', v_n;
  END IF;

  DELETE FROM public.association_sources WHERE association_id IN ('8968ee51-eb00-5a5a-a289-c37a7f30f05e', 'f730c0cc-71b1-5a63-bf30-df5f843bec00', 'dd60a05c-4b5f-587f-ace5-e2a147447749', '35f33268-6c17-56f9-a68c-3fa23803b192', 'e4455fb2-6d9d-5efe-9be7-1bc33f9e27a5', 'fe73e3d1-5131-538b-bb2c-66db550b6ace', '5af00553-f10f-53fc-b60b-eae89897fe0c', '277d8d9f-525c-5909-9301-9a19118c3f33');
  DELETE FROM public.dish_place_associations WHERE id IN ('8968ee51-eb00-5a5a-a289-c37a7f30f05e', 'f730c0cc-71b1-5a63-bf30-df5f843bec00', 'dd60a05c-4b5f-587f-ace5-e2a147447749', '35f33268-6c17-56f9-a68c-3fa23803b192', 'e4455fb2-6d9d-5efe-9be7-1bc33f9e27a5', 'fe73e3d1-5131-538b-bb2c-66db550b6ace', '5af00553-f10f-53fc-b60b-eae89897fe0c', '277d8d9f-525c-5909-9301-9a19118c3f33');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  DELETE FROM public.sources s
   WHERE s.id IN ('30a69501-9b4a-5302-a40a-0f7566fec8cd', '36ed4e64-0759-5671-869b-a0a9376c70d4', '5b0dcd20-c578-59e2-ac74-388fb634fcda', 'd761f82c-1bd8-5265-a6ed-13273803f4b7', 'e261b316-1c46-56ed-8360-e5508a9bd7de', 'abec4714-e159-5647-b0fd-98273bb90d03', '5023ee0e-7ceb-5b14-ba51-ecd723d2178d')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  UPDATE public.dish_place_associations SET publication_state = 'published', updated_at = now()
   WHERE id IN ('d6025ad5-5efc-4cbf-be98-401ef11c697c', '965f50c7-6e5e-4c06-a378-119d71053a0a', '47fae2c4-e50f-4d69-a214-a034aa4edc39', '7ae72ff3-d687-4c10-b294-c1e386f25e51', '9701797d-a6c1-486e-82ce-bc1e297aebc2')
     AND publication_state = 'withdrawn';
  UPDATE public.dishes SET origin_location = ST_SetSRID(ST_MakePoint(1.909, 47.9025), 4326), updated_at = now()
   WHERE id = c_tatin AND abs(ST_Y(origin_location::geometry) - 47.6011) < 0.001;
  UPDATE public.dishes SET origin_location = ST_SetSRID(ST_MakePoint(-71.208, 46.8139), 4326), updated_at = now()
   WHERE id = c_poutine AND abs(ST_Y(origin_location::geometry) - 45.92) < 0.001;
  RAISE NOTICE 'gus-276 down: % place(s) taken out', v_changed;
END $$;

COMMIT;
