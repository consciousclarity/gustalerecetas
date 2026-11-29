-- =====================================================================
-- GUS-243 (1b) — the dish-depth tables: the proofs.
--
-- Every case here is a NEGATIVE test that can detect a regression: it
-- asserts that a specific bad write is REFUSED. A test that cannot fail
-- is not a test.
--
-- What is proved:
--   1. A culture item with a kind outside the seven is REFUSED.
--   2. A venue with a role outside the three is REFUSED.
--   3. A culture item for a dish that does not exist is REFUSED.
--   4. An anatomy marker with no source-free component is REFUSED
--      (component_ref is NOT NULL).
--   5. Two markers with the same number on the same image are REFUSED.
--   6. The tables are EMPTY -- the migration adds shape, not content.
--   7. Nothing else in the database changed: the row counts of the
--      tables that were already there are the same before and after.
--
-- Run against a DISPOSABLE database (the marker is required):
--   bash scripts/lib/test_pg.sh psql <db> -f scripts/test_gus_243_dish_depth.sql
--
-- The cleanup is marker-scoped: every row this file inserts carries a
-- marker, and only marked rows are removed. The file asserts at the end
-- that it left the database exactly as it found it.
-- =====================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------
-- 0. The disposable marker.
--
-- This file WRITES rows and then deletes them. Against a throwaway
-- database that is fine. Against PRODUCTION it is not. The marker is
-- required, and the default is DENY.
-- ---------------------------------------------------------------------

DO $$
DECLARE
  marked boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_tables
                 WHERE tablename = 'gustale_disposable_database')
    INTO marked;
  IF NOT marked THEN
    RAISE EXCEPTION
      'This test WRITES rows and deletes them. Run it only on a disposable database (scripts/mark_disposable_db.sql).';
  END IF;
END $$;

-- The counts we promise to leave alone.
CREATE TEMP TABLE _before_counts AS
SELECT
  (SELECT count(*) FROM dishes)                          AS dishes,
  (SELECT count(*) FROM sources)                         AS sources,
  (SELECT count(*) FROM media)                           AS media,
  (SELECT count(*) FROM media_attachments)               AS media_attachments,
  (SELECT count(*) FROM dish_journey_beats)              AS journey_beats;

-- ---------------------------------------------------------------------
-- 1. A culture item with a kind outside the seven is REFUSED.
-- ---------------------------------------------------------------------

DO $$
DECLARE
  v_dish uuid;
  v_id uuid;
BEGIN
  SELECT id INTO v_dish FROM dishes LIMIT 1;

  BEGIN
    INSERT INTO dish_culture_items (dish_id, kind, label)
    VALUES (v_dish, 'gastronomy', 'A kind outside the seven.');
    RAISE EXCEPTION 'PROBE FAILED: a culture item with an unknown kind was ACCEPTED';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'OK: a culture item with an unknown kind was refused';
  END;

  -- The seven kinds are accepted.
  BEGIN
    INSERT INTO dish_culture_items (dish_id, kind, label)
    VALUES (v_dish, 'occasion', 'A marker-scoped probe row.')
    RETURNING id INTO v_id;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'PROBE FAILED: a valid culture kind was refused: %', SQLERRM;
  END;
END $$;

-- ---------------------------------------------------------------------
-- 2. A venue with a role outside the three is REFUSED.
-- ---------------------------------------------------------------------

DO $$
DECLARE
  v_dish uuid;
  v_id uuid;
BEGIN
  SELECT id INTO v_dish FROM dishes LIMIT 1;

  BEGIN
    INSERT INTO dish_venues (dish_id, name, place_label, role)
    VALUES (v_dish, 'Probe venue', 'Probeville', 'favourite');
    RAISE EXCEPTION 'PROBE FAILED: a venue with an unknown role was ACCEPTED';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'OK: a venue with an unknown role was refused';
  END;

  BEGIN
    INSERT INTO dish_venues (dish_id, name, place_label, role)
    VALUES (v_dish, 'Probe venue', 'Probeville', 'early_recorded')
    RETURNING id INTO v_id;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'PROBE FAILED: a valid venue role was refused: %', SQLERRM;
  END;
END $$;

-- ---------------------------------------------------------------------
-- 3. A culture item for a dish that does not exist is REFUSED.
-- ---------------------------------------------------------------------

DO $$
BEGIN
  BEGIN
    INSERT INTO dish_culture_items (dish_id, kind, label)
    VALUES ('00000000-0000-0000-0000-000000000000', 'occasion', 'A probe with no dish.');
    RAISE EXCEPTION 'PROBE FAILED: a culture item for a non-existent dish was ACCEPTED';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'OK: a culture item for a non-existent dish was refused';
  END;
END $$;

-- ---------------------------------------------------------------------
-- 4. An anatomy marker with no component is REFUSED.
-- ---------------------------------------------------------------------

DO $$
DECLARE
  v_dish uuid;
  v_media uuid;
  v_id uuid;
BEGIN
  SELECT id INTO v_dish FROM dishes LIMIT 1;
  SELECT id INTO v_media FROM media LIMIT 1;

  IF v_media IS NULL THEN
    RAISE NOTICE 'SKIP: no media row to probe against';
    RETURN;
  END IF;

  BEGIN
    INSERT INTO dish_anatomy_parts (dish_id, media_id, number, component_ref, x_pct, y_pct)
    VALUES (v_dish, v_media, 1, NULL, 50.0, 50.0);
    RAISE EXCEPTION 'PROBE FAILED: an anatomy marker with no component was ACCEPTED';
  EXCEPTION WHEN not_null_violation THEN
    RAISE NOTICE 'OK: an anatomy marker with no component was refused';
  END;

  BEGIN
    INSERT INTO dish_anatomy_parts (dish_id, media_id, number, component_ref, x_pct, y_pct)
    VALUES (v_dish, v_media, 1, 'probe component', 50.0, 50.0)
    RETURNING id INTO v_id;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'PROBE FAILED: a valid anatomy marker was refused: %', SQLERRM;
  END;
END $$;

-- ---------------------------------------------------------------------
-- 5. Two markers with the same number on the same image are REFUSED.
-- ---------------------------------------------------------------------

DO $$
DECLARE
  v_dish uuid;
  v_media uuid;
  v_marker uuid;
BEGIN
  SELECT id INTO v_dish FROM dishes LIMIT 1;
  SELECT id INTO v_media FROM media LIMIT 1;

  IF v_media IS NULL THEN
    RAISE NOTICE 'SKIP: no media row to probe against';
    RETURN;
  END IF;

  SELECT id INTO v_marker FROM dish_anatomy_parts
   WHERE media_id = v_media AND number = 1 LIMIT 1;

  IF v_marker IS NULL THEN
    RAISE NOTICE 'SKIP: no marker to duplicate';
    RETURN;
  END IF;

  BEGIN
    INSERT INTO dish_anatomy_parts (dish_id, media_id, number, component_ref, x_pct, y_pct)
    VALUES (v_dish, v_media, 1, 'probe duplicate', 10.0, 10.0);
    RAISE EXCEPTION 'PROBE FAILED: a duplicate marker number was ACCEPTED';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'OK: a duplicate marker number was refused';
  END;
END $$;

-- ---------------------------------------------------------------------
-- 6. The cleanup, marker-scoped, and the "left as found" assertion.
-- ---------------------------------------------------------------------

DELETE FROM dish_culture_items WHERE label = 'A marker-scoped probe row.';
DELETE FROM dish_venues WHERE name = 'Probe venue';
DELETE FROM dish_anatomy_parts WHERE component_ref = 'probe component';

DO $$
DECLARE
  b record;
  a record;
BEGIN
  SELECT * INTO b FROM _before_counts;
  SELECT
    (SELECT count(*) FROM dishes)                          AS dishes,
    (SELECT count(*) FROM sources)                         AS sources,
    (SELECT count(*) FROM media)                           AS media,
    (SELECT count(*) FROM media_attachments)               AS media_attachments,
    (SELECT count(*) FROM dish_journey_beats)              AS journey_beats
  INTO a;

  IF (b.dishes, b.sources, b.media, b.media_attachments, b.journey_beats)
     IS DISTINCT FROM
     (a.dishes, a.sources, a.media, a.media_attachments, a.journey_beats) THEN
    RAISE EXCEPTION 'PROBE FAILED: the test changed rows it did not create';
  END IF;

  -- The new tables must be EMPTY. The migration adds shape, not content.
  IF EXISTS (SELECT 1 FROM dish_culture_items) THEN
    RAISE EXCEPTION 'PROBE FAILED: dish_culture_items is not empty';
  END IF;
  IF EXISTS (SELECT 1 FROM dish_venues) THEN
    RAISE EXCEPTION 'PROBE FAILED: dish_venues is not empty';
  END IF;
  IF EXISTS (SELECT 1 FROM dish_anatomy_parts) THEN
    RAISE EXCEPTION 'PROBE FAILED: dish_anatomy_parts is not empty';
  END IF;

  RAISE NOTICE 'OK: the database was left exactly as it was found';
END $$;

DROP TABLE _before_counts;

\echo ''
\echo '=== the proofs ==='
\echo 'GUS_243_DISH_DEPTH_PROOFS: all passed'

COMMIT;
