// What a recipe page shows, read in ONE place.
//
// The public route and the admin preview both use this, so what Alejandro
// reads before he publishes is what a reader gets afterwards.

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import { mapVariantsToUrls, pickPublicUrl } from "../dish-helpers.js";
import { readKitchenTested } from "./kitchenTested.js";
import {
  difficultyFromInt,
  parseRecipeLayout,
  type RecipeDifficulty,
  type RecipeLayoutData,
  type RecipeLayoutEquipment,
  type RecipeLayoutStep,
  type RecipeMethodDecision,
  type RecipeTimelineSegment,
} from "./layout.js";
import { readReproducibleSpec } from "./reproducibleSpec.js";

export {
  difficultyFromInt,
  parseRecipeLayout,
  type RecipeDifficulty,
  type RecipeLayoutData,
  type RecipeLayoutEquipment,
  type RecipeLayoutStep,
  type RecipeMethodDecision,
  type RecipeTimelineSegment,
};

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

export interface RecipeCoverData {
  publicUrl: string;
  variantsUrls: Record<string, string>;
  width: number | null;
  height: number | null;
  altText: string | null;
}

export function shapeDishCover(row: {
  cover_storage_key: string | null;
  cover_variants: Record<string, string> | null;
  cover_alt_text: string | null;
  cover_width: number | null;
  cover_height: number | null;
}): RecipeCoverData | null {
  if (!row.cover_storage_key && !row.cover_variants) return null;
  const variantsUrls = mapVariantsToUrls(row.cover_variants);
  const publicUrl = pickPublicUrl(
    row.cover_storage_key ?? "",
    row.cover_variants,
  );
  if (!publicUrl) return null;
  return {
    publicUrl,
    variantsUrls,
    width: row.cover_width,
    height: row.cover_height,
    altText: row.cover_alt_text,
  };
}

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
 * rice is wrong, not careful. `hasPage` says whether the page may link,
 * and `shortDescription` / `categoryName` power the in-page preview popover
 * so cooks do not have to leave the recipe mid-cook.
 *
 * The NAME of an unpublished ingredient is part of the recipe. Its
 * DESCRIPTION is not: it is a draft that the ingredient's own page still
 * withholds, so it is sent only once the ingredient is published.
 *
 * The text is the first line of the ingredient's researched page (0085),
 * the same words its own page opens with; `short_description` is the older
 * column and only stands in where there is no such page yet.
 */
export async function readRecipeIngredients(recipeId: string) {
  const rows = (await db.execute(sql`
    SELECT ri.id, ri.quantity, ri.unit, ri.is_optional, ri.is_key,
           ri.preparation_note, ri.position,
           i.slug, i.canonical_name,
           CASE WHEN i.status = 'published'
             THEN coalesce(ip.content ->> 'short', i.short_description)
           END AS short_description,
           ic.name AS category_name,
           (i.status = 'published') AS has_page
      FROM public.recipe_ingredients ri
      JOIN public.ingredients i ON i.id = ri.ingredient_id
      LEFT JOIN public.ingredient_categories ic ON ic.slug = i.category
      LEFT JOIN public.ingredient_pages ip ON ip.ingredient_id = i.id
     WHERE ri.recipe_id = ${recipeId}
     ORDER BY ri.position ASC
  `)) as unknown as {
    id: string;
    quantity: string | null;
    unit: string | null;
    is_optional: boolean;
    is_key: boolean | null;
    preparation_note: string | null;
    position: number;
    slug: string;
    canonical_name: string;
    short_description: string | null;
    category_name: string | null;
    has_page: boolean;
  }[];
  return rows.map((i) => ({
    id: i.id,
    ingredient: {
      slug: i.slug,
      name: i.canonical_name,
      hasPage: i.has_page,
      shortDescription: i.short_description,
      categoryName: i.category_name,
    },
    quantity: i.quantity,
    unit: i.unit,
    isOptional: i.is_optional,
    isKey: i.is_key === true,
    preparationNote: i.preparation_note,
    position: i.position,
  }));
}

/**
 * Sourced ingredient substitutions (`suitable` / `approximate` / `not_suitable`),
 * mapped to Gustale's three verdicts (holds / changes it / doesn't work).
 *
 * Only `published` rows. A substitution has a status of its own, `draft`
 * by default, and publishing the recipe does not publish it.
 */
export async function readRecipeSubstitutes(recipeId: string) {
  const rows = (await db.execute(sql`
    SELECT ris.id,
           ti.slug AS for_slug,
           ti.canonical_name AS for_name,
           si.slug AS sub_slug,
           si.canonical_name AS sub_name,
           ris.substitute_form,
           ris.suitability,
           ris.change_note
      FROM public.recipe_ingredient_substitutes ris
      JOIN public.recipe_ingredients ri ON ri.id = ris.recipe_ingredient_id
      JOIN public.ingredients ti ON ti.id = ri.ingredient_id
      LEFT JOIN public.ingredients si ON si.id = ris.substitute_ingredient_id
     WHERE ri.recipe_id = ${recipeId}
       AND ris.status = 'published'
     ORDER BY ri.position ASC, ris.id ASC
  `)) as unknown as {
    id: string;
    for_slug: string;
    for_name: string;
    sub_slug: string | null;
    sub_name: string | null;
    substitute_form: string | null;
    suitability: string;
    change_note: string | null;
  }[];
  return rows.map((s) => ({
    id: s.id,
    forIngredientSlug: s.for_slug,
    forIngredientName: s.for_name,
    substituteSlug: s.sub_slug,
    substituteName: s.sub_name,
    substituteForm: s.substitute_form,
    suitability: (s.suitability === "suitable" ||
    s.suitability === "approximate" ||
    s.suitability === "not_suitable"
      ? s.suitability
      : "approximate") as "suitable" | "approximate" | "not_suitable",
    changeNote: s.change_note,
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

/** Read the D4 `recipe_layout` jsonb + `difficulty` for one recipe. */
export async function readRecipeLayout(recipeId: string) {
  const rows = (await db.execute(sql`
    SELECT recipe_layout, difficulty
      FROM public.recipes
     WHERE id = ${recipeId}
     LIMIT 1
  `)) as unknown as {
    recipe_layout: unknown;
    difficulty: number | null;
  }[];
  const row = rows[0];
  return {
    layout: parseRecipeLayout(row?.recipe_layout ?? null),
    difficulty: difficultyFromInt(row?.difficulty),
  };
}
