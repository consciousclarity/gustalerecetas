-- Rollback of gus-281. Puts back exactly the values it replaced, the unsourced
-- country rows included, so use it only to undo a faulty apply.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  -- THE GUARD: the eighteen unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('5da1d079-fdf2-43d2-b544-86774461b8fa', 'e19c3dd9-8c16-41ae-9e52-4548782c1bdc', '3b6c1a58-3b9d-432b-b223-96ac2c7c2413', '1d0a0d39-ae13-4960-ae7f-daa9b9555461', '889eb7cf-928c-4fe1-acfd-05f8bae5f205', '17fb9d2c-0b1e-48e6-93c4-0030de8d1dab', 'c9767899-42b8-442f-bf8d-f6f252063329', '51c7ff6c-59ad-4564-b5da-fc876eefc31c', '8013a2d2-4970-4167-ad07-c6d54f9bbe14', 'a5e14f92-fbd0-45cd-b616-9c42cf0399b3', '49fa0852-601e-4c70-905c-8f422e79efbb', 'c166b610-fbeb-4aa4-9d2d-8c87984b25a1', '13ef9801-fe6a-4497-985b-dec919c6f569', 'a408cec0-6712-477f-b95e-266e3879b4c9', '39d2f1fc-9ceb-4e21-8d8f-60a8aca4e07c', '06a3b763-5f88-4415-ba47-f474b5a68993', '6ef04486-ad47-4af8-b6e0-7a04783bd8ed', 'c98fcbd6-2c24-49f6-8d82-4b8c0497155a')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-281 down: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 18 THEN
    RAISE EXCEPTION 'gus-281 down: found % of the eighteen live rows', v_n;
  END IF;

  DELETE FROM public.association_sources WHERE association_id IN ('3957ce7b-a993-5c45-aff1-5e2132b71e3b', '1965f1ec-b60b-5edc-91e5-c8aa3c09f069', '04296022-16bc-521b-9cbb-e35e2032c856', 'e036ae1f-83b9-58c3-ba2a-8704458b87b7', '25fa0dd3-25bc-5fa2-86c0-578ee61396d3', '5514f155-0059-5753-ae00-bec0e328c230', '37776f9c-9b34-56ff-8b93-06835319f4b7', '08ba9901-106a-5e6a-ac29-4e295769337c', 'da021c15-bbe2-549c-aaad-10561fa40e6a', '19062d4e-1836-5207-83f5-69c5c13dcfc9', '171497f9-2fc3-56fc-998f-596b948015c1', '18f93f9c-68f3-5c6f-99b6-b7e6248ab2c2', 'fb64329e-70eb-5ef2-958a-bf21e25802e1', 'b103548a-9eba-55cb-8f71-6300a22e3990', '3e022c28-7d6e-5bd8-8411-19287101631c', '111fd5a4-7747-5f61-9ff9-288e35f300d2', '069990a2-0643-57bf-8bef-47aaab2e7577', 'cebf0f57-16d6-590d-980b-68beb9e23cdb', '43732a12-f1d4-5a7b-b639-3dbb06be519e');
  DELETE FROM public.dish_place_associations WHERE id IN ('3957ce7b-a993-5c45-aff1-5e2132b71e3b', '1965f1ec-b60b-5edc-91e5-c8aa3c09f069', '04296022-16bc-521b-9cbb-e35e2032c856', 'e036ae1f-83b9-58c3-ba2a-8704458b87b7', '25fa0dd3-25bc-5fa2-86c0-578ee61396d3', '5514f155-0059-5753-ae00-bec0e328c230', '37776f9c-9b34-56ff-8b93-06835319f4b7', '08ba9901-106a-5e6a-ac29-4e295769337c', 'da021c15-bbe2-549c-aaad-10561fa40e6a', '19062d4e-1836-5207-83f5-69c5c13dcfc9', '171497f9-2fc3-56fc-998f-596b948015c1', '18f93f9c-68f3-5c6f-99b6-b7e6248ab2c2', 'fb64329e-70eb-5ef2-958a-bf21e25802e1', 'b103548a-9eba-55cb-8f71-6300a22e3990', '3e022c28-7d6e-5bd8-8411-19287101631c', '111fd5a4-7747-5f61-9ff9-288e35f300d2', '069990a2-0643-57bf-8bef-47aaab2e7577', 'cebf0f57-16d6-590d-980b-68beb9e23cdb', '43732a12-f1d4-5a7b-b639-3dbb06be519e');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  DELETE FROM public.sources s
   WHERE s.id IN ('bba97c83-4823-5c13-8a91-4662a9582e6d', 'b5d08a06-d3af-5674-9a5b-2938bfaddd68', 'c98670f7-f63a-5899-b25f-2a9bdb572ef9', 'd2113d89-e0d8-5f0b-bf82-3580f437b3b8', '2b89315c-d298-58f6-a4a5-840aca323d1f', '2cc73386-b17f-561a-bff6-628b2fd0f884', '6efec206-407c-5db9-9a69-48f20da79163', '986fc95b-0b29-58f8-b021-3492c288d819', 'd0f7af4c-077c-54f9-92bf-2233ff6ba3a9', '5a399615-8eae-5760-8100-7d510c8a6a47', 'df7eef23-3ae6-5c41-ae98-0b5b9a3ebf2f', '07e5f849-d489-5f28-b94a-81d2c7f8966b')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  UPDATE public.dish_place_associations SET publication_state = 'published', updated_at = now()
   WHERE id IN ('5da1d079-fdf2-43d2-b544-86774461b8fa', 'e19c3dd9-8c16-41ae-9e52-4548782c1bdc', '3b6c1a58-3b9d-432b-b223-96ac2c7c2413', '1d0a0d39-ae13-4960-ae7f-daa9b9555461', '889eb7cf-928c-4fe1-acfd-05f8bae5f205', '17fb9d2c-0b1e-48e6-93c4-0030de8d1dab', 'c9767899-42b8-442f-bf8d-f6f252063329', '51c7ff6c-59ad-4564-b5da-fc876eefc31c', '8013a2d2-4970-4167-ad07-c6d54f9bbe14', 'a5e14f92-fbd0-45cd-b616-9c42cf0399b3', '49fa0852-601e-4c70-905c-8f422e79efbb', 'c166b610-fbeb-4aa4-9d2d-8c87984b25a1', '13ef9801-fe6a-4497-985b-dec919c6f569', 'a408cec0-6712-477f-b95e-266e3879b4c9', '39d2f1fc-9ceb-4e21-8d8f-60a8aca4e07c', '06a3b763-5f88-4415-ba47-f474b5a68993', '6ef04486-ad47-4af8-b6e0-7a04783bd8ed', 'c98fcbd6-2c24-49f6-8d82-4b8c0497155a')
     AND publication_state = 'withdrawn';
  RAISE NOTICE 'gus-281 down: % place(s) taken out', v_changed;
END $$;

COMMIT;
