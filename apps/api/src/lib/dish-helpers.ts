import { db, dishes } from "@gustale/db";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { mediaPublicUrl } from "../routes/media.js";
import { publishedRenditionCandidates } from "./archival-scan.js";

export const slugParamSchema = z.object({
  slug: z.string().min(1).max(200),
});

/**
 * Extract lat/lng from a PostGIS geometry column via ST_X/ST_Y.
 * Returns null if the column is NULL.
 * Uses raw SQL with the column name to avoid Drizzle's column-type
 * narrowing in custom SQL helpers.
 */
export async function extractLatLng(
  tableName: string,
  columnName: string,
  rowId: string,
): Promise<{ lat: number; lng: number } | null> {
  const result = await db.execute(
    sql`SELECT ST_Y(${sql.raw(`${tableName}.${columnName}`)}::geometry) AS lat,
                ST_X(${sql.raw(`${tableName}.${columnName}`)}::geometry) AS lng
          FROM ${sql.raw(tableName)}
         WHERE id = ${rowId}::uuid`,
  );
  const rows = result as unknown as Array<{
    lat: number | null;
    lng: number | null;
  }>;
  const row = rows[0];
  if (row?.lat == null || row?.lng == null) return null;
  return { lat: row.lat, lng: row.lng };
}

/**
 * Fire-and-forget view count increment.
 * Failure here must not break the read endpoint, so we swallow errors.
 */
export function bumpViewCount(dishId: string): void {
  db.update(dishes)
    .set({ viewCount: sql`${dishes.viewCount} + 1` })
    .where(eq(dishes.id, dishId))
    .catch((err) => {
      // Use a synthetic logger entry; we don't have the request logger here.
      // eslint-disable-next-line no-console
      console.error("view_count increment failed", err);
    });
}

/**
 * Build one facet kind's dropdown options.
 *
 * The options are the SLUGS that are actually in use, with their
 * labels and how many of the map's dishes carry each. A facet that no
 * dish carries is not offered — an option that filters everything out
 * is a control that lies about what it can do.
 *
 * The labels live in a flat `kind__slug` map, because the three kinds
 * are collected separately and their slugs could otherwise collide
 * (a family and a technique could share a slug).
 */
export function buildFacetOptions(
  labels: Map<string, string>,
  kind: "family" | "technique" | "course",
): { value: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const [key, name] of labels) {
    if (!key.startsWith(`${kind}__`)) continue;
    const slug = key.slice(kind.length + 2);
    if (!seen.has(slug)) seen.set(slug, name);
  }
  return [...seen.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Map a media row's `variants` JSONB (`{"800": "<key>", "1536": "<key>"}`)
 * to `{"800": "/media/<key>", "1536": "/media/<key>"}` for the front-end.
 *
 * Defined here as a local copy because dishes.ts is built into the API
 * bundle, and we don't want a circular import with media.ts (which
 * already exports `mediaPublicUrl`). Both helpers are pure functions of
 * the input; if they drift, the API test in media-public.test.ts catches it.
 */
export function mapVariantsToUrls(
  variants: Record<string, string> | null | undefined,
): Record<string, string> {
  if (!variants) return {};
  const out: Record<string, string> = {};

  // The SAME candidate list the attach route verifies.
  //
  // These readers cannot stat -- they are synchronous, and the dish page
  // is built at deploy time -- so they cannot know whether an object
  // exists. What they CAN do is refuse to emit a key that the attach
  // route would never have approved.
  //
  // Before, this iterated the raw map, so a row naming
  // {"800": "real.webp", "1600": "unattached/master.jpg"} emitted a URL
  // for the master, and a row with a nonsense width label emitted a URL
  // for a key the attach route had discarded. The readers and the attach
  // check must agree on which entries count, or the map that was verified
  // is not the map that is served.
  for (const candidate of publishedRenditionCandidates({ variants })) {
    out[String(candidate.width)] = mediaPublicUrl(candidate.key);
  }
  return out;
}

/**
 * Pick the canonical public URL for a media row.
 *
 * Only WebP variants go to the `gustale-public` bucket — the master
 * file (typically a JPG in `gustale-media/unattached/<uuid>.jpg`) is
 * private and not proxied at /media/*. So a naive `publicUrl =
 * mediaPublicUrl(storageKey)` would yield `/media/unattached/...jpg`
 * which 404s, and worse, would leak a hint that the private file
 * exists.
 *
 * This helper returns:
 *   - the URL of the largest variant (highest numeric width key) if
 *     the row has any variants — this is the WebP a `<img src>` (or
 *     a pre-srcset crawler) should land on
 *   - the storageKey-based URL only if the storageKey is recognisably
 *     in a *public* prefix (e.g. `dishes/<slug>/...` paths that the
 *     upload-and-promote flow writes to `gustale-public`)
 *   - null otherwise (master in `gustale-media/unattached/...` is
 *     not exposed; the variants map is the only public surface)
 *
 * Storage key conventions:
 *   - Private upload prefix (master JPG): `unattached/<uuid>.<ext>`
 *   - Public variant prefix (WebP): `dishes/<slug>/cover-<width>w.webp`
 *   - Future public-direct uploads could use any other path under
 *     `gustale-public/`; we conservatively only trust `dishes/...`
 *     here, since that's the only shape we currently use.
 */
export function pickPublicUrl(
  storageKey: string,
  variants: Record<string, string> | null | undefined,
): string | null {
  // The candidates come from the shared list, so this reader and the
  // attach route agree about which entries count. A key the attach route
  // would discard -- a master under "unattached/", or a nonsense width
  // label -- is never picked here.
  const candidates = publishedRenditionCandidates({ variants });
  const firstCandidate = candidates[0];
  if (firstCandidate) {
    return mediaPublicUrl(firstCandidate.key);
  }
  // No variants. Only return a URL if the storageKey is in a
  // recognisably-public path. `unattached/...` is the private upload
  // prefix and is never proxied; we return null to avoid leaking
  // existence.
  if (storageKey.startsWith("dishes/")) {
    return mediaPublicUrl(storageKey);
  }
  return null;
}
