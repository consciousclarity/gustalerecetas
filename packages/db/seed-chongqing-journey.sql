-- Gustale -- the CI fixture for the Chongqing pilot's RESEARCH-KEYED
-- journey beat.
--
-- WHY THIS IS ITS OWN FILE
-- -----------------------
-- The Chongqing pilot's beat 3 was written by
-- `db/migrations/gus-248-chongqing-hot-pot-pilot-record.sql`, and its
-- `scope_note` named the capture that carries each claim as a bare key:
--
--   "The start is disputed: other accounts name Luzhou, Zigong and a
--    slaughterhouse (s23); the Daoguang date lacks documentary support
--    (s09); s08 gives a fifth date."
--
-- The intent was honest attribution; the form was unreadable, because a
-- reader has no way to resolve a capture key. The site's own reader-text
-- guard (`scripts/lib/bundle_reader_text.py`) refuses a research key in
-- any reader-facing field, but it is wired into the DEPTH-BUNDLE path --
-- and the pilot's beats came through the MIGRATION path, which had no such
-- guard. So one row reached production carrying the furniture.
--
-- `db/migrations/gus-251-chongqing-hot-pot-scope-note-reader-text.sql`
-- rewrites that row. It keeps the attribution and loses only the ids.
--
-- THE SAME BEAT CARRIES A SECOND LEAK, AND THE SAME FIXTURE NOW
-- REPRODUCES IT.
--
-- The beat's LOCATOR -- "where in that source to look", which the site
-- renders as the beat's citation -- ALSO named a capture key, on THREE
-- of the pilot's nine beats:
--
--   beat 3: "... Corroborated by s09-cng-lanyong and, for the wharf
--            labour, s23-technium-wan-dechsubha p.713."
--   beat 4: "... Corroborated by s07-3gmuseum-huoguo and s09-cng-lanyong."
--   beat 8: "the 井字格（现九宫格） sentence in s02-cqcb-linwenyu. ..."
--
-- And SIXTY sources carried the same key as a PREFIX on their
-- `citation_text`, which the API serves verbatim:
--
--   "[s20-nanningzhiye-liaoxinyue] 从饮食文化层视角看重庆火锅之流变"
--
-- The reader-text guard could see NEITHER: it swept the beat's label,
-- title, scope_note and place_name -- and NOT its locator -- and it did
-- not read the sources table at all, because a source reaches a dish
-- through citations, not through a dish_id. So it reported "reader-facing
-- text is clean in LIVE" on a database carrying 3 locator leaks and 60
-- citation_text leaks.
--
-- `db/migrations/gus-252-chongqing-locator-and-citation-text-reader-text.sql`
-- rewrites those. It keeps the attribution and loses only the ids.
--
-- SO WHY ONE FIXTURE FILE FOR BOTH?
--
-- Because the two migrations rewrite the SAME beat, and a fixture is a
-- shape, not a per-migration affair. Two fixture files fighting over
-- one beat's id would be a race: whichever ran second would be skipped
-- by its own ON CONFLICT clause, and the migration it fed would find
-- nothing to rewrite and "skip cleanly" -- the exact failure this
-- fixture exists to prevent.
--
-- WITHOUT THIS FIXTURE THE MIGRATIONS PROVE NOTHING IN CI. The CI
-- database is a FIXTURE of 25 dishes, and 'chongqing-hot-pot' is not
-- among them. The dish would be absent, the migrations would report
-- "skipped cleanly", and `scripts/check-ci-markers.sh` would ACCEPT that
-- line -- it only rejects a NON-ZERO failed count, so "0 passed, 0 failed"
-- passes. The CI run would be GREEN while the rewrites -- the entire
-- point of the migrations -- went untested.
--
-- THE SHAPE, EXACTLY
-- ------------------
-- The migrations look for:
--
--   1. a dish whose slug is 'chongqing-hot-pot';
--   2. a journey beat on that dish with `sequence = 3` and the title
--      'The wharf pots of the late Qing';
--   3. a `scope_note` on that dish carrying a research key;
--   4. a `locator` on that beat carrying a research key;
--   5. a `citation_text` on a source starting with a bracketed key.
--
-- All five are reproduced below. The scope_note and the locator are the
-- ORIGINAL, keyed text -- the text that reached production -- because a
-- fixture that already carried the FIXED text would let the migrations
-- skip and prove nothing. The same for the source's citation_text.
--
-- The row's shape is the SHAPE of the row on live: `place_name`,
-- `label`, `confidence`, `bounds` and `regions` are all NOT NULL, so
-- every one of them is set here. The values are the live ones, except
-- the scope_note and the locator, which are the keyed originals.
--
-- The ids are FIXED here, because a fixture needs a fixed id. They are
-- NOT the ids the migration meets on live, and that is the point: the
-- migration finds its row by DISH, SEQUENCE and TITLE, so it has to work
-- on a row it has never seen. If it only worked on the live ids, it
-- would rewrite one row on live and NOTHING in CI.

BEGIN;

DO $$
DECLARE
  chq_id     uuid;
  chq_beat   uuid;
  keyed_src  uuid;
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
  SELECT id INTO chq_id
    FROM dishes
   WHERE slug = 'chongqing-hot-pot'
   LIMIT 1;

  IF chq_id IS NULL THEN
    -- The column names are the ones the OTHER fixtures use:
    -- `canonical_name` (not `name`), and no `entity_type` column at
    -- all -- `content_type` defaults to 'dish'.
    --
    -- The status is 'draft', not 'published': the fixture exists to
    -- give the migration a keyed beat to rewrite, and a published dish
    -- would be visible to the API's dish list in the CI run. A draft
    -- dish is invisible and cannot change what CI asserts.
    INSERT INTO dishes (
      id, slug, canonical_name, short_description, long_description,
      status, created_by, last_edited_by
    )
    VALUES (
      '00000000-0000-0000-0000-000000000316'::uuid,
      'chongqing-hot-pot',
      'Chongqing hot pot',
      'A Sichuanese hot pot whose roots are contested.',
      'CI fixture dish for the research-keyed journey beat that the reader-text migration rewrites.',
      'draft',
      'ci-fixture',
      'ci-fixture'
    )
    ON CONFLICT (id) DO NOTHING;
    SELECT id INTO chq_id FROM dishes WHERE slug = 'chongqing-hot-pot' LIMIT 1;
  END IF;

  -- THE KEYED SOURCE.
  --
  -- Its citation_text carries the leading "[sNN-key] " that 60 live
  -- rows carry, and the API serves that text verbatim -- so this is the
  -- shape that put the key into the served HTML of /dishes/laksa/,
  -- /dishes/bouillabaisse/, /dishes/pho-vietnamese/ and
  -- /dishes/chongqing-hot-pot/.
  --
  -- The id is fixed, and the title and citation are the live ones, so
  -- the fixture reads like the thing it models.
  INSERT INTO sources (
    id, source_type, title, citation_text, language, reliability,
    created_at, created_by
  )
  VALUES (
    '00000000-0000-0000-0000-000000000327'::uuid,
    'web',
    'The source of China''s mala hot pot is Chongqing',
    '[s02-cqcb-linwenyu] 中国麻辣火锅的源头在重庆',
    'zh',
    'secondary',
    now(),
    'ci-fixture'
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO keyed_src FROM sources WHERE id = '00000000-0000-0000-0000-000000000327'::uuid;

  IF chq_id IS NOT NULL THEN
    -- Beat 3, with the title and the sequence the migration looks for,
    -- and the ORIGINAL keyed scope_note AND locator.
    --
    -- The other two beats are not needed: the migration keys on
    -- `sequence = 3` AND the title, and it only counts beats whose
    -- scope_note carries a key. A single beat is the whole shape.
    --
    -- `bounds` and `regions` are NOT NULL jsonb columns, and the live
    -- row carries the empty arrays, so this does too.
    INSERT INTO dish_journey_beats (
      id, dish_id, sequence, title, label, place_name, confidence,
      bounds, regions, scope_note, locator, source_id
    )
    VALUES (
      '00000000-0000-0000-0000-000000000326'::uuid,
      chq_id,
      3,
      'The wharf pots of the late Qing',
      'Boatmen and porters are recorded cooking at the wharves, and a street pot sold thin offal by the emptied dish.',
      'Chongqing wharves',
      'possible',
      '[]'::jsonb,
      '[]'::jsonb,
      'The start is disputed: other accounts name Luzhou, Zigong and a slaughterhouse (s23); the Daoguang date lacks documentary support (s09); s08 gives a fifth date.',
      'pp.63–65, citing the 1949 primary record. Corroborated by s09-cng-lanyong and, for the wharf labour, s23-technium-wan-dechsubha p.713.',
      keyed_src
    )
    ON CONFLICT (id) DO NOTHING;

    SELECT id INTO chq_beat
      FROM dish_journey_beats
     WHERE dish_id = chq_id
       AND sequence = 3
       AND title = 'The wharf pots of the late Qing'
     LIMIT 1;

    -- THE EDITORIAL QUEUE ROW.
    --
    -- A journey beat names a place, and 'Chongqing wharves' is not a
    -- `geo_entities` row, so no association covers it. Migration 0039
    -- queues every such place for a reviewer -- and 0039 runs BEFORE
    -- this fixture, so it cannot queue a beat that does not exist yet.
    -- The pho fixture does not need this: its beats come from
    -- `packages/db/seed-journey.sql`, which runs before 0039.
    --
    -- Without the queue row, `scripts/test_atlas_backfill.sql` fails
    -- with "a journey place that produced no association is NOT in the
    -- editorial queue -- a silent drop". A fixture that trips the
    -- guard is a fixture in the wrong place.
    IF chq_beat IS NOT NULL THEN
      INSERT INTO editorial_review_queue (
        category, subject_type, subject_id, subject_value, reason, detail
      )
      SELECT
        'journey_place_without_association',
        'dish',
        chq_id,
        b.place_name,
        'This dish''s journey names a place that no association covers.',
        jsonb_build_object(
          'placeName', b.place_name,
          'firstSequence', b.sequence,
          'sequences', jsonb_build_array(b.sequence),
          'journeyLabels', jsonb_build_array(b.label),
          'resolvesToGeoEntity', false
        )
        FROM dish_journey_beats b
       WHERE b.id = chq_beat
        AND NOT EXISTS (
          SELECT 1 FROM editorial_review_queue q
           WHERE q.category = 'journey_place_without_association'
             AND q.subject_id = chq_id
             AND q.subject_value = b.place_name
             AND q.status = 'open'
        );
    END IF;
  END IF;

  IF chq_beat IS NULL THEN
    RAISE EXCEPTION
      'the Chongqing fixture did not create its beat 3; gus-251 would skip';
  END IF;

  IF keyed_src IS NULL THEN
    RAISE EXCEPTION
      'the Chongqing fixture did not create its keyed source; gus-252 would not exercise the citation strip';
  END IF;
END
$$;

COMMIT;
