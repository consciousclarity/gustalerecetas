-- Rollback of gus-262. Puts the eighteen outgoing name rows back exactly
-- as they were (same ids, kinds, primary flags, sources and region
-- labels), removes the six incoming names, and demotes 北京烤鸭 back to a
-- non-main zh name for peking-duck.
--
-- This restores the WRONG names the migration removed -- *Ayam mentega*,
-- *Babi panggang*, شاورمة on döner, متبل on baba ganoush, *Lotek*, *Nasi
-- Kapau*, *Bulgur pilavı*, *Tom Yam Pla Chawn*, *Asam/Katong laksa*, लक्सा
-- स्टॉक, *çevirme*, 印度炒飯, *Вареники* and 北京填鴨 as the main zh name.
-- Use it only to undo a faulty apply.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_dishes CONSTANT jsonb := '[
    {"id": "311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b", "slug": "butter-chicken"},
    {"id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "slug": "babi-guling"},
    {"id": "f5fecc6f-cf42-41c2-a5e2-170f09c0ede5", "slug": "doner-kebab"},
    {"id": "f44a3802-641f-456c-a367-ba3aa7a2556e", "slug": "baba-ganoush"},
    {"id": "6226947d-ae6a-56a8-89fc-5a8d20f9acea", "slug": "gado-gado"},
    {"id": "ebc2d85d-7c07-485d-9501-fe0ed0d02350", "slug": "nasi-padang"},
    {"id": "6a2a7c80-ee76-4f21-9146-6a4590db8ff5", "slug": "bulgur"},
    {"id": "38faac1f-67f5-43c1-a2cb-77d702cb8068", "slug": "tom-yum"},
    {"id": "11c79d7b-4bfc-5791-8fd6-091802fa45ba", "slug": "laksa"},
    {"id": "ef91c8d4-41a2-478a-8d9a-a34a73a5c05d", "slug": "shawarma"},
    {"id": "e3187604-124a-4fac-824f-87ed42f3bed9", "slug": "biryani-hyderabadi"},
    {"id": "b2ada13a-ad8c-42b6-8a31-876078a106f5", "slug": "pierogi"},
    {"id": "1d2b36f4-0e39-4e93-920e-c0a5da7002f2", "slug": "peking-duck"}
  ]'::jsonb;

  -- The eighteen rows as they were before gus-262.
  c_restore CONSTANT jsonb := '[
    {"id": "f1bff588-5b7a-44ee-87ff-178e9d11f752", "dish_id": "311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b", "language": "id", "script": "Latn", "name": "Ayam mentega", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "5dc07c66-bc78-4ae8-a19a-d87dd0cb2545", "dish_id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "language": "es", "script": "Latn", "name": "Babi panggang", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "6be95d19-ec87-4491-a696-7225147f3659", "dish_id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "language": "id", "script": "Latn", "name": "Babi panggang (Indonesia)", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "99621c3d-a98d-42c4-942e-da7a3803b676", "dish_id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "language": "id", "script": "Latn", "name": "babi panggang", "kind": "exonym", "is_primary": false, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "161376c5-c8c7-4bf1-b9ce-12d137f5ef46", "dish_id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "language": "ja", "script": "Jpan", "name": "バビ・パンガン", "kind": "exonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "2abd5a7f-19d4-48c0-b64c-d81dbabaf776", "dish_id": "f5fecc6f-cf42-41c2-a5e2-170f09c0ede5", "language": "ar", "script": "Arab", "name": "شاورمة", "kind": "exonym", "is_primary": false, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "7980b010-a27f-4428-baf1-a49697b12689", "dish_id": "f44a3802-641f-456c-a367-ba3aa7a2556e", "language": "ar", "script": "Arab", "name": "متبل", "kind": "endonym", "is_primary": false, "source": "editorial-seed", "source_ref": null, "region_label": "Levant (mutabbal)", "region_geo_id": null},
    {"id": "b3b44e54-9b1e-43b4-bf30-014ae9173248", "dish_id": "6226947d-ae6a-56a8-89fc-5a8d20f9acea", "language": "id", "script": null, "name": "Lotek", "kind": "endonym", "is_primary": false, "source": "editorial-seed", "source_ref": null, "region_label": "West Java (related peanut-sauce salad)", "region_geo_id": null},
    {"id": "d264e03e-fc4a-460b-8380-a7ec821b13dd", "dish_id": "ebc2d85d-7c07-485d-9501-fe0ed0d02350", "language": "min", "script": null, "name": "Nasi Kapau", "kind": "endonym", "is_primary": false, "source": "editorial-seed", "source_ref": null, "region_label": "Bukittinggi / West Sumatra", "region_geo_id": null},
    {"id": "54b07f8d-4e39-4441-826c-9aedcf46840f", "dish_id": "6a2a7c80-ee76-4f21-9146-6a4590db8ff5", "language": "tr", "script": null, "name": "Bulgur pilavı", "kind": "endonym", "is_primary": false, "source": "editorial-seed", "source_ref": null, "region_label": "Anatolia", "region_geo_id": null},
    {"id": "22c1ee21-9fb4-4596-9c5e-575771101968", "dish_id": "38faac1f-67f5-43c1-a2cb-77d702cb8068", "language": "pt", "script": "Latn", "name": "Tom Yam Pla Chawn", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "715dd97b-6ab8-4ef0-a67a-a45cf929a4bf", "dish_id": "11c79d7b-4bfc-5791-8fd6-091802fa45ba", "language": "ms", "script": null, "name": "Asam laksa", "kind": "endonym", "is_primary": false, "source": "editorial-seed", "source_ref": null, "region_label": "Penang", "region_geo_id": null},
    {"id": "2306e59d-2177-499b-a4fa-76c9253716ed", "dish_id": "11c79d7b-4bfc-5791-8fd6-091802fa45ba", "language": "ms", "script": null, "name": "Katong laksa", "kind": "endonym", "is_primary": false, "source": "editorial-seed", "source_ref": null, "region_label": "Singapore", "region_geo_id": null},
    {"id": "a058f8b7-2a50-40b4-99f5-4fa6e32468d9", "dish_id": "11c79d7b-4bfc-5791-8fd6-091802fa45ba", "language": "hi", "script": "Deva", "name": "लक्सा स्टॉक", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "8d878831-40b3-4610-9028-c457162635a6", "dish_id": "ef91c8d4-41a2-478a-8d9a-a34a73a5c05d", "language": "tr", "script": "Latn", "name": "çevirme", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "05ce87b7-9691-46b9-bf38-f4fd1c2f7726", "dish_id": "e3187604-124a-4fac-824f-87ed42f3bed9", "language": "zh", "script": "Hans", "name": "印度炒飯", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "a179b3c4-a12c-4e1a-a9c2-5d28c1e46632", "dish_id": "b2ada13a-ad8c-42b6-8a31-876078a106f5", "language": "uk", "script": "Cyrl", "name": "Вареники", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null},
    {"id": "453fb81c-3a01-4323-9826-cc0846c8f0ab", "dish_id": "1d2b36f4-0e39-4e93-920e-c0a5da7002f2", "language": "zh", "script": "Hans", "name": "北京填鴨", "kind": "endonym", "is_primary": true, "source": "wikidata", "source_ref": null, "region_label": null, "region_geo_id": null}
  ]'::jsonb;

  -- The six rows gus-262 inserted.
  c_in CONSTANT jsonb := '[
    {"dish_id": "311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b", "language": "id", "script": "Latn", "name": "Butter chicken"},
    {"dish_id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "language": "id", "script": "Latn", "name": "Babi guling"},
    {"dish_id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "language": "es", "script": "Latn", "name": "Babi guling"},
    {"dish_id": "38faac1f-67f5-43c1-a2cb-77d702cb8068", "language": "pt", "script": "Latn", "name": "Tom yum"},
    {"dish_id": "11c79d7b-4bfc-5791-8fd6-091802fa45ba", "language": "ms", "script": null, "name": "Laksa"},
    {"dish_id": "11c79d7b-4bfc-5791-8fd6-091802fa45ba", "language": "hi", "script": "Deva", "name": "लक्सा"}
  ]'::jsonb;

  c_peking_new_id CONSTANT uuid := '59b402e7-0992-4a52-987b-42521dee1b1c'; -- 北京烤鸭

  v_present integer;
  v_restored integer;
  v_removed integer;
BEGIN
  SELECT count(*) INTO v_present
    FROM jsonb_to_recordset(c_dishes) AS t(id uuid, slug text)
    JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug;

  IF v_present <> 13 THEN
    RAISE NOTICE 'gus-262 rollback: % of the 13 live dishes are in this database -- skipped cleanly', v_present;
    RETURN;
  END IF;

  -- Remove the six incoming names.
  DELETE FROM public.dish_names n
   USING jsonb_to_recordset(c_in) AS t(dish_id uuid, language text, script text, name text)
   WHERE n.dish_id = t.dish_id AND n.language = t.language
     AND n.script IS NOT DISTINCT FROM t.script AND n.name = t.name;
  GET DIAGNOSTICS v_removed = ROW_COUNT;

  -- Restore the eighteen rows exactly, skipping any that are somehow back.
  INSERT INTO public.dish_names (id, dish_id, language, script, name, kind, is_primary, source, source_ref, region_label, region_geo_id)
  SELECT t.id, t.dish_id, t.language, t.script, t.name, t.kind, t.is_primary, t.source, t.source_ref, t.region_label, t.region_geo_id
    FROM jsonb_to_recordset(c_restore) AS t(id uuid, dish_id uuid, language text, script text, name text, kind text, is_primary boolean, source text, source_ref text, region_label text, region_geo_id uuid)
   WHERE NOT EXISTS (SELECT 1 FROM public.dish_names n WHERE n.id = t.id);
  GET DIAGNOSTICS v_restored = ROW_COUNT;

  -- Demote 北京烤鸭 back to a non-main zh name.
  UPDATE public.dish_names n SET is_primary = false
   WHERE n.id = c_peking_new_id AND n.is_primary IS DISTINCT FROM false;

  UPDATE public.dishes d
     SET updated_at = now()
    FROM jsonb_to_recordset(c_dishes) AS t(id uuid, slug text)
   WHERE d.id = t.id;

  RAISE NOTICE 'gus-262 rollback: % row(s) removed, % row(s) restored', v_removed, v_restored;
END $$;

COMMIT;
