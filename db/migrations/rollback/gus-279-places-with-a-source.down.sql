-- Rollback of gus-279. Puts back exactly the values it replaced, the unsourced
-- country rows included, so use it only to undo a faulty apply.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  -- THE GUARD: the eleven unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('5bd99fc2-3c70-47cd-bfbb-ca5567a8a7ed', '95359645-673f-4d92-81a2-e875074e691f', '4c50081a-7b20-42d5-8e12-f4af56edf923', '1c4d0f8e-fd5b-4895-a45a-e865dcbc1ea3', '14ff6053-1ebe-45f3-afef-5d5abcb85d8b', 'a2420fdd-c04f-44f1-92fd-766d74271e24', '02af70a4-4f11-491d-80f1-e677a23cb2de', '5695280a-448d-4ab9-aeb6-56fe873ca323', '98e36901-9b00-4914-8d30-0a98fa532f09', 'fe5571d5-d227-45cd-8d7e-aebe06d3e25e', '57cc11c6-9f60-4001-ac7d-0fcea2519fde')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-279 down: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 11 THEN
    RAISE EXCEPTION 'gus-279 down: found % of the eleven live rows', v_n;
  END IF;

  DELETE FROM public.association_sources WHERE association_id IN ('340cfd68-a59d-514d-bc01-3644f3d9a5e0', '70efb2c9-5cca-5d66-9d4f-4946baf808af', 'c00cb2ee-0b71-5972-8062-df6e78ca4507', '9d2bca78-38d4-58e0-b1b1-03174e23a4d9', 'd5ed3610-563c-51e4-a57c-0ac68fae1bf2', '26c5d009-c35e-588f-aa0d-0c4acbe85749', '09f9012f-56a8-542c-b064-60b8ad1afecc', '83bef4f0-0bbc-5f8e-a61c-a7a2ae6bd22d', '202159a5-a18c-5266-88e1-0eee2253e99e', 'c824d221-dbcb-5909-80a2-a83af9deb322', '2040b04f-380b-5837-8929-c3a456d21260', '59c46237-3c25-5e54-a7d7-182d6ee6a841');
  DELETE FROM public.dish_place_associations WHERE id IN ('340cfd68-a59d-514d-bc01-3644f3d9a5e0', '70efb2c9-5cca-5d66-9d4f-4946baf808af', 'c00cb2ee-0b71-5972-8062-df6e78ca4507', '9d2bca78-38d4-58e0-b1b1-03174e23a4d9', 'd5ed3610-563c-51e4-a57c-0ac68fae1bf2', '26c5d009-c35e-588f-aa0d-0c4acbe85749', '09f9012f-56a8-542c-b064-60b8ad1afecc', '83bef4f0-0bbc-5f8e-a61c-a7a2ae6bd22d', '202159a5-a18c-5266-88e1-0eee2253e99e', 'c824d221-dbcb-5909-80a2-a83af9deb322', '2040b04f-380b-5837-8929-c3a456d21260', '59c46237-3c25-5e54-a7d7-182d6ee6a841');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  DELETE FROM public.sources s
   WHERE s.id IN ('77ce069b-0d79-59c4-96c8-1d7cccf9a86f', 'ac3a8da9-9b0e-5364-bf12-7a4a2112e9e6', '1a528dbb-b46d-53a8-90c9-52b092503dd9', 'a8525229-5ad2-5a5b-b17f-56e155c3b744', 'cd7de765-fecc-5385-a584-e8e5b41cbad5', '85c752d5-6e34-5510-a1c0-454be2f0c25c', 'be97d42b-6213-5e98-abc8-53c0ef9a21d6', '1447f8ec-5738-56b8-9050-1bdb528717f4', '97fea10b-cd89-5bd3-be7a-86e10c290162', '65d1741b-ab1c-5e09-8544-e5b74511f9a8', '4a48f973-844f-523f-905e-27b1d81b81a5')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  UPDATE public.dish_place_associations SET publication_state = 'published', updated_at = now()
   WHERE id IN ('5bd99fc2-3c70-47cd-bfbb-ca5567a8a7ed', '95359645-673f-4d92-81a2-e875074e691f', '4c50081a-7b20-42d5-8e12-f4af56edf923', '1c4d0f8e-fd5b-4895-a45a-e865dcbc1ea3', '14ff6053-1ebe-45f3-afef-5d5abcb85d8b', 'a2420fdd-c04f-44f1-92fd-766d74271e24', '02af70a4-4f11-491d-80f1-e677a23cb2de', '5695280a-448d-4ab9-aeb6-56fe873ca323', '98e36901-9b00-4914-8d30-0a98fa532f09', 'fe5571d5-d227-45cd-8d7e-aebe06d3e25e', '57cc11c6-9f60-4001-ac7d-0fcea2519fde')
     AND publication_state = 'withdrawn';
  RAISE NOTICE 'gus-279 down: % place(s) taken out', v_changed;
END $$;

COMMIT;
