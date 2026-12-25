-- gus-262: the wrong dish names come out, from the work order of 2026-12-25.
--
-- THE DEFECT
-- ----------
-- Eighteen rows in `public.dish_names` name a dish something it is not:
-- an Indonesian name that says "butter chicken" is *Ayam mentega*, a
-- Balinese roast pig listed as *Babi panggang* in three rows and a
-- Japanese katakana of it, döner carrying the Arabic word for shawarma,
-- baba ganoush carrying *mutabbal* (a different dish), laksa carrying two
-- Malaysian VARIANT names and a Hindi name that means "laksa stock",
-- shawarma carrying *çevirme* (the Turkish word for döner), a Hyderabadi
-- biryani named "Indian fried rice" in Chinese, pierogi named
-- *vareniki* (a different dumpling), and Peking duck whose main Chinese
-- name is the uncommon 北京填鴨 while the common 北京烤鸭 sits unfeatured.
--
-- WHAT CHANGES
-- ------------
-- Only `public.dish_names`, plus `dishes.updated_at` on the thirteen
-- affected dishes so the site rebuild notices. Eighteen rows out, six
-- rows in, one primary flag flipped. No new Japanese or Chinese name is
-- written -- a speaker checks those first; the Peking-duck change only
-- promotes a name that is already there.
--
-- THE GUARD
-- ---------
-- The thirteen dishes are matched by their LIVE ids and slugs; the
-- eighteen outgoing rows by their LIVE row ids. On any database that
-- does not carry all thirteen dishes the migration writes nothing and
-- says so -- the same shape as gus-261, whose guard is the live dish id.
-- The outgoing rows are deleted by id, so a second run finds none and
-- changes nothing; the inserts are NOT-EXISTS guarded, so the migration
-- is idempotent.
--
-- Rollback: db/migrations/rollback/gus-262-wrong-dish-names.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  -- The thirteen live dishes, each by id AND slug.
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

  -- The eighteen outgoing rows, by their live row ids.
  c_out CONSTANT jsonb := '[
    {"id": "f1bff588-5b7a-44ee-87ff-178e9d11f752"},
    {"id": "5dc07c66-bc78-4ae8-a19a-d87dd0cb2545"},
    {"id": "6be95d19-ec87-4491-a696-7225147f3659"},
    {"id": "99621c3d-a98d-42c4-942e-da7a3803b676"},
    {"id": "161376c5-c8c7-4bf1-b9ce-12d137f5ef46"},
    {"id": "2abd5a7f-19d4-48c0-b64c-d81dbabaf776"},
    {"id": "7980b010-a27f-4428-baf1-a49697b12689"},
    {"id": "b3b44e54-9b1e-43b4-bf30-014ae9173248"},
    {"id": "d264e03e-fc4a-460b-8380-a7ec821b13dd"},
    {"id": "54b07f8d-4e39-4441-826c-9aedcf46840f"},
    {"id": "22c1ee21-9fb4-4596-9c5e-575771101968"},
    {"id": "715dd97b-6ab8-4ef0-a67a-a45cf929a4bf"},
    {"id": "2306e59d-2177-499b-a4fa-76c9253716ed"},
    {"id": "a058f8b7-2a50-40b4-99f5-4fa6e32468d9"},
    {"id": "8d878831-40b3-4610-9028-c457162635a6"},
    {"id": "05ce87b7-9691-46b9-bf38-f4fd1c2f7726"},
    {"id": "a179b3c4-a12c-4e1a-a9c2-5d28c1e46632"},
    {"id": "453fb81c-3a01-4323-9826-cc0846c8f0ab"}
  ]'::jsonb;

  -- The six incoming rows. Fixed ids, so the rollback can name them.
  c_in CONSTANT jsonb := '[
    {"id": "5747ac64-11d5-4378-8adb-9864c94d3aac", "dish_id": "311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b", "language": "id", "script": "Latn", "name": "Butter chicken", "kind": "endonym", "is_primary": true},
    {"id": "68ccd2ea-59f7-4144-9034-6e4920dcc4d8", "dish_id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "language": "id", "script": "Latn", "name": "Babi guling", "kind": "endonym", "is_primary": true},
    {"id": "c0d5c6c5-41bb-425a-ad78-ad971a1272df", "dish_id": "9dd52cae-111c-50d3-8a9c-41402d4d90fd", "language": "es", "script": "Latn", "name": "Babi guling", "kind": "endonym", "is_primary": true},
    {"id": "89f340b9-46d4-4d03-8fcc-3cfee98b3245", "dish_id": "38faac1f-67f5-43c1-a2cb-77d702cb8068", "language": "pt", "script": "Latn", "name": "Tom yum", "kind": "endonym", "is_primary": true},
    {"id": "5f1b5333-c8bc-41b4-8096-006d0855796b", "dish_id": "11c79d7b-4bfc-5791-8fd6-091802fa45ba", "language": "ms", "script": null, "name": "Laksa", "kind": "endonym", "is_primary": true},
    {"id": "a23524cb-4fee-46b6-b390-112d21c88dfe", "dish_id": "11c79d7b-4bfc-5791-8fd6-091802fa45ba", "language": "hi", "script": "Deva", "name": "लक्सा", "kind": "endonym", "is_primary": true}
  ]'::jsonb;

  c_peking_dish   CONSTANT uuid := '1d2b36f4-0e39-4e93-920e-c0a5da7002f2';
  c_peking_new_id CONSTANT uuid := '59b402e7-0992-4a52-987b-42521dee1b1c'; -- 北京烤鸭

  v_present  integer;
  v_deleted  integer;
  v_inserted integer;
  v_updated  integer;
  v_expected integer;
  v_passed   integer := 0;
  v_others   integer;
BEGIN
  -- THE GUARD: all thirteen dishes, by id AND slug, or nothing happens.
  SELECT count(*) INTO v_present
    FROM jsonb_to_recordset(c_dishes) AS t(id uuid, slug text)
    JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug;

  IF v_present <> 13 THEN
    RAISE NOTICE 'gus-262: % of the 13 live dishes are in this database -- skipped cleanly', v_present;
    RETURN;
  END IF;

  -- THE BEFORE PICTURE, for the "nothing else moved" proofs.
  CREATE TEMP TABLE gus262_before_names  ON COMMIT DROP AS
    SELECT id, dish_id, language, script, name, kind, is_primary FROM public.dish_names;
  CREATE TEMP TABLE gus262_before_dishes ON COMMIT DROP AS
    SELECT id, updated_at FROM public.dishes;

  -- How many of the eighteen outgoing rows this run should find: 18 on
  -- the first run, 0 on a second.
  SELECT count(*) INTO v_expected
    FROM jsonb_to_recordset(c_out) AS t(id uuid)
    JOIN public.dish_names n ON n.id = t.id;

  -- 1. THE DELETES, by row id.
  DELETE FROM public.dish_names n
   USING jsonb_to_recordset(c_out) AS t(id uuid)
   WHERE n.id = t.id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  -- 2. THE INSERTS, NOT-EXISTS guarded so a second run adds nothing.
  INSERT INTO public.dish_names (id, dish_id, language, script, name, kind, is_primary)
  SELECT t.id, t.dish_id, t.language, t.script, t.name, t.kind, t.is_primary
    FROM jsonb_to_recordset(c_in) AS t(id uuid, dish_id uuid, language text, script text, name text, kind text, is_primary boolean)
   WHERE NOT EXISTS (SELECT 1 FROM public.dish_names n
                      WHERE n.dish_id = t.dish_id AND n.language = t.language
                        AND n.script IS NOT DISTINCT FROM t.script AND n.name = t.name);
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  -- 3. THE PRIMARY SWAP for peking-duck: 北京烤鸭 becomes the main zh name.
  UPDATE public.dish_names n
     SET is_primary = true
   WHERE n.id = c_peking_new_id AND n.is_primary IS DISTINCT FROM true;
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  -- 4. The rebuild notice: updated_at on the thirteen dishes, and only
  --    when this run actually changed a name row of theirs.
  IF v_deleted + v_inserted + v_updated > 0 THEN
    UPDATE public.dishes d
       SET updated_at = now()
      FROM jsonb_to_recordset(c_dishes) AS t(id uuid, slug text)
     WHERE d.id = t.id;
  END IF;

  RAISE NOTICE 'gus-262: % deleted, % inserted, % promoted', v_deleted, v_inserted, v_updated;

  -- P1. The deletes found exactly what the before-picture said they would.
  IF v_deleted <> v_expected THEN
    RAISE EXCEPTION 'P1: expected % row(s) to delete, % did', v_expected, v_deleted;
  END IF;
  v_passed := v_passed + 1;

  -- P2. All eighteen outgoing rows are gone.
  IF (SELECT count(*) FROM jsonb_to_recordset(c_out) AS t(id uuid)
        JOIN public.dish_names n ON n.id = t.id) <> 0 THEN
    RAISE EXCEPTION 'P2: one of the eighteen wrong names is still there';
  END IF;
  v_passed := v_passed + 1;

  -- P3. The six incoming names are present, each primary, and 北京烤鸭 is
  -- the main zh name of peking-duck.
  IF (SELECT count(*) FROM jsonb_to_recordset(c_in) AS t(id uuid, dish_id uuid, language text, script text, name text, kind text, is_primary boolean)
        JOIN public.dish_names n ON n.dish_id = t.dish_id AND n.language = t.language
         AND n.script IS NOT DISTINCT FROM t.script AND n.name = t.name
       WHERE n.is_primary) <> 6 THEN
    RAISE EXCEPTION 'P3: one of the six new names is missing or not primary';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.dish_names n
                  WHERE n.id = c_peking_new_id AND n.is_primary) THEN
    RAISE EXCEPTION 'P3: peking-duck: 北京烤鸭 is not the main zh name';
  END IF;
  v_passed := v_passed + 1;

  -- P4. NO OTHER name row changed. Every row that is neither outgoing,
  -- incoming nor the promoted 北京烤鸭 must be byte-identical to its
  -- before picture.
  SELECT count(*) INTO v_others
    FROM public.dish_names n
    FULL JOIN gus262_before_names b ON b.id = n.id
   WHERE (n.id IS DISTINCT FROM b.id
          OR n.dish_id IS DISTINCT FROM b.dish_id
          OR n.language IS DISTINCT FROM b.language
          OR n.script IS DISTINCT FROM b.script
          OR n.name IS DISTINCT FROM b.name
          OR n.kind IS DISTINCT FROM b.kind
          OR n.is_primary IS DISTINCT FROM b.is_primary)
     AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(c_out) AS t(id uuid)
                      WHERE t.id = n.id OR t.id = b.id)
     AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(c_in) AS t(id uuid, dish_id uuid, language text, script text, name text, kind text, is_primary boolean)
                      WHERE t.id = n.id OR t.id = b.id)
     AND NOT (n.id = c_peking_new_id OR b.id = c_peking_new_id);
  IF v_others <> 0 THEN
    RAISE EXCEPTION 'P4: % other name row(s) changed', v_others;
  END IF;
  v_passed := v_passed + 1;

  -- P5. The row count moved by exactly (inserts - deletes) of this run,
  -- and the dish count did not move at all.
  IF (SELECT count(*) FROM public.dish_names)
       <> (SELECT count(*) FROM gus262_before_names) + v_inserted - v_deleted THEN
    RAISE EXCEPTION 'P5: the dish_names count moved by more than this run wrote';
  END IF;
  IF (SELECT count(*) FROM public.dishes) <> (SELECT count(*) FROM gus262_before_dishes) THEN
    RAISE EXCEPTION 'P5: the dish count moved';
  END IF;
  v_passed := v_passed + 1;

  -- P6. Only the thirteen dishes carry a newer updated_at; every other
  -- dish kept its timestamp.
  SELECT count(*) INTO v_others
    FROM public.dishes d
    JOIN gus262_before_dishes b ON b.id = d.id
   WHERE d.updated_at IS DISTINCT FROM b.updated_at
     AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(c_dishes) AS t(id uuid, slug text)
                      WHERE t.id = d.id);
  IF v_others <> 0 THEN
    RAISE EXCEPTION 'P6: % other dish(es) carry a new timestamp', v_others;
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS262_WRONG_DISH_NAMES_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
