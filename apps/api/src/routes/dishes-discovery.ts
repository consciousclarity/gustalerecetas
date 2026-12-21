import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { mapVariantsToUrls, pickPublicUrl } from "../lib/dish-helpers.js";
import { probeSpectrumCapabilities } from "../lib/dish-spectrum.js";
import { notArchivalScanSql } from "../lib/provenance-columns.js";

export function registerDishDiscoveryRoutes(app: FastifyInstance): void {
  // ─── Featured (the Startpage's 12) ─────────────────────────────────
  // GET /api/dishes/featured
  //
  // The rule is a RULE, not a hand-picked list: a dish is featured
  // when it has a PHOTO, a DEFINITION, an ORIGIN and a FAMILY. Every
  // dish that meets the rule is a candidate; the twelve shown are the
  // candidates with the most attention, and the rule is applied in the
  // query so anyone can check it.
  //
  // Why the rule and not a hand-picked list: a hand-picked list goes
  // stale the moment a dish is unpublished, and nobody can tell
  // whether a dish that is missing from it was left out on purpose.
  // With a rule, the twelve are reproducible and the exclusions are
  // explicable.
  //
  // The rule, in full:
  //
  //   PHOTO      a cover media attachment that can actually be served
  //   DEFINITION a non-empty short_description
  //   ORIGIN     an origin_geo_id
  //   FAMILY     an active link in dish_dish_families
  //
  // Measured on live, 2026-11-06: 1,474 published dishes, of which
  // 1,309 meet the rule.
  //
  // WHY `dish_families` AND NOT `categories`
  // --------------------------------------
  // `dish_families` is the family dimension the atlas counts read and
  // the dimension the `family=` filter is re-pointed at. The legacy
  // `categories` vocabulary has ONE published dish between its 77
  // slugs, so a rule that read it would qualify almost nothing.
  //
  // DRINKS ARE EXCLUDED. The Startpage has no drinks row until the
  // drink catalogue is large enough to promise (about 40 verified
  // drinks; there are 8). `content_type` is the editorial field that
  // says so, and it is read here -- not a family tag, because
  // Pelamushi proves the two can disagree.
  //
  // The order is deterministic: the most-viewed first, then the name,
  // so the same twelve come back for the same data.
  app.get("/api/dishes/featured", async (request) => {
    const schema = z.object({
      limit: z.coerce.number().int().min(1).max(24).default(12),
    });
    const params = schema.parse(request.query);

    const notArchival = await notArchivalScanSql("m");
    const rows = await db.execute(sql`
      SELECT
        d.id,
        d.slug,
        d.canonical_name      AS canonical_name,
        d.short_description   AS short_description,
        d.content_type        AS content_type,
        d.view_count          AS view_count,
        g.name                AS origin_name,
        f.slug                AS family_slug,
        f.name                AS family_name,
        cov.cover_storage_key AS cover_storage_key,
        cov.cover_variants    AS cover_variants,
        cov.cover_alt_text    AS cover_alt_text,
        cov.cover_width       AS cover_width,
        cov.cover_height      AS cover_height
      FROM dishes d
      JOIN geo_entities g ON g.id = d.origin_geo_id
      JOIN dish_dish_families j ON j.dish_id = d.id AND j.status = 'active'
      -- ONLY A LISTED FAMILY (migration 0058), the same rule the list
      -- route's lateral uses. The two must agree: a featured card
      -- shows a family, and the same dish in the list shows the same
      -- one. If this join kept an unlisted family, a dish could carry
      -- "Dish" on its featured card and a real family in the list.
      JOIN dish_families f ON f.id = j.value_id AND f.listed
      LEFT JOIN LATERAL (
        -- The cover row, chosen by what it can actually SERVE: a
        -- public storage key with known dimensions. The same rule the
        -- list route uses, so a featured card and a list thumbnail
        -- cannot disagree about which image is the cover.
        SELECT
          m.storage_key AS cover_storage_key,
          m.variants AS cover_variants,
          m.alt_text AS cover_alt_text,
          m.width    AS cover_width,
          m.height   AS cover_height
        FROM media_attachments ma
        JOIN media m ON m.id = ma.media_id
        WHERE ma.target_type = 'dish'
          AND ma.target_id = d.id
          AND ma.role = 'cover'
          -- An ARCHIVAL SCAN IS NEVER THE COVER. See the same exclusion in
          -- the dish-list lateral above: the trigger on media_attachments
          -- refuses a scan being attached as a cover, and this repeats the
          -- exclusion so a row that predates the trigger is not served as
          -- a cropped cover.
          -- The classifier is the DATABASE's function, so this read and
          -- the trigger cannot disagree about what counts as a scan --
          -- including about what counts as whitespace.
          --
          -- But the function arrives with migration 0072, and this code
          -- is deployed BEFORE the migration is applied to a given
          -- database (the owner's order is: migrate the database first,
          -- then rebuild -- but a rebuild is not atomic with a migrate,
          -- and a rollback to the old code must not break the site).
          --
          -- So the function is used WHEN IT EXISTS and the inline
          -- predicate is used when it does not. The inline form is the
          -- 0070 definition -- the same six fields, the same
          -- whitespace test -- and 0072's own migration proves the two
          -- agree on every row in the table.
          -- An archival scan is never the cover.
          --
          -- The classifier is the SAME six-field definition the database
          -- trigger uses, written out here so that this read does not
          -- DEPEND on migration 0072 having been applied to the
          -- database this API is talking to.
          --
          -- That dependency would be a real trap. Postgres resolves a
          -- function reference at PARSE time, so naming
          -- public.gus_media_is_archival_scan here would be a PARSE
          -- ERROR -- the whole dish list would fail -- on any database
          -- where 0072 has not been applied yet. The owner's order is
          -- migrate the database first and then rebuild, but a rebuild
          -- is not atomic with a migrate, and a rollback to the old code
          -- must not take the site down.
          --
          -- So the definition is stated in both places, and 0072's own
          -- migration PROVES they agree: it asserts, for every row in
          -- the media table, that this predicate and the database function give
          -- the same answer. If they ever drift, the migration fails
          -- rather than the site.
          AND ${notArchival}
        ORDER BY
          (m.storage_key LIKE 'dishes/%')::int DESC,
          (m.width IS NOT NULL AND m.height IS NOT NULL)::int DESC,
          ma.id
        LIMIT 1
      ) cov ON true
      WHERE d.status = 'published'
        -- PHOTO
        AND cov.cover_storage_key IS NOT NULL
        -- DEFINITION
        AND d.short_description IS NOT NULL
        AND length(trim(d.short_description)) > 0
        -- ORIGIN
        AND d.origin_geo_id IS NOT NULL
        -- FAMILY
        AND j.status = 'active'
        -- DRINKS ARE NOT FEATURED
        AND COALESCE(d.content_type, 'dish') = 'dish'
      ORDER BY d.view_count DESC, d.canonical_name ASC
      LIMIT ${params.limit}
    `);

    const dishes = (rows as any[]).map((row) => ({
      id: row.id,
      slug: row.slug,
      canonicalName: row.canonical_name,
      shortDescription: row.short_description,
      contentType: row.content_type,
      viewCount: row.view_count,
      originName: row.origin_name,
      familySlug: row.family_slug,
      familyName: row.family_name,
      // The URL comes from the shared picker, NOT from the raw storage
      // key. A featured cover can name a private master under
      // "unattached/", and interpolating that directly produced
      // "/media/unattached/<uuid>.jpg": a URL that 404s and, worse, leaks
      // the existence of a private object. `pickPublicUrl` returns the
      // largest published variant, or null when there is none.
      cover: row.cover_storage_key
        ? {
            publicUrl: pickPublicUrl(row.cover_storage_key, row.cover_variants),
            variantsUrls: mapVariantsToUrls(row.cover_variants),
            width: row.cover_width,
            height: row.cover_height,
            altText: row.cover_alt_text,
          }
        : null,
    }));

    return { dishes, count: dishes.length };
  });

  // Search by origin (geo proximity) — for the globe
  app.get("/api/dishes-by-region", async (request, _reply) => {
    const schema = z.object({
      bbox: z
        .string()
        .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/),
      language: z.string().length(2).default("en"),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    });
    const params = schema.parse(request.query);
    const [minLng, minLat, maxLng, maxLat] = params.bbox.split(",").map(Number);

    const result = await db.execute(sql`
      SELECT
        d.id, d.slug, d.canonical_name, d.short_description,
        d.origin_location,
        ST_Y(d.origin_location::geometry) AS lat,
        ST_X(d.origin_location::geometry) AS lng
      FROM dishes d
      WHERE d.status = 'published'
        AND d.origin_location IS NOT NULL
        AND d.origin_location && ST_MakeEnvelope(${minLng}, ${minLat}, ${maxLng}, ${maxLat}, 4326)
      LIMIT ${params.limit}
    `);

    return { dishes: result, count: (result as any[]).length };
  });

  // ─── Spectrum & Course Facets ───────────────────────────────────────
  // GET /api/dishes/facets
  //
  // Live published-dish counts across the GUS-014 course dimension and
  // the 0076 Dish Data Spectrum (flavor tags, heat levels, textures,
  // serving temperatures, serving formats, and meal timings).
  // Capability-checked so a database before migration 0076 returns
  // empty arrays rather than 500ing.
  app.get("/api/dishes/facets", async () => {
    const caps = await probeSpectrumCapabilities();

    const courseRows = (await db.execute(sql`
      SELECT dc.slug, dc.name, count(DISTINCT d.id)::int AS count
      FROM dishes d
      JOIN dish_dish_courses ddc ON ddc.dish_id = d.id AND ddc.status = 'active'
      JOIN dish_courses dc ON dc.id = ddc.value_id
      WHERE d.status = 'published'
      GROUP BY dc.slug, dc.name
      ORDER BY count DESC, dc.name ASC
    `)) as Array<{ slug: string; name: string; count: number }>;

    const [flavorRows, heatRows, textureRows] = caps.hasSensoryProfiles
      ? await Promise.all([
          db.execute(sql`
            SELECT tag AS value, count(DISTINCT d.id)::int AS count
            FROM dishes d
            JOIN dish_sensory_profiles sp ON sp.dish_id = d.id
            CROSS JOIN LATERAL unnest(sp.flavor_tags) AS tag
            WHERE d.status = 'published'
            GROUP BY tag
            ORDER BY count DESC, tag ASC
          `) as Promise<Array<{ value: string; count: number }>>,
          db.execute(sql`
            SELECT sp.heat_level AS value, count(DISTINCT d.id)::int AS count
            FROM dishes d
            JOIN dish_sensory_profiles sp ON sp.dish_id = d.id
            WHERE d.status = 'published' AND sp.heat_level IS NOT NULL
            GROUP BY sp.heat_level
            ORDER BY count DESC, sp.heat_level ASC
          `) as Promise<Array<{ value: string; count: number }>>,
          db.execute(sql`
            SELECT tag AS value, count(DISTINCT d.id)::int AS count
            FROM dishes d
            JOIN dish_sensory_profiles sp ON sp.dish_id = d.id
            CROSS JOIN LATERAL unnest(sp.texture_tags) AS tag
            WHERE d.status = 'published'
            GROUP BY tag
            ORDER BY count DESC, tag ASC
          `) as Promise<Array<{ value: string; count: number }>>,
        ])
      : [[], [], []];

    const [tempRows, formatRows, timingRows] = caps.hasServingProfiles
      ? await Promise.all([
          db.execute(sql`
            SELECT svp.serving_temp AS value, count(DISTINCT d.id)::int AS count
            FROM dishes d
            JOIN dish_serving_profiles svp ON svp.dish_id = d.id
            WHERE d.status = 'published' AND svp.serving_temp IS NOT NULL
            GROUP BY svp.serving_temp
            ORDER BY count DESC, svp.serving_temp ASC
          `) as Promise<Array<{ value: string; count: number }>>,
          db.execute(sql`
            SELECT svp.serving_format AS value, count(DISTINCT d.id)::int AS count
            FROM dishes d
            JOIN dish_serving_profiles svp ON svp.dish_id = d.id
            WHERE d.status = 'published' AND svp.serving_format IS NOT NULL
            GROUP BY svp.serving_format
            ORDER BY count DESC, svp.serving_format ASC
          `) as Promise<Array<{ value: string; count: number }>>,
          db.execute(sql`
            SELECT timing AS value, count(DISTINCT d.id)::int AS count
            FROM dishes d
            JOIN dish_serving_profiles svp ON svp.dish_id = d.id
            CROSS JOIN LATERAL unnest(svp.meal_timings) AS timing
            WHERE d.status = 'published'
            GROUP BY timing
            ORDER BY count DESC, timing ASC
          `) as Promise<Array<{ value: string; count: number }>>,
        ])
      : [[], [], []];

    return {
      courses: courseRows.map((r) => ({
        slug: r.slug,
        name: r.name,
        count: Number(r.count),
      })),
      flavors: flavorRows.map((r) => ({
        value: r.value,
        count: Number(r.count),
      })),
      heatLevels: heatRows.map((r) => ({
        value: r.value,
        count: Number(r.count),
      })),
      textures: textureRows.map((r) => ({
        value: r.value,
        count: Number(r.count),
      })),
      servingTemps: tempRows.map((r) => ({
        value: r.value,
        count: Number(r.count),
      })),
      servingFormats: formatRows.map((r) => ({
        value: r.value,
        count: Number(r.count),
      })),
      mealTimings: timingRows.map((r) => ({
        value: r.value,
        count: Number(r.count),
      })),
    };
  });
}
