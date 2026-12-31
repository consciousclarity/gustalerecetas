/**
 * One batch of checked ingredient pages as a data migration.
 *
 * It can run twice, it proves itself, and it leaves every other row alone.
 * On a database without the ingredients the batch expects (the test chain)
 * it says "skipped cleanly" and changes nothing. On live, a skip cannot be
 * overlooked: the declared row counts would not match.
 */

import type { IngredientPage } from "../src/lib/ingredient-page-schema.js";

export interface BatchPage {
  slug: string;
  name: string;
  category: string;
  scientificName: string | null;
  checkedOn: string;
  page: IngredientPage;
  /** What live has today: a public ingredient, a draft, or nothing. */
  state: "published" | "draft" | "new";
}

const quote = (tag: string, text: string) => {
  if (text.includes(`$${tag}$`)) throw new Error(`the text contains $${tag}$`);
  return `$${tag}$${text}$${tag}$`;
};

const slugList = (batch: BatchPage[]) =>
  batch.map((b) => `'${b.slug}'`).join(", ");

const tagOf = (id: string) => id.replace("-", "");

export const markerOf = (id: string) =>
  `${tagOf(id).toUpperCase()}_INGREDIENT_PAGES_PROOFS`;

export function buildMigration(id: string, batch: BatchPage[]): string {
  const tag = tagOf(id);
  const rows = batch.map(
    (b) =>
      `  ('${b.slug}', ${quote(tag, b.name)}, '${b.category}', ${
        b.scientificName ? quote(tag, b.scientificName) : "NULL"
      }, '${b.state}', '${b.checkedOn}', ${quote(tag, JSON.stringify(b.page))}::jsonb)`,
  );
  return `-- ${id}-ingredient-pages.sql
-- The researched pages of: ${batch.map((b) => b.slug).join(", ")}.
--
-- Written by apps/api/scripts/ingredient-pages.ts from content/ingredients/.
-- Do not edit it: change the page file and build a new batch.
--
-- Each ingredient gets its page and becomes public. A scientific name is
-- only filled in where there was none. No other row is touched.
--
-- No ledger row is written here (docs/RULES.md Rule 1a).
-- Rollback: db/migrations/rollback/${id}-ingredient-pages.down.sql

BEGIN;

CREATE TEMP TABLE ${tag}_pages (
  slug text PRIMARY KEY, name text NOT NULL, category text NOT NULL,
  scientific_name text, state text NOT NULL, checked_on date NOT NULL,
  content jsonb NOT NULL
) ON COMMIT DROP;

INSERT INTO ${tag}_pages VALUES
${rows.join(",\n")};

DO $$
DECLARE
  v_missing text;
  v_n integer;
  v_ok integer := 0;
BEGIN
  SELECT string_agg(p.slug, ', ') INTO v_missing
    FROM ${tag}_pages p
   WHERE p.state <> 'new'
     AND NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.slug = p.slug);
  IF v_missing IS NOT NULL THEN
    RAISE NOTICE '${id}: not in this database: % -- skipped cleanly', v_missing;
    RETURN;
  END IF;

  -- A new ingredient must really be new, and not an old address of another.
  SELECT string_agg(p.slug, ', ') INTO v_missing
    FROM ${tag}_pages p
   WHERE p.state = 'new'
     AND (EXISTS (SELECT 1 FROM public.ingredients i
                   WHERE i.slug = p.slug AND i.created_by IS DISTINCT FROM '${id}')
       OR EXISTS (SELECT 1 FROM public.ingredient_aliases a WHERE a.alias_slug = p.slug));
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION '${id}: expected to be new, but known already: %', v_missing;
  END IF;

  INSERT INTO public.ingredients (canonical_name, slug, category, scientific_name, status, created_by)
  SELECT p.name, p.slug, p.category, p.scientific_name, 'published', '${id}'
    FROM ${tag}_pages p WHERE p.state = 'new'
  ON CONFLICT (slug) DO NOTHING;

  UPDATE public.ingredients i
     SET status = 'published',
         scientific_name = COALESCE(i.scientific_name, p.scientific_name),
         last_edited_by = '${id}',
         updated_at = now()
    FROM ${tag}_pages p
   WHERE i.slug = p.slug
     AND (i.status <> 'published'
       OR (i.scientific_name IS NULL AND p.scientific_name IS NOT NULL));

  INSERT INTO public.ingredient_pages (ingredient_id, content, checked_on)
  SELECT i.id, p.content, p.checked_on
    FROM ${tag}_pages p JOIN public.ingredients i ON i.slug = p.slug
  ON CONFLICT (ingredient_id) DO NOTHING;

  -- P1: every page of the batch is there, exactly as it was checked.
  SELECT count(*) INTO v_n
    FROM ${tag}_pages p
    JOIN public.ingredients i ON i.slug = p.slug
    JOIN public.ingredient_pages g ON g.ingredient_id = i.id
   WHERE g.content = p.content AND g.checked_on = p.checked_on;
  IF v_n <> ${batch.length} THEN
    RAISE EXCEPTION '${id} P1: % of ${batch.length} pages are there as checked', v_n;
  END IF;
  v_ok := v_ok + 1;

  -- P2: every ingredient of the batch is public.
  SELECT count(*) INTO v_n FROM public.ingredients
   WHERE slug IN (SELECT slug FROM ${tag}_pages) AND status = 'published';
  IF v_n <> ${batch.length} THEN
    RAISE EXCEPTION '${id} P2: % of ${batch.length} ingredients are public', v_n;
  END IF;
  v_ok := v_ok + 1;

  RAISE NOTICE '${markerOf(id)}: % passed, 0 failed', v_ok;
END $$;

COMMIT;
`;
}

export function buildRollback(id: string, batch: BatchPage[]): string {
  const only = (state: BatchPage["state"]) =>
    batch.filter((b) => b.state === state);
  const steps = [
    `  DELETE FROM public.ingredient_pages g USING public.ingredients i
   WHERE g.ingredient_id = i.id AND i.slug IN (${slugList(batch)});`,
  ];
  if (only("draft").length > 0) {
    steps.push(`  -- These were drafts before.
  UPDATE public.ingredients SET status = 'draft', updated_at = now()
   WHERE slug IN (${slugList(only("draft"))}) AND last_edited_by = '${id}';`);
  }
  if (only("new").length > 0) {
    steps.push(`  -- These did not exist before. One that a dish or a recipe uses by now
  -- stays, and becomes a draft.
  UPDATE public.ingredients SET status = 'draft', updated_at = now()
   WHERE created_by = '${id}';
  DELETE FROM public.ingredients i
   WHERE i.created_by = '${id}'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients d WHERE d.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients r WHERE r.ingredient_id = i.id);`);
  }
  return `-- Rollback of ${id}: takes the pages out again. A scientific name that was
-- filled in stays: it is right, and nobody recorded that it was missing.
BEGIN;
DO $$
BEGIN
${steps.join("\n")}
  RAISE NOTICE '${id} down: done';
END $$;
COMMIT;
`;
}
