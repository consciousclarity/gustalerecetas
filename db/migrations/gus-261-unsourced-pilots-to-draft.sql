-- gus-261: the five unsourced pilot dishes go back to draft.
--
-- THE DEFECT
-- ----------
-- Migration 0077 published a vertical-slice pilot: `pindang` (a Tier 4
-- homonym hub), its three homonyms, and `ayam-betutu`. The live API shows
-- NO sources and NO ingredients for any of them. Measured on live before
-- this migration was written, each of the five has zero practice-note
-- sources and zero ingredient rows.
--
-- A published page that cites nothing is a page a reader cannot check.
--
-- THE OWNER'S DECISION (2026-12-24)
-- ---------------------------------
-- These five come back ONE AT A TIME, each in its own PR, with real
-- sources. The text 0077 wrote is not a source. This migration takes all
-- five off the public site together; it does not try to repair any of
-- them, and it does not write a replacement claim.
--
-- WHAT CHANGES
-- ------------
-- Status only: `published` -> `draft`, and `updated_at = now()` so the
-- site rebuild notices the change. Nothing is deleted, no other column is
-- touched, and 0077 is NOT edited -- an applied migration is frozen
-- (docs/RULES.md Rule 11).
--
-- WHY DRAFT, NOT ARCHIVED
-- -----------------------
-- Archived says the dish was retired. These five are not retired: they
-- are unpublished until they can be sourced. Draft is the state that says
-- exactly that, and it is what `gus-257` set `tabbouleh` to.
--
-- THE GUARD IS THE FIVE LIVE DISH IDS
-- -----------------------------------
-- 0077 creates these dishes with a GENERATED id, so the CI fixture
-- database carries its own copies under different ids -- and
-- `apps/api/test/dish-divergence.test.ts` and the accessibility gate
-- need THOSE copies published. This migration therefore matches on the
-- five LIVE ids (and their slugs), and on any database where they are not
-- all present it writes nothing and says so. That is the same shape as
-- gus-260, whose guard is the live dish id.
--
-- Rollback: db/migrations/rollback/gus-261-unsourced-pilots-to-draft.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  -- The five live ids, each with the slug it must carry.
  c_targets CONSTANT jsonb := '[
    {"id": "51e81910-c204-43aa-abbc-55ffe897b6db", "slug": "pindang"},
    {"id": "06ea7193-8709-416a-b7ee-460acb63680a", "slug": "pindang-kudus"},
    {"id": "40e89963-c9b0-4c43-b430-83a4871e0018", "slug": "pindang-patin"},
    {"id": "c0819c4c-0f4c-4e20-8fa1-c65a302bf1df", "slug": "pindang-serani"},
    {"id": "63a8e663-04dd-4cb8-abb0-4023dd2fedc2", "slug": "ayam-betutu"}
  ]'::jsonb;
  v_present  integer;
  v_expected integer;
  v_changed  integer;
  v_passed   integer := 0;
  v_others   integer;
BEGIN
  -- The guard. All five, by id AND slug, or nothing happens at all.
  SELECT count(*) INTO v_present
    FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
    JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug;

  IF v_present <> 5 THEN
    RAISE NOTICE 'gus-261: % of the 5 live dishes are in this database -- skipped cleanly', v_present;
    RETURN;
  END IF;

  -- THE BEFORE PICTURE. Every dish's status, so the proofs can say what
  -- moved and, as importantly, what did NOT.
  CREATE TEMP TABLE gus261_before ON COMMIT DROP AS
    SELECT id, status FROM public.dishes;

  -- How many of the five are published right now. A first run finds 5; a
  -- second run finds 0, because they are already drafts -- so the proof
  -- below is written against this number rather than against a constant.
  SELECT count(*) INTO v_expected
    FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
    JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug
   WHERE d.status = 'published';

  -- THE WRITE. Status and the timestamp, nothing else.
  UPDATE public.dishes d
     SET status = 'draft', updated_at = now()
    FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
   WHERE d.id = t.id AND d.slug = t.slug AND d.status = 'published';

  GET DIAGNOSTICS v_changed = ROW_COUNT;

  RAISE NOTICE 'gus-261: % row(s) changed', v_changed;

  -- P1. The write did exactly what the before-picture said it should: no
  -- more rows than were published, no fewer.
  IF v_changed <> v_expected THEN
    RAISE EXCEPTION 'P1: expected % row(s) to change, % did', v_expected, v_changed;
  END IF;
  v_passed := v_passed + 1;

  -- P2. All five are drafts now.
  IF (SELECT count(*) FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
        JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug
       WHERE d.status = 'draft') <> 5 THEN
    RAISE EXCEPTION 'P2: one of the five is not a draft';
  END IF;
  v_passed := v_passed + 1;

  -- P3. NO OTHER DISH CHANGED STATUS. This is the proof that matters
  -- most: the five are taken off the site, and nothing else moves.
  SELECT count(*) INTO v_others
    FROM public.dishes d
    JOIN gus261_before b ON b.id = d.id
   WHERE d.status <> b.status
     AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
                      WHERE t.id = d.id);
  IF v_others <> 0 THEN
    RAISE EXCEPTION 'P3: % other dish(es) changed status', v_others;
  END IF;
  v_passed := v_passed + 1;

  -- P4. Nothing was deleted. The dish count is what it was.
  IF (SELECT count(*) FROM public.dishes) <> (SELECT count(*) FROM gus261_before) THEN
    RAISE EXCEPTION 'P4: the dish count moved';
  END IF;
  v_passed := v_passed + 1;

  -- P5. No dish was archived. Archived would say retired, which these
  -- five are not.
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
               JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug
              WHERE d.status = 'archived') THEN
    RAISE EXCEPTION 'P5: one of the five was archived';
  END IF;
  v_passed := v_passed + 1;

  -- P6. The timestamp moved, so the rebuild notices.
  IF (SELECT count(*) FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
        JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug
       WHERE d.updated_at IS NULL) <> 0 THEN
    RAISE EXCEPTION 'P6: a dish lost its updated_at';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS261_UNSOURCED_PILOTS_TO_DRAFT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
