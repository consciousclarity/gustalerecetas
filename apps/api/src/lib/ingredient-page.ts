/**
 * Reads the researched page and the drawing of an ingredient. The contract
 * is `ingredient-page-schema.ts`.
 */

import { db, ingredientPages, media } from "@gustale/db";
import { eq, sql } from "drizzle-orm";
import { mapVariantsToUrls, pickPublicUrl } from "./dish-helpers.js";
import {
  type IngredientPage,
  ingredientPageSchema,
} from "./ingredient-page-schema.js";

export interface IngredientImage {
  publicUrl: string;
  variantsUrls: Record<string, string>;
  width: number | null;
  height: number | null;
  altText: string | null;
  credit: string | null;
  license: string | null;
}

/** Until 0085 is applied there are no pages, and that is all it means. */
async function pagesTableExists(): Promise<boolean> {
  const rows = (await db.execute(
    sql`SELECT to_regclass('public.ingredient_pages') IS NOT NULL AS present`,
  )) as unknown as { present: boolean }[];
  return rows[0]?.present === true;
}

export async function readIngredientPage(
  ingredientId: string,
  warn: (details: object, message: string) => void,
): Promise<IngredientPage | null> {
  if (!(await pagesTableExists())) return null;
  const [row] = await db
    .select({ content: ingredientPages.content })
    .from(ingredientPages)
    .where(eq(ingredientPages.ingredientId, ingredientId))
    .limit(1);
  if (!row) return null;
  const parsed = ingredientPageSchema.safeParse(row.content);
  if (!parsed.success) {
    warn(
      { ingredientId, issues: parsed.error.issues.slice(0, 5) },
      "ingredient page does not match its contract",
    );
    return null;
  }
  return parsed.data;
}

export async function readIngredientImage(
  imageId: string | null,
): Promise<IngredientImage | null> {
  if (!imageId) return null;
  const [row] = await db
    .select({
      storageKey: media.storageKey,
      variants: media.variants,
      width: media.width,
      height: media.height,
      altText: media.altText,
      credit: media.credit,
      license: media.license,
    })
    .from(media)
    .where(eq(media.id, imageId))
    .limit(1);
  if (!row) return null;
  const variants = row.variants as Record<string, string> | null;
  const publicUrl = pickPublicUrl(row.storageKey, variants);
  if (!publicUrl) return null;
  return {
    publicUrl,
    variantsUrls: mapVariantsToUrls(variants),
    width: row.width,
    height: row.height,
    altText: row.altText,
    credit: row.credit,
    license: row.license,
  };
}
