-- Gustale — the CI fixture for the SEEDED `pho-vietnamese` journey beats.
--
-- WHY THIS IS ITS OWN FILE
-- ------------------------
-- `packages/db/seed-journey.sql` cannot carry it. That file's
-- transaction rolls back at its `dish_translations` insert: the table is
-- created by the DATA phase migration
-- `0026_adr003_sentence_translations.sql`, and the seed runs BEFORE the
-- data phase. So everything the seed writes after that point is
-- discarded, and a fixture living in a rolled-back transaction is a
-- fixture that does not exist. (That failure is pre-existing and
-- unrelated to this file -- the seed has always failed that way in the
-- local reproduction. It is left alone here.)
--
-- So the pho fixture is applied AFTER the data migrations, in its own
-- transaction, and it survives.
--
-- WHAT THIS FIXTURE IS FOR
-- ------------------------
-- The real seed gives `pho-vietnamese` three journey beats with RANDOM
-- ids and NO title and NO locator:
--
--   "Phở emerges in the early 20th century around Hanoi -- beef broth,
--    rice noodles -- with debated French and Chinese influences."
--   "After partition, southern phở grows sweeter and more herb-heavy;
--    street stalls proliferate in Saigon."
--   "Refugee communities after 1975 plant phở restaurants across the
--    US, France, and Australia."
--
-- `db/migrations/gus-250-pho-vietnamese-seeded-journey-beats.sql` clears
-- exactly those, and the researched bundle
-- `docs/bundles/pho-vietnamese.depth.yaml` then writes six dated,
-- sourced beats in their place.
--
-- WITHOUT THIS FIXTURE THE MIGRATION PROVES NOTHING IN CI. The dish
-- would be absent, the migration would report "skipped cleanly", and
-- `scripts/check-ci-markers.sh` would ACCEPT that line -- it only
-- rejects a NON-ZERO failed count, so "0 passed, 0 failed" passes. The
-- CI run would be GREEN while exercising nothing at all, and the
-- delete -- which is the entire point of the migration -- would go
-- untested.
--
-- The three beats below reproduce the SEEDED SHAPE exactly: a NULL
-- title and a NULL locator, on three beats of the dish.
--
-- Their ids are FIXED here, because a fixture needs a fixed id. They
-- are NOT the ids the migration meets on live -- and that is the point.
-- The migration's delete predicate is a PROPERTY, not an id list, so it
-- has to work on a set of ids it has never seen. If it only worked on
-- the live ids, it would delete three rows on live and NOTHING in CI.

BEGIN;

DO $$
DECLARE
  pho_id uuid;
BEGIN
  -- NO `origin_geo_id`, and that is deliberate.
  --
  -- The atlas backfill's count-snapshot guard
  -- (`scripts/test_atlas_backfill.sql`) computes its BASELINE from
  -- `dishes WHERE origin_geo_id IS NOT NULL` -- the legacy-origin
  -- associations it expects are exactly the dishes that carry one. A
  -- fixture dish with an origin would raise that baseline by one, but
  -- the backfill has ALREADY run by the time this fixture is applied,
  -- so the actual count would not follow -- and the guard would fail
  -- with "the legacy origin associations are 7 but 8 were expected".
  --
  -- The migration does not need an origin: it only ever looks at the
  -- journey beats that belong to the dish.
  SELECT id INTO pho_id
    FROM dishes
   WHERE slug = 'pho-vietnamese'
   LIMIT 1;

  IF pho_id IS NULL THEN
    -- The column names are the ones the OTHER fixtures use:
    -- `canonical_name` (not `name`), and no `entity_type` column at
    -- all -- `content_type` defaults to 'dish'.
    --
    -- The status is 'draft', not 'published': the fixture exists to
    -- give the migration three seeded beats to clear, and a published
    -- dish would be visible to the API's dish list in the CI run. A
    -- draft dish is invisible and cannot change what CI asserts.
    INSERT INTO dishes (
      id, slug, canonical_name, short_description, long_description,
      status, created_by, last_edited_by
    )
    VALUES (
      '00000000-0000-0000-0000-000000000315'::uuid,
      'pho-vietnamese',
      'Phở',
      'A Vietnamese beef noodle soup.',
      'CI fixture dish for the seeded journey beats that the reader-text migration clears.',
      'draft',
      'ci-fixture',
      'ci-fixture'
    )
    ON CONFLICT (id) DO NOTHING;
    SELECT id INTO pho_id FROM dishes WHERE slug = 'pho-vietnamese' LIMIT 1;
  END IF;

  IF pho_id IS NOT NULL THEN
    -- The three SEEDED beats. No `title`, no `locator` -- the two
    -- columns the seeder leaves NULL and the two columns gus-250's
    -- delete predicate looks at.
    INSERT INTO dish_journey_beats (
      id, dish_id, sequence, place_name, lat, lng, year_approx, label, confidence, source_id
    )
    SELECT
      v_id, pho_id, v_seq, v_place, v_lat, v_lng, v_year, v_label, v_conf, NULL::uuid
    FROM (VALUES
      ('00000000-0000-0000-0000-000000000321'::uuid, 1, 'Northern Vietnam', 21.0285::float8, 105.8542::float8, 1910::int,
       'Phở emerges in the early 20th century around Hanoi -- beef broth, rice noodles -- with debated French and Chinese influences.', 'likely'),
      ('00000000-0000-0000-0000-000000000322'::uuid, 2, 'Southern Vietnam', 10.8231::float8, 106.6297::float8, 1954::int,
       'After partition, southern phở grows sweeter and more herb-heavy; street stalls proliferate in Saigon.', 'likely'),
      ('00000000-0000-0000-0000-000000000323'::uuid, 3, 'Diaspora', 21.3069::float8, -157.8583::float8, 1975::int,
       'Refugee communities after 1975 plant phở restaurants across the US, France, and Australia.', 'likely')
    ) AS t(v_id, v_seq, v_place, v_lat, v_lng, v_year, v_label, v_conf)
    WHERE NOT EXISTS (
      SELECT 1 FROM dish_journey_beats b
       WHERE b.dish_id = pho_id AND b.sequence = t.v_seq
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

COMMIT;
