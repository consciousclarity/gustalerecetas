-- Rollback of gus-261. Puts the five dishes back to published.
--
-- This restores an UNSOURCED state: the five have no sources and no
-- ingredients on live, which is why they were taken off the site. Use it
-- only to undo a faulty apply.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_targets CONSTANT jsonb := '[
    {"id": "51e81910-c204-43aa-abbc-55ffe897b6db", "slug": "pindang"},
    {"id": "06ea7193-8709-416a-b7ee-460acb63680a", "slug": "pindang-kudus"},
    {"id": "40e89963-c9b0-4c43-b430-83a4871e0018", "slug": "pindang-patin"},
    {"id": "c0819c4c-0f4c-4e20-8fa1-c65a302bf1df", "slug": "pindang-serani"},
    {"id": "63a8e663-04dd-4cb8-abb0-4023dd2fedc2", "slug": "ayam-betutu"}
  ]'::jsonb;
  v_present integer;
  v_changed integer;
BEGIN
  SELECT count(*) INTO v_present
    FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
    JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug;

  IF v_present <> 5 THEN
    RAISE NOTICE 'gus-261 rollback: % of the 5 live dishes are in this database -- skipped cleanly', v_present;
    RETURN;
  END IF;

  UPDATE public.dishes d
     SET status = 'published', updated_at = now()
    FROM jsonb_to_recordset(c_targets) AS t(id uuid, slug text)
   WHERE d.id = t.id AND d.slug = t.slug AND d.status = 'draft';

  GET DIAGNOSTICS v_changed = ROW_COUNT;

  RAISE NOTICE 'gus-261 rollback: % row(s) restored to published', v_changed;
END $$;

COMMIT;
