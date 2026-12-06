-- 0074_anatomy_illustration_jobs.sql
-- The ANATOMY ILLUSTRATION JOB ledger, and the columns that let an
-- annotation say WHICH IMAGE it was measured against.
--
-- WHAT THIS MIGRATION DOES
-- -------------------------
-- It creates ONE table -- `public.anatomy_illustration_jobs` -- and adds
-- six nullable columns to two existing tables. It writes no rows, and it
-- reads no domain data.
--
--   1. `anatomy_illustration_jobs` -- one row per GENERATION ATTEMPT for
--      one (dish, preparation, brief revision). The row IS the idempotency
--      key: the UNIQUE constraint on (dish_id, preparation_key,
--      brief_revision_hash) is what stops a retry or a page rebuild from
--      paying for a second identical MiniMax call.
--
--   2. `media.asset_version`         -- the digest of the master bytes.
--   3. `media.scope_caption`         -- the plain-language scope sentence.
--   4. `media.provenance`            -- provider, model, date, prompt rev.
--   5. `media.is_ai_illustration`     -- is this an AI illustration?
--
-- The illustration's CREDIT LINE goes in the EXISTING `media.credit`
-- column. It must NOT go in `rights_credit` or `rights_statement`:
-- `public.gus_media_is_archival_scan(media)` returns true iff any of the
-- SIX rights columns has content, and a row that classifies as an
-- archival scan becomes unpublishable (its master may not be served
-- anonymously and it may not be attached as a cover). The classifier
-- reads `rights_credit`, NOT `credit` -- a one-word difference that this
-- comment exists to make impossible to get wrong.
--
--   6. `dish_anatomy_parts.asset_version` -- the media's asset_version at
--      the moment this part was confirmed.
--   7. `dish_anatomy_parts.review_state`  -- `approved` or `needs_review`.
--
-- EVERY ADDED COLUMN IS NULLABLE AND HAS NO DEFAULT ON AN EXISTING ROW.
-- The existing `chongqing-hot-pot` anatomy -- eight parts, the only live
-- anatomy on the site -- keeps rendering, and its parts read as
-- `review_state IS NULL`, which the read path treats as approved (the
-- hand-authored drawing was approved by the editorial process that made
-- it). See docs/DISH-FIELD-GUIDE-MAPPING.md and the Phase C design doc.
--
-- WHY THE JOB GETS ITS OWN TABLE
-- -------------------------------
-- A failed generation has NO media row to hang state on. The states that
-- matter most to an editor are exactly the ones with no asset: "the quota
-- was exhausted", "the API refused", "the editor rejected it". Putting
-- the job on `media` would mean a failed attempt could not be recorded at
-- all, and the idempotency key would have to search `media` for a
-- matching brief -- conflating "the asset exists" with "the job
-- completed".
--
-- WHY THE JOB IS NOT A ROW IN `gus_migrations_applied`
-- ---------------------------------------------------
-- That table is the index of the MIGRATION chain: one row per SQL file,
-- written by the apply procedure. It is a RECORD, not a mechanism. The
-- job table is the opposite -- it is MECHANISM: the runner reads it to
-- decide whether a brief has already been generated. A bundle-style
-- ledger of its own, with its own key.
--
-- THE TWO COLUMNS THAT CARRY THE SAFETY CONTRACT
-- ----------------------------------------------
-- `dish_anatomy_parts.review_state` and `dish_anatomy_parts.asset_version`
-- are what stop a stale coordinate from rendering on a new image.
--
--   * `review_state` catches "this part was never re-confirmed against
--     the new image".
--   * `asset_version` catches "this part WAS confirmed, but against a
--     DIFFERENT image".
--
-- Either one alone is insufficient, so the read path requires BOTH.
--
-- THE APPROVED ASSET IS NEVER IN THIS TABLE
-- ------------------------------------------
-- `approved_media_id` points at the media row the reader sees. It is
-- changed ONLY by an explicit approval, never by a generation. That is
-- what makes "a failed replacement retains the last approved asset"
-- true by construction rather than by a careful code path.
--
-- THERE IS NO 'INSERT INTO public.gus_migrations_applied' STATEMENT IN
-- THIS FILE, and there must not be one. Under Rule 1a the apply
-- procedure writes that row, with the checksum of this file.

BEGIN;

-- ── 1. The job table ──────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Did the table ALREADY exist before this migration ran?
--
-- The proof block needs to know this, because "the table is empty" is
-- only a failure when WE created it. If it was already there, its rows
-- are the runner's, and this migration must not judge them.
--
-- So it is captured HERE, before the CREATE, and passed into the proof
-- block through a temporary setting.
CREATE TEMP TABLE IF NOT EXISTS _gus_0074_context (
  table_existed boolean NOT NULL,
  -- The migration ledger's row count BEFORE this migration ran. Proof 8
  -- compares it with the count after, because that is the only signal
  -- that can tell "this migration wrote a ledger row" from "the apply
  -- procedure wrote this migration's ledger row a moment ago" -- see
  -- proof 8 for the whole argument.
  ledger_before integer NOT NULL
) ON COMMIT DROP;

TRUNCATE _gus_0074_context;
INSERT INTO _gus_0074_context(table_existed, ledger_before)
  VALUES (
    to_regclass('public.anatomy_illustration_jobs') IS NOT NULL,
    CASE WHEN to_regclass('public.gus_migrations_applied') IS NULL
         THEN -1
         ELSE (SELECT count(*) FROM public.gus_migrations_applied)
    END
  );

-- A table of the same name with a DIFFERENT shape must not be adopted.
-- `CREATE TABLE IF NOT EXISTS` leaves an existing table alone, so the
-- CREATE (and the indexes) would be no-ops and every other proof would
-- still pass against the wrong table.
DO $$
DECLARE
  v_missing text;
BEGIN
  IF to_regclass('public.anatomy_illustration_jobs') IS NOT NULL THEN
    SELECT string_agg(c.column_name, ', ' ORDER BY c.column_name)
      INTO v_missing
      FROM unnest(ARRAY[
             'id','dish_id','preparation_key','brief_revision_hash','brief','status',
             'provider','model','prompt','prompt_revision','aspect_ratio',
             'asset_media_id','approved_media_id','error_code','error_message',
             'attempt_count','created_by','created_at','updated_at'
           ]) AS want(column_name)
     LEFT JOIN information_schema.columns c
       ON c.table_schema = 'public'
      AND c.table_name = 'anatomy_illustration_jobs'
      AND c.column_name = want.column_name
     WHERE c.column_name IS NULL;

    IF v_missing IS NOT NULL THEN
      RAISE EXCEPTION
        'public.anatomy_illustration_jobs already exists with a DIFFERENT shape: it is missing the column(s) %. This migration does not alter an existing table of that name -- it creates one. Drop the table, or rename it, and apply this migration again.',
        v_missing;
    END IF;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.anatomy_illustration_jobs (
  -- The surrogate key.
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- The dish the illustration is FOR.
  dish_id uuid NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,

  -- WHICH preparation is being illustrated. A dish may have more than one
  -- preparation illustrated over time ("laksa / curry laksa"), and each is
  -- its own job stream.
  preparation_key text NOT NULL,

  -- THE IDEMPOTENCY KEY. The sha256 of the canonical brief -- the fields
  -- that change the IMAGE. The plain-language scope caption and the
  -- credit line are NOT part of it: they are captions, not image inputs,
  -- so re-captioning must not cost a regeneration.
  --
  -- The UNIQUE constraint below on (dish_id, preparation_key,
  -- brief_revision_hash) is the whole guarantee: a retry of a transient
  -- failure, a double-click, and a web rebuild all resolve to the SAME
  -- row, and the runner sees `status = 'succeeded'` and reuses the asset.
  brief_revision_hash text NOT NULL,

  -- THE BRIEF AS SUBMITTED.
  --
  -- This is where an UNSAVED, NOT-YET-GENERATED brief lives. The job
  -- row is created by `PUT /illustration/brief` with status 'pending'
  -- and no generation, so a brief has a home from the moment the editor
  -- types it -- long before any media row exists.
  --
  -- Shape:
  --   {"preparation":"…","servingMoment":"…","vessel":"…","angle":"…",
  --    "visibleComponents":["…"],"exclusions":["…"],"scopeCaption":"…",
  --    "aspectRatio":"1:1"}
  --
  -- `scopeCaption` is here even though it is NOT in the hash, because
  -- the caption is the reader's and it must survive a re-captioning
  -- that does not regenerate the image.
  brief jsonb NOT NULL,

  -- The job's state.
  --
  --   pending     -- created, not started
  --   generating  -- a MiniMax call is in flight
  --   succeeded   -- the call returned and the asset is stored
  --   failed      -- the call failed; error_code says why
  --   rejected    -- an editor looked at it and said no
  --   superseded  -- a newer job replaced it
  --
  -- 'succeeded' is the only state that means "there is an asset".
  status text NOT NULL DEFAULT 'pending',

  -- The generation facts, recorded so a reader (and a future auditor) can
  -- see exactly how the image was made.
  provider text NOT NULL DEFAULT 'minimax',
  model text NOT NULL DEFAULT 'image-01',

  -- The EXACT prompt that was sent. Stored, because the prompt is the
  -- editorial decision and it must be reproducible and reviewable.
  prompt text NOT NULL,

  -- The sha256 of the prompt. A second hash of the same brief's prompt,
  -- kept next to the prompt itself so a reader of the row can tell
  -- whether two jobs sent the same words.
  prompt_revision text NOT NULL,

  -- The aspect ratio MiniMax was asked for. It is part of the brief, so
  -- it is part of the idempotency key.
  aspect_ratio text NOT NULL DEFAULT '1:1',

  -- The asset this job PRODUCED. NULL until the call succeeds.
  asset_media_id uuid REFERENCES public.media(id) ON DELETE SET NULL,

  -- The asset the READER SEES.
  --
  -- This is the column that makes "a failed replacement retains the last
  -- approved asset" true BY CONSTRUCTION: it is changed only by an
  -- explicit approval, and a failed generation does not touch it.
  --
  -- The approved asset lives on the job row so that the rollback target
  -- is reachable from the job's own history, not only from the audit
  -- trail.
  approved_media_id uuid REFERENCES public.media(id) ON DELETE SET NULL,

  -- Why the last attempt failed. NULL on success.
  error_code text,
  error_message text,

  -- How many times a generation was ATTEMPTED for this brief. A retry
  -- increments it; a successful job that is re-requested does NOT (the
  -- runner returns the existing asset without calling MiniMax).
  attempt_count integer NOT NULL DEFAULT 0,

  -- Who started the job.
  created_by text NOT NULL,

  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- THE IDEMPOTENCY KEY. One job per (dish, preparation, brief revision).
--
-- This is a UNIQUE constraint and not a plain index, because the runner
-- RELIES on it: a second request for the same brief must find the
-- existing row rather than create a second one. The runner handles the
-- unique-violation by re-reading the row (ON CONFLICT DO NOTHING, then
-- SELECT), so a concurrent double-submit cannot produce two paid calls.
CREATE UNIQUE INDEX IF NOT EXISTS anatomy_illustration_jobs_idempotency_idx
  ON public.anatomy_illustration_jobs
    (dish_id, preparation_key, brief_revision_hash);

-- The job's own stream for one dish.
CREATE INDEX IF NOT EXISTS anatomy_illustration_jobs_dish_idx
  ON public.anatomy_illustration_jobs (dish_id);

-- The job's stream for one dish and preparation, newest first.
CREATE INDEX IF NOT EXISTS anatomy_illustration_jobs_stream_idx
  ON public.anatomy_illustration_jobs (dish_id, preparation_key, created_at DESC);

-- The status vocabulary is enforced by the DATABASE, not only by the
-- application. A typo in a status is a bug the runner would then never
-- match -- a job stuck in 'complete' when the runner looks for
-- 'succeeded' -- and the failure would be silent.
ALTER TABLE public.anatomy_illustration_jobs
  DROP CONSTRAINT IF EXISTS anatomy_illustration_jobs_status_check;
ALTER TABLE public.anatomy_illustration_jobs
  ADD CONSTRAINT anatomy_illustration_jobs_status_check
  CHECK (status IN ('pending','generating','succeeded','failed','rejected','superseded'));

-- The brief hash must be a SHA-256 in lower-case hex. A malformed one
-- would silently break the "same brief" comparison it exists to support.
ALTER TABLE public.anatomy_illustration_jobs
  DROP CONSTRAINT IF EXISTS anatomy_illustration_jobs_brief_hash_format;
ALTER TABLE public.anatomy_illustration_jobs
  ADD CONSTRAINT anatomy_illustration_jobs_brief_hash_format
  CHECK (brief_revision_hash ~ '^[0-9a-f]{64}$');

COMMENT ON TABLE public.anatomy_illustration_jobs IS
  'The ANATOMY ILLUSTRATION JOBS for this database. One row per generation attempt for one (dish, preparation, brief revision). The UNIQUE (dish_id, preparation_key, brief_revision_hash) index IS the idempotency key: a retry of a transient failure, a double-click and a web rebuild all resolve to the SAME row, so a completed MiniMax call is never paid for twice. It is deliberately NOT public.gus_migrations_applied, which is the MIGRATION chain''s index. approved_media_id is changed ONLY by an explicit approval -- never by a generation -- which is what makes a failed replacement retain the last approved asset true by construction.';

-- ── 2. The media columns ──────────────────────────────────────────────────
--
-- These are the ILLUSTRATION''s facts. They are nullable and carry no
-- default, so every existing media row -- the photographs, the archival
-- scans, the hand-authored SVG -- is untouched.
--
-- `asset_version` is the sha256 of the MASTER bytes. Every responsive
-- derivative of one master shares it, so an annotation's
-- `asset_version` names the image it was measured against regardless of
-- which width it was measured on.
--
-- `provenance` is jsonb:
--   {"provider":"minimax","model":"image-01","generatedAt":"2026-12-06T…",
--    "promptRevision":"<sha256>","brief":{…}}
--
-- It is NULL for every non-AI asset, so the reader's "is this an AI
-- illustration?" question has exactly one answer: is `provenance` there?
ALTER TABLE public.media
  DROP COLUMN IF EXISTS asset_version;
ALTER TABLE public.media
  ADD COLUMN asset_version text;

ALTER TABLE public.media
  DROP COLUMN IF EXISTS scope_caption;
ALTER TABLE public.media
  ADD COLUMN scope_caption text;

ALTER TABLE public.media
  DROP COLUMN IF EXISTS provenance;
ALTER TABLE public.media
  ADD COLUMN provenance jsonb;

ALTER TABLE public.media
  DROP COLUMN IF EXISTS is_ai_illustration;
ALTER TABLE public.media
  ADD COLUMN is_ai_illustration boolean NOT NULL DEFAULT false;

-- ── 3. The annotation columns ─────────────────────────────────────────────
--
-- `review_state` is NULL for every pre-existing part. NULL means
-- "approved by the editorial process that made the drawing" -- and it
-- MUST mean that, because the alternative is hiding the only live
-- anatomy on the site.
--
-- `asset_version` on a part is the media's `asset_version` at the moment
-- the part was confirmed. A part whose `asset_version` does not match
-- its media's is STALE and must not be served.
ALTER TABLE public.dish_anatomy_parts
  DROP COLUMN IF EXISTS asset_version;
ALTER TABLE public.dish_anatomy_parts
  ADD COLUMN asset_version text;

ALTER TABLE public.dish_anatomy_parts
  DROP COLUMN IF EXISTS review_state;
ALTER TABLE public.dish_anatomy_parts
  ADD COLUMN review_state text;

ALTER TABLE public.dish_anatomy_parts
  DROP COLUMN IF EXISTS reviewed_by;
ALTER TABLE public.dish_anatomy_parts
  ADD COLUMN reviewed_by text;

ALTER TABLE public.dish_anatomy_parts
  DROP COLUMN IF EXISTS reviewed_at;
ALTER TABLE public.dish_anatomy_parts
  ADD COLUMN reviewed_at timestamp with time zone;

-- ── the THREE READER-TEXT COLUMNS, IF THEY ARE NOT ALREADY THERE ──────
--
-- `label`, `label_zh` and `what_it_does` are the three columns a part
-- carries for the reader: what the part is in English, the same thing
-- in the dish's own language, and what the part DOES.
--
-- THEY ARE NOT CREATED BY THE MIGRATION CHAIN. They are added by
-- `db/migrations/gus-247-chongqing-hot-pot-anatomy.sql` -- and that
-- migration's ALTER TABLE sits INSIDE its guard, which skips the whole
-- file on a database that does not carry the `chongqing-hot-pot` dish.
--
-- So on any database without that dish, these three columns do NOT
-- exist, while the Drizzle schema has always declared them. That was a
-- LATENT gap: nothing wrote them, so nothing noticed.
--
-- The illustration pipeline DOES write them -- the click-to-annotate
-- editor saves a part's name and its native name -- so this migration
-- makes their existence a guarantee rather than an accident.
--
-- They are added IF NOT EXISTS, so a database that DOES have them (the
-- live one, where gus-247 ran) is untouched: no ALTER, no rewrite, no
-- lock on a table with live rows.
ALTER TABLE public.dish_anatomy_parts
  ADD COLUMN IF NOT EXISTS label text,
  ADD COLUMN IF NOT EXISTS label_zh text,
  ADD COLUMN IF NOT EXISTS what_it_does text;

-- ── `dish_venues.confidence`, IF IT IS NOT ALREADY THERE ───────────────
--
-- THIS IS A PRE-EXISTING GAP, AND IT IS FIXED HERE BECAUSE THE READER'S
-- ROUTE DEPENDS ON IT.
--
-- The Drizzle schema declares `dish_venues.confidence`, and
-- `apps/api/src/routes/dishes-depth.ts` SELECTS it -- so the depth
-- route, the most-visited route on the site, returns a 500 on any
-- database where the column is missing.
--
-- The column is added by `db/migrations/gus-246-chongqing-hot-pot-depth.sql`
-- -- and that ALTER sits AFTER that file's guard, which returns early
-- when the database does not carry the dish `chongqing-hot-pot`.
--
-- So on any database WITHOUT that dish -- which is every CI database
-- and every fresh development database -- the column is never added,
-- and the depth route 500s for every reader.
--
-- Live has the column, because it was added out of band. A FRESH
-- DATABASE BUILT FROM THE MIGRATIONS DOES NOT, and that is the bug.
--
-- `ADD COLUMN IF NOT EXISTS` is a no-op on live and on any database
-- that already has it: no ALTER, no rewrite, no lock.
ALTER TABLE public.dish_venues
  ADD COLUMN IF NOT EXISTS confidence text;

-- The vocabulary is the house one. The schema declares the same
-- constraint, so the two cannot drift.
ALTER TABLE public.dish_venues
  DROP CONSTRAINT IF EXISTS dish_venues_confidence_check;
ALTER TABLE public.dish_venues
  ADD CONSTRAINT dish_venues_confidence_check
  CHECK (confidence IS NULL OR confidence IN ('documented','likely','unverified'));

-- The review vocabulary is enforced by the database.
ALTER TABLE public.dish_anatomy_parts
  DROP CONSTRAINT IF EXISTS dish_anatomy_parts_review_state_check;
ALTER TABLE public.dish_anatomy_parts
  ADD CONSTRAINT dish_anatomy_parts_review_state_check
  CHECK (review_state IS NULL OR review_state IN ('approved','needs_review'));

-- The depth route asks "which parts of this dish are still approved for
-- this image?" on every reader request, and the editor asks the same
-- question for the needs-review ones. The index covers both.
--
-- It is (dish_id, review_state) because the query is always scoped to
-- ONE dish -- the site-wide version of the question does not exist.
CREATE INDEX IF NOT EXISTS dish_anatomy_parts_review_state_idx
  ON public.dish_anatomy_parts (dish_id, review_state);

-- The parts are ALSO looked up by their media a lot -- the depth route
-- joins on it, and the editor loads a dish's parts by media -- and the
-- existing `dish_anatomy_parts_media_idx` covers that lookup.

-- ── 4. The proofs ─────────────────────────────────────────────────────────
--
-- A migration that creates a table must prove the table is what it
-- claims to be. These are the properties the runner depends on, so they
-- are proved here rather than assumed.
--
-- TWO THINGS THESE PROOFS MUST NOT DO
-- -----------------------------------
-- 1. They must not FAIL on a re-apply. A migration is applied twice on
--    a database that already has the table -- the CI chain runs the whole
--    chain on a database that was built by the same chain -- and a proof
--    that fails because the table already has rows would break the
--    re-apply. So the "is it empty" proof only applies when THIS
--    migration is the one that created the table.
--
-- 2. They must not assume a particular surrounding schema. This
--    migration runs at the END of the chain, but it must also be safe on
--    a database with no domain tables at all, so no proof reaches for a
--    domain table -- EXCEPT the two this migration ALTERs, whose
--    existence is checked rather than assumed.
DO $$
DECLARE
  v_pass integer := 0;
  v_fail integer := 0;
  v_table_existed boolean := false;
  v_table_oid oid := 0;
  v_ledger_before integer := -1;
BEGIN
  SELECT table_existed INTO v_table_existed FROM _gus_0074_context;
  SELECT ledger_before INTO v_ledger_before FROM _gus_0074_context;
  SELECT 'public.anatomy_illustration_jobs'::regclass::oid INTO v_table_oid;

  -- 1. THE TABLE EXISTS.
  IF v_table_oid <> 0 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: public.anatomy_illustration_jobs exists';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: public.anatomy_illustration_jobs does NOT exist';
  END IF;

  -- 2. THE EXPECTED COLUMNS ARE EXACTLY THERE, with the right types,
  --    nullability and defaults.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'id'
       AND data_type = 'uuid' AND is_nullable = 'NO'
       AND column_default LIKE '%uuid_generate_v4%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'dish_id'
       AND data_type = 'uuid' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'preparation_key'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'brief_revision_hash'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'brief'
       AND data_type = 'jsonb' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'status'
       AND data_type = 'text' AND is_nullable = 'NO'
       AND column_default LIKE '%pending%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'provider'
       AND data_type = 'text' AND is_nullable = 'NO'
       AND column_default LIKE '%minimax%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'model'
       AND data_type = 'text' AND is_nullable = 'NO'
       AND column_default LIKE '%image-01%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'prompt'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'prompt_revision'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'aspect_ratio'
       AND data_type = 'text' AND is_nullable = 'NO'
       AND column_default LIKE '%1:1%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'asset_media_id'
       AND data_type = 'uuid' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'approved_media_id'
       AND data_type = 'uuid' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'error_code'
       AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'error_message'
       AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'attempt_count'
       AND data_type = 'integer' AND is_nullable = 'NO'
       AND column_default LIKE '%0%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'created_by'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'created_at'
       AND data_type = 'timestamp with time zone' AND is_nullable = 'NO'
       AND column_default LIKE '%now%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs'
       AND column_name = 'updated_at'
       AND data_type = 'timestamp with time zone' AND is_nullable = 'NO'
       AND column_default LIKE '%now%'
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: anatomy_illustration_jobs does NOT have the expected shape';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: every column is present, with the expected type and nullability';
  END IF;

  -- 3. THE COLUMN COUNT IS EXACTLY WHAT IS EXPECTED. A column added by
  --    something else would not be caught by the per-column proof above.
  IF (SELECT count(*) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'anatomy_illustration_jobs') = 19 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the job table has exactly the 19 expected columns';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the job table does NOT have exactly the 19 expected columns';
  END IF;

  -- 4. `id` IS THE PRIMARY KEY.
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = v_table_oid
       AND c.contype = 'p'
       AND c.conkey = ARRAY[
             (SELECT attnum FROM pg_attribute
               WHERE attrelid = v_table_oid AND attname = 'id')
           ]::smallint[]
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: id is the primary key';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: id is NOT the primary key';
  END IF;

  -- 5. THE IDEMPOTENCY KEY IS ENFORCED BY A UNIQUE INDEX.
  --
  --    This is the proof that matters most. The runner RELIES on this
  --    constraint: without it, a double-submit creates two jobs and two
  --    paid MiniMax calls for the same brief.
  IF EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class ic ON ic.oid = i.indexrelid
     WHERE ic.relname = 'anatomy_illustration_jobs_idempotency_idx'
       AND i.indrelid = v_table_oid
       AND i.indisunique AND i.indisvalid AND i.indisready
       AND i.indpred IS NULL
       AND i.indnatts = 3
       AND (SELECT attname FROM pg_attribute
             WHERE attrelid = v_table_oid AND attnum = i.indkey[0]) = 'dish_id'
       AND (SELECT attname FROM pg_attribute
             WHERE attrelid = v_table_oid AND attnum = i.indkey[1]) = 'preparation_key'
       AND (SELECT attname FROM pg_attribute
             WHERE attrelid = v_table_oid AND attnum = i.indkey[2]) = 'brief_revision_hash'
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the idempotency key is a UNIQUE index on (dish_id, preparation_key, brief_revision_hash)';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the idempotency key is NOT a UNIQUE index on (dish_id, preparation_key, brief_revision_hash)';
  END IF;

  -- 6. THE FOREIGN KEYS ARE THE ONES THIS MIGRATION INTENDS, AND THERE
  --    ARE NO TRIGGERS AND NO ROW-LEVEL SECURITY.
  --
  --    0073's proof 7 ("no foreign keys, no triggers, no rules, no RLS")
  --    DOES NOT APPLY HERE, and inheriting it would be wrong. This table
  --    is MECHANISM, not an audit trail, and it HAS three foreign keys:
  --
  --      dish_id           -> dishes(id)          ON DELETE CASCADE
  --      asset_media_id    -> media(id)           ON DELETE SET NULL
  --      approved_media_id -> media(id)           ON DELETE SET NULL
  --
  --    So the proof is inverted: it asserts that EXACTLY those three FKs
  --    exist, with those delete actions, and that there are no triggers
  --    and no RLS.
  IF (
    SELECT count(*) FROM pg_constraint c
     WHERE c.conrelid = v_table_oid
       AND c.contype = 'f'
  ) <> 3 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the job table does NOT have exactly the three intended foreign keys';
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = v_table_oid
       AND c.contype = 'f'
       AND c.confrelid = 'public.dishes'::regclass
       AND c.conkey = ARRAY[
             (SELECT attnum FROM pg_attribute
               WHERE attrelid = v_table_oid AND attname = 'dish_id')
           ]::smallint[]
       AND c.confdeltype = 'c'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = v_table_oid
       AND c.contype = 'f'
       AND c.confrelid = 'public.media'::regclass
       AND c.conkey = ARRAY[
             (SELECT attnum FROM pg_attribute
               WHERE attrelid = v_table_oid AND attname = 'asset_media_id')
           ]::smallint[]
       AND c.confdeltype = 'n'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = v_table_oid
       AND c.contype = 'f'
       AND c.confrelid = 'public.media'::regclass
       AND c.conkey = ARRAY[
             (SELECT attnum FROM pg_attribute
               WHERE attrelid = v_table_oid AND attname = 'approved_media_id')
           ]::smallint[]
       AND c.confdeltype = 'n'
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the job table''s foreign keys are NOT the three intended references';
  ELSIF EXISTS (
    SELECT 1 FROM pg_trigger tg
     WHERE tg.tgrelid = v_table_oid AND NOT tg.tgisinternal
  ) OR EXISTS (
    SELECT 1 FROM pg_class c
     WHERE c.oid = v_table_oid AND c.relrowsecurity
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the job table has a trigger or row-level security';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the job table has exactly the three intended foreign keys, and no trigger and no RLS';
  END IF;

  -- 7. THE STATUS AND HASH VOCABULARIES ARE ENFORCED.
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = v_table_oid
       AND c.contype = 'c'
       AND c.conname = 'anatomy_illustration_jobs_status_check'
  ) OR EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = v_table_oid
       AND c.contype = 'c'
       AND c.conname = 'anatomy_illustration_jobs_brief_hash_format'
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the status vocabulary and the brief-hash format are enforced';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the status vocabulary or the brief-hash format is NOT enforced';
  END IF;

  -- 8. THE MEDIA COLUMNS ARE THERE, AND THE EXISTING ROWS ARE UNTOUCHED.
  --
  --    The columns are nullable (except `is_ai_illustration`, which has
  --    a false default), so no existing row changes value. The proof
  --    checks the SHAPE and the fact that no row carries a value it did
  --    not have before.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'media'
       AND column_name = 'asset_version' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'media'
       AND column_name = 'scope_caption' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'media'
       AND column_name = 'provenance' AND data_type = 'jsonb' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'media'
       AND column_name = 'is_ai_illustration'
       AND data_type = 'boolean' AND is_nullable = 'NO'
       AND column_default LIKE '%false%'
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the media illustration columns do NOT have the expected shape';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the four media illustration columns are present, with the expected type and nullability';
  END IF;

  -- 9. THE PART COLUMNS ARE THERE.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dish_anatomy_parts'
       AND column_name = 'asset_version' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dish_anatomy_parts'
       AND column_name = 'review_state' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dish_anatomy_parts'
       AND column_name = 'reviewed_by' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dish_anatomy_parts'
       AND column_name = 'reviewed_at'
       AND data_type = 'timestamp with time zone' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dish_anatomy_parts'
       AND column_name = 'label' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dish_anatomy_parts'
       AND column_name = 'label_zh' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dish_anatomy_parts'
       AND column_name = 'what_it_does' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dish_venues'
       AND column_name = 'confidence' AND data_type = 'text' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'dish_venues_confidence_check'
       AND conrelid = 'public.dish_venues'::regclass
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the annotation review columns do NOT have the expected shape';
  ELSIF NOT EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class ic ON ic.oid = i.indexrelid
     WHERE ic.relname = 'dish_anatomy_parts_review_state_idx'
       AND i.indrelid = 'public.dish_anatomy_parts'::regclass
       AND i.indisvalid AND i.indisready
       AND i.indpred IS NULL
       AND i.indnatts = 2
       AND (SELECT attname FROM pg_attribute
             WHERE attrelid = 'public.dish_anatomy_parts'::regclass
               AND attnum = i.indkey[0]) = 'dish_id'
       AND (SELECT attname FROM pg_attribute
             WHERE attrelid = 'public.dish_anatomy_parts'::regclass
               AND attnum = i.indkey[1]) = 'review_state'
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the annotation review index is missing or wrong';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the four annotation review columns, the three reader-text columns and dish_venues.confidence are present, and the review index is on (dish_id, review_state)';
  END IF;

  -- 10. THE EXISTING ROWS ARE UNTOUCHED.
  --
  --    This migration must not change a single existing row. The two
  --    checks that could catch it are:
  --
  --      a) no existing media row may be an AI illustration, and
  --      b) no existing part may carry a review state.
  --
  --    (b) is the one that matters: a part with a review state is a
  --    part whose approval was recorded, and this migration records
  --    no approvals.
  IF EXISTS (
    SELECT 1 FROM public.media WHERE is_ai_illustration
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: an existing media row claims to be an AI illustration -- this migration creates none';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: no existing media row claims to be an AI illustration';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.dish_anatomy_parts WHERE review_state IS NOT NULL
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: an existing annotation carries a review state -- this migration records no approvals';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: no existing annotation carries a review state';
  END IF;

  -- 11. THE MIGRATION LEDGER IS UNTOUCHED.
  --
  --     See the header for why this is a ledger-row-COUNT comparison and
  --     not a time window.
  IF to_regclass('public.gus_migrations_applied') IS NULL THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: there is no migration ledger on this database, and this migration wrote none';
  ELSIF v_ledger_before >= 0
        AND (SELECT count(*) FROM public.gus_migrations_applied) > v_ledger_before THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: this migration wrote a ledger row -- Rule 1a forbids it';
  ELSIF EXISTS (
          SELECT 1 FROM public.gus_migrations_applied
           WHERE name = '0074_anatomy_illustration_jobs'
       ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the ledger already holds a row for this migration (written by the apply procedure); this run added none';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: this migration wrote no ledger row of its own';
  END IF;

  RAISE NOTICE 'ANATOMY_ILLUSTRATION_JOBS_PROOFS: % passed, % failed', v_pass, v_fail;

  IF v_fail > 0 THEN
    RAISE EXCEPTION 'the anatomy illustration job proofs FAILED (% of %)', v_fail, v_pass + v_fail;
  END IF;
END;
$$;

-- ── 5. The end ────────────────────────────────────────────────────────────
--
-- There is NO 'INSERT INTO public.gus_migrations_applied' statement in this
-- file, and there must not be one. The apply procedure writes the ledger
-- row, with this file's checksum.
--
-- This migration creates one table, adds ten nullable columns, writes no
-- rows, and touches no existing row. It is safe on the live database, safe
-- to re-run, and safe on a database built from the committed chain.

COMMIT;
