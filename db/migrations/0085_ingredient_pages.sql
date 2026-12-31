-- 0085_ingredient_pages.sql
-- The researched page of an ingredient: what it is, its names, how it is
-- used, and the journey the travel map draws.
--
-- WHAT THIS MIGRATION DOES
-- ------------------------
-- It creates ONE table -- `public.ingredient_pages` -- and writes no rows.
-- It touches no existing row. (0084 belongs to another pull request.)
--
-- WHY ONE JSON DOCUMENT
-- ---------------------
-- A page is researched, checked, replaced and shown as a whole, and
-- nothing in it is searched or joined. Its shape is the contract in
-- `apps/api/src/lib/ingredient-page-schema.ts`; a document that does not match is
-- refused by the importer and again by the API. The CHECKs below hold the
-- part the database can hold.
--
-- WHERE THE JOURNEY COMES FROM
-- ----------------------------
-- From sources about the ingredient itself. No step is ever taken from a
-- dish that uses it (docs/design/PAGES.md, "Ingredient").
--
-- The picture is not here: `ingredients.image_id` already points at `media`.
--
-- No ledger row is written here (docs/RULES.md Rule 1a).
-- Rollback: db/migrations/rollback/0085_ingredient_pages.down.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public.ingredient_pages (
  ingredient_id uuid NOT NULL,
  content jsonb NOT NULL,
  checked_on date NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ingredient_pages_pkey PRIMARY KEY (ingredient_id),
  CONSTRAINT ingredient_pages_ingredient_id_fkey
    FOREIGN KEY (ingredient_id) REFERENCES public.ingredients (id) ON DELETE CASCADE,
  CONSTRAINT ingredient_pages_content_check
    CHECK (
      jsonb_typeof(content) = 'object'
      AND content ? 'short'
      AND jsonb_typeof(content -> 'journey' -> 'steps') IS NOT DISTINCT FROM 'array'
      AND jsonb_typeof(content -> 'sources') IS NOT DISTINCT FROM 'array'
    )
);

COMMENT ON TABLE public.ingredient_pages IS
  'The researched page of an ingredient, as one checked document. Shape: apps/api/src/lib/ingredient-page-schema.ts';
COMMENT ON COLUMN public.ingredient_pages.checked_on IS
  'The day of the second reading. A page without one does not go live.';

-- ── The proofs ─────────────────────────────────────────────────────────
DO $$
DECLARE
  v_passed integer := 0;
  v_columns text;
  v_id uuid;
  v_refused boolean;
BEGIN
  -- P1: exactly these columns.
  SELECT string_agg(column_name, ',' ORDER BY column_name)
    INTO v_columns
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'ingredient_pages';
  IF v_columns IS DISTINCT FROM 'checked_on,content,ingredient_id,updated_at' THEN
    RAISE EXCEPTION '0085 P1: ingredient_pages has the columns %', v_columns;
  END IF;
  v_passed := v_passed + 1;

  -- P2: a document without a journey is refused.
  SELECT id INTO v_id FROM public.ingredients LIMIT 1;
  v_refused := false;
  BEGIN
    INSERT INTO public.ingredient_pages (ingredient_id, content, checked_on)
    VALUES (COALESCE(v_id, '00000000-0000-0000-0000-000000000000'),
            '{"short": "proof", "sources": []}', CURRENT_DATE);
  EXCEPTION WHEN check_violation THEN v_refused := true;
  END;
  IF NOT v_refused THEN
    RAISE EXCEPTION '0085 P2: ingredient_pages accepted a page without a journey';
  END IF;
  v_passed := v_passed + 1;

  -- P3: a page for an ingredient that does not exist is refused.
  v_refused := false;
  BEGIN
    INSERT INTO public.ingredient_pages (ingredient_id, content, checked_on)
    VALUES ('00000000-0000-0000-0000-000000000000',
            '{"short": "proof", "journey": {"steps": []}, "sources": []}', CURRENT_DATE);
  EXCEPTION WHEN foreign_key_violation THEN v_refused := true;
  END;
  IF NOT v_refused THEN
    RAISE EXCEPTION '0085 P3: ingredient_pages accepted an unknown ingredient';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE '0085_INGREDIENT_PAGES_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
