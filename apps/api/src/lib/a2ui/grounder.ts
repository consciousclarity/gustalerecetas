/**
 * PostgreSQL + PostGIS grounder for Gustale A2UI surfaces.
 *
 * Mirrors the editorial invariants established in `routes/compare.ts` and
 * `routes/atlas-connections.ts`:
 *   - Only `published` dishes and non-quarantined relations are exposed.
 *   - Evidence tiers are ALWAYS server-computed via `depthEvidenceLabel`.
 *   - Lineage citations remain strictly per-side (never borrowed across dishes).
 *   - Cover media uses `publishedRenditionCandidates` (never `unattached/`).
 *   - Coordinates are read via PostGIS `ST_Y`/`ST_X`; dishes without coordinates
 *     are placed in `viewport.unmappedDishes` rather than given fabricated pins.
 */

import {
  db,
  dishCultureItems,
  dishIngredients,
  dishJourneyBeats,
  dishJourneyMovements,
  dishLineages,
  dishNames,
  dishRelations,
  dishVenues,
  ingredients,
  lineages,
  relationTypes,
  sources,
} from "@gustale/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { httpError } from "../../errors.js";
import { mediaPublicUrl } from "../../routes/media.js";
import { publishedRenditionCandidates } from "../archival-scan.js";
import {
  buildVocabularyMatrix,
  CLASSIFICATION_RELATIONS,
  classifyPairVerdict,
  extractQueryTokens,
  selectAuthenticNativeName,
  toEvidenceTier,
  VERDICT_RANK,
} from "./logic.js";
import type {
  A2UICitation,
  A2UICover,
  A2UIDishSummary,
  A2UIExplorationDataModel,
  A2UIJourneyBeatItem,
  A2UIJourneyMovementItem,
  A2UIMapArc,
  A2UIMapPin,
  A2UIPairLineageClaim,
  A2UIPairVerdict,
  A2UIRelationEdge,
  A2UIStreamRequest,
  EvidenceTier,
  VerdictKind,
} from "./protocol.js";

export { buildVocabularyMatrix, classifyPairVerdict };

// ─── Deterministic query -> slug resolution (Stage 1) ──────────────────

async function resolveDishSlugsFromQuery(query: string): Promise<string[]> {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];

  // Pass 1: Direct dish mention matching across slug, canonical name, and
  // localized/native `dish_names` (e.g. "Compare Laksa, Tom Yum and 重庆火锅").
  const directMatches = (await db.execute(sql`
    SELECT DISTINCT d.slug, length(d.canonical_name) AS name_len, d.canonical_name
      FROM dishes d
      LEFT JOIN dish_names dn ON dn.dish_id = d.id
     WHERE d.status = 'published'
       AND (
         ${trimmed} LIKE '%' || lower(d.slug) || '%'
         OR ${trimmed} LIKE '%' || lower(d.canonical_name) || '%'
         OR lower(d.canonical_name) LIKE '%' || ${trimmed} || '%'
         OR (
           length(dn.name) >= 2
           AND (
             ${trimmed} LIKE '%' || lower(dn.name) || '%'
             OR lower(dn.name) LIKE '%' || ${trimmed} || '%'
           )
         )
       )
     ORDER BY name_len DESC, d.canonical_name ASC
     LIMIT 4
  `)) as unknown as Array<{ slug: string; canonical_name: string }>;

  const resolved = [...new Set(directMatches.map((row) => row.slug))];
  if (resolved.length >= 2) {
    return resolved.slice(0, 4);
  }

  // Pass 2: Multi-signal attribute grounding across families, ingredients,
  // ingredient categories, places, lineages, and short descriptions
  // (e.g. "sour soups with tamarind or lime", "dishes in Thailand and Singapore").
  const tokens = extractQueryTokens(query);
  if (tokens.length === 0) {
    return resolved.slice(0, 4);
  }

  const likePatterns = tokens.map((t) => `%${t}%`);
  const patternList = sql.join(
    likePatterns.map((p) => sql`${p}`),
    sql`, `,
  );

  const scoredRows = (await db.execute(sql`
    WITH matches AS (
      SELECT d.id, d.slug, d.canonical_name,
        (
          CASE WHEN lower(d.canonical_name) LIKE ANY (ARRAY[${patternList}]) THEN 5 ELSE 0 END +
          CASE WHEN lower(COALESCE(d.short_description, '')) LIKE ANY (ARRAY[${patternList}]) THEN 2 ELSE 0 END +
          COALESCE((
            SELECT COUNT(DISTINCT fam.id)::int * 4
              FROM dish_dish_families df
              JOIN dish_families fam ON fam.id = df.value_id
             WHERE df.dish_id = d.id AND df.status = 'active'
               AND (lower(fam.name) LIKE ANY (ARRAY[${patternList}]) OR lower(fam.slug) LIKE ANY (ARRAY[${patternList}]))
          ), 0) +
          COALESCE((
            SELECT COUNT(DISTINCT i.id)::int * 4
              FROM dish_ingredients di
              JOIN ingredients i ON i.id = di.ingredient_id
             WHERE di.dish_id = d.id
               AND (lower(i.canonical_name) LIKE ANY (ARRAY[${patternList}]) OR lower(i.slug) LIKE ANY (ARRAY[${patternList}]))
          ), 0) +
          COALESCE((
            SELECT COUNT(DISTINCT c.id)::int * 3
              FROM dish_dish_ingredient_categories dc
              JOIN ingredient_categories c ON c.id = dc.value_id
             WHERE dc.dish_id = d.id AND dc.status = 'active'
               AND (lower(c.name) LIKE ANY (ARRAY[${patternList}]) OR lower(c.slug) LIKE ANY (ARRAY[${patternList}]))
          ), 0) +
          COALESCE((
            SELECT COUNT(DISTINCT g.id)::int * 4
              FROM dish_place_associations p
              JOIN geo_entities g ON g.id = p.entity_id
             WHERE p.dish_id = d.id AND p.publication_state = 'published'
               AND (lower(g.name) LIKE ANY (ARRAY[${patternList}]) OR lower(COALESCE(g.iso_code, '')) LIKE ANY (ARRAY[${patternList}]))
          ), 0) +
          COALESCE((
            SELECT COUNT(DISTINCT l.id)::int * 3
              FROM dish_lineages dl
              JOIN lineages l ON l.id = dl.lineage_id
             WHERE dl.dish_id = d.id
               AND (lower(l.name) LIKE ANY (ARRAY[${patternList}]) OR lower(l.slug) LIKE ANY (ARRAY[${patternList}]))
          ), 0)
        ) AS match_score,
        (CASE WHEN d.origin_location IS NOT NULL THEN 1 ELSE 0 END) AS has_geo
      FROM dishes d
     WHERE d.status = 'published'
    )
    SELECT slug
      FROM matches
     WHERE match_score > 0
     ORDER BY match_score DESC, has_geo DESC, canonical_name ASC
     LIMIT 4
  `)) as unknown as Array<{ slug: string }>;

  for (const row of scoredRows) {
    if (!resolved.includes(row.slug)) resolved.push(row.slug);
    if (resolved.length >= 4) break;
  }
  return resolved.slice(0, 4);
}

// ─── Main DB grounder ──────────────────────────────────────────────────

export async function buildGroundedExploration(
  input: A2UIStreamRequest,
): Promise<A2UIExplorationDataModel> {
  // Apply interactive action mutations deterministically before querying
  let slugs = [...new Set(input.dishSlugs)];
  let onlySourced = input.onlySourced;

  if (input.action) {
    const payload = input.action.payload ?? {};
    if (input.action.name === "select_dishes" && Array.isArray(payload.slugs)) {
      slugs = [
        ...new Set(
          payload.slugs.filter((s): s is string => typeof s === "string"),
        ),
      ].slice(0, 4);
    } else if (
      input.action.name === "add_dish" &&
      typeof payload.slug === "string"
    ) {
      if (!slugs.includes(payload.slug) && slugs.length < 4) {
        slugs.push(payload.slug);
      }
    } else if (
      input.action.name === "remove_dish" &&
      typeof payload.slug === "string"
    ) {
      slugs = slugs.filter((s) => s !== payload.slug);
    } else if (
      input.action.name === "filter_evidence" &&
      typeof payload.onlySourced === "boolean"
    ) {
      onlySourced = payload.onlySourced;
    }
  }

  if (slugs.length === 0 && input.query) {
    slugs = await resolveDishSlugsFromQuery(input.query);
  }

  if (slugs.length === 0) {
    throw httpError(
      400,
      "no_dishes_selected",
      "Pick 2 to 4 published dishes or name dishes in your query to explore.",
    );
  }

  // 1. Dishes + PostGIS coordinates
  const dishRows = (await db.execute(sql`
    SELECT d.id,
           d.slug,
           d.canonical_name,
           d.short_description,
           d.origin_date_earliest,
           d.origin_date_latest,
           d.status,
           ST_Y(d.origin_location::geometry)::float8 AS lat,
           ST_X(d.origin_location::geometry)::float8 AS lng
      FROM dishes d
     WHERE d.slug IN (${sql.join(
       slugs.map((s) => sql`${s}`),
       sql`, `,
     )})
       AND d.status = 'published'
  `)) as unknown as Array<{
    id: string;
    slug: string;
    canonical_name: string;
    short_description: string | null;
    origin_date_earliest: number | null;
    origin_date_latest: number | null;
    status: string;
    lat: number | null;
    lng: number | null;
  }>;

  const dishBySlug = new Map(dishRows.map((d) => [d.slug, d]));
  const orderedDishes = slugs
    .map((s) => dishBySlug.get(s))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  if (orderedDishes.length === 0) {
    throw httpError(404, "not_found", "No matching published dishes found.");
  }

  const dishIds = orderedDishes.map((d) => d.id);
  const slugById = new Map(orderedDishes.map((d) => [d.id, d.slug]));

  // 2. Display & native names (keep `language` so authentic origin-script
  // endonyms win over bulk-imported translations in unrelated scripts)
  const nameRows = await db
    .select({
      dishId: dishNames.dishId,
      name: dishNames.name,
      language: dishNames.language,
      script: dishNames.script,
      kind: dishNames.kind,
      isPrimary: dishNames.isPrimary,
    })
    .from(dishNames)
    .where(inArray(dishNames.dishId, dishIds))
    .orderBy(asc(dishNames.isPrimary));

  const displayNameById = new Map<string, string>();
  const nameRowsByDishId = new Map<string, typeof nameRows>();
  for (const row of nameRows) {
    if (!displayNameById.has(row.dishId) || row.isPrimary) {
      displayNameById.set(row.dishId, row.name);
    }
    const list = nameRowsByDishId.get(row.dishId) ?? [];
    list.push(row);
    nameRowsByDishId.set(row.dishId, list);
  }

  // 3. Families (`dish_dish_families`)
  const familyRows = (await db.execute(sql`
    SELECT f.dish_id AS dish_id, fam.name
      FROM dish_dish_families f
      JOIN dish_families fam ON fam.id = f.value_id
     WHERE f.dish_id IN (${sql.join(
       dishIds.map((id) => sql`${id}::uuid`),
       sql`, `,
     )})
       AND f.status = 'active'
     ORDER BY fam.name
  `)) as unknown as Array<{ dish_id: string; name: string }>;

  const familyById = new Map<string, string>();
  for (const row of familyRows) {
    if (!familyById.has(row.dish_id)) familyById.set(row.dish_id, row.name);
  }

  // 4. Published place associations
  const placeRows = (await db.execute(sql`
    SELECT p.dish_id, g.name, g.iso_code, p.relationship_type
      FROM dish_place_associations p
      JOIN geo_entities g ON g.id = p.entity_id
     WHERE p.dish_id IN (${sql.join(
       dishIds.map((id) => sql`${id}::uuid`),
       sql`, `,
     )})
       AND p.publication_state = 'published'
     ORDER BY g.name
  `)) as unknown as Array<{
    dish_id: string;
    name: string;
    iso_code: string | null;
    relationship_type: string | null;
  }>;

  const placesById = new Map<
    string,
    Array<{ name: string; isoCode: string | null; kind: string | null }>
  >();
  for (const row of placeRows) {
    const list = placesById.get(row.dish_id) ?? [];
    list.push({
      name: row.name,
      isoCode: row.iso_code,
      kind: row.relationship_type,
    });
    placesById.set(row.dish_id, list);
  }

  // 5. Public cover renditions only (never private `unattached/` masters)
  const coverRows = (await db.execute(sql`
    SELECT ma.target_id AS dish_id, m.storage_key, m.variants,
           m.alt_text, m.credit, m.license
      FROM media_attachments ma
      JOIN media m ON m.id = ma.media_id
     WHERE ma.target_type = 'dish'
       AND ma.role = 'cover'
       AND ma.target_id IN (${sql.join(
         dishIds.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
     ORDER BY ma.target_id
  `)) as unknown as Array<{
    dish_id: string;
    storage_key: string;
    variants: Record<string, string> | null;
    alt_text: string | null;
    credit: string | null;
    license: string | null;
  }>;

  const coverById = new Map<string, A2UICover>();
  for (const row of coverRows) {
    if (coverById.has(row.dish_id)) continue;
    const candidates = publishedRenditionCandidates({ variants: row.variants });
    const firstCandidate = candidates[0];
    const url = firstCandidate
      ? mediaPublicUrl(firstCandidate.key)
      : row.storage_key.startsWith("dishes/")
        ? mediaPublicUrl(row.storage_key)
        : null;
    if (!url) continue;
    coverById.set(row.dish_id, {
      url,
      altText: row.alt_text,
      credit: row.credit,
      license: row.license,
    });
  }

  // 6. Deduplicated source pool helper
  const citationMap = new Map<string, A2UICitation>();
  const registerSource = (row: {
    sourceId: string | null;
    sourceTitle: string | null;
    sourcePublisher: string | null;
    sourceYear: number | null;
    sourceUrl: string | null;
    sourceClass: string | null;
  }): { citationId: string | null; evidence: EvidenceTier | null } => {
    if (!row.sourceId) return { citationId: null, evidence: null };
    const evidence = toEvidenceTier(row.sourceClass);
    if (!citationMap.has(row.sourceId)) {
      citationMap.set(row.sourceId, {
        id: row.sourceId,
        title: row.sourceTitle,
        publisher: row.sourcePublisher,
        year: row.sourceYear,
        url: row.sourceUrl,
        evidence,
      });
    }
    return { citationId: row.sourceId, evidence };
  };

  // 7. Depth counts + per-dish primary source (for per-side lineage citations)
  const cultureRows = await db
    .select({
      dishId: dishCultureItems.dishId,
      sourceId: dishCultureItems.sourceId,
      sourceTitle: sources.title,
      sourcePublisher: sources.publisher,
      sourceYear: sources.year,
      sourceUrl: sources.url,
      sourceClass: sources.sourceClass,
    })
    .from(dishCultureItems)
    .innerJoin(sources, eq(dishCultureItems.sourceId, sources.id))
    .where(inArray(dishCultureItems.dishId, dishIds))
    .orderBy(asc(dishCultureItems.createdAt));

  const cultureCountById = new Map<string, number>();
  const primarySourceByDishId = new Map<
    string,
    { citationId: string; evidence: EvidenceTier }
  >();
  for (const row of cultureRows) {
    cultureCountById.set(
      row.dishId,
      (cultureCountById.get(row.dishId) ?? 0) + 1,
    );
    const { citationId, evidence } = registerSource(row);
    if (citationId && evidence && !primarySourceByDishId.has(row.dishId)) {
      primarySourceByDishId.set(row.dishId, { citationId, evidence });
    }
  }

  const venueCountRows = await db
    .select({ dishId: dishVenues.dishId })
    .from(dishVenues)
    .where(inArray(dishVenues.dishId, dishIds));
  const venueCountById = new Map<string, number>();
  for (const row of venueCountRows) {
    venueCountById.set(row.dishId, (venueCountById.get(row.dishId) ?? 0) + 1);
  }

  // 8. Journey beats & evidenced movements
  const beatRows = await db
    .select({
      id: dishJourneyBeats.id,
      dishId: dishJourneyBeats.dishId,
      sequence: dishJourneyBeats.sequence,
      placeName: dishJourneyBeats.placeName,
      label: dishJourneyBeats.label,
      title: dishJourneyBeats.title,
      dateLabel: dishJourneyBeats.dateLabel,
      yearApprox: dishJourneyBeats.yearApprox,
      sourceId: dishJourneyBeats.sourceId,
      sourceTitle: sources.title,
      sourcePublisher: sources.publisher,
      sourceYear: sources.year,
      sourceUrl: sources.url,
      sourceClass: sources.sourceClass,
    })
    .from(dishJourneyBeats)
    .leftJoin(sources, eq(dishJourneyBeats.sourceId, sources.id))
    .where(inArray(dishJourneyBeats.dishId, dishIds))
    .orderBy(asc(dishJourneyBeats.yearApprox), asc(dishJourneyBeats.sequence));

  const beatCountById = new Map<string, number>();
  const beats: A2UIJourneyBeatItem[] = [];
  for (const row of beatRows) {
    const slug = slugById.get(row.dishId);
    if (!slug) continue;
    const { citationId, evidence } = registerSource(row);
    if (onlySourced && !citationId) continue;
    beatCountById.set(row.dishId, (beatCountById.get(row.dishId) ?? 0) + 1);
    beats.push({
      id: row.id,
      dishSlug: slug,
      dishName:
        displayNameById.get(row.dishId) ??
        dishBySlug.get(slug)?.canonical_name ??
        slug,
      sequence: row.sequence,
      placeName: row.placeName,
      label: row.label,
      title: row.title,
      dateLabel: row.dateLabel,
      yearApprox: row.yearApprox,
      evidence,
      citationId,
    });
  }

  const movementRows = await db
    .select({
      id: dishJourneyMovements.id,
      dishId: dishJourneyMovements.dishId,
      label: dishJourneyMovements.label,
      sourceId: dishJourneyMovements.sourceId,
      sourceTitle: sources.title,
      sourcePublisher: sources.publisher,
      sourceYear: sources.year,
      sourceUrl: sources.url,
      sourceClass: sources.sourceClass,
    })
    .from(dishJourneyMovements)
    .leftJoin(sources, eq(dishJourneyMovements.sourceId, sources.id))
    .where(inArray(dishJourneyMovements.dishId, dishIds))
    .orderBy(asc(dishJourneyMovements.id));

  const movements: A2UIJourneyMovementItem[] = [];
  for (const row of movementRows) {
    const slug = slugById.get(row.dishId);
    if (!slug) continue;
    const { citationId, evidence } = registerSource(row);
    if (onlySourced && !citationId) continue;
    movements.push({
      id: row.id,
      dishSlug: slug,
      dishName:
        displayNameById.get(row.dishId) ??
        dishBySlug.get(slug)?.canonical_name ??
        slug,
      label: row.label,
      evidence,
      citationId,
    });
  }

  // 9. Ingredients & migratory categories
  const ingredientRows = await db
    .select({
      dishId: dishIngredients.dishId,
      id: ingredients.id,
      slug: ingredients.slug,
      name: ingredients.canonicalName,
    })
    .from(dishIngredients)
    .innerJoin(ingredients, eq(dishIngredients.ingredientId, ingredients.id))
    .where(inArray(dishIngredients.dishId, dishIds))
    .orderBy(asc(ingredients.canonicalName));

  const ingredientsBySlug = new Map<
    string,
    Array<{ id: string; slug: string; name: string }>
  >();
  for (const row of ingredientRows) {
    const slug = slugById.get(row.dishId);
    if (!slug) continue;
    const list = ingredientsBySlug.get(slug) ?? [];
    if (!list.some((i) => i.id === row.id)) {
      list.push({ id: row.id, slug: row.slug, name: row.name });
    }
    ingredientsBySlug.set(slug, list);
  }

  const categoryRows = (await db.execute(sql`
    SELECT j.dish_id, c.id, c.slug, c.name
      FROM dish_dish_ingredient_categories j
      JOIN ingredient_categories c ON c.id = j.value_id
     WHERE j.dish_id IN (${sql.join(
       dishIds.map((id) => sql`${id}::uuid`),
       sql`, `,
     )})
       AND j.status = 'active'
     ORDER BY c.name
  `)) as unknown as Array<{
    dish_id: string;
    id: string;
    slug: string;
    name: string;
  }>;

  const categoriesBySlug = new Map<
    string,
    Array<{ id: string; slug: string; name: string }>
  >();
  for (const row of categoryRows) {
    const slug = slugById.get(row.dish_id);
    if (!slug) continue;
    const list = categoriesBySlug.get(slug) ?? [];
    if (!list.some((i) => i.id === row.id)) {
      list.push({ id: row.id, slug: row.slug, name: row.name });
    }
    categoriesBySlug.set(slug, list);
  }

  // 10. Lineages & relations between selected dishes
  const lineageRows = await db
    .select({
      dishId: dishLineages.dishId,
      lineageId: dishLineages.lineageId,
      lineageSlug: lineages.slug,
      lineageName: lineages.name,
      lineageShortDescription: lineages.shortDescription,
      role: dishLineages.role,
      confidenceLevel: dishLineages.confidenceLevel,
      explanation: dishLineages.explanation,
    })
    .from(dishLineages)
    .innerJoin(lineages, eq(dishLineages.lineageId, lineages.id))
    .where(inArray(dishLineages.dishId, dishIds))
    .orderBy(asc(lineages.name));

  const lineagesByDishId = new Map<string, typeof lineageRows>();
  for (const row of lineageRows) {
    const list = lineagesByDishId.get(row.dishId) ?? [];
    list.push(row);
    lineagesByDishId.set(row.dishId, list);
  }

  const relationRows = await db
    .select({
      id: dishRelations.id,
      fromDishId: dishRelations.fromDishId,
      toDishId: dishRelations.toDishId,
      relationType: dishRelations.relationType,
      relationName: relationTypes.name,
      reason: dishRelations.reason,
      isSymmetric: dishRelations.isSymmetric,
      status: dishRelations.status,
    })
    .from(dishRelations)
    .leftJoin(relationTypes, eq(dishRelations.relationTypeId, relationTypes.id))
    .where(
      and(
        inArray(dishRelations.fromDishId, dishIds),
        inArray(dishRelations.toDishId, dishIds),
      ),
    );

  const seenSymmetric = new Set<string>();
  const edges: A2UIRelationEdge[] = [];
  for (const row of relationRows) {
    if (row.status === "quarantined") continue;
    if (row.fromDishId === row.toDishId) continue;
    const fromSlug = slugById.get(row.fromDishId);
    const toSlug = slugById.get(row.toDishId);
    if (!fromSlug || !toSlug) continue;

    if (row.isSymmetric) {
      const symKey = `${[fromSlug, toSlug].sort().join("::")}:${row.relationType}`;
      if (seenSymmetric.has(symKey)) continue;
      seenSymmetric.add(symKey);
    }

    const hasSource =
      primarySourceByDishId.has(row.fromDishId) ||
      primarySourceByDishId.has(row.toDishId) ||
      (beatCountById.get(row.fromDishId) ?? 0) > 0 ||
      (beatCountById.get(row.toDishId) ?? 0) > 0;
    if (onlySourced && !hasSource) continue;

    edges.push({
      id: `${row.relationType}:${fromSlug}:${toSlug}`,
      fromSlug,
      fromName:
        displayNameById.get(row.fromDishId) ??
        dishBySlug.get(fromSlug)?.canonical_name ??
        fromSlug,
      toSlug,
      toName:
        displayNameById.get(row.toDishId) ??
        dishBySlug.get(toSlug)?.canonical_name ??
        toSlug,
      relationType: row.relationType,
      relationName: row.relationName,
      reason: row.reason,
      isSymmetric: row.isSymmetric,
      classification: CLASSIFICATION_RELATIONS.has(row.relationType),
      hasSource,
    });
  }

  // 11. Build dish summaries, map pins, and pairwise verdicts
  const dishRecord: Record<string, A2UIDishSummary> = {};
  const dishNamesMap: Record<string, string> = {};
  const pins: A2UIMapPin[] = [];
  const unmappedDishes: Array<{ slug: string; name: string }> = [];
  const gaps: string[] = [];

  for (const d of orderedDishes) {
    const name = displayNameById.get(d.id) ?? d.canonical_name;
    const places = placesById.get(d.id) ?? [];
    const beatCount = beatCountById.get(d.id) ?? 0;
    const cultureCount = cultureCountById.get(d.id) ?? 0;
    const venueCount = venueCountById.get(d.id) ?? 0;
    const depthAvailable = beatCount > 0 || cultureCount > 0 || venueCount > 0;

    dishNamesMap[d.slug] = name;
    dishRecord[d.slug] = {
      slug: d.slug,
      name,
      nativeName: selectAuthenticNativeName(
        nameRowsByDishId.get(d.id) ?? [],
        places.map((p) => p.isoCode),
      ),
      shortDescription: d.short_description,
      family: familyById.get(d.id) ?? null,
      originDateEarliest: d.origin_date_earliest,
      originDateLatest: d.origin_date_latest,
      places,
      cover: coverById.get(d.id) ?? null,
      lat: d.lat,
      lng: d.lng,
      depthAvailable,
      beatCount,
      cultureCount,
      venueCount,
    };

    if (typeof d.lat === "number" && typeof d.lng === "number") {
      pins.push({
        dishSlug: d.slug,
        dishName: name,
        placeLabel: places[0]?.name ?? "Published coordinates",
        lat: d.lat,
        lng: d.lng,
        depthAvailable,
      });
    } else {
      unmappedDishes.push({ slug: d.slug, name });
    }

    if (!depthAvailable) {
      gaps.push(`${name} does not have sourced depth chapters published yet.`);
    }
  }

  // Pairwise verdicts across all selected pairs (strictly per-side citations)
  const pairs: A2UIPairVerdict[] = [];
  for (let i = 0; i < orderedDishes.length; i++) {
    for (let j = i + 1; j < orderedDishes.length; j++) {
      const a = orderedDishes[i];
      const b = orderedDishes[j];
      if (!a || !b) continue;
      const nameA = dishNamesMap[a.slug] ?? a.canonical_name;
      const nameB = dishNamesMap[b.slug] ?? b.canonical_name;

      const linA = lineagesByDishId.get(a.id) ?? [];
      const linBById = new Map(
        (lineagesByDishId.get(b.id) ?? []).map((l) => [l.lineageId, l]),
      );
      const srcA = primarySourceByDishId.get(a.id) ?? null;
      const srcB = primarySourceByDishId.get(b.id) ?? null;

      const sharedLineages: A2UIPairLineageClaim[] = [];
      for (const la of linA) {
        const lb = linBById.get(la.lineageId);
        if (!lb) continue;
        if (onlySourced && !srcA && !srcB) continue;
        sharedLineages.push({
          lineageSlug: la.lineageSlug,
          lineageName: la.lineageName,
          lineageShortDescription: la.lineageShortDescription,
          dishASlug: a.slug,
          dishAName: nameA,
          roleA: la.role,
          confidenceA: la.confidenceLevel,
          explanationA: la.explanation,
          evidenceA: srcA?.evidence ?? null,
          citationIdA: srcA?.citationId ?? null,
          dishBSlug: b.slug,
          dishBName: nameB,
          roleB: lb.role,
          confidenceB: lb.confidenceLevel,
          explanationB: lb.explanation,
          evidenceB: srcB?.evidence ?? null,
          citationIdB: srcB?.citationId ?? null,
        });
      }

      const pairEdges = edges.filter(
        (e) =>
          (e.fromSlug === a.slug && e.toSlug === b.slug) ||
          (e.fromSlug === b.slug && e.toSlug === a.slug),
      );

      pairs.push(
        classifyPairVerdict({
          dishA: { slug: a.slug, name: nameA },
          dishB: { slug: b.slug, name: nameB },
          sharedLineages,
          relationsBetweenPair: pairEdges,
        }),
      );
    }
  }

  const overallKind = pairs.reduce<VerdictKind>(
    (best, current) =>
      VERDICT_RANK[current.kind] > VERDICT_RANK[best] ? current.kind : best,
    "unconnected",
  );

  const selectedSlugs = orderedDishes.map((d) => d.slug);
  const firstSlug = selectedSlugs[0] ?? "";
  const firstPair = pairs[0];
  const headline =
    pairs.length === 0
      ? `${dishNamesMap[firstSlug] ?? firstSlug} — add another dish to compare relationships`
      : pairs.length === 1 && firstPair
        ? firstPair.summary
        : overallKind === "documented_lineage"
          ? "At least one pair in this set shares a documented lineage role."
          : overallKind === "parallel"
            ? "Shared culinary cousins appear in this set without claimed direct descent."
            : overallKind === "shared_concept"
              ? "Dishes in this set share a broad concept without an asserted descent path."
              : overallKind === "family_only"
                ? "These dishes share form classification only; no historical transmission is recorded."
                : "No recorded lineages or links connect these dishes yet; compare their shared ingredients below.";

  return {
    query: input.query?.trim() || null,
    locale: input.locale,
    onlySourced,
    selectedSlugs,
    dishes: dishRecord,
    verdict: {
      overallKind,
      headline,
      pairs,
    },
    edges,
    matrix: {
      dishSlugs: selectedSlugs,
      dishNames: dishNamesMap,
      ingredients: buildVocabularyMatrix(selectedSlugs, ingredientsBySlug),
      categories: buildVocabularyMatrix(selectedSlugs, categoriesBySlug),
    },
    journey: {
      beats,
      movements,
    },
    viewport: {
      pins,
      arcs: edges.reduce<A2UIMapArc[]>((acc, edge) => {
        if (edge.classification) return acc;
        const fromDish = dishRecord[edge.fromSlug];
        const toDish = dishRecord[edge.toSlug];
        if (
          typeof fromDish?.lat === "number" &&
          typeof fromDish?.lng === "number" &&
          typeof toDish?.lat === "number" &&
          typeof toDish?.lng === "number"
        ) {
          acc.push({
            id: edge.id,
            fromSlug: edge.fromSlug,
            fromName: edge.fromName,
            fromLat: fromDish.lat,
            fromLng: fromDish.lng,
            toSlug: edge.toSlug,
            toName: edge.toName,
            toLat: toDish.lat,
            toLng: toDish.lng,
            relationType: edge.relationType,
            relationName: edge.relationName,
            hasSource: edge.hasSource,
          });
        }
        return acc;
      }, []),
      unmappedDishes,
    },
    sources: [...citationMap.values()],
    gaps,
  };
}
