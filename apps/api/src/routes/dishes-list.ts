import {
  db,
  dishes,
  flavorTag,
  heatLevel,
  mealTiming,
  servingFormat,
  servingTemp,
  textureTag,
} from "@gustale/db";
import { eq, ilike, or, type SQL, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { mapVariantsToUrls, pickPublicUrl } from "../lib/dish-helpers.js";
import { probeSpectrumCapabilities } from "../lib/dish-spectrum.js";
import { notArchivalScanSql } from "../lib/provenance-columns.js";

const flavorTagSet = new Set<string>(flavorTag);

const flavorListSchema = z
  .string()
  .max(200)
  .transform((raw) =>
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  )
  .refine((tags) => tags.length > 0 && tags.every((t) => flavorTagSet.has(t)), {
    message: "Invalid flavor tag",
  });

const listQuerySchema = z.object({
  q: z.string().max(200).optional(),
  language: z.string().length(2).default("en"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
  // The public list serves PUBLISHED dishes and nothing else, so the
  // only status it accepts is 'published'. See PUBLIC_LIST_STATUS below
  // for why, and for why 'draft' and 'archived' are a 400 here rather
  // than a filter.
  //
  // `published` is still accepted, because the web build, the sitemap
  // generator and the build checks all pass it explicitly, and a
  // third-party client may too.
  status: z.literal("published").optional(),
  country: z.string().max(100).optional(), // origin country name
  cuisine: z.string().max(100).optional(), // cuisine category (Korean cuisine, Italian cuisine…)
  type: z.string().max(100).optional(), // dish-type category (Noodle soup, Stew, Pasta…)
  ingredient: z.string().max(100).optional(),
  technique: z.string().max(100).optional(),
  region: z.string().max(100).optional(), // legacy alias for country
  category: z.string().max(100).optional(), // legacy alias for cuisine
  period: z.string().max(100).optional(), // historical era e.g. 1920-1950
  // A `dish_families` slug -- the canonical family dimension (123 in
  // use by published dishes). This used to read the legacy
  // `categories` kind='family' vocabulary, which has ONE published
  // dish in it, so the filter returned nothing for every value the
  // site offered.
  family: z.string().max(100).optional(),
  // A `dish_courses` slug -- the canonical GUS-014 course dimension.
  course: z.string().max(100).optional(),
  // Dish Data Spectrum (0076) sensory & serving discovery filters.
  flavor: flavorListSchema.optional(),
  heat: z.enum(heatLevel).optional(),
  texture: z.enum(textureTag).optional(),
  serving_temp: z.enum(servingTemp).optional(),
  serving_format: z.enum(servingFormat).optional(),
  meal_timing: z.enum(mealTiming).optional(),
  // The editorial dish/drink classification. See
  // db/migrations/0049_content_type.sql.
  content_type: z.enum(["dish", "drink"]).optional(),
  // THE SORT — and the one the public list used to refuse to offer.
  //
  // The list was ordered `view_count DESC, canonical_name ASC`: a
  // POPULARITY order. The design asks for "A-Z and Recently updated,
  // never popularity", and a default the design forbids is still a
  // default every reader gets.
  //
  // So the popularity order is GONE from the default path, and the
  // two orders the design asks for are the ones that remain:
  //
  //   name_asc     the dish's own name, A to Z. The default, because a
  //                list that starts at "A" is a list a reader can
  //                navigate by eye.
  //   updated_desc  the most recently edited first, for a reader who
  //                wants to see what the atlas learned lately.
  //
  // There is deliberately no `popularity` value. It is not a sort the
  // site offers, so it is not a sort the API offers either.
  sort: z.enum(["name_asc", "updated_desc"]).optional(),
});

export function registerDishListRoute(app: FastifyInstance): void {
  // List dishes
  app.get("/api/dishes", async (request, _reply) => {
    const params = listQuerySchema.parse(request.query);

    // THE PUBLIC LIST SERVES PUBLISHED DISHES. AND ONLY PUBLISHED ONES.
    //
    // This route is anonymous: no session, no role, no token. It is the
    // endpoint the static build, the sitemaps, the Open Data export and
    // every public page read. A `status` query parameter on it is
    // therefore not a filter a caller may widen -- it is a hole in the
    // wall.
    //
    // It WAS a hole. `status` was part of the query schema, so
    // `GET /api/dishes?status=draft` and `?status=archived` returned
    // those rows to anyone who asked. Verified against live on
    // 2026-12-14: `?status=archived` returned the 40 archived dishes,
    // full rows, to an unauthenticated caller.
    //
    // That matters for the Vanguard 100, where ~1,335 dishes move from
    // 'published' to 'draft'. With the parameter honoured, the demotion
    // would have been invisible: the rows would still be there, one
    // query string away.
    //
    // So the parameter is NOT a filter here. `?status=draft` and
    // `?status=archived` are a 400 -- the schema above only accepts
    // 'published' -- so a caller learns immediately that this route
    // cannot serve them, rather than silently receiving published rows
    // and mistaking them for drafts. `?status=published`, which the
    // build asks for, keeps working unchanged.
    //
    // A caller that wants a different status is an ADMINISTRATOR, and
    // administrators have their own route: GET /api/admin/dishes, which
    // is behind `requireRole(request, "admin")` and keeps its own
    // status filter. That route is deliberately NOT touched here.
    const PUBLIC_LIST_STATUS = "published";

    const whereClauses: SQL[] = [eq(dishes.status, PUBLIC_LIST_STATUS)];

    if (params.q) {
      whereClauses.push(
        or(
          ilike(dishes.canonicalName, `%${params.q}%`),
          ilike(dishes.shortDescription, `%${params.q}%`),
          ilike(dishes.slug, `%${params.q}%`),
        )!,
      );
    }

    if (params.country) {
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM geo_entities g WHERE g.id = dishes.origin_geo_id AND g.name ILIKE ${`%${params.country}%`})`,
      );
    }

    if (params.cuisine) {
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM dish_categories dc2 JOIN categories c2 ON c2.id = dc2.category_id WHERE dc2.dish_id = dishes.id AND c2.name ILIKE ${`%${params.cuisine}%`})`,
      );
    }

    if (params.type) {
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM dish_categories dc3 JOIN categories c3 ON c3.id = dc3.category_id WHERE dc3.dish_id = dishes.id AND c3.name ILIKE ${`%${params.type}%`})`,
      );
    }

    if (params.ingredient) {
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM dish_ingredients di JOIN ingredients i ON i.id = di.ingredient_id WHERE di.dish_id = dishes.id AND i.canonical_name ILIKE ${`%${params.ingredient}%`})`,
      );
    }

    // The technique the dish page shows (dish_techniques), not the old
    // preparation bucket: "Rice bowl" held chow mein and a porridge.
    if (params.technique) {
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM dish_dish_techniques dt2 JOIN dish_techniques t2 ON t2.id = dt2.value_id WHERE dt2.dish_id = dishes.id AND dt2.status = 'active' AND t2.slug = ${params.technique})`,
      );
    }

    if (params.period) {
      // Accept "1920", "1920-1950", "1920_1950" → match origin_date_earliest <= latest_year AND origin_date_latest >= earliest_year
      const parts = params.period.replace(/_/g, "-").split("-").filter(Boolean);
      const earliest = parts[0] ? parseInt(parts[0], 10) : null;
      const latest = parts[1] ? parseInt(parts[1], 10) : earliest;
      if (earliest !== null) {
        whereClauses.push(sql`dishes.origin_date_latest >= ${earliest}`);
      }
      if (latest !== null) {
        whereClauses.push(sql`dishes.origin_date_earliest <= ${latest}`);
      }
    }

    if (params.region) {
      // Legacy alias for country — same ILIKE on geo_entities.name
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM geo_entities g WHERE g.id = dishes.origin_geo_id AND g.name ILIKE ${`%${params.region}%`})`,
      );
    }

    if (params.category) {
      // Match by category slug (cuisine or dish-type) via the join table.
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM dish_categories dc JOIN categories c ON c.id = dc.category_id WHERE dc.dish_id = dishes.id AND c.slug = ${params.category})`,
      );
    }

    if (params.family) {
      // A `dish_families` slug -- the canonical family dimension.
      //
      // It used to read the legacy `categories` kind='family' rows,
      // which have ONE published dish between them, so the filter
      // returned an empty list for every value the site offered. The
      // site now points at `dish_families`, the same dimension the
      // `family=` dropdown and the atlas counts read.
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM dish_dish_families df5 JOIN dish_families f5 ON f5.id = df5.value_id WHERE df5.dish_id = dishes.id AND f5.slug = ${params.family} AND df5.status = 'active')`,
      );
    }

    if (params.content_type) {
      // The editorial dish/drink classification.
      whereClauses.push(sql`dishes.content_type = ${params.content_type}`);
    }

    const spectrumCaps = await probeSpectrumCapabilities();

    // Build dynamic WHERE conditions as raw SQL fragments.
    //
    // THE STATUS FRAGMENT IS NOT A PARAMETER. See PUBLIC_LIST_STATUS
    // above: this route is anonymous, so the status it filters on is
    // fixed at 'published' and the caller's `status` query parameter
    // cannot widen it. This fragment is the one that actually runs --
    // the `whereClauses` array above is built but never read.
    const whereFragments: (SQL | undefined)[] = [
      sql`d.status = ${PUBLIC_LIST_STATUS}`,
    ];
    if (params.q) {
      // THE SEARCH — the dish's OWN names, not only its English one.
      //
      // `dish_names` holds every name a dish goes by: the endonym
      // (the name in its own language and script), the exonym (the
      // name English gives it) and the romanization (the endonym
      // written in Latin letters). The `kind` column says which is
      // which, and all three are searched (plus `region_label` when
      // migration 0076 is present).
      const nameSearchCondition = spectrumCaps.hasDishNameRegion
        ? sql`EXISTS (
                SELECT 1 FROM dish_names n
                 WHERE n.dish_id = d.id
                   AND n.kind IN ('endonym', 'exonym', 'romanization')
                   AND (
                     n.name ILIKE ${`%${params.q}%`}
                     OR n.region_label ILIKE ${`%${params.q}%`}
                   )
              )`
        : sql`EXISTS (
                SELECT 1 FROM dish_names n
                 WHERE n.dish_id = d.id
                   AND n.kind IN ('endonym', 'exonym', 'romanization')
                   AND n.name ILIKE ${`%${params.q}%`}
              )`;
      whereFragments.push(
        or(
          sql`d.canonical_name ILIKE ${`%${params.q}%`}`,
          sql`d.short_description ILIKE ${`%${params.q}%`}`,
          sql`d.slug ILIKE ${`%${params.q}%`}`,
          nameSearchCondition,
        )!,
      );
    }
    if (params.country) {
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM geo_entities g WHERE g.id = d.origin_geo_id AND g.name ILIKE ${`%${params.country}%`})`,
      );
    }
    if (params.cuisine) {
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM dish_categories dc2 JOIN categories c2 ON c2.id = dc2.category_id WHERE dc2.dish_id = d.id AND c2.name ILIKE ${`%${params.cuisine}%`})`,
      );
    }
    if (params.type) {
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM dish_categories dc3 JOIN categories c3 ON c3.id = dc3.category_id WHERE dc3.dish_id = d.id AND c3.name ILIKE ${`%${params.type}%`})`,
      );
    }
    if (params.ingredient) {
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM dish_ingredients di JOIN ingredients i ON i.id = di.ingredient_id WHERE di.dish_id = d.id AND i.canonical_name ILIKE ${`%${params.ingredient}%`})`,
      );
    }
    if (params.technique) {
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM dish_dish_techniques dt2 JOIN dish_techniques t2 ON t2.id = dt2.value_id WHERE dt2.dish_id = d.id AND dt2.status = 'active' AND t2.slug = ${params.technique})`,
      );
    }
    if (params.region) {
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM geo_entities g WHERE g.id = d.origin_geo_id AND g.name ILIKE ${`%${params.region}%`})`,
      );
    }
    if (params.category) {
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM dish_categories dc JOIN categories c ON c.id = dc.category_id WHERE dc.dish_id = d.id AND c.slug = ${params.category})`,
      );
    }
    if (params.family) {
      // A `dish_families` slug -- the canonical family dimension.
      //
      // It used to read the legacy `categories` kind='family' rows,
      // which have ONE published dish between them, so the filter
      // returned an empty list for every value the site offered. The
      // site now points at `dish_families`, the same dimension the
      // `family=` dropdown and the atlas counts read.
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM dish_dish_families df5 JOIN dish_families f5 ON f5.id = df5.value_id WHERE df5.dish_id = d.id AND f5.slug = ${params.family} AND df5.status = 'active')`,
      );
    }
    if (params.course) {
      whereFragments.push(
        sql`EXISTS (SELECT 1 FROM dish_dish_courses ddc5 JOIN dish_courses dc5 ON dc5.id = ddc5.value_id WHERE ddc5.dish_id = d.id AND dc5.slug = ${params.course} AND ddc5.status = 'active')`,
      );
    }
    if (params.flavor || params.heat || params.texture) {
      if (!spectrumCaps.hasSensoryProfiles) {
        whereFragments.push(sql`FALSE`);
      } else {
        const sensoryPreds: SQL[] = [sql`sp_f.dish_id = d.id`];
        if (params.flavor && params.flavor.length > 0) {
          const tagParams = sql.join(
            params.flavor.map((t) => sql`${t}`),
            sql`, `,
          );
          sensoryPreds.push(
            sql`sp_f.flavor_tags @> ARRAY[${tagParams}]::text[]`,
          );
        }
        if (params.heat) {
          sensoryPreds.push(sql`sp_f.heat_level = ${params.heat}`);
        }
        if (params.texture) {
          sensoryPreds.push(sql`${params.texture} = ANY(sp_f.texture_tags)`);
        }
        whereFragments.push(
          sql`EXISTS (SELECT 1 FROM dish_sensory_profiles sp_f WHERE ${sql.join(sensoryPreds, sql` AND `)})`,
        );
      }
    }
    if (params.serving_temp || params.serving_format || params.meal_timing) {
      if (!spectrumCaps.hasServingProfiles) {
        whereFragments.push(sql`FALSE`);
      } else {
        const servingPreds: SQL[] = [sql`svp_f.dish_id = d.id`];
        if (params.serving_temp) {
          servingPreds.push(sql`svp_f.serving_temp = ${params.serving_temp}`);
        }
        if (params.serving_format) {
          servingPreds.push(
            sql`svp_f.serving_format = ${params.serving_format}`,
          );
        }
        if (params.meal_timing) {
          servingPreds.push(
            sql`${params.meal_timing} = ANY(svp_f.meal_timings)`,
          );
        }
        whereFragments.push(
          sql`EXISTS (SELECT 1 FROM dish_serving_profiles svp_f WHERE ${sql.join(servingPreds, sql` AND `)})`,
        );
      }
    }
    if (params.content_type) {
      whereFragments.push(sql`d.content_type = ${params.content_type}`);
    }
    if (params.period) {
      const parts = params.period.replace(/_/g, "-").split("-").filter(Boolean);
      const earliest = parts[0] ? parseInt(parts[0], 10) : null;
      const latest = parts[1] ? parseInt(parts[1], 10) : earliest;
      if (earliest !== null)
        whereFragments.push(sql`d.origin_date_latest >= ${earliest}`);
      if (latest !== null)
        whereFragments.push(sql`d.origin_date_earliest <= ${latest}`);
    }
    const whereClause = whereFragments.filter((f): f is SQL => f !== undefined);

    // Use raw SQL to avoid Drizzle's postgres-js prepared-statement incompatibility
    // with scalar-subquery columns in .select(). All values are parameterized via
    // ${} so there is no SQL injection risk.
    //
    // The cover predicate is built from the provenance columns THIS
    // database actually has. A database that has not run migration 0072
    // has no declaration columns, and naming one would be a PARSE
    // ERROR -- the whole dish list would fail. See
    // lib/provenance-columns.ts.
    const notArchival = await notArchivalScanSql("m");

    // THE ORDER — and the popularity order that used to be here.
    //
    // The list was `view_count DESC, canonical_name ASC`: the most
    // viewed first. The design asks for "A-Z and Recently updated,
    // never popularity", so the popularity order is GONE from the
    // default path. `name_asc` is the default because a list that
    // starts at "A" is a list a reader can navigate by eye.
    //
    // Both orders end with the name, so a dish never moves because of
    // a tie: the order is TOTAL and stable, which is what makes the
    // `?page=n` pages mean the same thing on every request.
    // THE COLLATION IS PINNED, and that is not a detail.
    //
    // `ORDER BY d.canonical_name` uses the DATABASE's collation, and
    // the site's databases do not agree: live is `C` (byte order) and
    // the CI-shaped test database is `en_US.utf8` (dictionary order).
    // They put "Java Rice" and "Javanese fried rice" in a different
    // order -- and a reader on page 2 of the LIVE site would see a
    // different dish than the build shows on page 2.
    //
    // That is not a cosmetic difference. `?page=n` is a page
    // contract: the same page must mean the same set of dishes on
    // every request, on every database, or the pagination lies.
    //
    // So the collation is stated: `COLLATE "C"` is the live
    // database's own, it is available in every Postgres, and it is
    // byte order -- which is the same order everywhere and the same
    // order in every language. The names are compared as the BYTES
    // the reader's keyboard would produce.
    const orderBy =
      params.sort === "updated_desc"
        ? sql`ORDER BY d.updated_at DESC, d.canonical_name COLLATE "C" ASC, d.slug ASC`
        : sql`ORDER BY d.canonical_name COLLATE "C" ASC, d.slug ASC`;

    const sensorySelect = spectrumCaps.hasSensoryProfiles
      ? sql`sp.flavor_tags AS sensory_flavor_tags, sp.heat_level AS sensory_heat_level, sp.texture_tags AS sensory_texture_tags`
      : sql`NULL::text[] AS sensory_flavor_tags, NULL::text AS sensory_heat_level, NULL::text[] AS sensory_texture_tags`;

    const sensoryJoin = spectrumCaps.hasSensoryProfiles
      ? sql`LEFT JOIN dish_sensory_profiles sp ON sp.dish_id = d.id`
      : sql``;

    const servingSelect = spectrumCaps.hasServingProfiles
      ? sql`svp.serving_temp AS serving_temp, svp.serving_format AS serving_format, svp.meal_timings AS serving_meal_timings`
      : sql`NULL::text AS serving_temp, NULL::text AS serving_format, NULL::text[] AS serving_meal_timings`;

    const servingJoin = spectrumCaps.hasServingProfiles
      ? sql`LEFT JOIN dish_serving_profiles svp ON svp.dish_id = d.id`
      : sql``;

    const rows = (await db.execute(sql`
      SELECT
        d.id,
        d.slug,
        d.canonical_name      AS canonical_name,
        d.short_description   AS short_description,
        d.origin_geo_id        AS origin_geo_id,
        g.name                AS origin_name,
        g.iso_code            AS origin_iso_code,
        d.status,
        d.content_type        AS content_type,
        d.view_count          AS view_count,
        d.updated_at           AS updated_at,
        fam.slug              AS family_slug,
        fam.name              AS family_name,
        crs.slug              AS course_slug,
        crs.name              AS course_name,
        meth.slug             AS method_slug,
        meth.name             AS method_name,
        cov.cover_storage_key AS cover_storage_key,
        cov.cover_variants    AS cover_variants,
        cov.cover_alt_text    AS cover_alt_text,
        cov.cover_width       AS cover_width,
        cov.cover_height      AS cover_height,
        pe.evidence_status   AS origin_evidence_status,
        nm.names              AS names,
        ${sensorySelect},
        ${servingSelect}
      FROM dishes d
      LEFT JOIN geo_entities g ON g.id = d.origin_geo_id
      ${sensoryJoin}
      ${servingJoin}
      LEFT JOIN LATERAL (
        SELECT dc.slug, dc.name
        FROM dish_dish_courses ddc
        JOIN dish_courses dc ON dc.id = ddc.value_id
        WHERE ddc.dish_id = d.id
          AND ddc.status = 'active'
        ORDER BY ddc.is_primary DESC, dc.slug, dc.id
        LIMIT 1
      ) crs ON true
      LEFT JOIN LATERAL (
        -- THE PLACE'S EVIDENCE — the claim behind the card's place.
        --
        -- The card prints "Greece" under the dish's name, and that is
        -- a CLAIM about where the dish comes from. The claim lives in
        -- the dish_place_associations table, one row per dish-and-place,
        -- with the evidence axes beside it.
        --
        -- This lateral picks the association on the dish's OWN
        -- origin_geo_id -- the place the dish's record names -- and
        -- only a PUBLISHED one. A withdrawn association is not a
        -- claim the site is making, so it is not a claim the card can
        -- print.
        --
        -- The evidence status comes back NULL when the dish has no
        -- published association for its origin, and the web omits the
        -- place in that case. The rule lives in the web's
        -- lib/dishFacts.ts: a place is shown only when it is
        -- Documented or Likely.
        SELECT a.evidence_status
        FROM dish_place_associations a
        WHERE a.dish_id = d.id
          AND a.entity_id = d.origin_geo_id
          AND a.entity_kind = 'place'
          AND a.publication_state = 'published'
        ORDER BY a.evidence_status = 'evidenced' DESC, a.id
        LIMIT 1
      ) pe ON true
      LEFT JOIN LATERAL (
        -- THE DISH'S OWN NAMES -- the endonym in its own script, the
        -- exonym English gives it, and the romanization.
        --
        -- They are gathered here, in the same query, so the LIST can
        -- carry them. The browse page needs them for two reasons:
        -- its search matches them (a reader who knows the dish as
        -- "비빔밥" must find it), and its card shows the native name.
        --
        -- Fetching them per dish from the DETAIL route would be one
        -- request per card -- the N+1 the design forbids -- so they
        -- belong here, on the payload the page already fetches.
        SELECT json_agg(
                 json_build_object(
                   'language', n.language,
                   'script', n.script,
                   'name', n.name,
                   'kind', n.kind,
                   'isPrimary', n.is_primary
                 )
                 ORDER BY n.is_primary DESC, n.language, n.name
               ) AS names
        FROM dish_names n
        WHERE n.dish_id = d.id
          AND n.kind IN ('endonym', 'exonym', 'romanization')
      ) nm ON true
      LEFT JOIN LATERAL (
        SELECT f.slug, f.name
        FROM dish_dish_families df
        JOIN dish_families f ON f.id = df.value_id
        WHERE df.dish_id = d.id
          AND df.status = 'active'
        -- ONLY A LISTED FAMILY IS RETURNED.
        --
        -- dish_families.listed (migration 0058) marks the families
        -- that are part of the PUBLISHED vocabulary: the FORM families
        -- that have a description. Everything else -- the placeholders
        -- like "Dish" and "Food", the COURSE and CUISINE and CONTENT
        -- TYPE rows, and the FORM families with no description -- is
        -- not listed.
        --
        -- WHY THE FILTER AND NOT A PREFERENCE
        -- ---------------------------------
        -- The first version of this ordered by f.listed DESC first,
        -- which PREFERRED a listed family but still fell back to an
        -- unlisted one. Measured on the live-shape copy, that changed
        -- NOTHING: 0 of 1,474 published dishes got a different family,
        -- because a dish that carries "dish" carries nothing else. The
        -- fallback is what put the placeholder back.
        --
        -- So the filter is a WHERE clause: a dish either has a listed
        -- family or it has NO family on this dimension. That is the
        -- honest answer. "Family: Dish" is not a shape, and the
        -- families directory is built from these families -- with the
        -- fallback it showed 123 entries, of which 96 were
        -- placeholders or description-less forms. With the filter it
        -- shows only the families that are really in the vocabulary.
        --
        -- 849 published dishes end up with no listed family: 820 carry
        -- only an unlisted one and 29 carry no family row at all. They
        -- are not left with a placeholder; they have no family, and the
        -- dish page says so rather than claiming a shape it does not
        -- have. Classifying them is editorial work (WP-R), not a
        -- migration's job.
        --
        -- MEASURED ON LIVE, 2026-11-16, after 0059 and 0058:
        --
        --   published dishes                        1474
        --   with a LISTED family                     625
        --   with only an unlisted family             820
        --   with no family row                        29
        --
        -- The 1,105 that appears elsewhere in this PR's prose is the
        -- count BEFORE 0059 -- when 106 families were listed. 0059
        -- gives 56 more families a description, and every one of them
        -- moves its dishes back into the "has a family" column. That
        -- is why the two numbers differ, and 849 is the one that
        -- describes the live database now.
        --
        -- The stable tie-break comes after the filter: without it, a
        -- dish with two active listed families of equal is_primary
        -- would get an ARBITRARY one, and the list, the search and the
        -- detail page could disagree between runs. The name then the
        -- id is stable and total.
        AND f.listed
        ORDER BY df.is_primary DESC, f.slug, f.id
        LIMIT 1
      ) fam ON true
      LEFT JOIN LATERAL (
        SELECT pm.slug, pm.name
        FROM dish_preparations dp
        JOIN preparation_methods pm ON pm.id = dp.method_id
        WHERE dp.dish_id = d.id
        ORDER BY dp.sequence_order ASC
        LIMIT 1
      ) meth ON true
      LEFT JOIN LATERAL (
        -- The dish's cover image, for the list thumbnail.
        --
        -- Only the PUBLIC variant keys are taken. The master file is
        -- in the private bucket and is not proxied at /media/*, so
        -- exposing it would 404 and would leak that it exists. The
        -- variants map is the only public surface, and the front-end
        -- builds its srcset from it.
        --
        -- The row is chosen by what it can actually SERVE, not by
        -- which one came first. A dish can have more than one cover
        -- row: the seed data left the original JPEG master attached
        -- to a few dishes, and that row's storage key points at the
        -- private bucket, so it 404s and it carries no dimensions.
        -- The <img> tag then has no width and height to reserve,
        -- and the list jumps as the image arrives.
        --
        -- So: prefer a row whose key is a public one and whose
        -- dimensions are known, then fall back to any row with a
        -- public key, then to whatever there is.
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
          -- An ARCHIVAL SCAN IS NEVER THE COVER. The trigger on
          -- media_attachments refuses a scan being attached as a cover,
          -- so this cannot be true for a row written after 0072. The
          -- exclusion is repeated here because a row that predates the
          -- trigger would otherwise still be served -- cropped, in a 4:3
          -- object-fit:cover frame -- as the dish's photograph.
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
      WHERE ${whereClause.length > 1 ? sql.join(whereClause, sql` AND `) : whereClause[0]}
      ${orderBy}
      LIMIT ${params.limit}
      OFFSET ${params.offset}
    `)) as {
      id: string;
      slug: string;
      canonical_name: string;
      short_description: string | null;
      origin_geo_id: string | null;
      origin_name: string | null;
      status: string;
      content_type: string | null;
      view_count: number;
      updated_at: Date;
      family_slug: string | null;
      family_name: string | null;
      course_slug: string | null;
      course_name: string | null;
      method_slug: string | null;
      method_name: string | null;
      cover_storage_key: string | null;
      cover_variants: Record<string, string> | null;
      cover_alt_text: string | null;
      cover_width: number | null;
      cover_height: number | null;
      origin_evidence_status: string | null;
      origin_iso_code: string | null;
      names: unknown;
      sensory_flavor_tags: string[] | null;
      sensory_heat_level: string | null;
      sensory_texture_tags: string[] | null;
      serving_temp: string | null;
      serving_format: string | null;
      serving_meal_timings: string[] | null;
    }[];

    // The TOTAL for this query -- the number of dishes that MATCH the
    // filters, not the number returned in this page.
    //
    // It is a second query rather than a window function, because the
    // page query's LEFT JOIN LATERALs (cover image, family, method)
    // would have to be reproduced exactly for a window count to match,
    // and a mismatch would produce a total that contradicts the list
    // next to it. This counts the same WHERE, with no joins.
    const countRow = (await db.execute(sql`
      SELECT count(*)::int AS total
      FROM dishes d
      WHERE ${whereClause.length > 1 ? sql.join(whereClause, sql` AND `) : whereClause[0]}
    `)) as { total: number }[];
    const total = countRow[0]?.total ?? 0;

    const result = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      canonicalName: row.canonical_name,
      shortDescription: row.short_description,
      originGeoId: row.origin_geo_id,
      originName: row.origin_name,
      status: row.status as "draft" | "published" | "archived",
      // The editorial dish/drink classification. It is an explicit
      // field on the row, not derived from the family tag.
      contentType: (row.content_type ?? "dish") as "dish" | "drink",
      viewCount: row.view_count,
      updatedAt:
        typeof row.updated_at === "string"
          ? row.updated_at
          : (row.updated_at as Date).toISOString(),
      familySlug: row.family_slug,
      familyName: row.family_name,
      courseSlug: row.course_slug ?? null,
      courseName: row.course_name ?? null,
      methodSlug: row.method_slug,
      methodName: row.method_name,
      sensory:
        (row.sensory_flavor_tags && row.sensory_flavor_tags.length > 0) ||
        row.sensory_heat_level ||
        (row.sensory_texture_tags && row.sensory_texture_tags.length > 0)
          ? {
              flavorTags: row.sensory_flavor_tags ?? [],
              heatLevel: row.sensory_heat_level ?? null,
              textureTags: row.sensory_texture_tags ?? [],
            }
          : null,
      serving:
        row.serving_temp ||
        row.serving_format ||
        (row.serving_meal_timings && row.serving_meal_timings.length > 0)
          ? {
              servingTemp: row.serving_temp ?? null,
              servingFormat: row.serving_format ?? null,
              mealTimings: row.serving_meal_timings ?? [],
            }
          : null,
      // THE PLACE'S EVIDENCE STATUS -- `unevidenced`, `provisional` or
      // `evidenced`, or null when the dish has no published association
      // for its own origin.
      //
      // It is on the LIST payload so that a card can decide whether to
      // print the place without a second request per dish. The design
      // asks for exactly that: no N+1, and the place shown only when
      // it is Documented or Likely.
      originEvidenceStatus: (row.origin_evidence_status ?? null) as
        | "unevidenced"
        | "provisional"
        | "evidenced"
        | null,
      // The origin's ISO code, so a client can tell the dish's own
      // language from its neighbours' without a second request. The
      // site's own `ownLanguageName` rule is keyed by it.
      originIsoCode: row.origin_iso_code,
      // The dish's own names -- the endonym, the exonym and the
      // romanization -- so the browse page's search can match them
      // and its card can show the native one, without fetching a
      // detail per dish.
      names: (row.names ?? []) as Array<{
        language: string;
        script: string | null;
        name: string;
        kind: string;
        isPrimary: boolean;
      }>,
      // The cover thumbnail, when the dish has one. `variantsUrls` is
      // keyed by width ("800", "1536") so the front-end can build a
      // srcset; `publicUrl` is the largest variant, which is what a
      // crawler or a browser without srcset support falls back to.
      // null when there is no cover — the front-end then shows the
      // neutral placeholder.
      cover: (() => {
        const variantsUrls = mapVariantsToUrls(row.cover_variants);
        if (Object.keys(variantsUrls).length === 0) return null;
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
      })(),
    }));

    return {
      dishes: result,
      limit: params.limit,
      offset: params.offset,
      // The number of dishes that MATCH the filters, not the number
      // in this page. The front-end shows it as the result count, so
      // it has to be the real total or the count contradicts the list.
      total,
      // Whether more rows exist past this page. Computed from `total`,
      // so it cannot disagree with it.
      hasMore: params.offset + result.length < total,
    };
  });
}
