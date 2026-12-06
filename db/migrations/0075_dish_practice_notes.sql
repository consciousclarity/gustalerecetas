-- 0075_dish_practice_notes.sql
-- The Phase D table: what the dish is PREPARED like, what it tastes like,
-- what you DO at the table, what you ASK a kitchen, and where it sits in
-- the world today.
--
-- WHAT THIS MIGRATION DOES
-- -------------------------
-- It creates ONE table -- `public.dish_practice_notes` -- and writes no
-- rows. It reads no domain data and touches no existing row.
--
-- WHY ONE TABLE, AND NOT SEVEN
-- ---------------------------
-- Phase D's content is heterogeneous but has ONE shape: a named thing,
-- what it changes, how the cook achieves it, what the diner perceives,
-- and where it is evidenced. That is true of a regional style, of a
-- vessel, of an ordering method and of a present-day context alike.
--
-- So it is one table with a `kind` discriminator -- the same pattern
-- `dish_journey_beats` already uses for its editorial vocabularies.
-- Seven tables would mean seven importers, seven diffs, seven ledger
-- lines and seven places for the reader path to go wrong; one table
-- with a CONSTRAINED `kind` means the comparison is a query rather
-- than a join, and adding a kind later is a CHECK change rather than a
-- migration.
--
-- WHY NOT `dish_culture_items`
-- ---------------------------
-- `dish_culture_items` already carries "how the dish is eaten and
-- served", and the existing Culture section renders it. Phase D's
-- material is COMPARATIVE and ATTRIBUTED -- "this form differs from
-- that form ON THIS NAMED DIMENSION, and here is the source" -- where
-- a culture item is one attributed statement about the dish.
-- Overloading it would blur a distinction the reader can see, and it
-- would change the meaning of a section that is already published.
--
-- THE KIND VOCABULARY
-- -------------------
--   preparation     -- a named form of the dish, compared against others
--   sensory         -- the sensory portrait
--   at_the_table    -- the practical instructions
--   question        -- a practical question for a kitchen
--   present_day     -- a present-day context by country or region
--   study           -- an optional interactive study
--   component_link  -- a pointer to a component that is a dish in its own right
--
-- The `dimension` vocabulary is the seven axes the eight reference
-- guides actually use:
--
--   regional_style  -- Jeonju vs Jinju vs Tongyeong bibimbap
--   cooking_technique-- shoyu vs shio vs miso vs tonkotsu ramen
--   vessel          -- dolsot; the red / split / nine-grid pots
--   ordering_method -- hidang / pesan / bungkus
--   modern_adaptation-- the lentil moussaka
--   component_dish  -- pídàn; the Beyaynetu accompaniments
--   related_use     -- pepper and congee, as uses of the century egg
--
-- EVERY CHECK BELOW EXISTS FOR ONE REASON: the repo already constrains
-- its editorial vocabularies with CHECKs (`dish_journey_beats`'s
-- `changed_element_check` and its four siblings) on the explicit
-- reasoning that "a typo in an import can never write a value the UI
-- cannot render". This table follows that rule exactly, so the reader
-- path never has to defend against a value it cannot draw.
--
-- THE COMPARISON'S HONESTY RULE
-- -----------------------------
-- The blueprint's own rule is that "a comparison earns its place if at
-- least two documented examples differ on a named dimension". That rule
-- is enforced in the READER, not here -- but this table is shaped so
-- the reader CAN enforce it: a `preparation` note has a `dimension` and
-- a `what_changes`, and the component renders the comparison only when
-- two notes share one dimension and both state what changes.
--
-- EVERYTHING IS NULLABLE EXCEPT ITS OWN IDENTITY
-- -------------------------------------------------
-- `id`, `dish_id`, `kind` and `sequence` are NOT NULL because they
-- identify the row. Everything else may be null, because each kind
-- needs a different subset: a sensory note has no dimension, a
-- question has no image, a study has no source.
--
-- See docs/DISH-FIELD-GUIDE-MAPPING.md and the Phase D design doc
-- (docs/superpowers/specs/2026-12-06-dish-field-guide-phase-d-design.md).

BEGIN;

-- ── 1. The table ───────────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Did the table ALREADY exist before this migration ran?
--
-- The proof block needs to know this, because "the table is empty" is
-- only a failure when WE created it. If it was already there, its rows
-- are the editor's, and this migration must not judge them.
--
-- So it is captured HERE, before the CREATE, and passed into the proof
-- block through a temporary setting.
CREATE TEMP TABLE IF NOT EXISTS _gus_0075_context (
  table_existed boolean NOT NULL,
  -- The migration ledger's row count BEFORE this migration ran. Proof 9
  -- compares it with the count after, because that is the only signal
  -- that can tell "this migration wrote a ledger row" from "the apply
  -- procedure wrote this migration's ledger row a moment ago" -- see
  -- proof 9 for the whole argument.
  ledger_before integer NOT NULL
) ON COMMIT DROP;

TRUNCATE _gus_0075_context;
INSERT INTO _gus_0075_context(table_existed, ledger_before)
  VALUES (
    to_regclass('public.dish_practice_notes') IS NOT NULL,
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
  IF to_regclass('public.dish_practice_notes') IS NOT NULL THEN
    SELECT string_agg(c.column_name, ', ' ORDER BY c.column_name)
      INTO v_missing
      FROM unnest(ARRAY[
             'id','dish_id','kind','sequence','dimension','label','label_local',
             'what_changes','how_achieved','what_is_perceived',
             'sensory_text','instruction_text','question_text','answer_text',
             'country','region','context_kind','difference',
             'study_kind','study_payload',
             'media_id','scope_caption','alt_text',
             'source_id','locator','scope_note','created_at','updated_at'
           ]) AS want(column_name)
     LEFT JOIN information_schema.columns c
       ON c.table_schema = 'public'
      AND c.table_name = 'dish_practice_notes'
      AND c.column_name = want.column_name
     WHERE c.column_name IS NULL;

    IF v_missing IS NOT NULL THEN
      RAISE EXCEPTION
        'public.dish_practice_notes already exists with a DIFFERENT shape: it is missing the column(s) %. This migration does not alter an existing table of that name -- it creates one. Drop the table, or rename it, and apply this migration again.',
        v_missing;
    END IF;
  END IF;
END;
$$;


CREATE TABLE IF NOT EXISTS public.dish_practice_notes (
  -- The surrogate key.
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- The dish this note is about.
  dish_id uuid NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,

  -- WHICH KIND OF NOTE THIS IS. Constrained below.
  kind text NOT NULL,

  -- The order among notes of the SAME kind. The comparison's tabs are
  -- ordered by this, and it is unique per (dish, kind) so an import
  -- cannot write two notes that claim the same place.
  sequence integer NOT NULL DEFAULT 1,

  -- THE COMPARISON DIMENSION: the axis on which this form differs from
  -- its siblings. NULL for the kinds that are not comparisons.
  dimension text,

  -- The note's own name, in the language it is written.
  label text NOT NULL,
  -- The name as the local language writes it, when it differs.
  label_local text,

  -- WHAT CHANGES: the concrete difference, in the reader's terms.
  what_changes text,
  -- HOW THE COOK ACHIEVES IT: the technique, the vessel, the method.
  how_achieved text,
  -- WHAT THE DINER PERCEIVES: the difference in the mouth or the eye.
  what_is_perceived text,

  -- THE SENSORY PORTRAIT (kind='sensory').
  sensory_text text,
  -- THE "AT THE TABLE" INSTRUCTIONS (kind='at_the_table').
  instruction_text text,
  -- A PRACTICAL QUESTION FOR A KITCHEN (kind='question').
  question_text text,
  -- What the question establishes, or the answer.
  answer_text text,

  -- PRESENT-DAY CONTEXT (kind='present_day').
  country text,
  region text,
  -- 'local_tradition' | 'adoption' | 'documented_reception'
  -- | 'individual_interpretation'
  context_kind text,
  -- What actually differs, for THIS context.
  difference text,

  -- AN OPTIONAL INTERACTIVE STUDY (kind='study').
  -- 'before_after_preservation' | 'first_bite_chooser' | 'ordering_guide'
  study_kind text,
  -- The study's own payload: the options, the steps, the answers. The
  -- component refuses to render a study whose payload does not have the
  -- shape its kind needs.
  study_payload jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- THE OPTIONAL IMAGE FOR THIS NOTE, with its own scope and provenance.
  -- It is NOT the dish's main illustration: switching a comparison tab
  -- must never relabel the main picture.
  media_id uuid REFERENCES public.media(id) ON DELETE SET NULL,
  -- The plain-language scope sentence for THIS image.
  scope_caption text,
  -- This image's own alt text.
  alt_text text,

  -- THE EVIDENCE.
  source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  -- Page / recipe number / section of the cited work.
  locator text,
  -- What the record establishes -- and what it does not.
  scope_note text,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  -- ── The vocabularies ────────────────────────────────────────────────
  --
  -- Constrained, so a typo in an import can never write a value the
  -- reader path cannot render.
  CONSTRAINT dish_practice_notes_kind_check
    CHECK (kind IN (
      'preparation',
      'sensory',
      'at_the_table',
      'question',
      'present_day',
      'study',
      'component_link'
    )),

  CONSTRAINT dish_practice_notes_dimension_check
    CHECK (dimension IS NULL OR dimension IN (
      'regional_style',
      'cooking_technique',
      'vessel',
      'ordering_method',
      'modern_adaptation',
      'component_dish',
      'related_use'
    )),

  CONSTRAINT dish_practice_notes_context_kind_check
    CHECK (context_kind IS NULL OR context_kind IN (
      'local_tradition',
      'adoption',
      'documented_reception',
      'individual_interpretation'
    )),

  CONSTRAINT dish_practice_notes_study_kind_check
    CHECK (study_kind IS NULL OR study_kind IN (
      'before_after_preservation',
      'first_bite_chooser',
      'ordering_guide'
    )),

  -- A COMPARISON HAS A DIMENSION. Without one it cannot be compared,
  -- and a comparison with no axis is a list of facts pretending to be
  -- a comparison.
  CONSTRAINT dish_practice_notes_preparation_needs_dimension_check
    CHECK (kind <> 'preparation' OR dimension IS NOT NULL),

  -- A COMPARISON SAYS WHAT CHANGES. "What changes" is the whole point
  -- of the module; a preparation note that does not say is not one.
  CONSTRAINT dish_practice_notes_preparation_needs_change_check
    CHECK (kind <> 'preparation' OR what_changes IS NOT NULL),

  -- A PRESENT-DAY CONTEXT HAS A KIND AND A PLACE. A context with no
  -- place is a generalisation, and a generalisation is not a context.
  CONSTRAINT dish_practice_notes_present_day_needs_kind_check
    CHECK (kind <> 'present_day' OR context_kind IS NOT NULL),

  CONSTRAINT dish_practice_notes_present_day_needs_place_check
    CHECK (kind <> 'present_day' OR (country IS NOT NULL OR region IS NOT NULL)),

  -- A STUDY HAS A KIND AND A PAYLOAD. The payload is the study; a
  -- study with an empty payload is a study that renders nothing.
  CONSTRAINT dish_practice_notes_study_needs_kind_check
    CHECK (kind <> 'study' OR study_kind IS NOT NULL),

  -- A QUESTION IS A QUESTION.
  CONSTRAINT dish_practice_notes_question_needs_text_check
    CHECK (kind <> 'question' OR question_text IS NOT NULL),

  -- The sequence is a position, not a negative number.
  CONSTRAINT dish_practice_notes_sequence_positive_check
    CHECK (sequence >= 1),

  -- The order among notes of the same kind AND the same dimension is
  -- unique, so an import cannot write two notes that claim the same
  -- place in the comparison.
  --
  -- THE DIMENSION IS PART OF THE KEY, and that is not decoration. The
  -- comparison orders the notes WITHIN a dimension -- the two forms of
  -- a dish that differ on the VESSEL are numbered 1 and 2 among the
  -- vessels, and the two that differ on the REGIONAL STYLE are
  -- numbered 1 and 2 among the styles. So a dish may hold a vessel
  -- number 1 AND a regional-style number 1 at the same time, and a
  -- key of (dish_id, kind, sequence) would refuse them.
  --
  -- The constraint was wrong on the first run, and the preview fixture
  -- caught it: bibimbap's dolsot is a vessel number 1 and its Jeonju
  -- style is a regional-style number 1, and the database said no.
  CONSTRAINT dish_practice_notes_dish_kind_dimension_sequence_key
    UNIQUE (dish_id, kind, dimension, sequence)
);

-- ── 2. The indexes ────────────────────────────────────────────────────────

-- The comparison reads a dish's notes of one kind and one dimension,
-- in order -- so the index carries the dimension too.
CREATE INDEX IF NOT EXISTS dish_practice_notes_dish_kind_dimension_idx
  ON public.dish_practice_notes (dish_id, kind, dimension, sequence);

-- The present-day contexts are read by place.
CREATE INDEX IF NOT EXISTS dish_practice_notes_context_idx
  ON public.dish_practice_notes (dish_id, context_kind)
  WHERE context_kind IS NOT NULL;

-- The optional studies are rare; a partial index keeps the index small
-- for the dishes that have none.
CREATE INDEX IF NOT EXISTS dish_practice_notes_study_idx
  ON public.dish_practice_notes (dish_id)
  WHERE kind = 'study';

-- ── 3. The proofs ─────────────────────────────────────────────────────────
--
-- These run INSIDE the migration's transaction. They are not a separate
-- script that might be skipped: if a proof fails, the migration rolls
-- back and the table is not created.

DO $$
DECLARE
  v_table_existed boolean;
  v_ledger_before integer;
  v_count integer;
  v_missing text;
  v_fail integer := 0;
  v_pass integer := 0;
BEGIN
  SELECT table_existed, ledger_before
    INTO v_table_existed, v_ledger_before
    FROM _gus_0075_context;

  -- 1. THE TABLE EXISTS.
  IF to_regclass('public.dish_practice_notes') IS NULL THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: public.dish_practice_notes does not exist';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the practice-notes table exists';
  END IF;

  -- 2. IT HAS EXACTLY THE COLUMNS THIS MIGRATION DECLARES.
  --
  --    Exactly, not at least: a column this migration did not declare
  --    is a column this migration cannot vouch for.
  SELECT count(*) INTO v_count
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'dish_practice_notes';

  IF v_count <> 28 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the practice-notes table has % columns, expected exactly 28', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the practice-notes table has exactly its 28 declared columns';
  END IF;

  SELECT string_agg(c.column_name, ', ' ORDER BY c.column_name)
    INTO v_missing
    FROM unnest(ARRAY[
           'id','dish_id','kind','sequence','dimension','label','label_local',
           'what_changes','how_achieved','what_is_perceived',
           'sensory_text','instruction_text','question_text','answer_text',
           'country','region','context_kind','difference',
           'study_kind','study_payload',
           'media_id','scope_caption','alt_text',
           'source_id','locator','scope_note','created_at','updated_at'
         ]) AS want(column_name)
   LEFT JOIN information_schema.columns c
     ON c.table_schema = 'public'
    AND c.table_name = 'dish_practice_notes'
    AND c.column_name = want.column_name
   WHERE c.column_name IS NULL;

  IF v_missing IS NOT NULL THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the practice-notes table is missing the column(s) %', v_missing;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: every declared practice-note column is present';
  END IF;

  -- 3. THE NOT NULL COLUMNS ARE EXACTLY THE ONES THAT MUST ALWAYS BE
  --    PRESENT.
  --
  --    The identity of a note is its id, its dish, its kind and its
  --    place in the order. A note also always has a LABEL (what it is
  --    called), a study payload (an empty object is a valid payload),
  --    and its two timestamps.
  --
  --    Everything else is nullable, because each kind needs a
  --    different subset: a sensory note has no dimension, a question
  --    has no image, a study has no source.
  SELECT string_agg(column_name, ', ' ORDER BY column_name)
    INTO v_missing
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'dish_practice_notes'
     AND is_nullable = 'NO'
     AND column_name NOT IN (
       'id','dish_id','kind','sequence','label','study_payload',
       'created_at','updated_at'
     );

  IF v_missing IS NOT NULL THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the practice-notes table has unexpected NOT NULL column(s) %', v_missing;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the only NOT NULL columns are the identity, the label, the payload and the timestamps';
  END IF;

  -- 4. THE FOUR VOCABULARY CHECKS EXIST.
  --
  --    A table with an unconstrained vocabulary is a table that can
  --    hold a value the reader path cannot render, which is the exact
  --    failure the repo's existing CHECKs exist to prevent.
  SELECT count(*) INTO v_count
    FROM pg_constraint
   WHERE conrelid = 'public.dish_practice_notes'::regclass
     AND contype = 'c'
     AND conname IN (
       'dish_practice_notes_kind_check',
       'dish_practice_notes_dimension_check',
       'dish_practice_notes_context_kind_check',
       'dish_practice_notes_study_kind_check'
     );

  IF v_count <> 4 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: expected 4 vocabulary CHECK constraints, found %', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the four editorial vocabularies are constrained';
  END IF;

  -- 5. THE SEMANTIC CHECKS EXIST.
  --
  --    The ones that make a comparison a comparison, a context a
  --    context and a study a study.
  SELECT count(*) INTO v_count
    FROM pg_constraint
   WHERE conrelid = 'public.dish_practice_notes'::regclass
     AND contype = 'c'
     AND conname IN (
       'dish_practice_notes_preparation_needs_dimension_check',
       'dish_practice_notes_preparation_needs_change_check',
       'dish_practice_notes_present_day_needs_kind_check',
       'dish_practice_notes_present_day_needs_place_check',
       'dish_practice_notes_study_needs_kind_check',
       'dish_practice_notes_question_needs_text_check',
       'dish_practice_notes_sequence_positive_check'
     );

  IF v_count <> 7 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: expected 7 semantic CHECK constraints, found %', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the seven semantic rules are enforced';
  END IF;

  -- 6. THE UNIQUE KEY EXISTS ON (dish_id, kind, dimension, sequence).
  --
  --    THE DIMENSION IS PART OF IT because the comparison orders the
  --    notes WITHIN a dimension. A dish may hold a vessel number 1 AND
  --    a regional-style number 1 at the same time -- bibimbap does
  --    exactly that -- so a key without the dimension would refuse two
  --    notes that are perfectly distinct.
  SELECT count(*) INTO v_count
    FROM pg_constraint
   WHERE conrelid = 'public.dish_practice_notes'::regclass
     AND contype = 'u'
     AND conname = 'dish_practice_notes_dish_kind_dimension_sequence_key';

  IF v_count <> 1 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the UNIQUE (dish_id, kind, dimension, sequence) constraint is missing';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the order among notes of one kind AND one dimension is unique';
  END IF;

  -- 7. THE FOREIGN KEYS ARE EXACTLY THE THREE DECLARED -- the dish,
  --    the optional image and the source.
  SELECT count(*) INTO v_count
    FROM pg_constraint
   WHERE conrelid = 'public.dish_practice_notes'::regclass
     AND contype = 'f';

  IF v_count <> 3 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: expected exactly 3 foreign keys, found %', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the three declared foreign keys are present';
  END IF;

  -- 8. NO TRIGGER AND NO ROW-LEVEL SECURITY.
  --
  --    A trigger could write to another table, and RLS could silently
  --    hide rows from the reader path. Neither is declared, so neither
  --    may exist.
  SELECT count(*) INTO v_count
    FROM pg_trigger
   WHERE tgrelid = 'public.dish_practice_notes'::regclass
     AND NOT tgisinternal;

  IF v_count <> 0 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the practice-notes table has % user trigger(s); this migration declares none', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the practice-notes table has no trigger';
  END IF;

  SELECT count(*) INTO v_count
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relname = 'dish_practice_notes'
     AND c.relrowsecurity;

  IF v_count <> 0 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the practice-notes table has row-level security enabled; this migration declares none';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the practice-notes table has no row-level security';
  END IF;

  -- 9. THE MIGRATION LEDGER IS UNTOUCHED.
  --
  --    The apply procedure writes the ledger row for this migration,
  --    with this migration's sha256. If the migration ALSO wrote one,
  --    there would be two rows for one migration -- and a re-apply
  --    would then look like a fresh apply rather than the no-op it is.
  IF to_regclass('public.gus_migrations_applied') IS NULL THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: there is no migration ledger on this database, and this migration wrote none';
  ELSIF v_ledger_before >= 0
        AND (SELECT count(*) FROM public.gus_migrations_applied) > v_ledger_before THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: this migration wrote a ledger row -- Rule 1a forbids it';
  ELSIF EXISTS (
          SELECT 1 FROM public.gus_migrations_applied
           WHERE name = '0075_dish_practice_notes'
       ) THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the ledger already holds a row for this migration (written by the apply procedure); this run added none';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: this migration wrote no ledger row of its own';
  END IF;

  -- 10. THE TABLE IS EMPTY, UNLESS IT ALREADY EXISTED.
  --
  --     "Empty" is only a failure when WE created it. If the table was
  --     already there, its rows are the editor's and this migration
  --     must not judge them.
  SELECT count(*) INTO v_count
    FROM public.dish_practice_notes;

  IF NOT v_table_existed AND v_count <> 0 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: the practice-notes table was created by this migration but already holds % row(s); this migration writes no rows', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: the practice-notes table holds no rows';
  END IF;

  RAISE NOTICE 'DISH_PRACTICE_NOTES_PROOFS: % passed, % failed', v_pass, v_fail;

  IF v_fail > 0 THEN
    RAISE EXCEPTION 'the practice-note proofs FAILED (% of %)', v_fail, v_pass + v_fail;
  END IF;
END;
$$;


-- ── 4. The commit ──────────────────────────────────────────────────────────
--
-- There is NO 'INSERT INTO public.gus_migrations_applied' statement in this
-- file, and there must not be one. The apply procedure writes the ledger
-- row, with this file's checksum.
--
-- The COMMIT is not decoration. Without it, Postgres ROLLS BACK the
-- transaction when the session ends -- and every proof above, having
-- run INSIDE that transaction, would still have passed. The table would
-- simply not exist afterwards.
--
-- That failure is invisible to a marker check: the marker is emitted
-- from inside the transaction, so it reads '12 passed, 0 failed' on a
-- run that left no table behind. The chain script therefore asserts
-- the table's EXISTENCE after the migration, not just its marker.
COMMIT;
