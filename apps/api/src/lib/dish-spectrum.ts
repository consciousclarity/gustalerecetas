/**
 * Dish Data Spectrum reader helpers (migration 0076).
 *
 * Reads structured sensory profiles, serving profiles, dish accompaniments
 * ("served with"), and compound ingredient breakdowns while enforcing
 * Gustale's two non-negotiable reader invariants:
 *
 *  1. Evidence is COMPUTED from `sources.source_class` via `depthEvidenceLabel`
 *     (S1/S2 -> Documented, S3-S5 -> Likely, S6/S7/null -> Unverified,
 *     disputed -> Disputed). An unsourced row can never surface as Documented.
 *  2. Capability-checked against `information_schema` so a database one
 *     migration behind degrades cleanly to null/empty rather than 500ing.
 */

import {
  db,
  dishAccompaniments,
  dishes,
  dishSensoryProfiles,
  dishServingProfiles,
  ingredientComponents,
  ingredients,
  sources,
} from "@gustale/db";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { type DepthEvidenceLabel, depthEvidenceLabel } from "./depth-tier.js";

export interface SpectrumCitation {
  sourceId: string;
  label: string;
  href: string | null;
  title: string;
  publisher: string | null;
  year: number | null;
  sourceClass: string | null;
}

export interface DishSensoryProfileResponse {
  flavorTags: string[];
  heatLevel: string | null;
  textureTags: string[];
  evidence: DepthEvidenceLabel;
  scopeNote: string | null;
  citation: SpectrumCitation | null;
}

export interface DishServingProfileResponse {
  servingTemp: string | null;
  servingFormat: string | null;
  mealTimings: string[];
  seasonality: string | null;
  prepTimeMin: number | null;
  prepTimeMax: number | null;
  cookTimeMin: number | null;
  cookTimeMax: number | null;
  evidence: DepthEvidenceLabel;
  scopeNote: string | null;
  citation: SpectrumCitation | null;
}

export interface DishAccompanimentResponse {
  id: string;
  label: string;
  labelLocal: string | null;
  role: string;
  frequency: string;
  regionNote: string | null;
  explanation: string | null;
  sequence: number;
  pairedDishSlug: string | null;
  pairedDishName: string | null;
  pairedIngredientSlug: string | null;
  pairedIngredientName: string | null;
  evidence: DepthEvidenceLabel;
  scopeNote: string | null;
  citation: SpectrumCitation | null;
}

export interface IngredientComponentResponse {
  ingredientId: string;
  slug: string;
  name: string;
  category: string | null;
  isOptional: boolean;
  position: number;
  note: string | null;
  evidence: DepthEvidenceLabel;
  scopeNote: string | null;
  citation: SpectrumCitation | null;
}

export interface SpectrumCapabilities {
  hasSensoryProfiles: boolean;
  hasServingProfiles: boolean;
  hasAccompaniments: boolean;
  hasIngredientComponents: boolean;
  hasIngredientRole: boolean;
  hasDishNameRegion: boolean;
}

function buildCitation(src: {
  id: string;
  title: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  sourceClass: string | null;
}): SpectrumCitation {
  const title = src.title?.trim() ?? "";
  const publisher = src.publisher?.trim() ? src.publisher.trim() : null;
  return {
    sourceId: src.id,
    label: publisher ?? (title || "Source"),
    href: src.url ?? null,
    title,
    publisher,
    year: src.year ?? null,
    sourceClass: src.sourceClass ?? null,
  };
}

let cachedSpectrumCaps: SpectrumCapabilities | null = null;

export function resetSpectrumCapabilitiesCache(): void {
  cachedSpectrumCaps = null;
}

/**
 * Probe which 0076 spectrum tables and columns exist on the active database.
 */
export async function probeSpectrumCapabilities(): Promise<SpectrumCapabilities> {
  if (cachedSpectrumCaps) return cachedSpectrumCaps;
  const [tableRows, colRows] = await Promise.all([
    db.execute(sql`
      SELECT table_name
        FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN (
           'dish_sensory_profiles',
           'dish_serving_profiles',
           'dish_accompaniments',
           'ingredient_components'
         )
    `),
    db.execute(sql`
      SELECT table_name, column_name
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND (
           (table_name = 'dish_ingredients' AND column_name = 'role')
           OR (table_name = 'dish_names' AND column_name = 'region_label')
         )
    `),
  ]);

  const tables = new Set(
    (tableRows as unknown as Array<{ table_name: string }>).map(
      (r) => r.table_name,
    ),
  );
  const cols = new Set(
    (
      colRows as unknown as Array<{ table_name: string; column_name: string }>
    ).map((r) => `${r.table_name}.${r.column_name}`),
  );

  cachedSpectrumCaps = {
    hasSensoryProfiles: tables.has("dish_sensory_profiles"),
    hasServingProfiles: tables.has("dish_serving_profiles"),
    hasAccompaniments: tables.has("dish_accompaniments"),
    hasIngredientComponents: tables.has("ingredient_components"),
    hasIngredientRole: cols.has("dish_ingredients.role"),
    hasDishNameRegion: cols.has("dish_names.region_label"),
  };
  return cachedSpectrumCaps;
}

/**
 * Read a dish's structured sensory profile, serving profile, and accompaniments.
 */
export async function readDishSpectrum(
  dishId: string,
  caps: SpectrumCapabilities,
): Promise<{
  sensoryProfile: DishSensoryProfileResponse | null;
  servingProfile: DishServingProfileResponse | null;
  accompaniments: DishAccompanimentResponse[];
}> {
  let sensoryProfile: DishSensoryProfileResponse | null = null;
  let servingProfile: DishServingProfileResponse | null = null;
  let accompaniments: DishAccompanimentResponse[] = [];

  if (caps.hasSensoryProfiles) {
    const rows = await db
      .select({
        flavorTags: dishSensoryProfiles.flavorTags,
        heatLevel: dishSensoryProfiles.heatLevel,
        textureTags: dishSensoryProfiles.textureTags,
        disputed: dishSensoryProfiles.disputed,
        scopeNote: dishSensoryProfiles.scopeNote,
        sourceId: sources.id,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishSensoryProfiles)
      .leftJoin(sources, eq(dishSensoryProfiles.sourceId, sources.id))
      .where(eq(dishSensoryProfiles.dishId, dishId))
      .limit(1);

    const row = rows[0];
    if (row) {
      sensoryProfile = {
        flavorTags: row.flavorTags ?? [],
        heatLevel: row.heatLevel ?? null,
        textureTags: row.textureTags ?? [],
        evidence: depthEvidenceLabel({
          sourceClass: row.sourceClass,
          disputed: row.disputed,
        }),
        scopeNote: row.scopeNote ?? null,
        citation: row.sourceId
          ? buildCitation({
              id: row.sourceId,
              title: row.sourceTitle,
              publisher: row.sourcePublisher,
              year: row.sourceYear,
              url: row.sourceUrl,
              sourceClass: row.sourceClass,
            })
          : null,
      };
    }
  }

  if (caps.hasServingProfiles) {
    const rows = await db
      .select({
        servingTemp: dishServingProfiles.servingTemp,
        servingFormat: dishServingProfiles.servingFormat,
        mealTimings: dishServingProfiles.mealTimings,
        seasonality: dishServingProfiles.seasonality,
        prepTimeMin: dishServingProfiles.prepTimeMin,
        prepTimeMax: dishServingProfiles.prepTimeMax,
        cookTimeMin: dishServingProfiles.cookTimeMin,
        cookTimeMax: dishServingProfiles.cookTimeMax,
        disputed: dishServingProfiles.disputed,
        scopeNote: dishServingProfiles.scopeNote,
        sourceId: sources.id,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishServingProfiles)
      .leftJoin(sources, eq(dishServingProfiles.sourceId, sources.id))
      .where(eq(dishServingProfiles.dishId, dishId))
      .limit(1);

    const row = rows[0];
    if (row) {
      servingProfile = {
        servingTemp: row.servingTemp ?? null,
        servingFormat: row.servingFormat ?? null,
        mealTimings: row.mealTimings ?? [],
        seasonality: row.seasonality ?? null,
        prepTimeMin: row.prepTimeMin ?? null,
        prepTimeMax: row.prepTimeMax ?? null,
        cookTimeMin: row.cookTimeMin ?? null,
        cookTimeMax: row.cookTimeMax ?? null,
        evidence: depthEvidenceLabel({
          sourceClass: row.sourceClass,
          disputed: row.disputed,
        }),
        scopeNote: row.scopeNote ?? null,
        citation: row.sourceId
          ? buildCitation({
              id: row.sourceId,
              title: row.sourceTitle,
              publisher: row.sourcePublisher,
              year: row.sourceYear,
              url: row.sourceUrl,
              sourceClass: row.sourceClass,
            })
          : null,
      };
    }
  }

  if (caps.hasAccompaniments) {
    const rows = await db
      .select({
        id: dishAccompaniments.id,
        label: dishAccompaniments.label,
        labelLocal: dishAccompaniments.labelLocal,
        role: dishAccompaniments.role,
        frequency: dishAccompaniments.frequency,
        regionNote: dishAccompaniments.regionNote,
        explanation: dishAccompaniments.explanation,
        sequence: dishAccompaniments.sequence,
        disputed: dishAccompaniments.disputed,
        scopeNote: dishAccompaniments.scopeNote,
        pairedDishSlug: dishes.slug,
        pairedDishName: dishes.canonicalName,
        pairedDishStatus: dishes.status,
        pairedIngredientSlug: ingredients.slug,
        pairedIngredientName: ingredients.canonicalName,
        pairedIngredientStatus: ingredients.status,
        sourceId: sources.id,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishAccompaniments)
      .leftJoin(dishes, eq(dishAccompaniments.pairedDishId, dishes.id))
      .leftJoin(
        ingredients,
        eq(dishAccompaniments.pairedIngredientId, ingredients.id),
      )
      .leftJoin(sources, eq(dishAccompaniments.sourceId, sources.id))
      .where(eq(dishAccompaniments.dishId, dishId))
      .orderBy(
        asc(dishAccompaniments.role),
        asc(dishAccompaniments.sequence),
        asc(dishAccompaniments.label),
      );

    accompaniments = rows.map((row) => ({
      id: row.id,
      label: row.label,
      labelLocal: row.labelLocal ?? null,
      role: row.role,
      frequency: row.frequency,
      regionNote: row.regionNote ?? null,
      explanation: row.explanation ?? null,
      sequence: row.sequence,
      // Only expose links to PUBLISHED dishes/ingredients so we never emit 404s.
      pairedDishSlug:
        row.pairedDishStatus === "published"
          ? (row.pairedDishSlug ?? null)
          : null,
      pairedDishName:
        row.pairedDishStatus === "published"
          ? (row.pairedDishName ?? null)
          : null,
      pairedIngredientSlug:
        row.pairedIngredientStatus === "published"
          ? (row.pairedIngredientSlug ?? null)
          : null,
      pairedIngredientName:
        row.pairedIngredientStatus === "published"
          ? (row.pairedIngredientName ?? null)
          : null,
      evidence: depthEvidenceLabel({
        sourceClass: row.sourceClass,
        disputed: row.disputed,
      }),
      scopeNote: row.scopeNote ?? null,
      citation: row.sourceId
        ? buildCitation({
            id: row.sourceId,
            title: row.sourceTitle,
            publisher: row.sourcePublisher,
            year: row.sourceYear,
            url: row.sourceUrl,
            sourceClass: row.sourceClass,
          })
        : null,
    }));
  }

  return { sensoryProfile, servingProfile, accompaniments };
}

/**
 * Read compound ingredient component breakdowns for a batch of parent ingredient IDs.
 */
export async function readIngredientComponentsMap(
  parentIngredientIds: string[],
  hasTable: boolean,
): Promise<Map<string, IngredientComponentResponse[]>> {
  const result = new Map<string, IngredientComponentResponse[]>();
  if (!hasTable || parentIngredientIds.length === 0) {
    return result;
  }

  const rows = await db
    .select({
      parentIngredientId: ingredientComponents.parentIngredientId,
      ingredientId: ingredients.id,
      slug: ingredients.slug,
      name: ingredients.canonicalName,
      category: ingredients.category,
      isOptional: ingredientComponents.isOptional,
      position: ingredientComponents.position,
      note: ingredientComponents.note,
      disputed: ingredientComponents.disputed,
      scopeNote: ingredientComponents.scopeNote,
      sourceId: sources.id,
      sourceTitle: sources.title,
      sourcePublisher: sources.publisher,
      sourceYear: sources.year,
      sourceUrl: sources.url,
      sourceClass: sources.sourceClass,
    })
    .from(ingredientComponents)
    .innerJoin(
      ingredients,
      eq(ingredientComponents.componentIngredientId, ingredients.id),
    )
    .leftJoin(sources, eq(ingredientComponents.sourceId, sources.id))
    .where(
      inArray(ingredientComponents.parentIngredientId, parentIngredientIds),
    )
    .orderBy(
      asc(ingredientComponents.position),
      asc(ingredients.canonicalName),
    );

  for (const row of rows) {
    const list = result.get(row.parentIngredientId) ?? [];
    list.push({
      ingredientId: row.ingredientId,
      slug: row.slug,
      name: row.name,
      category: row.category ?? null,
      isOptional: row.isOptional,
      position: row.position,
      note: row.note ?? null,
      evidence: depthEvidenceLabel({
        sourceClass: row.sourceClass,
        disputed: row.disputed,
      }),
      scopeNote: row.scopeNote ?? null,
      citation: row.sourceId
        ? buildCitation({
            id: row.sourceId,
            title: row.sourceTitle,
            publisher: row.sourcePublisher,
            year: row.sourceYear,
            url: row.sourceUrl,
            sourceClass: row.sourceClass,
          })
        : null,
    });
    result.set(row.parentIngredientId, list);
  }

  return result;
}
