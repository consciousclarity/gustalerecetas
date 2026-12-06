/**
 * Stage 3 DB grounder for `POST /api/a2ui/draft-assist`.
 *
 * Looks up:
 *   1. Exact slug / near-duplicate published dishes in `dishes`.
 *   2. Active `geo_entities` with real PostGIS centroids (`ST_Y`/`ST_X`)
 *      mentioned in the contributor's notes (never fabricates coordinates).
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import {
  buildDraftA2UISurface,
  type DraftAssistRequest,
  type DraftAssistResponse,
  type DraftDuplicateCandidate,
  type DraftGeoCandidate,
  inferDishName,
  slugifyDishName,
} from "./draft-copilot.js";

export async function groundAndBuildDraftSurface(
  request: DraftAssistRequest,
): Promise<DraftAssistResponse> {
  const inferredName = inferDishName(request.dishName, request.notes);
  const candidateSlug = slugifyDishName(inferredName);
  const nameLower = inferredName.toLowerCase();
  const notesLower = request.notes.toLowerCase();

  // 1. Duplicate / related dish check across existing catalogue
  const dupRows = candidateSlug
    ? ((await db.execute(sql`
        SELECT slug, canonical_name, short_description
          FROM dishes
         WHERE status = 'published'
           AND (
             slug = ${candidateSlug}
             OR lower(canonical_name) = ${nameLower}
             OR lower(canonical_name) LIKE ${`%${nameLower}%`}
             OR ${notesLower} LIKE '%' || lower(canonical_name) || '%'
           )
         ORDER BY
           CASE WHEN slug = ${candidateSlug} THEN 0 ELSE 1 END,
           length(canonical_name) DESC
         LIMIT 5
      `)) as unknown as Array<{
        slug: string;
        canonical_name: string;
        short_description: string | null;
      }>)
    : [];

  const duplicates: DraftDuplicateCandidate[] = dupRows.map((row) => ({
    slug: row.slug,
    name: row.canonical_name,
    shortDescription: row.short_description,
    exactSlugMatch: row.slug === candidateSlug,
  }));

  // 2. Match active `geo_entities` carrying real PostGIS centroids
  const geoRows = (await db.execute(sql`
    SELECT id,
           name,
           iso_code,
           entity_type,
           ST_Y(centroid::geometry)::float8 AS lat,
           ST_X(centroid::geometry)::float8 AS lng
      FROM geo_entities
     WHERE status = 'active'
       AND centroid IS NOT NULL
       AND length(name) >= 3
       AND ${notesLower} LIKE '%' || lower(name) || '%'
     ORDER BY
       CASE entity_type
         WHEN 'city' THEN 0
         WHEN 'region' THEN 1
         WHEN 'country' THEN 2
         ELSE 3
       END,
       length(name) DESC
     LIMIT 4
  `)) as unknown as Array<{
    id: string;
    name: string;
    iso_code: string | null;
    entity_type: string;
    lat: number;
    lng: number;
  }>;

  const geoCandidates: DraftGeoCandidate[] = geoRows
    .filter((r) => typeof r.lat === "number" && typeof r.lng === "number")
    .map((r) => ({
      id: r.id,
      name: r.name,
      isoCode: r.iso_code,
      entityType: r.entity_type,
      lat: r.lat,
      lng: r.lng,
    }));

  return buildDraftA2UISurface({
    request,
    duplicates,
    geoCandidates,
  });
}
