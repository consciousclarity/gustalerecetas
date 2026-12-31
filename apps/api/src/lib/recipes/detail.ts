// What a recipe page shows, read in ONE place.
//
// The public route and the admin preview both use this, so what Alejandro
// reads before he publishes is what a reader gets afterwards.

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import { readKitchenTested } from "./kitchenTested.js";
import { readReproducibleSpec } from "./reproducibleSpec.js";

export type RecipeSentenceField =
  | "intro"
  | "precondition"
  | "step"
  | "key_moment"
  | "failure"
  | "variation"
  | "note"
  | "keeping"
  | "evidence";

export async function readRecipeSentences(recipeId: string) {
  const rows = (await db.execute(sql`
    SELECT id, field, locale, position, text, is_original
      FROM public.recipe_sentences
     WHERE recipe_id = ${recipeId}
     ORDER BY field ASC, position ASC, is_original DESC, locale ASC
  `)) as unknown as {
    id: string;
    field: string;
    locale: string;
    position: number;
    text: string;
    is_original: boolean;
  }[];
  return rows.map((s) => ({
    id: s.id,
    field: s.field as RecipeSentenceField,
    locale: s.locale,
    position: s.position,
    text: s.text,
    // Whether this row is the original, or a translation of it.
    isOriginal: s.is_original,
  }));
}

/**
 * EVERY ingredient of the recipe, whether or not it has a page of its own.
 *
 * Until 2026-12-31 only ingredients with a published page were returned,
 * so that no link could end in a 404. But a recipe that leaves out the
 * rice is wrong, not careful. `hasPage` says whether the page may link.
 */
export async function readRecipeIngredients(recipeId: string) {
  const rows = (await db.execute(sql`
    SELECT ri.id, ri.quantity, ri.unit, ri.is_optional, ri.preparation_note,
           ri.position, i.slug, i.canonical_name,
           (i.status = 'published') AS has_page
      FROM public.recipe_ingredients ri
      JOIN public.ingredients i ON i.id = ri.ingredient_id
     WHERE ri.recipe_id = ${recipeId}
     ORDER BY ri.position ASC
  `)) as unknown as {
    id: string;
    quantity: string | null;
    unit: string | null;
    is_optional: boolean;
    preparation_note: string | null;
    position: number;
    slug: string;
    canonical_name: string;
    has_page: boolean;
  }[];
  return rows.map((i) => ({
    id: i.id,
    ingredient: { slug: i.slug, name: i.canonical_name, hasPage: i.has_page },
    quantity: i.quantity,
    unit: i.unit,
    isOptional: i.is_optional,
    preparationNote: i.preparation_note,
    position: i.position,
  }));
}

/**
 * The sources behind the recipe's own statements, most used first.
 * The saved excerpt is internal (ADR-007-A1 §1.4) and is never sent.
 */
export async function readRecipeSources(recipeId: string) {
  const rows = (await db.execute(sql`
    SELECT src.id, src.title, src.publisher, src.year, src.url, src.language,
           count(DISTINCT st.id)::int AS lines
      FROM public.statements st
      JOIN public.claim_citations c ON c.statement_id = st.id
      JOIN public.sources src ON src.id = c.source_id
     WHERE st.subject_type = 'recipe' AND st.subject_id = ${recipeId}
       AND c.stance = 'supports'
     GROUP BY src.id
     ORDER BY count(DISTINCT st.id) DESC, src.title ASC
  `)) as unknown as {
    id: string;
    title: string;
    publisher: string | null;
    year: number | null;
    url: string | null;
    language: string;
    lines: number;
  }[];
  return rows.map((s) => ({ ...s }));
}

/** Cooked by a person, or not yet (style v3, D7). */
export async function readRecipeKitchenTested(recipeId: string) {
  const rows = (await db.execute(sql`
    SELECT recipe_layout -> 'kitchen_tested' AS kitchen_tested
      FROM public.recipes WHERE id = ${recipeId} LIMIT 1
  `)) as unknown as { kitchen_tested: unknown }[];
  return readKitchenTested(rows[0]?.kitchen_tested);
}

/** Yield, vessels, total time and temperatures, as far as recorded. */
export async function readRecipeReproducibleSpec(recipeId: string) {
  const rows = (await db.execute(sql`
    SELECT recipe_layout FROM public.recipes WHERE id = ${recipeId} LIMIT 1
  `)) as unknown as { recipe_layout: unknown }[];
  return readReproducibleSpec(rows[0]?.recipe_layout ?? null);
}
