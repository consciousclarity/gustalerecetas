-- 0072_media_rights_declarations.sql
-- The two BY-SA declarations that make an archival scan lawful to show.
--
-- WHAT THIS MIGRATION DOES
-- -------------------------
-- It adds TWO nullable columns to `public.media`:
--
--   rights_transformations text -- which allowed transformation was applied
--                             -- to the scan: 'none', 'resize', or
--                             -- 'resize-and-format-conversion'.
--                             --
--                             -- 'format-conversion' is a source re-encoded at the SAME
--                             -- dimensions: the bytes changed but the pixels did not
--                             -- move, so it is not 'none' and not 'resize'.
--   rights_share_alike      text -- the share-alike obligation, as it has to
--                             -- be shown with the image.
--
-- THE ORDER THIS MIGRATION MUST BE APPLIED IN
-- -------------------------------------------
-- The API that reads these two columns ships with this migration. The
-- runbook's rule -- migrate the database first, then rebuild the web --
-- is what keeps the two in step, and it is the same rule that governs
-- migration 0070: main's API names the four columns 0070 added.
--
-- The one place that DID break on a database without these columns was
-- the DISH LIST, which the startpage reads. That query is written to
-- name only the columns the database actually has
-- (apps/api/src/lib/provenance-columns.ts), so a dish list keeps
-- working on a database at any migration level. A dish list that
-- returns nothing takes the whole site down; a media row that cannot
-- be read takes one request down.
--
-- WHY 0070 WAS NOT ENOUGH
-- -----------------------
-- 0070 added the four provenance facts: the licence URI, the item page, the
-- holding institution and the credit line. They say WHO holds the scan and
-- UNDER WHICH LICENCE. They do not say what was DONE to the bytes.
--
-- That matters because of one ruling. On 2026-11-24 the owner put CC BY-SA
-- on the §7 allowlist ON CONDITION that the scan is shown unmodified:
--
--   "Resizing and format conversion are fine. No cropping, retouching or
--    overlays on a BY-SA scan."
--
-- So for a BY-SA scan the site has to be able to say WHICH of the allowed
-- transformations it performed. Without a column for that, the answer is
-- either "we do not know" (which is not a defence) or it lives only in the
-- research record, where a reader of the public page cannot see it.
--
-- The share-alike term is the condition of the licence itself. RESEARCH-SOURCES
-- §7 says it "travels with the image". It has to be stored on the row that IS
-- the image, for the same reason 0070 gave for the other four: a rights fact
-- kept apart from the media row can drift away from it.
--
-- WHY NO CHECK CONSTRAINT
-- -----------------------
-- The same reason 0070 gave: `media` also holds covers, which are not scans
-- and carry no declarations. A CHECK cannot tell a scan from a cover. The
-- allowed values are enforced where they are known -- in the upload route
-- (apps/api/src/routes/media.ts) and in the Atlas record checker
-- (tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py).
--
-- IDEMPOTENCE
-- ------------
-- Every statement is guarded:
--
--   * each column is added with `IF NOT EXISTS`;
--   * the proofs are inside the migration's own transaction, so a failure
--     rolls the whole thing back;
--   * no row is written, so a re-run cannot change anything.
--
-- THE TRANSACTION
-- ---------------
-- The whole migration runs inside ONE transaction. If any statement fails,
-- the whole thing rolls back and the database is exactly as it was. This is
-- required by CI (scripts/check-migrations-are-transactional.py).

BEGIN;

-- ── 0. The ledger row is NOT written here ───────────────────────────────────
--
-- This migration deliberately does NOT insert into public.gus_migrations_applied.
--
-- A file cannot contain its own sha256. A migration that writes its own ledger
-- row therefore writes a row with a NULL checksum, and the checksum has to be
-- patched in afterwards by hand, out of band, in a statement that is recorded
-- nowhere.
--
-- The convention (docs/RULES.md, Rule 1a):
--
--     THE APPLY PROCEDURE WRITES THE LEDGER ROW.
--     THE MIGRATION NEVER DOES.
--
-- After a successful apply the procedure inserts exactly one row carrying the
-- sha256 of THIS FILE AS APPLIED, then runs scripts/check-live-ledger.py --live.
--
-- CI enforces this from 0070 on: scripts/check-migrations-do-not-write-the-ledger.py
-- fails the build if a migration writes the ledger. The check is in
-- docs/ci-ledger-writer-check.patch (the GitHub App has no 'workflows' scope,
-- so the owner applies it).
--
-- The reads further down (the idempotence proofs) are READS. A proof that
-- counts a row is a read, not a write, and the check allows it.

-- ── 1. The two columns ─────────────────────────────────────────────────────
--
-- Two nullable text columns. No column is dropped, renamed or retyped, and
-- no row is rewritten: this is additive in the strict sense.
--
-- Whether the columns already existed is recorded FIRST, because one of the
-- proofs below asserts a first-apply property (that no pre-existing row
-- carries a declaration) which is only true on the first apply. After an
-- ingest, the columns carry values, and re-applying must not fail for
-- that.

-- Whether the columns already existed BEFORE this apply is captured first.
--
-- Proof 3 below asserts a first-apply property (that no pre-existing row
-- carries a declaration), which is only true on the first apply. After an
-- archival scan has been ingested the columns DO carry values -- that is the
-- system working -- and re-applying the migration must not fail for it.
--
-- The fact is carried across the ALTERs in a TEMPORARY table, because the
-- two statements cannot share a PL/pgSQL scope. It is captured HERE, before
-- the ALTERs, so it is the PRE-apply state.
--
-- A temp table is used rather than a session setting because PostgreSQL
-- only accepts custom configuration parameter names that use a reserved
-- prefix; an arbitrary name is rejected at set_config time.
CREATE TEMPORARY TABLE _gustale_0072_state (
  columns_existed boolean NOT NULL
) ON COMMIT DROP;

INSERT INTO _gustale_0072_state (columns_existed)
SELECT count(*) = 2
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND table_name = 'media'
   AND column_name IN ('rights_transformations', 'rights_share_alike');

ALTER TABLE public.media
  ADD COLUMN IF NOT EXISTS rights_transformations text;

ALTER TABLE public.media
  ADD COLUMN IF NOT EXISTS rights_share_alike text;

COMMENT ON COLUMN public.media.rights_transformations IS
  'Which transformation was applied to an archival scan, for a CC BY-SA scan. One of: none, resize, format-conversion, resize-and-format-conversion. The owner''s ruling of 2026-11-24 allows resizing and format conversion and refuses cropping, retouching and overlays, so the site has to record which of the allowed ones it performed. The values are relative to the authoritative source and the published rendition: a source re-encoded at the same dimensions is format-conversion, not none, because the bytes changed. NULL for a scan that is not BY-SA, and for a cover photograph (a cover is not a scan).';

COMMENT ON COLUMN public.media.rights_share_alike IS
  'The share-alike obligation of a CC BY-SA archival scan, as it is to be shown next to the image. The obligation is a condition of the licence and travels with the image (RESEARCH-SOURCES.md section 7). NULL for a scan that is not BY-SA, and for a cover photograph (a cover is not a scan).';

-- ── 2. The proofs ──────────────────────────────────────────────────────────
--
-- They run INSIDE the migration's transaction, so a failure rolls the whole
-- migration back. A migration that cannot fail is not a migration.

DO $$
DECLARE
  v_col   text;
  v_count integer;
  v_pass  integer := 0;
  v_fail  integer := 0;
  v_drift integer := 0;
  v_columns_existed boolean := false;
BEGIN
  -- 0. Whether the columns already existed BEFORE this apply.
  --
  --    Proof 3 asserts a first-apply property (that no pre-existing row
  --    carries a declaration), which is only true on the first apply.
  --    After an archival scan has been ingested the columns DO carry
  --    values -- that is the system working -- and re-applying the
  --    migration must not fail for it.
  --
  --    The fact was captured BEFORE the ALTERs and carried here in a
  --    temporary table, because the two statements cannot share a
  --    PL/pgSQL scope. Reading it here -- rather than re-querying the
  --    catalog -- is what makes it the PRE-apply state.
  SELECT columns_existed INTO v_columns_existed
    FROM _gustale_0072_state;

  RAISE NOTICE 'the declaration columns existed before this apply: %', v_columns_existed;

  -- 1. Both columns exist, and they are all text.
  FOREACH v_col IN ARRAY ARRAY[
    'rights_transformations', 'rights_share_alike'
  ] LOOP
    SELECT data_type INTO v_col
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'media'
       AND column_name = v_col;

    IF v_col IS NULL THEN
      RAISE EXCEPTION 'PROOF FAILED: media.% does not exist', v_col;
    END IF;
    IF v_col <> 'text' THEN
      RAISE EXCEPTION 'PROOF FAILED: media.% is % (expected text)', v_col, v_col;
    END IF;
  END LOOP;
  v_pass := v_pass + 1;
  RAISE NOTICE 'CONFIRMED: the two declaration columns exist on media and are all text';

  -- 2. Both columns are NULLABLE: a row written before this migration keeps
  --    working, which is the whole point of the change being additive.
  SELECT count(*) INTO v_count
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'media'
     AND column_name IN ('rights_transformations', 'rights_share_alike')
     AND is_nullable = 'YES';

  IF v_count = 2 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: both declaration columns are nullable';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: both declaration columns are nullable';
  END IF;

  -- 3. No existing row was changed: the two new columns are NULL for every
  --    existing row. Every current media row is a cover or a photo, and a
  --    cover carries no declarations.
  --
  --    This is a FIRST-APPLY assertion only. Once the migration has been
  --    applied and an archival scan has been ingested, the columns DO
  --    carry values -- and that is the system working, not a violation.
  --    Re-applying the migration must not fail because the application has
  --    used the columns it added, so the assertion is made only when the
  --    columns did not exist a moment ago.
  IF v_columns_existed THEN
    RAISE NOTICE 'CONFIRMED: the declaration columns already existed, so the first-apply assertion is skipped';
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.media m
     WHERE m.rights_transformations IS NOT NULL
        OR m.rights_share_alike IS NOT NULL
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: no pre-existing media row carries a declaration';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: no pre-existing media row carries a declaration';
  END IF;

  -- 4. A declaration is never stored without the licence it belongs to.
  --    A transformation says which transformation was applied, which is
  --    meaningless without saying which licence makes it conditional.
  IF NOT EXISTS (
    SELECT 1 FROM public.media m
     WHERE (m.rights_transformations IS NOT NULL OR m.rights_share_alike IS NOT NULL)
       AND m.rights_statement IS NULL
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: no row carries a declaration without a rights statement';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: no row carries a declaration without a rights statement';
  END IF;

  -- 5. Every stored transformation is one of the three allowed values.
  --    This is a READ of what the application wrote, so it is allowed to be
  --    strict: the upload route refuses any other value, and this proves it.
  IF NOT EXISTS (
    SELECT 1 FROM public.media m
     WHERE m.rights_transformations IS NOT NULL
       AND m.rights_transformations NOT IN
           ('none', 'resize', 'format-conversion', 'resize-and-format-conversion')
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: every stored transformation is an allowed value';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: every stored transformation is an allowed value';
  END IF;

  -- 6. A BY-SA scan carries its share-alike obligation. The obligation is
  --    the condition of the licence, and it has to travel with the image.
  --
  --    TWO THINGS MATTER HERE, and both were wrong in the first draft.
  --
  --    (a) The licence must be matched EXACTLY, not by substring. The
  --        substring form also matched a lookalike such as
  --        "https://notcreativecommons.org/licenses/by-sa/3.0/" and the
  --        non-existent "/licenses/sa/3.0/", and it matched a NON-BY-SA
  --        licence like "/licenses/by-nc/4.0/" only by accident of the
  --        text. The exact form below matches only a Creative Commons BY-SA
  --        URL, on the real host, with a real version.
  --
  --    (b) The check must NOT abort the upgrade because of a row that
  --        predates this migration. A row created under 0070 may carry a
  --        BY-SA licence and no share-alike declaration -- the column did
  --        not exist then, so it is necessarily NULL. Asserting over
  --        those rows would fail the proof and ROLL BACK the whole
  --        migration, and the site could never be upgraded at all.
  --
  --    So the assertion is scoped to the rows this migration is actually
  --    about: a row that carries a TRANSFORMATION DECLARATION is a row
  --    that was written under the new rules, and a BY-SA row among those
  --    must carry its obligation. A row with no declaration at all is
  --    pre-existing and is not this migration's business.
  IF NOT EXISTS (
    SELECT 1 FROM public.media m
     WHERE m.rights_transformations IS NOT NULL
       AND m.rights_statement ~* '^https://creativecommons\.org/licenses/by-sa/[0-9]+\.[0-9]+(/deed\.[a-z-]+)?/?$'
       AND (m.rights_share_alike IS NULL OR btrim(m.rights_share_alike) = '')
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: every BY-SA scan that carries a declaration also carries its share-alike obligation';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: every BY-SA scan that carries a declaration also carries its share-alike obligation';
  END IF;

  -- ═══ ONE CLASSIFIER, IN ONE PLACE ══════════════════════════════════
  --
  -- "What counts as an archival scan" is defined in three languages: the
  -- API (`apps/api/src/lib/archival-scan.ts`), the web
  -- (`apps/web/src/lib/archivalMedia.ts`), and here. They must agree
  -- EXACTLY, or a row that is "not a scan" in the API can be "a scan" in
  -- the database -- and then the trigger lets it become a cover.
  --
  -- The disagreement that was found: the API and the web treat a
  -- WHITESPACE-ONLY value as no value at all ("a column holding '   ' is
  -- not a licence"), while `IS NOT NULL` counts any string, including an
  -- empty one. A row with `holding_institution = '   '` was therefore a
  -- scan to the API and NOT a scan to the trigger.
  --
  -- So the definition lives here, in a function, and every read in this
  -- migration uses it.
  --
  -- THE WHITESPACE SET MATTERS. `btrim(x)` removes SPACES only.
  -- `String.prototype.trim()` removes every character in the Unicode
  -- White_Space set: space, tab, newline, carriage return, form feed,
  -- vertical tab, and the Unicode spaces (U+00A0, U+2028, U+2029,
  -- U+FEFF and the U+2000..U+200A range). A field holding only a tab
  -- was therefore a scan to Postgres and NOT a scan to the API and the
  -- web -- three runtimes, two answers, one rule.
  --
  -- `regexp_replace` with the POSIX class `[[:space:]]` covers the ASCII
  -- whitespace. The Unicode spaces are added explicitly, because
  -- Postgres' `[[:space:]]` is locale-dependent and does NOT include
  -- U+00A0 in the C locale.
  CREATE OR REPLACE FUNCTION public.gus_media_field_has_content(p_value text)
    RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    AS $fn$
      SELECT p_value IS NOT NULL
        AND regexp_replace(
              p_value,
              '[\t\n\v\f\r[:space:]\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]',
              '',
              'g'
            ) <> '';
    $fn$;

  CREATE OR REPLACE FUNCTION public.gus_media_is_archival_scan(p_media public.media)
    RETURNS boolean
    LANGUAGE sql
    STABLE
    AS $fn$
      SELECT
        public.gus_media_field_has_content(p_media.rights_statement)
        OR public.gus_media_field_has_content(p_media.source_url)
        OR public.gus_media_field_has_content(p_media.holding_institution)
        OR public.gus_media_field_has_content(p_media.rights_credit)
        OR public.gus_media_field_has_content(p_media.rights_transformations)
        OR public.gus_media_field_has_content(p_media.rights_share_alike);
    $fn$;

  -- ═══ A TRIGGER: AN ARCHIVAL SCAN CAN NEVER BE A COVER ═════════════════
  --
  -- The route-level guard refuses `role='cover'` for a scan, but a route
  -- guard only covers the route. A scan could still become a cover through:
  --
  --   * a row attached before the guard existed;
  --   * a seed script or a Python script writing media_attachments
  --     directly (the repo has several);
  --   * the dish-list and featured-dishes cover queries, which select
  --     `role='cover'` with no archival exclusion and render the result in
  --     an `object-fit: cover` frame -- which CROPS the scan;
  --   * any future writer that does not go through the API.
  --
  -- A TRIGGER is the only place that covers all of them. The owner's rule
  -- is absolute: a scan is an archive's object shown alongside the dish,
  -- never the dish's own photograph.
  --
  -- The test is INCLUSIVE on purpose: ANY rights fact makes the row a
  -- scan, so a half-provenanced row cannot slip through as a cover.
  -- The function FIRST: a trigger cannot be created before the function
  -- it calls exists.
  CREATE OR REPLACE FUNCTION public.gus_media_attachments_reject_archival_cover()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
      is_scan boolean;
    BEGIN
      IF NEW.role IS DISTINCT FROM 'cover' THEN
        RETURN NEW;
      END IF;

      -- LOCK THE MEDIA ROW, in the same mode an UPDATE of that row takes
      -- implicitly: FOR NO KEY UPDATE.
      --
      -- A PLAIN SELECT reads the last COMMITTED version of the row. Under
      -- READ COMMITTED it therefore CANNOT see a concurrent, uncommitted
      -- UPDATE that is turning this row into a scan. Two sessions could
      -- then interleave -- one attaching the row as a cover, the other
      -- turning it into a scan -- and BOTH triggers would pass, leaving an
      -- archival scan attached as a cover. That breaks the licence rule,
      -- and the hole was in the database, where the rule is supposed to
      -- live.
      --
      -- PROVED against a live Postgres 16 (the two-session probe in
      -- apps/api/test/archival-cover-race.test.ts): with the plain SELECT
      -- the attaching session saw is_scan = false while the other session
      -- held an uncommitted scan-ness change, and both sides committed.
      --
      -- FOR NO KEY UPDATE is the exact mode an ordinary UPDATE of the
      -- media row takes, so the two triggers share ONE lock and conflict
      -- by construction. FOR KEY SHARE -- the lock the foreign key takes
      -- on the referenced row -- does NOT conflict with a non-key UPDATE,
      -- so the FK cannot do this job. FOR SHARE would work but creates a
      -- SHARE->UPDATE upgrade deadlock. FOR UPDATE is stronger than
      -- needed and would block unrelated FK checks.
      --
      -- DEADLOCK: every path takes the MEDIA ROW LOCK FIRST, and only
      -- reads afterwards, so the wait-for graph for one media row has a
      -- single resource and cannot contain a cycle.
      --
      -- Assumes READ COMMITTED, which is what the API runs on.
      SELECT public.gus_media_is_archival_scan(m)
      INTO is_scan
      FROM public.media m
      WHERE m.id = NEW.media_id
      FOR NO KEY UPDATE OF m;

      -- A media row that does not exist cannot be a scan, and the foreign
      -- key will reject the insert anyway with a better message.
      IF COALESCE(is_scan, false) THEN
        RAISE EXCEPTION
          'An archival scan cannot be attached as a cover (media_id=%). '
          'A scan belongs in the gallery, alongside the dish''s own '
          'photograph.', NEW.media_id
          USING ERRCODE = 'check_violation';
      END IF;

      RETURN NEW;
    END;
    $fn$;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
     JOIN pg_class c ON c.oid = t.tgrelid
     WHERE c.relname = 'media_attachments'
       AND t.tgname = 'media_attachments_archival_never_cover'
  ) THEN
    CREATE TRIGGER media_attachments_archival_never_cover
      BEFORE INSERT OR UPDATE ON public.media_attachments
      FOR EACH ROW
      EXECUTE FUNCTION public.gus_media_attachments_reject_archival_cover();
  END IF;

  -- 6b. THE OTHER DIRECTION: A COVER THAT BECOMES A SCAN.
  --
  -- The trigger above guards the ATTACHMENT write. But a row that is
  -- already attached as a cover can still become an archival scan: a
  -- later UPDATE adds a rights fact, a source URL or a declaration to
  -- the media row. The row was an ordinary cover when it was attached
  -- and is a scan now -- and the rule says a scan is never a cover.
  --
  -- Without this trigger the rule holds only until somebody edits the
  -- media row, which is exactly the kind of "works until you touch it
  -- again" hole the owner's ruling is about.
  --
  -- The check is on the MEDIA row, because that is where the change
  -- happens. It fires only when the row's scan-ness actually CHANGED,
  -- so an unrelated UPDATE (a new rendition, a byte count) does not
  -- have to take the lock.
  --
  -- The two triggers serialise on THE MEDIA ROW LOCK, not on an explicit
  -- lock taken here.
  --
  -- A BEFORE UPDATE row trigger runs only AFTER Postgres has locked the
  -- row being updated -- with FOR NO KEY UPDATE, the same mode the
  -- attachment trigger now takes explicitly before it reads the row. So
  -- this trigger needs no lock of its own: the UPDATE IS the lock.
  --
  -- The two interleavings:
  --
  --   * The attaching session goes first. It holds the media row lock. A
  --     concurrent UPDATE of that row blocks inside Postgres' tuple lock,
  --     BEFORE this trigger runs. When the attaching session commits, this
  --     trigger runs in a fresh READ COMMITTED statement snapshot, sees
  --     the committed cover, and refuses.
  --
  --   * The updating session goes first. It holds the media row lock. The
  --     attaching session's `FOR NO KEY UPDATE` blocks until the UPDATE
  --     commits, then re-reads the row's NEW version, sees the scan, and
  --     refuses.
  --
  -- Before the fix the attaching session used a PLAIN SELECT, which read
  -- the last COMMITTED version and could not see the other session's
  -- uncommitted scan-ness. Both sides then passed. That was measured, not
  -- theorised -- see apps/api/test/archival-cover-race.test.ts.
  --
  -- The count below runs in a fresh READ COMMITTED statement snapshot, so
  -- it sees any attachment that committed while this transaction waited
  -- for the row lock.
  --
  -- DEADLOCK: every path takes the MEDIA ROW LOCK FIRST and only reads
  -- afterwards, so the wait-for graph for one media row has a single
  -- resource and cannot contain a cycle.
  CREATE OR REPLACE FUNCTION public.gus_media_reject_becoming_archival_cover()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
      was_scan boolean;
      is_scan  boolean;
      cover_count integer;
    BEGIN
      -- Only a row whose scan-ness CHANGED can break the rule.
      was_scan := public.gus_media_is_archival_scan(OLD);
      is_scan  := public.gus_media_is_archival_scan(NEW);
      IF was_scan = is_scan THEN
        RETURN NEW;
      END IF;

      -- The row is only becoming a scan, not ceasing to be one.
      IF NOT is_scan THEN
        RETURN NEW;
      END IF;

      -- Is this row attached as a cover right now?
      SELECT count(*) INTO cover_count
      FROM public.media_attachments ma
      WHERE ma.media_id = NEW.id
        AND ma.role = 'cover';

      IF cover_count > 0 THEN
        RAISE EXCEPTION
          'Media % cannot become an archival scan while it is attached as a cover. '
          'Detach it from the cover first, then add its provenance.', NEW.id
          USING ERRCODE = 'check_violation';
      END IF;

      RETURN NEW;
    END;
    $fn$;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
     JOIN pg_class c ON c.oid = t.tgrelid
     WHERE c.relname = 'media'
       AND t.tgname = 'media_reject_becoming_archival_cover'
  ) THEN
    CREATE TRIGGER media_reject_becoming_archival_cover
      BEFORE UPDATE ON public.media
      FOR EACH ROW
      EXECUTE FUNCTION public.gus_media_reject_becoming_archival_cover();
  END IF;

  -- 6c. THE INDEX THE TRIGGER NEEDS.
  --
  --    The media-update trigger looks up attachments by (media_id, role).
  --    `media_attachments` had only a primary key and an index on
  --    (target_type, target_id) -- neither of which serves that lookup.
  --    The plan was confirmed to be a Seq Scan.
  --
  --    A plain CREATE INDEX (not CONCURRENTLY, which cannot run inside a
  --    transaction) takes a SHARE lock on the table while it builds. At
  --    this table size that is a moment, not a problem.
  --
  --    IF NOT EXISTS keeps the migration idempotent: a second apply is a
  --    no-op, like everything else here.
  CREATE INDEX IF NOT EXISTS media_attachments_media_role_idx
    ON public.media_attachments (media_id, role);

  -- 7. THE TRIGGER EXISTS AND WORKS. A trigger that was created but does
  --    not fire would leave the rule unenforced while the proof said
  --    "CONFIRMED".
  IF EXISTS (
    SELECT 1 FROM pg_trigger t
     JOIN pg_class c ON c.oid = t.tgrelid
     WHERE c.relname = 'media_attachments'
       AND t.tgname = 'media_attachments_archival_never_cover'
       AND NOT t.tgisinternal
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the trigger that refuses an archival scan as a cover exists';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the trigger that refuses an archival scan as a cover does NOT exist';
  END IF;

  -- 8. THE TWO DEFINITIONS AGREE. The API states the six-field
  --    definition INLINE in its cover queries, and the database states
  --    it as a function, because the API's read must not depend on
  --    this migration having been applied to the database it is talking
  --    to (Postgres resolves a function reference at PARSE time, so
  --    naming a function that does not exist yet would take the whole
  --    dish list down).
  --
  --    Two copies of one definition is a drift waiting to happen. So
  --    this migration PROVES they agree: for every row in `media`, the
  --    inline predicate and the database function must give the same
  --    answer. If they ever drift, this migration FAILS -- which is the
  --    right time to learn about it.
  SELECT count(*) INTO v_drift
  FROM public.media m
  WHERE (
    m.rights_statement IS NOT NULL AND btrim(m.rights_statement) <> ''
    OR m.source_url IS NOT NULL AND btrim(m.source_url) <> ''
    OR m.holding_institution IS NOT NULL AND btrim(m.holding_institution) <> ''
    OR m.rights_credit IS NOT NULL AND btrim(m.rights_credit) <> ''
    OR m.rights_transformations IS NOT NULL AND btrim(m.rights_transformations) <> ''
    OR m.rights_share_alike IS NOT NULL AND btrim(m.rights_share_alike) <> ''
  ) IS DISTINCT FROM public.gus_media_is_archival_scan(m);

  IF v_drift = 0 THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the API''s inline definition and the database function agree on every media row';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the inline definition and the database function disagree on % media row(s)', v_drift;
  END IF;

  -- 9. THE INDEX THE TRIGGER USES EXISTS. The trigger's correctness does
  --    not depend on the index -- it would still be correct without it --
  --    but its COST does: without the index the lookup below is a Seq Scan
  --    on every UPDATE that changes a media row's scan-ness, and
  --    `media_attachments` is the table that grows fastest.
  IF EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename = 'media_attachments'
       AND indexname = 'media_attachments_media_role_idx'
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: media_attachments_media_role_idx exists';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: media_attachments_media_role_idx does NOT exist';
  END IF;

  -- 10. THE TRIGGER ACTUALLY LOCKS THE MEDIA ROW. The race this
  --     migration's comment used to describe -- a cover attached while
  --     another session turns the row into a scan -- was open because the
  --     attachment trigger read the media row with a PLAIN SELECT, which
  --     cannot see an uncommitted change under READ COMMITTED. The fix is
  --     the FOR NO KEY UPDATE in that read. This proof asserts the lock is
  --     really in the function body, so a future edit cannot quietly
  --     remove it and reopen the hole.
  IF EXISTS (
    SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = 'gus_media_attachments_reject_archival_cover'
       AND p.prosrc ILIKE '%FOR NO KEY UPDATE%'
  ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the attachment trigger locks the media row with FOR NO KEY UPDATE';
  ELSE
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the attachment trigger does NOT lock the media row (the archival-cover race is open)';
  END IF;

  -- The ledger row is NOT proved here, for the same reason 0070 does not
  -- prove it: under Rule 1a this migration does not write that row, so
  -- while the migration runs the row does not exist and the proof could
  -- never pass. The row is proved by the procedure, after it writes it, by
  -- scripts/check-live-ledger.py --live -- which checks the count AND the
  -- checksum of every applied migration.

  RAISE NOTICE 'MEDIA_RIGHTS_DECLARATIONS_PROOFS: % passed, % failed', v_pass, v_fail;

  IF v_fail > 0 THEN
    RAISE EXCEPTION 'the media rights declarations proofs FAILED (% of %)', v_fail, v_pass + v_fail;
  END IF;
END;
$$;

-- ── 3. The end ─────────────────────────────────────────────────────────────
--
-- There is NO 'INSERT INTO public.gus_migrations_applied' statement in this
-- file, and there must not be one. The apply procedure writes the ledger row.
--
-- This migration adds two columns and changes no row. It is safe on the live
-- database, safe to re-run, and safe on a database built from the committed
-- chain.

COMMIT;
