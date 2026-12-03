-- 0073_bundles_applied_ledger.sql
-- The ledger of DISH DEPTH BUNDLES that have been applied.
--
-- WHAT THIS MIGRATION DOES
-- -------------------------
-- It creates ONE table -- `public.gus_bundles_applied` -- and touches
-- nothing else. It writes no rows, and it reads no domain data.
--
-- The table is the audit trail for `scripts/gustale-import`. A bundle is
-- a declarative file (YAML) that carries the whole depth record of one
-- dish: its sources, its journey, its anatomy, its venues, its places.
-- The importer applies such a bundle as ONE transaction, and this table
-- records that the bundle was applied.
--
-- WHY A SEPARATE LEDGER, AND NOT A ROW IN `gus_migrations_applied`
-- ---------------------------------------------------------------
-- `public.gus_migrations_applied` is the index of the MIGRATION chain:
-- one row per SQL file, written by the apply procedure, with the
-- checksum of the file that ran. Its own comment says it is "a RECORD,
-- not a mechanism: nothing reads it to decide whether to run a
-- migration". `scripts/check-live-ledger.py` enforces that shape: any
-- ledger row with no matching file in `db/migrations/` is a FINDING
-- ("the ledger row ... has NO matching migration file").
--
-- The bundle ledger is the opposite: it is a MECHANISM. The importer
-- reads it to decide whether a bundle has already been applied. A
-- bundle is also DATA, applied many times over the life of a dish, and
-- it has no file in `db/migrations/`. Putting bundle rows in the
-- migration ledger would therefore fail `check-live-ledger.py` on the
-- first apply.
--
-- So the bundle ledger is its own table, with its own key.
--
-- THE KEY IS A SURROGATE ID, AND THE HASH IS AN INDEXED COLUMN
-- -----------------------------------------------------------
-- The obvious design -- `bundle_sha256` as the PRIMARY KEY -- is wrong,
-- and it is worth recording why, because it looks right.
--
-- With the hash as the primary key, "has this exact content ever been
-- applied?" is one lookup. But that is NOT the question the importer
-- needs to answer. The importer needs to answer "IS THE DATABASE
-- CURRENTLY AT THIS CONTENT?", and those are different questions:
--
--   * A -> B -> A. Apply content A. Edit the bundle to B and apply it.
--     Revert the file to A. A's hash is already in the table, so a
--     hash-keyed ledger reports "already applied, no-op" -- while the
--     database is actually at B and the revert silently never happens.
--
--   * THE SAME BYTES, A DIFFERENT RESULT. After a fix to the importer,
--     the same bundle file should re-apply and produce different rows.
--     A hash primary key refuses to record that second apply at all:
--     the INSERT fails on the duplicate key.
--
-- So the key is a surrogate `id`, one row per APPLY, and the content
-- hash is an ordinary indexed column. The importer decides "is this a
-- no-op?" by computing the dry-run delta against the CURRENT state and
-- checking that the KEYED diff is empty -- which is the only sound test,
-- and which needs no ledger at all.
--
-- "KEYED DIFF", NOT "COUNTS". A row COUNT is not the test. An apply can
-- change rows without changing any count: `gus-248` updates a dish's
-- fields, names and family link, and `gus-249` updates geography and
-- withdraws associations -- and NEITHER adds or removes a row. A
-- `updated_at` bump alone is the same shape. So the dry run computes,
-- for every table the bundle touches, the set of NATURAL KEYS it intends
-- to insert, update or delete, with the before and after values of the
-- MANAGED columns. The counts are kept only as a human-readable SUMMARY
-- in `row_deltas`; they are never the assertion.
--
-- `bundle_key` is the bundle's identity across edits: it does not
-- change when the content does. The importer uses it to find the
-- bundle's previous applies, and `superseded_by` records that a later
-- apply replaced this one. "The current state of this bundle" is the
-- latest non-superseded successful apply for its `bundle_key`.
--
-- THE DIRECTION OF `superseded_by` IS OLD -> NEW. The OLDER row's
-- `superseded_by` holds the NEWER row's `id`; the newer row's is NULL.
-- That is what makes `WHERE superseded_by IS NULL` mean "the current
-- apply", which is the index this table ships with. The older row
-- points FORWARD at its replacement; it does not name the apply it
-- replaced.
--
-- THE DISH
-- --------
-- `dish_slug` is the slug AS DECLARED at apply time, and
-- `dish_id` is the dish's uuid. Neither is a foreign key, and neither
-- should be:
--
--   * The importer may CREATE the dish in the same transaction, so a
--     foreign key would have to be DEFERRABLE and would still be
--     awkward.
--
--   * `dishes.slug` is a MUTABLE column. A dish that is renamed or
--     merged away must not make the audit trail refuse to record
--     history, and the recorded slug must keep saying what the bundle
--     said at the time.
--
-- So `dish_id` is a plain uuid with no reference, and `dish_slug` is
-- plain text. `dish_slug` is NOT NULL because a bundle is about one
-- dish; `dish_id` is nullable because the dish may not have been
-- resolvable at apply time.
--
-- A bundle that touches MANY dishes is a different shape and is NOT
-- what this table models. If that is ever needed, it needs its own
-- child table -- and a new migration, because an applied migration is
-- immutable.
--
-- WHAT IS DELIBERATELY NOT IN HERE
-- --------------------------------
-- No triggers, no foreign keys, no rewrite rules. This is an audit
-- trail: it is written once, by the importer, inside the transaction
-- that applies the bundle. It holds no domain rows.
--
-- No row-level security. The table is written only by the importer,
-- which runs as the owner.
--
-- THE ORDER THIS MIGRATION MUST BE APPLIED IN
-- -------------------------------------------
-- Before the first bundle is applied, and before `scripts/gustale-import`
-- is run with `--apply`. The importer writes a row here; if the table
-- does not exist, the apply fails at the last step and the whole
-- transaction rolls back -- which is the correct behaviour, but it is
-- better to have the table first.
--
-- There is NO 'INSERT INTO public.gus_migrations_applied' statement in
-- this file, and there must not be one. Under Rule 1a the apply
-- procedure writes that row, with the checksum of this file.

BEGIN;

-- Did the bundle ledger ALREADY exist before this migration ran?
--
-- The proof block needs to know this, because "the table is empty" is
-- only a failure when WE created it. If the table was already there,
-- its rows are the importer's, and this migration must not judge them.
--
-- So it is captured HERE, before the CREATE, and passed into the proof
-- block through a temporary setting.
CREATE TEMP TABLE IF NOT EXISTS _gus_0073_context (
  table_existed boolean NOT NULL,
  -- The migration ledger's row count BEFORE this migration ran. Proof 9
  -- compares it with the count after, because that is the only signal
  -- that can tell "this migration wrote a ledger row" from "the apply
  -- procedure wrote this migration's ledger row a moment ago" -- see
  -- proof 9 for the whole argument.
  --
  -- -1 means "there is no migration ledger on this database at all",
  -- which is a legitimate state (a database built from the committed
  -- chain before the ledger existed).
  ledger_before integer NOT NULL
) ON COMMIT DROP;

TRUNCATE _gus_0073_context;
INSERT INTO _gus_0073_context (table_existed, ledger_before)
  VALUES (
    to_regclass('public.gus_bundles_applied') IS NOT NULL,
    CASE WHEN to_regclass('public.gus_migrations_applied') IS NULL
         THEN -1
         ELSE (SELECT count(*) FROM public.gus_migrations_applied)
    END
  );

-- ── 1. The table ─────────────────────────────────────────────────────────
--
-- `uuid_generate_v4()` comes from the `uuid-ossp` extension. The repo's
-- convention (0021, 0023) is to create it with `IF NOT EXISTS` before
-- the first use, so that a migration is safe on a database where the
-- extension is not installed yet. It is created here for the same
-- reason: this migration must not depend on a migration that happens to
-- have run before it.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

DO $$
DECLARE
  v_missing text;
BEGIN
  IF to_regclass('public.gus_bundles_applied') IS NOT NULL THEN
    -- The table is already there. It must be THIS migration's table --
    -- the same columns, or the statements below would fail, or worse,
    -- would add a constraint to a column that means something else.
    SELECT string_agg(c.column_name, ', ' ORDER BY c.column_name)
      INTO v_missing
      FROM unnest(ARRAY[
             'id','bundle_sha256','bundle_key','dish_slug','dish_id',
             'bundle_path','importer_version','applied_at','applied_by',
             'pr_number','row_deltas','superseded_by'
           ]) AS want(column_name)
     LEFT JOIN information_schema.columns c
       ON c.table_schema = 'public'
      AND c.table_name = 'gus_bundles_applied'
      AND c.column_name = want.column_name
     WHERE c.column_name IS NULL;

    IF v_missing IS NOT NULL THEN
      RAISE EXCEPTION
        'public.gus_bundles_applied already exists with a DIFFERENT shape: it is missing the column(s) %. This migration does not alter an existing table of that name -- it creates one. Drop the table, or rename it, and apply this migration again.',
        v_missing;
    END IF;

    -- And it must have THE RIGHT PRIMARY KEY. A table with the right
    -- columns but a different key would be adopted by the CREATE
    -- (which does nothing) and by the indexes, and the bundle ledger
    -- would then have a key that allows the same apply twice -- which
    -- is the one thing the key exists to prevent.
    IF NOT EXISTS (
      SELECT 1
        FROM pg_constraint c
       WHERE c.conrelid = 'public.gus_bundles_applied'::regclass
         AND c.contype = 'p'
         AND c.conkey = ARRAY[
               (SELECT attnum FROM pg_attribute
                 WHERE attrelid = 'public.gus_bundles_applied'::regclass
                   AND attname = 'id')
             ]::smallint[]
    ) THEN
      RAISE EXCEPTION
        'public.gus_bundles_applied already exists with a DIFFERENT shape: its primary key is not `id`. This migration does not alter an existing table of that name -- it creates one. Drop the table, or rename it, and apply this migration again.';
    END IF;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.gus_bundles_applied (
  -- The surrogate key: ONE ROW PER APPLY. The same bundle content may
  -- be applied more than once -- after the content changed and changed
  -- back, or after a fix to the importer -- and each of those applies
  -- is its own row.
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- The content hash of the bundle file's bytes, lower-case hex. It is
  -- NOT the key: the same content applied twice is two rows. It is
  -- indexed, because "has this exact content been applied?" is a
  -- common question.
  bundle_sha256 text NOT NULL,

  -- The bundle's identity ACROSS EDITS. It does not change when the
  -- content does. The importer uses it to find the bundle's previous
  -- applies, and to decide whether the database is currently at this
  -- content.
  bundle_key text NOT NULL,

  -- The dish the bundle was applied to. The slug is the one the bundle
  -- DECLARED; the id is the dish's uuid if it could be resolved. Neither
  -- is a foreign key -- see the header for why.
  dish_slug text NOT NULL,
  dish_id uuid,

  -- Where the bundle file was when it was applied. Informational: the
  -- same content is the same bundle wherever the file lives.
  bundle_path text NOT NULL,

  -- The version of `scripts/gustale-import` that applied it, so a
  -- bundle applied by an older importer can be recognised.
  importer_version text NOT NULL,

  -- When it was applied.
  applied_at timestamp with time zone NOT NULL DEFAULT now(),

  -- Who applied it.
  applied_by text NOT NULL,

  -- The PR that carried the bundle, when it was applied through one.
  pr_number integer,

  -- What the apply DID, as JSON: the per-table counts of inserted,
  -- updated and deleted rows. This is a SUMMARY, and it is NOT the
  -- idempotence test -- a correct re-apply produces zero deltas, which
  -- would not match the first apply's counts. The importer decides
  -- "is this a no-op?" by computing the KEYED dry-run diff against the
  -- CURRENT state, not by comparing this column. A COUNT is not enough:
  -- an apply can rewrite rows without changing any count.
  row_deltas jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- The apply that REPLACED this one, when a later apply of the same
  -- `bundle_key` took over. The pointer runs OLD -> NEW: this row holds
  -- the newer apply's `id`, and the newest apply holds NULL. NULL for
  -- the latest apply.
  superseded_by uuid
);

-- The content hash: "has this exact content been applied?"
CREATE INDEX IF NOT EXISTS gus_bundles_applied_sha256_idx
  ON public.gus_bundles_applied (bundle_sha256);

-- The bundle identity: the bundle's previous applies, in order.
CREATE INDEX IF NOT EXISTS gus_bundles_applied_bundle_key_idx
  ON public.gus_bundles_applied (bundle_key);

-- The dish: "every bundle ever applied to this dish".
CREATE INDEX IF NOT EXISTS gus_bundles_applied_dish_slug_idx
  ON public.gus_bundles_applied (dish_slug);

-- The bundle's CURRENT state: the latest non-superseded apply for a
-- given bundle_key. A partial index, so it stays small.
CREATE INDEX IF NOT EXISTS gus_bundles_applied_current_idx
  ON public.gus_bundles_applied (bundle_key)
  WHERE superseded_by IS NULL;

-- The hash must be a SHA-256 in lower-case hex. The importer computes
-- it, and a malformed one would silently break the "same content"
-- comparison it exists to support.
--
-- The CHECK is added ONLY when the table is the one this migration
-- defines. `CREATE TABLE IF NOT EXISTS` leaves an existing table alone,
-- so a table of the same name with a DIFFERENT shape would still be
-- here -- and adding this constraint to it would either fail with an
-- obscure error or, worse, succeed against a column that means
-- something else. So the shape is checked first, and a wrong-shaped
-- table is a clear failure.

ALTER TABLE public.gus_bundles_applied
  DROP CONSTRAINT IF EXISTS gus_bundles_applied_sha256_format;
ALTER TABLE public.gus_bundles_applied
  ADD CONSTRAINT gus_bundles_applied_sha256_format
  CHECK (bundle_sha256 ~ '^[0-9a-f]{64}$');

COMMENT ON TABLE public.gus_bundles_applied IS
  'The DISH DEPTH BUNDLES applied to THIS database by scripts/gustale-import. A bundle is a declarative YAML file carrying one dish''s depth record; it is applied as ONE transaction. This is a MECHANISM, not a record: the importer reads it to decide whether a bundle has been applied. It is deliberately NOT public.gus_migrations_applied, which is the MIGRATION chain''s index (one row per SQL file) and which scripts/check-live-ledger.py checks bidirectionally. One row per APPLY: the content hash is an indexed column, not the key, because the same content may legitimately be applied again after an intervening change.';

-- ── 2. The proofs ───────────────────────────────────────────────────────
--
-- A migration that creates a table must prove the table is what it
-- claims to be. These are the properties the importer depends on, so
-- they are proved here rather than assumed.
--
-- TWO THINGS THESE PROOFS MUST NOT DO
-- -----------------------------------
-- 1. They must not FAIL on a re-apply. A migration is applied twice on
--    a database that already has the table -- the CI chain runs the
--    whole chain on a database that was built by the same chain -- and
--    a proof that fails because the table already has rows would break
--    the re-apply. So the "is it empty" proof only applies when THIS
--    migration is the one that created the table.
--
-- 2. They must not assume a particular surrounding schema. This
--    migration runs at the END of the chain, but it must also be safe on
--    a database with no domain tables at all, so no proof reaches for a
--    domain table.

DO $$
DECLARE
  v_pass integer := 0;
  v_fail integer := 0;
  -- Whether the table was ALREADY there before this migration ran. The
  -- "it is empty" proof is only meaningful when we created it.
  v_table_existed boolean := false;
  v_table_oid oid := 0;
  -- The migration ledger's row count BEFORE this migration ran. -1 means
  -- there was no ledger at all. See proof 9.
  v_ledger_before integer := -1;
BEGIN
  -- Was the table already there BEFORE this migration ran? The answer
  -- was captured before the CREATE, in _gus_0073_context.
  SELECT table_existed INTO v_table_existed FROM _gus_0073_context;
  SELECT ledger_before INTO v_ledger_before FROM _gus_0073_context;
  SELECT 'public.gus_bundles_applied'::regclass::oid INTO v_table_oid;

  -- 1. THE TABLE EXISTS.
  IF v_table_oid <> 0 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: public.gus_bundles_applied exists';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: public.gus_bundles_applied does NOT exist';
  END IF;

  -- 2. THE EXPECTED COLUMNS ARE EXACTLY THERE, with the right types,
  --    nullability and defaults.
  --
  --    `CREATE TABLE IF NOT EXISTS` LEAVES AN EXISTING TABLE ALONE. So
  --    if a table with this name but the wrong shape were already
  --    there, the CREATE would be a no-op and every other proof would
  --    still pass. This proof is what catches that: it checks the
  --    WHOLE shape, not a sample of it.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'id'
       AND data_type = 'uuid' AND is_nullable = 'NO'
       AND column_default LIKE '%uuid_generate_v4%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'bundle_sha256'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'bundle_key'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'dish_slug'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'dish_id'
       AND data_type = 'uuid' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'bundle_path'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'importer_version'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'applied_at'
       AND data_type = 'timestamp with time zone' AND is_nullable = 'NO'
       AND column_default LIKE '%now%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'applied_by'
       AND data_type = 'text' AND is_nullable = 'NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'pr_number'
       AND data_type = 'integer' AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'row_deltas'
       AND data_type = 'jsonb' AND is_nullable = 'NO'
       AND column_default LIKE '%jsonb%'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied'
       AND column_name = 'superseded_by'
       AND data_type = 'uuid' AND is_nullable = 'YES'
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: gus_bundles_applied does NOT have the expected shape';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: every column is present, with the expected type and nullability';
  END IF;

  -- 3. THE COLUMN COUNT IS EXACTLY WHAT IS EXPECTED. A column that was
  --    added by something else, or left over from an older shape, would
  --    not be caught by the per-column proof above -- that proof only
  --    says the expected columns ARE there, not that nothing ELSE is.
  IF (SELECT count(*) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'gus_bundles_applied') = 12 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the table has exactly the 12 expected columns';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the table does NOT have exactly the 12 expected columns';
  END IF;

  -- 4. `id` IS THE PRIMARY KEY. This is what makes one row per APPLY
  --    possible: the same content may be applied twice.
  IF EXISTS (
    SELECT 1
      FROM pg_constraint c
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

  -- 5. THE HASH FORMAT IS ENFORCED. Without the CHECK, a malformed
  --    hash would silently break the "same content" comparison.
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = v_table_oid
       AND c.contype = 'c'
       AND c.conname = 'gus_bundles_applied_sha256_format'
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the bundle_sha256 format is enforced';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the bundle_sha256 format is NOT enforced';
  END IF;

  -- 6. THE INDEXES ARE THE EXPECTED ONES, ON THIS TABLE.
  --
  --    `CREATE INDEX IF NOT EXISTS` skips creation when a relation of
  --    that NAME exists -- even on a DIFFERENT table. So the proof
  --    checks the index's own catalogue entry: it must be on THIS
  --    table, it must be a valid, non-partial btree, and it must key
  --    the expected column.
  IF NOT EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class ic ON ic.oid = i.indexrelid
     WHERE ic.relname = 'gus_bundles_applied_sha256_idx'
       AND i.indrelid = v_table_oid
       AND i.indisvalid AND i.indisready
       AND i.indpred IS NULL
       AND i.indnatts = 1
       AND (SELECT attname FROM pg_attribute
             WHERE attrelid = v_table_oid AND attnum = i.indkey[0]) = 'bundle_sha256'
  ) OR NOT EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class ic ON ic.oid = i.indexrelid
     WHERE ic.relname = 'gus_bundles_applied_bundle_key_idx'
       AND i.indrelid = v_table_oid
       AND i.indisvalid AND i.indisready
       AND i.indpred IS NULL
       AND i.indnatts = 1
       AND (SELECT attname FROM pg_attribute
             WHERE attrelid = v_table_oid AND attnum = i.indkey[0]) = 'bundle_key'
  ) OR NOT EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class ic ON ic.oid = i.indexrelid
     WHERE ic.relname = 'gus_bundles_applied_dish_slug_idx'
       AND i.indrelid = v_table_oid
       AND i.indisvalid AND i.indisready
       AND i.indpred IS NULL
       AND i.indnatts = 1
       AND (SELECT attname FROM pg_attribute
             WHERE attrelid = v_table_oid AND attnum = i.indkey[0]) = 'dish_slug'
  ) OR NOT EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class ic ON ic.oid = i.indexrelid
     WHERE ic.relname = 'gus_bundles_applied_current_idx'
       AND i.indrelid = v_table_oid
       AND i.indisvalid AND i.indisready
       AND i.indpred IS NOT NULL
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: one or more of the bundle ledger indexes is missing or wrong';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: all four indexes exist, on this table, with the expected keys';
  END IF;

  -- 7. THE TABLE HAS NO FOREIGN KEYS, NO TRIGGERS, NO RULES AND NO RLS.
  --    This is an audit trail written by the importer: it must not be
  --    able to affect any other table.
  --
  --    The foreign key check looks at BOTH directions. A foreign key ON
  --    this table has it as `conrelid`; a foreign key FROM another table
  --    TO this table has it as `confrelid`. Checking only `conrelid`
  --    would miss the second, which is the one that could constrain
  --    another table's writes.
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.contype = 'f'
       AND (c.conrelid = v_table_oid OR c.confrelid = v_table_oid)
  ) OR EXISTS (
    SELECT 1 FROM pg_trigger tg
     WHERE tg.tgrelid = v_table_oid AND NOT tg.tgisinternal
  ) OR EXISTS (
    SELECT 1 FROM pg_rewrite r
     WHERE r.ev_class = v_table_oid AND r.rulename <> '_RETURN'
  ) OR EXISTS (
    SELECT 1 FROM pg_class c
     WHERE c.oid = v_table_oid AND c.relrowsecurity
  ) THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the bundle ledger has a foreign key, trigger, rule or RLS';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the bundle ledger has no foreign keys, triggers, rules or RLS';
  END IF;

  -- 8. THE TABLE IS EMPTY, BUT ONLY IF THIS MIGRATION CREATED IT.
  --
  --    A bundle ledger with rows in it is CORRECT after the importer has
  --    run. The failure this proof catches is a bundle row written
  --    BEFORE the table was created -- which would mean the importer
  --    ran against a table that did not exist, and so would mean the
  --    ordering is wrong. That can only happen if we created the table
  --    now, in which case it must be empty.
  IF v_table_existed THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the table already existed -- its contents are the importer''s, not ours';
  ELSIF (SELECT count(*) FROM public.gus_bundles_applied) = 0 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the bundle ledger was created empty';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the bundle ledger was created NOT empty';
  END IF;

  -- 9. THE MIGRATION LEDGER IS UNTOUCHED. This migration writes no
  --    ledger row -- the apply procedure does that (Rule 1a) -- and it
  --    writes no domain row at all.
  --
  --    HOW THIS IS CHECKED, AND WHY IT IS NOT A TIME WINDOW
  --    -----------------------------------------------------
  --    The obvious check is "is there a ledger row for me, applied in
  --    the last minute?" -- but that is WRONG, and it WAS wrong here.
  --
  --    The apply procedure writes this migration's ledger row right
  --    after the migration commits. So a re-run of this migration a
  --    few seconds later finds that row, falls inside the window, and
  --    FAILS -- even though the migration wrote nothing. The window
  --    cannot tell "I wrote this row" from "the apply procedure wrote
  --    it a moment ago", and telling those apart is exactly what this
  --    check has to do.
  --
  --    The signal that CAN tell them apart is the LEDGER ROW COUNT.
  --    It was captured BEFORE this migration ran (in the temp context
  --    table) and is compared here. If this migration wrote a ledger
  --    row of its own, the count grew. If the apply procedure wrote one
  --    earlier, the count is UNCHANGED by this run -- and the row's
  --    presence is then reported, not treated as a failure.
  --
  --    So the migration is re-apply safe, which it has to be: it is
  --    idempotent by design, and the gate's dry run and the real apply
  --    are separate steps that may run close together.
  --
  --    The check has to be guarded on the ledger's EXISTENCE, not just
  --    short-circuited with an OR: a subquery that names a missing table
  --    is still PLANNED, and the plan fails before the OR is evaluated.
  --    So the table's presence is tested first, in its own statement.
  IF to_regclass('public.gus_migrations_applied') IS NULL THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: there is no migration ledger on this database, and this migration wrote none';
  ELSIF v_ledger_before >= 0
        AND (SELECT count(*) FROM public.gus_migrations_applied) > v_ledger_before THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: this migration wrote a ledger row -- Rule 1a forbids it';
  ELSIF EXISTS (
          SELECT 1 FROM public.gus_migrations_applied
           WHERE name = '0073_bundles_applied_ledger'
       ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the ledger already holds a row for this migration (written by the apply procedure); this run added none';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: this migration wrote no ledger row of its own';
  END IF;

  RAISE NOTICE 'BUNDLES_APPLIED_PROOFS: % passed, % failed', v_pass, v_fail;

  IF v_fail > 0 THEN
    RAISE EXCEPTION 'the bundle ledger proofs FAILED (% of %)', v_fail, v_pass + v_fail;
  END IF;
END;
$$;

-- ── 3. The end ───────────────────────────────────────────────────────────
--
-- There is NO 'INSERT INTO public.gus_migrations_applied' statement in this
-- file, and there must not be one. The apply procedure writes the ledger
-- row, with this file's checksum.
--
-- This migration creates one table and writes no rows. It is safe on the
-- live database, safe to re-run -- including after the importer has
-- written bundles into it -- and safe on a database built from the
-- committed chain.

COMMIT;
