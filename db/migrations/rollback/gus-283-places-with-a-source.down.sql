-- Rollback of gus-283. Puts back exactly the values it replaced, the unsourced
-- country rows included, so use it only to undo a faulty apply.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  -- THE GUARD: the seventeen unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('25220be6-af21-453c-9dad-c65564c6e9b6', 'a808a7d5-6190-4a52-b89d-a46cd3014819', '9e9a6e66-0150-45f3-8acf-2cdcd3840617', '1b8bb625-e8e0-4c4c-b4b6-bf1c3114c2e3', 'eeb85dd7-e8a3-4a46-8f19-4ba687028e15', '64148907-b52c-40b9-b6a8-17c79b11c797', '7fdf0cae-284c-40de-879c-017e38d3dc26', '80d11f43-a03c-4941-a3a9-b1007571b705', 'd0595c8e-9e98-4124-b0a0-add826f20fde', '8a961600-5e5c-43ac-9183-4d543a7715c3', '821fc0d0-0d1d-45f1-b153-6ad18f52bc4b', '2464afd2-ce9f-444d-9500-26ecd34f7014', '8c54baf5-f0d8-4c30-bb46-6735b3e9cfe7', 'de813391-2b36-4354-9287-f61e1c406e5d', 'a8acb4f1-ce54-4be6-99b5-fc01a876c1b5', '5899635a-b01a-4c46-ae8a-98c304b977af', 'df457ccb-3426-4e8d-b2b1-c4feba7546de')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-283 down: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 17 THEN
    RAISE EXCEPTION 'gus-283 down: found % of the seventeen live rows', v_n;
  END IF;

  DELETE FROM public.association_sources WHERE association_id IN ('8832c42e-c8dd-5824-b484-6d2fcb785df2', 'b8797e29-4a8d-5432-a0b0-07b638026f88', 'e42438a7-87f7-5ffd-956f-6696311831cc', '953788be-727f-5a64-9a1d-c20c0a2d6708', 'f876bf5e-04c4-54c6-8310-152d49b967ac', '39d87d10-828e-5351-a64d-dad02ffa828c', 'eaeb7008-c9b7-5780-a562-473f03113e98', 'ef7d5f54-592c-5f67-9e7b-4fcff12b258b', 'aa5447ae-2e30-57f2-9e12-7ba9ed18b229', '3a223e3f-9237-5a0b-85d0-c4fe34d71cd1', 'f50a2539-c3ac-5e5e-86de-043e12c36351', '0d6d7805-28b6-58dc-ab58-8b06badcb84f', 'e2b72ea0-6d5f-50f8-97cf-c5a85822421a', 'd69a3a4d-58b7-5b9a-9098-d9748ad2b1dd', '034f99cc-f7b3-5b78-977c-59465e94e3d1', 'dc218c91-7c3f-5f5b-b8f6-29d1a19d83e7', 'ed7e443d-2b74-56c4-8e4d-fa1c17920649', '9938d9b9-1662-5031-8f92-3b4f48724378', '24f7ffde-7cd2-5464-8870-7caff64df255', 'c428a2a5-5a00-5654-aacd-cdfe6a4ed660');
  DELETE FROM public.dish_place_associations WHERE id IN ('8832c42e-c8dd-5824-b484-6d2fcb785df2', 'b8797e29-4a8d-5432-a0b0-07b638026f88', 'e42438a7-87f7-5ffd-956f-6696311831cc', '953788be-727f-5a64-9a1d-c20c0a2d6708', 'f876bf5e-04c4-54c6-8310-152d49b967ac', '39d87d10-828e-5351-a64d-dad02ffa828c', 'eaeb7008-c9b7-5780-a562-473f03113e98', 'ef7d5f54-592c-5f67-9e7b-4fcff12b258b', 'aa5447ae-2e30-57f2-9e12-7ba9ed18b229', '3a223e3f-9237-5a0b-85d0-c4fe34d71cd1', 'f50a2539-c3ac-5e5e-86de-043e12c36351', '0d6d7805-28b6-58dc-ab58-8b06badcb84f', 'e2b72ea0-6d5f-50f8-97cf-c5a85822421a', 'd69a3a4d-58b7-5b9a-9098-d9748ad2b1dd', '034f99cc-f7b3-5b78-977c-59465e94e3d1', 'dc218c91-7c3f-5f5b-b8f6-29d1a19d83e7', 'ed7e443d-2b74-56c4-8e4d-fa1c17920649', '9938d9b9-1662-5031-8f92-3b4f48724378', '24f7ffde-7cd2-5464-8870-7caff64df255', 'c428a2a5-5a00-5654-aacd-cdfe6a4ed660');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  DELETE FROM public.sources s
   WHERE s.id IN ('58f44618-8952-5659-8698-909e6acee34a', 'b57ed74b-25b3-52bf-9d64-90240b19af8e', '6b7e6a79-6b7a-57b9-8883-d9e573fbae7d', 'ea2d60fb-5de9-5a79-a653-d4090fb6122a', '954d9272-ff3c-5ac3-83f2-7b179fa1a7ec', 'a83e40b1-1e2d-576a-8be9-b56fc825d295', 'eaf53527-b55d-5e68-b14f-d3829d2edd04', '67f1eaf7-5e39-521d-afb0-786efecf886e', '0da7d98f-6675-577e-b9b5-353b3a962b45', '2fe65786-5d7b-5838-aff9-10152a5f05f7', '9da3781a-0cd0-54a7-933a-07735c91fc2b', 'de9a1b88-b463-5017-9e3f-cc2be906b1c6', '5df6b53b-e5a0-5c76-9f47-6301c62e624d', '5656e49d-47fa-5ab5-bfe4-c06dc466a046', 'a63cac78-4979-55c6-b44c-402fdec92f15', '9e1ca2b9-dcd7-5937-954e-b9c521787af3', 'a6499bbf-9e84-53e8-bce6-757b41e6d83c', '5bfe3615-29e6-525b-b54f-4ac50abce689', '26ffce19-97f1-5a0a-9ce3-d6cffa1dc5d9')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  UPDATE public.dish_place_associations SET publication_state = 'published', updated_at = now()
   WHERE id IN ('25220be6-af21-453c-9dad-c65564c6e9b6', 'a808a7d5-6190-4a52-b89d-a46cd3014819', '9e9a6e66-0150-45f3-8acf-2cdcd3840617', '1b8bb625-e8e0-4c4c-b4b6-bf1c3114c2e3', 'eeb85dd7-e8a3-4a46-8f19-4ba687028e15', '64148907-b52c-40b9-b6a8-17c79b11c797', '7fdf0cae-284c-40de-879c-017e38d3dc26', '80d11f43-a03c-4941-a3a9-b1007571b705', 'd0595c8e-9e98-4124-b0a0-add826f20fde', '8a961600-5e5c-43ac-9183-4d543a7715c3', '821fc0d0-0d1d-45f1-b153-6ad18f52bc4b', '2464afd2-ce9f-444d-9500-26ecd34f7014', '8c54baf5-f0d8-4c30-bb46-6735b3e9cfe7', 'de813391-2b36-4354-9287-f61e1c406e5d', 'a8acb4f1-ce54-4be6-99b5-fc01a876c1b5', '5899635a-b01a-4c46-ae8a-98c304b977af', 'df457ccb-3426-4e8d-b2b1-c4feba7546de')
     AND publication_state = 'withdrawn';
  UPDATE public.dishes SET short_description = 'A Chinese rice dish made by stir-frying cooked rice in a wok or frying pan, usually with eggs, vegetables, seafood, or meat. It developed during the Sui dynasty and spread through Chinese migration.',
         long_description = 'It is often eaten as a main dish or as an accompaniment to another dish. Fried rice is a popular component of East Asian, Southeast Asian, South Asian and American Chinese cuisines. As a homemade dish, fried rice is typically made with ingredients left over from other dishes, leading to countless variations. Fried rice first developed during the Sui dynasty in China and later spread across the world through the migration of the Chinese diaspora.', updated_at = now()
   WHERE id = 'db5e7007-3a9c-40a3-bb46-6923ebe3038c'
     AND short_description = 'A Chinese rice dish made by stir-frying cooked rice in a wok or frying pan, usually with eggs, vegetables, seafood, or meat. A legend links it to the Sui emperor Yang and the city of Yangzhou, but its beginnings are not known. It spread through Chinese migration.'
     AND long_description = 'It is often eaten as a main dish or as an accompaniment to another dish. Fried rice is a popular component of East Asian, Southeast Asian, South Asian and American Chinese cuisines. As a homemade dish, fried rice is typically made with ingredients left over from other dishes, leading to countless variations. A legend says that Emperor Yang of the Sui dynasty brought it to Yangzhou; others point to Guangzhou. Its history remains vague. It spread across the world through the migration of the Chinese diaspora.';
  RAISE NOTICE 'gus-283 down: % place(s) taken out', v_changed;
END $$;

COMMIT;
