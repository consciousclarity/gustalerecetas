import {
  categories,
  citations,
  db,
  descriptionSentences,
  descriptionSentenceTranslations,
  dishCategories,
  dishes,
  dishIngredients,
  dishJourneyBeats,
  dishJourneyGaps,
  dishJourneyMovements,
  dishLineages,
  dishNames,
  dishPreparations,
  dishRelationsPublic,
  dishTags,
  dishVariants,
  geoEntities,
  ingredients,
  lineages,
  media,
  mediaAttachments,
  preparationMethods,
  preparationMethodTranslations,
  sources,
  statements,
  tags,
  users,
} from "@gustale/db";
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { httpError } from "../errors.js";
import {
  isArchivalScan,
  publishedRenditionCandidates,
} from "../lib/archival-scan.js";
import {
  isVisibleBeat,
  visibleBeatFilter,
} from "../lib/legacy-chapter-filter.js";
import { notArchivalScanSql } from "../lib/provenance-columns.js";
import {
  fetchVocabularyLabels,
  resolveLocale,
} from "../lib/vocabulary-labels.js";
import { mediaPublicUrl } from "./media.js";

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

const slugParamSchema = z.object({
  slug: z.string().min(1).max(200),
});

/**
 * Extract lat/lng from a PostGIS geometry column via ST_X/ST_Y.
 * Returns null if the column is NULL.
 * Uses raw SQL with the column name to avoid Drizzle's column-type
 * narrowing in custom SQL helpers.
 */
async function extractLatLng(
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
function bumpViewCount(dishId: string): void {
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
function buildFacetOptions(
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

export function registerDishRoutes(app: FastifyInstance): void {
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

    if (params.technique) {
      whereClauses.push(
        sql`EXISTS (SELECT 1 FROM dish_preparations dp2 JOIN preparation_methods pm2 ON pm2.id = dp2.method_id WHERE dp2.dish_id = dishes.id AND pm2.slug = ${params.technique})`,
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
      // which, and all three are searched.
      //
      // Why it matters: a reader who knows the dish as "비빔밥" or
      // "ガスパチョ" cannot find it in a search that only looks at
      // `canonical_name`. The site's whole claim is that a dish has
      // more than one name and that the atlas knows them, so the
      // search has to know them too.
      //
      // The match is on the NAME TEXT, in whatever script it is
      // written. There is no transliteration step and no
      // normalisation: a reader searching for "bibimbap" finds the
      // dish because its `canonical_name` says "Bibimbap", and a
      // reader searching for "비빔밥" finds it because its name row
      // says "비빔밥".
      whereFragments.push(
        or(
          sql`d.canonical_name ILIKE ${`%${params.q}%`}`,
          sql`d.short_description ILIKE ${`%${params.q}%`}`,
          sql`d.slug ILIKE ${`%${params.q}%`}`,
          sql`EXISTS (
                SELECT 1 FROM dish_names n
                 WHERE n.dish_id = d.id
                   AND n.kind IN ('endonym', 'exonym', 'romanization')
                   AND n.name ILIKE ${`%${params.q}%`}
              )`,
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
        sql`EXISTS (SELECT 1 FROM dish_preparations dp2 JOIN preparation_methods pm2 ON pm2.id = dp2.method_id WHERE dp2.dish_id = d.id AND pm2.slug = ${params.technique})`,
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
        meth.slug             AS method_slug,
        meth.name             AS method_name,
        cov.cover_storage_key AS cover_storage_key,
        cov.cover_variants    AS cover_variants,
        cov.cover_alt_text    AS cover_alt_text,
        cov.cover_width       AS cover_width,
        cov.cover_height      AS cover_height,
        pe.evidence_status   AS origin_evidence_status,
        nm.names              AS names
      FROM dishes d
      LEFT JOIN geo_entities g ON g.id = d.origin_geo_id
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
      methodSlug: row.method_slug,
      methodName: row.method_name,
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

  // Map view: flat list of all published dishes with origin coordinates.
  // MUST be registered before /api/dishes/:slug — find-my-way's radix tree
  // should prefer static over dynamic, but registering the static path
  // first makes the routing unambiguous and survives Fastify version
  // changes.
  app.get("/api/dishes/map", async (request, _reply) => {
    const params = z
      .object({
        language: z.string().length(2).default("en"),
        limit: z.coerce.number().int().min(1).max(10000).default(2000),
      })
      .parse(request.query);

    const _notArchival = await notArchivalScanSql("m");
    const rows = (await db.execute(sql`
      SELECT
        d.slug,
        d.canonical_name,
        d.short_description,
        d.view_count,
        ST_Y(d.origin_location::geometry)::float8 AS lat,
        ST_X(d.origin_location::geometry)::float8 AS lng,
        g.name        AS region_name,
        g.local_name  AS region_local_name,
        g.iso_code    AS region_iso_code,
        g.entity_type AS region_entity_type
      FROM dishes d
      LEFT JOIN geo_entities g ON g.id = d.origin_geo_id
      WHERE d.status = 'published'
        AND d.origin_location IS NOT NULL
      ORDER BY d.view_count DESC, d.canonical_name ASC
      LIMIT ${params.limit}
    `)) as unknown as Array<{
      slug: string;
      canonical_name: string;
      short_description: string | null;
      view_count: number;
      lat: number;
      lng: number;
      region_name: string | null;
      region_local_name: string | null;
      region_iso_code: string | null;
      region_entity_type: string | null;
    }>;

    // THE ATLAS FACETS.
    //
    // The atlas's filter rail drops three dropdowns over the map's
    // dishes. They are read from the taxonomy tables the dishes
    // actually carry, and each one is a LIST — the dish's own
    // vocabulary, not a global list joined in afterwards:
    //
    //   family     dish_dish_families -> dish_families (the LISTED ones)
    //   technique  dish_dish_techniques -> dish_techniques
    //   course     dish_dish_courses -> dish_courses
    //
    // The three are collected in ONE query, because three round trips
    // to build a filter rail is three round trips too many. The rows
    // are then grouped in JS and attached to each dish.
    //
    // WHY NOT "INGREDIENT" AND WHY NOT "PERIOD"
    //
    // The mockup's third dropdown says "Period". There is no period
    // vocabulary in the data: a dish carries an origin DATE RANGE
    // (`origin_date_earliest`/`latest`), and only 8 published dishes
    // have one. A dropdown of eight values, six of them empty, would be
    // a filter that cannot filter. The third dropdown is therefore the
    // dish's COURSE — the nearest thing the data actually has, with
    // 116 of the 121 map dishes carrying one.
    //
    // An ingredient dropdown IS possible, but only 1 of the 121 map
    // dishes has an ingredient recorded, so it would be a dropdown
    // offering one option. It is left out rather than shipped as a
    // control that cannot do anything.
    //
    // The facet rows are joined on the DISH's own published status, so
    // an unpublished dish's taxonomy never leaks into a filter.
    // The three facet kinds are told apart by their TABLE, so each
    // table's contribution is queried separately and the kind is
    // carried alongside. The map's dishes are few (121), so three
    // cheap queries beat one clever UNION that loses the kind.
    const FACET_KINDS = ["family", "technique", "course"] as const;
    const [familyRows, techniqueRows, courseRows, totalRows, placeRows] =
      await Promise.all([
        db.execute(sql`
        SELECT d.slug AS dish_slug, f.slug AS facet_slug, f.name AS facet_name
        FROM dishes d
        JOIN dish_dish_families l ON l.dish_id = d.id AND l.status = 'active'
        JOIN dish_families f ON f.id = l.value_id AND f.listed
        WHERE d.status = 'published' AND d.origin_location IS NOT NULL
      `),
        db.execute(sql`
        SELECT d.slug AS dish_slug, t.slug AS facet_slug, t.name AS facet_name
        FROM dishes d
        JOIN dish_dish_techniques dt ON dt.dish_id = d.id AND dt.status = 'active'
        JOIN dish_techniques t ON t.id = dt.value_id
        WHERE d.status = 'published' AND d.origin_location IS NOT NULL
      `),
        db.execute(sql`
        SELECT d.slug AS dish_slug, c.slug AS facet_slug, c.name AS facet_name
        FROM dishes d
        JOIN dish_dish_courses dc ON dc.dish_id = d.id AND dc.status = 'active'
        JOIN dish_courses c ON c.id = dc.value_id
        WHERE d.status = 'published' AND d.origin_location IS NOT NULL
      `),
        // THE DENOMINATOR: every published dish, mapped or not.
        //
        // The atlas's heading needs it. "121 dishes on the map" reads as
        // though the site has 121 dishes; "121 of 1,474" reads as what it
        // is -- a map that is still being filled in.
        db.execute(sql`
        SELECT count(*)::int AS total_published
        FROM dishes
        WHERE status = 'published'
      `),
        // THE PLACES THE MAPPED DISHES SIT IN.
        //
        // The count is of DISTINCT PLACES, taken from the dish's own
        // origin entity -- the same join the map itself uses, so the
        // number cannot disagree with the map's own labels.
        //
        // It is NOT a count of distinct coordinates: the dishes of one
        // country sit at many different points (a dish is located where
        // it was made), so counting points would report 69 places for
        // what is really 36.
        db.execute(sql`
        SELECT count(DISTINCT d.origin_geo_id)::int AS place_count
        FROM dishes d
        WHERE d.status = 'published'
          AND d.origin_location IS NOT NULL
          AND d.origin_geo_id IS NOT NULL
      `),
      ]);

    const totalPublished = Number(
      (totalRows as unknown as { total_published: number }[])[0]
        ?.total_published ?? 0,
    );
    const placeCount = Number(
      (placeRows as unknown as { place_count: number }[])[0]?.place_count ?? 0,
    );

    const facetsByDish = new Map<
      string,
      { family: string[]; technique: string[]; course: string[] }
    >();

    // The label for each facet slug, keyed `kind__slug` so a family and
    // a technique that share a slug do not collide.
    const facetLabels = new Map<string, string>();

    const addFacet = (
      dishSlug: string,
      kind: (typeof FACET_KINDS)[number],
      slug: string,
      name: string,
    ) => {
      let entry = facetsByDish.get(dishSlug);
      if (!entry) {
        entry = { family: [], technique: [], course: [] };
        facetsByDish.set(dishSlug, entry);
      }
      if (!entry[kind].includes(slug)) {
        entry[kind].push(slug);
      }
      // The name is carried along so the rail can label the option
      // without a second lookup.
      const labelKey = `${kind}__${slug}`;
      facetLabels.set(labelKey, name);
    };

    for (const r of familyRows as unknown as {
      dish_slug: string;
      facet_slug: string;
      facet_name: string;
    }[]) {
      addFacet(r.dish_slug, "family", r.facet_slug, r.facet_name);
    }
    for (const r of techniqueRows as unknown as {
      dish_slug: string;
      facet_slug: string;
      facet_name: string;
    }[]) {
      addFacet(r.dish_slug, "technique", r.facet_slug, r.facet_name);
    }
    for (const r of courseRows as unknown as {
      dish_slug: string;
      facet_slug: string;
      facet_name: string;
    }[]) {
      addFacet(r.dish_slug, "course", r.facet_slug, r.facet_name);
    }

    return {
      dishes: rows.map((r) => {
        const facets = facetsByDish.get(r.slug);
        return {
          slug: r.slug,
          canonicalName: r.canonical_name,
          shortDescription: r.short_description,
          viewCount: r.view_count,
          lat: r.lat,
          lng: r.lng,
          region: {
            name: r.region_name ?? "",
            localName: r.region_local_name,
            isoCode: r.region_iso_code,
            entityType: r.region_entity_type,
          },
          // The facets, as SLUGS. The label for each slug is in the
          // `facets` map below, so a dish carries no repeated label
          // text — 121 dishes would otherwise repeat "Curry" 30 times.
          facets: {
            family: facets?.family ?? [],
            technique: facets?.technique ?? [],
            course: facets?.course ?? [],
          },
        };
      }),
      // The facet vocabulary, with its labels, so the rail can build
      // its dropdowns from ONE map instead of three round trips.
      facets: {
        family: buildFacetOptions(facetLabels, "family"),
        technique: buildFacetOptions(facetLabels, "technique"),
        course: buildFacetOptions(facetLabels, "course"),
      },
      count: rows.length,
      // HOW MANY DISHES THE SITE HAS, AND HOW MANY OF THEM ARE MAPPED.
      //
      // The atlas's heading says "121 of 1,474 dishes have map
      // coordinates so far". Both numbers are needed for that sentence,
      // and they answer different questions:
      //
      //   totalPublished  every published dish, mapped or not
      //   count           the dishes ON the map
      //
      // A reader who sees only the mapped count cannot tell whether
      // the map is complete, and the site is far from complete -- so
      // the honest sentence needs the denominator.
      totalPublished,
      // How many distinct places the mapped dishes sit in.
      places: placeCount,
    };
  });

  // Get one dish by slug (with variants, ingredients, translations,
  // preparations, sources, media, origin geometry, editors)
  app.get("/api/dishes/:slug", async (request, _reply) => {
    const { slug } = slugParamSchema.parse(request.params);
    const query = request.query as { language?: string };
    const language = query.language ?? "en";
    // The locale for the vocabulary labels. `language` is what the
    // caller asked for; `locale` is the one we can actually serve, and
    // it falls back to English - the ADR's "English fallback with
    // notice", which the client shows when `locale` is not `language`.
    const locale = resolveLocale(language);

    const dish = await db
      .select()
      .from(dishes)
      .where(eq(dishes.slug, slug))
      .limit(1);

    if (dish.length === 0) {
      throw httpError(404, "not_found", "Dish not found");
    }

    const dishRow = dish[0]!;

    // A1: drafts (and archived) are not visible to anonymous reads.
    // Authenticated moderators+ would query a different route; out of scope here.
    if (dishRow.status !== "published") {
      throw httpError(404, "not_found", "Dish not found");
    }

    // Fire-and-forget: bump view count after the read.
    bumpViewCount(dishRow.id);

    // ADR-003 layer 2 — the dish's names.
    //
    // The PRIMARY name for the requested locale is the canonical name
    // for that locale, so it wins over the legacy dish_translations
    // name, which ADR-002 deprecates in favour of this table.
    //
    // All the names come back too, not just the primary: a dish can
    // have several names in one language (an endonym and a
    // romanization), and the UI shows the alternatives.
    const names = await db
      .select()
      .from(dishNames)
      .where(eq(dishNames.dishId, dishRow.id));

    // The languages the dish has a name in. Computed ONCE and used
    // for both `availableNameLanguages` and `availableLanguages`.
    const nameLanguages = [...new Set(names.map((n) => n.language))].sort();

    const namesForLocale = names.filter((n) => n.language === locale);
    const primaryName =
      namesForLocale.find((n) => n.isPrimary) ?? namesForLocale[0] ?? null;

    // Variants
    const variants = await db
      .select()
      .from(dishVariants)
      .where(eq(dishVariants.parentDishId, dishRow.id));

    // Ingredients
    const dishIngs = await db
      .select({
        ingredientId: dishIngredients.ingredientId,
        position: dishIngredients.position,
        quantity: dishIngredients.quantity,
        unit: dishIngredients.unit,
        isOptional: dishIngredients.isOptional,
        preparationNote: dishIngredients.preparationNote,
        name: ingredients.canonicalName,
        slug: ingredients.slug,
        // The ingredient's category from the taxonomy.
        //
        // The dish page needs it to tell a PREPARED COMPONENT from a
        // raw ingredient: "Béchamel sauce" is a component the dish is
        // built FROM, and it is not the same kind of thing as "Eggplant"
        // or "Milk". The category is what says so -- "savoury-sauces"
        // for the béchamel, "solanacea" for the eggplant.
        //
        // Without it the page had no way to fill the "Prepared
        // components" list, and it filled it with the preparation
        // METHOD instead ("Fried & topped"), which is a different kind
        // of thing entirely.
        category: ingredients.category,
      })
      .from(dishIngredients)
      .innerJoin(ingredients, eq(dishIngredients.ingredientId, ingredients.id))
      .where(eq(dishIngredients.dishId, dishRow.id))
      .orderBy(dishIngredients.position);

    // Categories
    const dishCats = await db
      .select({
        categoryId: dishCategories.categoryId,
        name: categories.name,
        slug: categories.slug,
        isPrimary: dishCategories.isPrimary,
      })
      .from(dishCategories)
      .innerJoin(categories, eq(dishCategories.categoryId, categories.id))
      .where(eq(dishCategories.dishId, dishRow.id));

    // Tags
    const dishTagRows = await db
      .select({
        tagId: dishTags.tagId,
        name: tags.name,
        slug: tags.slug,
      })
      .from(dishTags)
      .innerJoin(tags, eq(dishTags.tagId, tags.id))
      .where(eq(dishTags.dishId, dishRow.id));

    // Preparations: join with methods, plus translations for the requested language
    const dishPreps = await db
      .select({
        id: dishPreparations.id,
        methodId: dishPreparations.methodId,
        methodName: preparationMethods.name,
        methodSlug: preparationMethods.slug,
        steps: dishPreparations.steps,
        durationMinutes: dishPreparations.durationMinutes,
        difficulty: dishPreparations.difficulty,
        sequenceOrder: dishPreparations.sequenceOrder,
      })
      .from(dishPreparations)
      .innerJoin(
        preparationMethods,
        eq(dishPreparations.methodId, preparationMethods.id),
      )
      .where(eq(dishPreparations.dishId, dishRow.id))
      .orderBy(dishPreparations.sequenceOrder);

    // Fetch method translations for the requested language in one shot
    let methodTranslations: Array<{
      methodId: string;
      language: string;
      name: string;
      description: string | null;
    }> = [];
    if (dishPreps.length > 0) {
      const methodIds = dishPreps.map((p) => p.methodId);
      methodTranslations = await db
        .select()
        .from(preparationMethodTranslations)
        .where(
          and(
            inArray(preparationMethodTranslations.methodId, methodIds),
            eq(preparationMethodTranslations.language, language),
          ),
        );
    }
    const methodTranslationById = new Map(
      methodTranslations.map((m) => [m.methodId, m]),
    );

    // Sources / citations: for each citation on this dish, fetch the source.
    const dishCitations = await db
      .select({
        id: citations.id,
        claimText: citations.claimText,
        location: citations.location,
        addedAt: citations.addedAt,
        sourceId: citations.sourceId,
        sourceType: sources.sourceType,
        // The source CLASS is the tier -- S1 (primary historical) ...
        // S7 (unverified). The public page shows it in public words
        // ("Reference", "Primary source"), so it has to travel with
        // the citation. D21-12.
        sourceClass: sources.sourceClass,
        title: sources.title,
        authors: sources.authors,
        year: sources.year,
        publisher: sources.publisher,
        url: sources.url,
        citationText: sources.citationText,
        language: sources.language,
        reliability: sources.reliability,
      })
      .from(citations)
      .innerJoin(sources, eq(citations.sourceId, sources.id))
      .where(eq(citations.targetId, dishRow.id));

    // Media: gallery + cover image via media_attachments
    const dishMedia = await db
      .select({
        attachmentId: mediaAttachments.id,
        role: mediaAttachments.role,
        position: mediaAttachments.position,
        attachedAt: mediaAttachments.attachedAt,
        mediaId: media.id,
        storageKey: media.storageKey,
        mimeType: media.mimeType,
        byteSize: media.byteSize,
        width: media.width,
        height: media.height,
        altText: media.altText,
        credit: media.credit,
        license: media.license,
        // The rights provenance of an ARCHIVAL SCAN (migration 0070). All four
        // are null for a cover: a cover is not a scan. When they are set, the
        // public page shows the credit line with a link to the licence URI.
        rightsStatement: media.rightsStatement,
        sourceUrl: media.sourceUrl,
        holdingInstitution: media.holdingInstitution,
        rightsCredit: media.rightsCredit,
        // The BY-SA declarations (migration 0072): which transformation was
        // applied to the scan, and its share-alike obligation. The public
        // credit links the licence URI, so these two are carried for the
        // record rather than rendered separately.
        //
        rightsTransformations: media.rightsTransformations,
        rightsShareAlike: media.rightsShareAlike,
        variants: media.variants,
        uploadedAt: media.uploadedAt,
      })
      .from(mediaAttachments)
      .innerJoin(media, eq(mediaAttachments.mediaId, media.id))
      .where(eq(mediaAttachments.targetId, dishRow.id))
      .orderBy(mediaAttachments.position);

    // Cover image: prefer role='cover', else first gallery item.
    //
    // AN ARCHIVAL SCAN IS NEVER THE COVER. The cover is rendered in a 4:3
    // frame with `object-fit: cover`, which crops. A scan is shown
    // unmodified or not at all, so promoting one here would crop it
    // without any declaration of that transformation -- and the crop would
    // happen even though every attachment said "gallery", because this
    // fallback is exactly where a gallery-only scan becomes the cover.
    //
    // The attachment route refuses `role: 'cover'` for a scan; this is the
    // other half of that rule.
    //
    // An EXPLICIT cover attachment is filtered too. A scan attached as
    // `role='cover'` by a seed script, a Python script, or a row that
    // predates the database trigger would otherwise be returned here as
    // the cover, and the web crops it in its 4:3 frame. The attachment
    // route refuses such an attach and the trigger on media_attachments
    // blocks it, but the READER must not depend on those -- a row
    // inserted before the trigger existed is still in the table.
    const coverImage =
      dishMedia.find((m) => m.role === "cover" && !isArchivalScan(m)) ??
      dishMedia.find((m) => m.role === "gallery" && !isArchivalScan(m)) ??
      null;

    // Augment each media row with the same-origin public URL (and a
    // variants map keyed by nominal width). The dish page is build-time
    // SSG, so we want the URLs baked into the HTML — the front-end
    // doesn't need to call /signed-url for published media.
    //
    // `variants` is `{"<width>": "<storageKey>"}` on the row; we expose
    // it as `variantsUrls: {"<width>": "/media/<key>"}` for the front-end.
    //
    // The row's `publicUrl` is the *fallback* for `<img src>` (used by
    // browsers that don't understand srcset, and for the OG/Twitter
    // meta tags). It must be a real, same-origin URL that 200s. The
    // master storageKey typically points to the private `gustale-media`
    // bucket (which is NOT proxied at /media/*), so we use the largest
    // variant URL instead. If no variants are set, the row must be
    // either a public-bucket storageKey or it will 404 — we do not
    // silently expose private-bucket keys via /media.
    const shapedMedia = dishMedia.map((m) => ({
      ...m,
      publicUrl: pickPublicUrl(m.storageKey, m.variants),
      variantsUrls: mapVariantsToUrls(m.variants),
    }));
    const shapedCoverImage = coverImage
      ? {
          ...coverImage,
          publicUrl: pickPublicUrl(coverImage.storageKey, coverImage.variants),
          variantsUrls: mapVariantsToUrls(coverImage.variants),
        }
      : null;

    // Origin geo: entity + lat/lng from PostGIS
    let origin: {
      id: string;
      name: string;
      localName: string | null;
      isoCode: string | null;
      entityType: string;
      lat: number | null;
      lng: number | null;
    } | null = null;
    if (dishRow.originGeoId) {
      const geo = await db
        .select()
        .from(geoEntities)
        .where(eq(geoEntities.id, dishRow.originGeoId))
        .limit(1);
      if (geo[0]) {
        const latLng = await extractLatLng(
          "dishes",
          "origin_location",
          dishRow.id,
        );
        origin = {
          id: geo[0].id,
          name: geo[0].name,
          localName: geo[0].localName,
          isoCode: geo[0].isoCode,
          entityType: geo[0].entityType,
          lat: latLng?.lat ?? null,
          lng: latLng?.lng ?? null,
        };
      }
    } else if (dishRow.originLocation) {
      // Geometry might exist even without an entity FK (e.g. hand-pinned dish)
      const latLng = await extractLatLng(
        "dishes",
        "origin_location",
        dishRow.id,
      );
      if (latLng) {
        origin = {
          id: "",
          name: "",
          localName: null,
          isoCode: null,
          entityType: "point",
          lat: latLng.lat,
          lng: latLng.lng,
        };
      }
    }

    // Editors: createdBy + lastEditedBy → user objects (denormalised for the page)
    // Note: the domain `users` table (Gustale's plural) doesn't have an `image`
    // column — that's only on better-auth's `user` (singular). We just expose
    // the identity columns we have.
    const editorIds = [dishRow.createdBy, dishRow.lastEditedBy].filter(
      (v): v is string => v != null,
    );
    let editors: Array<{
      id: string;
      displayName: string;
      role: string;
    }> = [];
    if (editorIds.length > 0) {
      const editorRows = await db
        .select({
          id: users.id,
          displayName: users.displayName,
          role: users.role,
        })
        .from(users)
        .where(inArray(users.id, editorIds));
      editors = editorRows;
    }
    const createdBy = editors.find((u) => u.id === dishRow.createdBy) ?? null;
    const lastEditedBy =
      editors.find((u) => u.id === dishRow.lastEditedBy) ?? null;

    // -----------------------------------------------------------------
    // The vocabulary dimensions, with their translated labels.
    //
    // ADR-003 layer 1: every controlled-vocabulary label is translated
    // once per locale, so a dish page shows its dimension names in the
    // reader's language. The English label lives in the dimension's own
    // table; the translation lives in vocabulary_labels.
    //
    // The six dimension join tables share a shape (dish_id, value_id,
    // is_primary, status), so they are read as one query rather than
    // six.
    // -----------------------------------------------------------------
    // -----------------------------------------------------------------
    // ONLY A LISTED FAMILY IS RETURNED BY THE FAMILY BRANCH.
    //
    // The family branch of this query had no "f.listed" filter, so it
    // was the ONE family read in this file that could still surface an
    // unlisted placeholder. MEASURED ON LIVE, 2026-11-22: the LIST
    // route returns familySlug: null for a dish whose only family is
    // unlisted, while this DETAIL route returned the placeholder
    // dimension family/dish for the same dish. The dish page then
    // rendered "Family: Dish" linking to /families/dish, which is a
    // 404.
    //
    // The asymmetry was the bug: a dish's family must not depend on
    // which route asks. Three other queries in this file already
    // filter on f.listed (the list route's family_slug LATERAL, the
    // map facets, and the atlas connections); this one was missed.
    //
    // With the filter, an unclassified dish has no family dimension,
    // and the facts row reads "Not yet classified" (D21-6) instead of
    // naming a bucket that does not exist.
    // -----------------------------------------------------------------
    const dimensionRows = await db.execute(sql`
      SELECT 'family'::text              AS vocabulary, f.id AS value_id, f.slug, f.name,
             true AS is_primary
        FROM dish_dish_families j
        JOIN dish_families f ON f.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
         AND f.listed
      UNION ALL
      SELECT 'cuisine'::text             , c.id, c.slug, c.name, j.is_primary
        FROM dish_dish_cuisines j
        JOIN dish_cuisines c ON c.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'technique'::text           , t.id, t.slug, t.name, true
        FROM dish_dish_techniques j
        JOIN dish_techniques t ON t.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'tradition'::text           , t.id, t.slug, t.name, true
        FROM dish_dish_traditions j
        JOIN dish_traditions t ON t.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'context'::text             , c.id, c.slug, c.name, true
        FROM dish_dish_contexts j
        JOIN dish_contexts c ON c.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'ingredient_category'::text , i.id, i.slug, i.name, true
        FROM dish_dish_ingredient_categories j
        JOIN ingredient_categories i ON i.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      ORDER BY vocabulary, slug
    `);

    const dimensionRowsRaw = dimensionRows as unknown as Array<{
      vocabulary: string;
      value_id: string;
      slug: string;
      name: string;
      is_primary: boolean;
    }>;

    // One label query per vocabulary, in the requested locale. The
    // English label is the dimension's own name, so a missing
    // translation falls back to it.
    const dimensionsByVocabulary = new Map<string, typeof dimensionRowsRaw>();
    for (const row of dimensionRowsRaw) {
      const list = dimensionsByVocabulary.get(row.vocabulary) ?? [];
      list.push(row);
      dimensionsByVocabulary.set(row.vocabulary, list);
    }

    const dimensionLabels = new Map<string, Map<string, string>>();
    for (const [vocabulary, rows] of dimensionsByVocabulary) {
      const labels = await fetchVocabularyLabels(
        vocabulary,
        rows.map((r) => r.value_id),
        locale,
      );
      dimensionLabels.set(vocabulary, labels);
    }

    const dimensions = dimensionRowsRaw.map((row) => ({
      vocabulary: row.vocabulary,
      valueId: row.value_id,
      slug: row.slug,
      name: dimensionLabels.get(row.vocabulary)?.get(row.value_id) ?? row.name,
      isPrimary: row.is_primary,
    }));

    // The dimensions that are explicitly unset, so the UI can say
    // "no evidence" rather than showing nothing.
    const unsetRows = await db.execute(sql`
      SELECT dimension, reason FROM dish_dimension_unset
       WHERE dish_id = ${dishRow.id}
    `);

    // The evidence status — the Pool A publication badge.
    //
    // A dish is UNEVIDENCED when it has statements and NONE of them
    // has reached `verified`. The Pool A dishes each carry one
    // statement whose only citation is an S6 (discovery-only) source,
    // so they are all `research_pending`: classified, discoverable,
    // published — and not yet evidenced.
    //
    // The badge is derived, never stored, so it cannot drift from the
    // statements. A dish with NO statements at all (the 121 legacy
    // published dishes, which predate the claims model) is NOT
    // unevidenced — they carry the legacy `citations` rows instead,
    // and showing a badge on them would be a false claim.
    const statementRows = await db
      .select({ status: statements.status })
      .from(statements)
      .where(
        and(
          eq(statements.subjectType, "dish"),
          eq(statements.subjectId, dishRow.id),
        ),
      );

    const verifiedCount = statementRows.filter(
      (s) => s.status === "verified" || s.status === "published",
    ).length;
    const unevidenced = statementRows.length > 0 && verifiedCount === 0;
    // ADR-003 layer 3b — the prose.
    //
    // The description is stored as SENTENCES, and each sentence is
    // translated individually. The English sentence is canonical; the
    // translation references it, so it inherits the source's claim
    // anchors without copying them.
    //
    // The response carries BOTH:
    //   - `description`, the text to render (the translation, or the
    //     English sentence when there is no translation, or the whole
    //     English description when the sentences are not available);
    //   - `descriptionSentences`, the sentence list, so a client can
    //     show which part is machine-translated and which is
    //     reviewed.
    //
    // `machineTranslated` is true when any sentence being shown is
    // not reviewed — the ADR's "machine-translated" badge.
    const englishSentences = await db
      .select()
      .from(descriptionSentences)
      .where(
        and(
          eq(descriptionSentences.dishId, dishRow.id),
          eq(descriptionSentences.locale, "en"),
        ),
      )
      .orderBy(
        asc(descriptionSentences.field),
        asc(descriptionSentences.position),
      );

    const sentenceTranslations = await db
      .select()
      .from(descriptionSentenceTranslations)
      .where(
        and(
          eq(
            descriptionSentenceTranslations.locale,
            locale === "en" ? "en" : locale,
          ),
        ),
      );

    const translationBySentence = new Map(
      sentenceTranslations.map((t) => [t.sourceSentenceId, t]),
    );

    const proseSentences: Array<{
      id: string;
      field: "short" | "long";
      position: number;
      text: string;
      status: "draft" | "machine" | "reviewed";
      isStale: boolean;
      machineTranslated: boolean;
    }> = [];

    for (const sentence of englishSentences) {
      const translation = translationBySentence.get(sentence.id);
      const useTranslation =
        translation !== undefined && locale !== "en" && !translation.isStale;

      proseSentences.push({
        id: sentence.id,
        field: sentence.field as "short" | "long",
        position: sentence.position,
        text: useTranslation ? translation.text : sentence.text,
        status: (useTranslation ? translation.status : "reviewed") as
          | "draft"
          | "machine"
          | "reviewed",
        isStale: translation?.isStale ?? false,
        // The badge: anything that is not reviewed is machine
        // translated, from the reader's point of view.
        machineTranslated: useTranslation && translation.status !== "reviewed",
      });
    }

    const shortSentences = proseSentences.filter((x) => x.field === "short");
    //
    // GUS-239: the legacy `dish_translations.description` fallback is
    // gone. The sentences ARE the description — and they were already
    // byte-identical to it: all 121 published dishes had a legacy
    // description that was exactly the concatenation of their 'short'
    // sentences. Verified before the fallback was removed, not after.
    const proseDescription =
      shortSentences.length > 0
        ? shortSentences.map((x) => x.text).join("")
        : dishRow.shortDescription;

    const unsetDimensions = (
      unsetRows as unknown as Array<{ dimension: string; reason: string }>
    ).map((r) => ({ dimension: r.dimension, reason: r.reason }));

    return {
      dish: {
        ...dishRow,
        // GUS-239: the legacy `dish_translations.name` fallback is
        // gone. `dish_names` is the name source, and every published
        // dish has at least one row in it.
        name: primaryName?.name ?? dishRow.canonicalName,
        description: proseDescription,
        // ADR-003 layer 3b — the sentence-level prose.
        descriptionSentences: proseSentences,
        // The ADR's badge: the prose is machine-translated unless
        // every sentence being shown has been reviewed.
        machineTranslated: proseSentences.some((x) => x.machineTranslated),
        createdBy,
        lastEditedBy,
      },
      origin,
      variants,
      ingredients: dishIngs,
      categories: dishCats,
      tags: dishTagRows,
      dimensions,
      unsetDimensions,
      // The Pool A publication badge: this dish is published but none
      // of its statements is verified, so the page must say so.
      unevidenced,
      evidence: {
        statementCount: statementRows.length,
        verifiedCount,
      },
      // Every name the dish has, in every language, with its kind and
      // script. The client picks the one to show; the API has already
      // chosen the primary for the requested locale.
      names: names.map((n) => ({
        language: n.language,
        script: n.script,
        name: n.name,
        kind: n.kind,
        isPrimary: n.isPrimary,
      })),
      // The languages the dish has a name in, so the UI can offer a
      // language switcher.
      availableNameLanguages: nameLanguages,
      preparations: dishPreps.map((p) => ({
        id: p.id,
        methodId: p.methodId,
        methodSlug: p.methodSlug,
        methodName: methodTranslationById.get(p.methodId)?.name ?? p.methodName,
        steps: p.steps,
        durationMinutes: p.durationMinutes,
        difficulty: p.difficulty,
        sequenceOrder: p.sequenceOrder,
      })),
      sources: dishCitations,
      media: shapedMedia,
      coverImage: shapedCoverImage,
      // GUS-239: the legacy table's language list is gone. The
      // languages a dish has are the languages its NAMES are in —
      // which is the same list as `availableNameLanguages` above.
      // The key is kept because it is part of the published API
      // contract; the value is now derived from the same source.
      availableLanguages: nameLanguages,
      // The locale actually served for the vocabulary labels, and the
      // one that was asked for. When they differ, the client shows the
      // English-fallback notice.
      locale,
      requestedLocale: language,
    };
  });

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

  // ─── Related dishes (the food-genealogy network) ─────────────────────
  // GET /api/dishes/:slug/relations
  //
  // Returns the curated relations for a dish, grouped by relation_type
  // and ordered by strength descending. Each entry includes the related
  // dish's slug + name + cuisine slug + country name so the UI can render
  // a card without a second request.
  //
  // Anonymous-readable. Only published dishes appear on the other end of
  // the edge (drafts/archived are filtered out so we don't leak WIP).
  app.get("/api/dishes/:slug/relations", async (request, _reply) => {
    const { slug } = slugParamSchema.parse(request.params);

    // 1) Resolve the source dish → id.
    const src = await db
      .select({ id: dishes.id })
      .from(dishes)
      .where(eq(dishes.slug, slug))
      .limit(1);
    if (src.length === 0 || !src[0]) {
      throw httpError(404, "not_found", "Dish not found");
    }
    const sourceId = src[0].id;

    // 2) Pull all outgoing relations + the related dish summary + its
    //    cuisine (primary category) + country (origin geo).
    //
    // We LEFT JOIN categories and geo_entities to surface the related
    // dish's cuisine/region in one round trip. Filtering on
    // `dishes.status = 'published'` keeps unpublished siblings out.
    // GUS-224 Option B: `dish_relations` now holds ONE directed row per
    // relation. The inverse is derived for SYMMETRIC types only, and
    // quarantined rows are excluded from the public view. Reading through
    // `dish_relations_public` gives both behaviours in one place.
    //
    //   dish_relations_public = dish_relations_symmetric WHERE status='active'
    //   dish_relations_symmetric emits the inverse for symmetric types only
    //
    // A directional type (ancestor, diaspora) therefore appears exactly once,
    // in its true direction - never mirrored.
    const rows = await db
      // DISTINCT ON the source row: the view emits a symmetric relation
      // twice (the row and its inverse) and both match the WHERE clause
      // below. De-duplicating on the source row id keeps each relation
      // once, in its true direction.
      .select({
        relationId: sql<string>`${dishRelationsPublic.sourceRowId}`,
        relationType: sql<string>`${dishRelationsPublic.relationType}`,
        reason: dishRelationsPublic.reason,
        strength: dishRelationsPublic.strength,
        toDishId: sql<string>`CASE WHEN ${dishRelationsPublic.fromDishId} = ${sourceId}
                                    THEN ${dishRelationsPublic.toDishId}
                                    ELSE ${dishRelationsPublic.fromDishId} END`,
        toDishSlug: dishes.slug,
        toDishName: dishes.canonicalName,
        toDishShortDescription: dishes.shortDescription,
        toDishOriginName: geoEntities.name,
        toDishOriginIso: geoEntities.isoCode,
        toCuisineSlug: categories.slug,
        toCuisineName: categories.name,
      })
      .from(dishRelationsPublic)
      // `toDishId` in the view is the OTHER end of the relation relative
      // to the requested dish: the view's `to_dish_id` when the relation
      // points away from the source, and its `from_dish_id` when it points
      // at the source. `relatedDishId` is resolved with the same CASE.
      .innerJoin(
        dishes,
        eq(
          dishes.id,
          sql`CASE WHEN ${dishRelationsPublic.fromDishId} = ${sourceId}
                   THEN ${dishRelationsPublic.toDishId}
                   ELSE ${dishRelationsPublic.fromDishId} END`,
        ),
      )
      .leftJoin(geoEntities, eq(dishes.originGeoId, geoEntities.id))
      // Only the primary cuisine category — secondary dish-types would
      // muddy the "what cuisine is this?" answer the UI needs.
      .leftJoin(
        dishCategories,
        and(
          eq(dishCategories.dishId, dishes.id),
          eq(dishCategories.isPrimary, true),
        ),
      )
      .leftJoin(categories, eq(dishCategories.categoryId, categories.id))
      // The relation may point AT this dish (the descendant side of an
      // 'ancestor' relation) or FROM it. The old storage kept both
      // directions as separate rows, so querying only `from_dish_id`
      // worked. Under Option B there is ONE directed row per relation, so
      // the query must consider both ends.
      //
      // The view emits the inverse ONLY for symmetric types, so a
      // directional relation appears exactly once — in its true
      // direction. For a SYMMETRIC type the view emits both the row and
      // its inverse, and both match this query, so the result is
      // de-duplicated by `source_row_id` (DISTINCT ON). The relation is
      // reported once, with `relatedDishId` = the other end.
      .where(
        and(
          or(
            eq(dishRelationsPublic.fromDishId, sourceId),
            eq(dishRelationsPublic.toDishId, sourceId),
          ),
          eq(dishes.status, "published"),
        ),
      )
      .orderBy(desc(dishRelationsPublic.strength), asc(dishes.canonicalName));

    // 3) Group by relation_type for the UI. Within each group, sort
    //    is already correct (by strength desc, then name asc).
    type RelatedRow = {
      slug: string;
      name: string;
      shortDescription: string | null;
      cuisineSlug: string | null;
      cuisineName: string | null;
      countryName: string | null;
      isoCode: string | null;
      relationId: string;
      relationType: string;
      reason: string | null;
      strength: number;
    };

    // De-duplicate by source relation row. The view emits a SYMMETRIC
    // relation twice (the row and its inverse) and both match the WHERE
    // clause above, so the same relation can arrive twice. A DIRECTIONAL
    // relation arrives once - its inverse is deliberately not emitted.
    //
    // The relation set per dish is tiny (<= ~12 rows), so an in-memory
    // de-duplication is simpler and clearer than a DISTINCT ON subquery.
    const seenRelations = new Set<string>();
    const grouped: Record<string, RelatedRow[]> = {};
    for (const r of rows) {
      if (seenRelations.has(r.relationId)) continue;
      seenRelations.add(r.relationId);
      const bucket = grouped[r.relationType] ?? [];
      bucket.push({
        slug: r.toDishSlug,
        name: r.toDishName,
        shortDescription: r.toDishShortDescription,
        cuisineSlug: r.toCuisineSlug,
        cuisineName: r.toCuisineName,
        countryName: r.toDishOriginName,
        isoCode: r.toDishOriginIso,
        relationId: r.relationId,
        relationType: r.relationType,
        reason: r.reason,
        strength: r.strength,
      });
      grouped[r.relationType] = bucket;
    }

    return {
      sourceSlug: slug,
      totalRelations: rows.length,
      relationsByType: grouped,
    };
  });

  // GET /api/dishes/:slug/journey — ordered journey beats + optional sources.
  // Empty beats → 200 { beats: [] } (UI hides the section). Unknown slug → 404.
  app.get("/api/dishes/:slug/journey", async (request) => {
    const { slug } = slugParamSchema.parse(request.params);

    const src = await db
      .select({ id: dishes.id, status: dishes.status })
      .from(dishes)
      .where(eq(dishes.slug, slug))
      .limit(1);
    if (src.length === 0 || !src[0] || src[0].status !== "published") {
      throw httpError(404, "not_found", "Dish not found");
    }
    const dishId = src[0].id;

    const beatRows = await db
      .select({
        id: dishJourneyBeats.id,
        sequence: dishJourneyBeats.sequence,
        placeName: dishJourneyBeats.placeName,
        lat: dishJourneyBeats.lat,
        lng: dishJourneyBeats.lng,
        yearApprox: dishJourneyBeats.yearApprox,
        label: dishJourneyBeats.label,
        confidence: dishJourneyBeats.confidence,
        title: dishJourneyBeats.title,
        dateLabel: dishJourneyBeats.dateLabel,
        datePrecision: dishJourneyBeats.datePrecision,
        evidenceKind: dishJourneyBeats.evidenceKind,
        locator: dishJourneyBeats.locator,
        authors: dishJourneyBeats.authors,
        placeRole: dishJourneyBeats.placeRole,
        scopeNote: dishJourneyBeats.scopeNote,
        bounds: dishJourneyBeats.bounds,
        regions: dishJourneyBeats.regions,
        sourceId: sources.id,
        sourceTitle: sources.title,
        sourceUrl: sources.url,
        sourceCitationText: sources.citationText,
        sourceYear: sources.year,
        sourceReliability: sources.reliability,
        // The source CLASS (S1 primary ... S6 reference/Wikipedia). The
        // web needs it to apply the G2 rule (a reference work is not a
        // source) in the mock and snapshot builds, which do not go
        // through this API.
        sourceClass: sources.sourceClass,
      })
      .from(dishJourneyBeats)
      .leftJoin(sources, eq(dishJourneyBeats.sourceId, sources.id))
      .where(
        and(
          eq(dishJourneyBeats.dishId, dishId),
          // The legacy-chapter filter (GUS-243). A beat with no source
          // is a claim nobody has checked, and it does not go on a
          // public page. The count of what was withheld is returned
          // alongside, so the page can say the history is still being
          // researched instead of implying the dish had none.
          visibleBeatFilter(),
        ),
      )
      .orderBy(asc(dishJourneyBeats.sequence));

    // How many beats this dish has that the filter withheld. Counted
    // separately so the empty state can be honest about the gap.
    //
    // This counts everything the VISIBILITY RULE withheld, not just the
    // beats with no source: under `source_and_locator` a beat with a
    // Wikipedia source and no locator is withheld too. Counting only
    // the source-less beats would under-report the gap — on the live
    // data most withheld beats are the S6 ones.
    const allBeatRows = await db
      .select({
        id: dishJourneyBeats.id,
        sourceId: dishJourneyBeats.sourceId,
        locator: dishJourneyBeats.locator,
        sourceClass: sources.sourceClass,
      })
      .from(dishJourneyBeats)
      .leftJoin(sources, eq(dishJourneyBeats.sourceId, sources.id))
      .where(eq(dishJourneyBeats.dishId, dishId));

    const withheldCount = allBeatRows.filter((b) => !isVisibleBeat(b)).length;

    // ── Source-supported transmission edges (GUS-238) ──────────────────
    // A movement is returned ONLY when a row exists, and a row exists
    // ONLY when a historical record supports the claim. Chapter order
    // and map proximity never produce one.
    const movementRows = await db
      .select({
        id: dishJourneyMovements.id,
        fromBeatId: dishJourneyMovements.fromBeatId,
        toBeatId: dishJourneyMovements.toBeatId,
        label: dishJourneyMovements.label,
        confidence: dishJourneyMovements.confidence,
        sourceId: sources.id,
        sourceTitle: sources.title,
        sourceUrl: sources.url,
        sourceCitationText: sources.citationText,
        sourceYear: sources.year,
        sourceReliability: sources.reliability,
      })
      .from(dishJourneyMovements)
      .leftJoin(sources, eq(dishJourneyMovements.sourceId, sources.id))
      .where(eq(dishJourneyMovements.dishId, dishId));

    const lineageRows = await db
      .select({
        slug: lineages.slug,
        name: lineages.name,
        shortDescription: lineages.shortDescription,
        longDescription: lineages.longDescription,
        conceptSummary: lineages.conceptSummary,
        originSummary: lineages.originSummary,
        lineageConfidence: lineages.confidenceLevel,
        uncertaintyNote: lineages.uncertaintyNote,
        culturalPracticeNote: lineages.culturalPracticeNote,
        role: dishLineages.role,
        roleExplanation: dishLineages.explanation,
        changedElements: dishLineages.changedElements,
        sortOrder: dishLineages.sortOrder,
      })
      .from(dishLineages)
      .innerJoin(lineages, eq(dishLineages.lineageId, lineages.id))
      .where(eq(dishLineages.dishId, dishId))
      .orderBy(desc(dishLineages.sortOrder), asc(lineages.name));

    // Related published dishes in each lineage. These are real, published
    // members — not a curated list and not the current dish itself.
    // The dish's display name lives in `dish_names` (one row per
    // language), so the English primary name is joined for the label.
    const relatedDishRows = lineageRows.length
      ? await db
          .select({
            lineageSlug: lineages.slug,
            dishSlug: dishes.slug,
            dishName: dishNames.name,
            dishId: dishes.id,
          })
          .from(dishLineages)
          .innerJoin(lineages, eq(dishLineages.lineageId, lineages.id))
          .innerJoin(dishes, eq(dishLineages.dishId, dishes.id))
          .leftJoin(
            dishNames,
            and(
              eq(dishNames.dishId, dishes.id),
              eq(dishNames.language, "en"),
              eq(dishNames.isPrimary, true),
            ),
          )
          .where(
            and(
              inArray(
                lineages.slug,
                lineageRows.map((l) => l.slug),
              ),
              eq(dishes.status, "published"),
            ),
          )
      : [];

    // ── The gap line ───────────────────────────────────────────────────
    //
    // §4.6 asks the History section for a "What the records don't show
    // yet" box, and the box has three parts: the gap itself, "Searched:
    // ‹where› (‹when›)." and "Add a source →".
    //
    // `dish_journey_gaps` holds exactly that -- `gap`, `lookedWhere`,
    // `lookedWhen`, `contributionUrl` -- and NOTHING read it. So the
    // table existed and the page could not show the line.
    //
    // ONLY THE OPEN AND CONTRIBUTED GAPS ARE RETURNED. A CLOSED GAP IS
    // A GAP THAT WAS FILLED, and showing a filled gap as a hole in the
    // record would be wrong.
    const gapRows = await db
      .select({
        gap: dishJourneyGaps.gap,
        lookedWhere: dishJourneyGaps.lookedWhere,
        lookedWhen: dishJourneyGaps.lookedWhen,
        contributionUrl: dishJourneyGaps.contributionUrl,
        status: dishJourneyGaps.status,
      })
      .from(dishJourneyGaps)
      .where(
        and(
          eq(dishJourneyGaps.dishId, dishId),
          inArray(dishJourneyGaps.status, ["open", "contributed"]),
        ),
      )
      .orderBy(asc(dishJourneyGaps.createdAt))
      .limit(1);

    return {
      slug,
      // A dish with no chapters is a RESEARCH GAP, not a fetch failure.
      // The two must be distinguishable: "we have not verified a
      // chronology" is an editorial statement, "the API is down" is not.
      //
      // The status is computed from the VISIBLE beats. A dish whose
      // every beat was withheld by the legacy-chapter filter has no
      // published history, and the page must say so — which is what
      // `withheld` is for.
      status: beatRows.length > 0 ? ("history" as const) : ("gap" as const),
      // How many chapters exist but are not published. The page says
      // "N chapters are still being researched" rather than implying
      // the dish had no history at all.
      withheld: withheldCount,
      // The gap line, when there is one to show.
      //
      // `lookedWhen` is a DATE, and the page prints it as the year it
      // falls in -- the site says when the search happened, and a year
      // is the precision a reader can act on.
      gap: gapRows[0]
        ? {
            gap: gapRows[0].gap,
            lookedWhere: gapRows[0].lookedWhere,
            lookedWhen: gapRows[0].lookedWhen,
            contributionUrl: gapRows[0].contributionUrl,
          }
        : null,
      beats: beatRows.map((b) => ({
        id: b.id,
        sequence: b.sequence,
        placeName: b.placeName,
        lat: b.lat,
        lng: b.lng,
        yearApprox: b.yearApprox,
        label: b.label,
        confidence: b.confidence,
        title: b.title,
        dateLabel: b.dateLabel,
        datePrecision: b.datePrecision,
        evidenceKind: b.evidenceKind,
        locator: b.locator,
        authors: b.authors,
        placeRole: b.placeRole,
        scopeNote: b.scopeNote,
        bounds: (b.bounds as number[] | null) ?? [],
        regions: (b.regions as string[] | null) ?? [],
        source: b.sourceId
          ? {
              id: b.sourceId,
              title: b.sourceTitle,
              url: b.sourceUrl,
              citationText: b.sourceCitationText,
              year: b.sourceYear,
              reliability: b.sourceReliability,
              sourceClass: b.sourceClass,
            }
          : null,
      })),
      movements: movementRows.map((m) => ({
        id: m.id,
        fromBeatId: m.fromBeatId,
        toBeatId: m.toBeatId,
        label: m.label,
        confidence: m.confidence,
        source: m.sourceId
          ? {
              id: m.sourceId,
              title: m.sourceTitle,
              url: m.sourceUrl,
              citationText: m.sourceCitationText,
              year: m.sourceYear,
              reliability: m.sourceReliability,
            }
          : null,
      })),
      lineages: lineageRows.map((l) => ({
        slug: l.slug,
        name: l.name,
        shortDescription: l.shortDescription,
        longDescription: l.longDescription,
        conceptSummary: l.conceptSummary,
        originSummary: l.originSummary,
        confidenceLevel: l.lineageConfidence,
        uncertaintyNote: l.uncertaintyNote,
        culturalPracticeNote: l.culturalPracticeNote,
        role: l.role,
        roleExplanation: l.roleExplanation,
        changedElements: (l.changedElements as string[] | null) ?? [],
        sortOrder: l.sortOrder,
        relatedDishes: relatedDishRows
          .filter((r) => r.lineageSlug === l.slug && r.dishId !== dishId)
          .map((r) => ({
            slug: r.dishSlug,
            // Fall back to the canonical name when the dish has no English
            // primary name row, so a related-dish link is never blank.
            name: r.dishName ?? r.dishSlug,
            isCurrent: false,
          })),
      })),
    };
  });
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
function mapVariantsToUrls(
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
function pickPublicUrl(
  storageKey: string,
  variants: Record<string, string> | null | undefined,
): string | null {
  // The candidates come from the shared list, so this reader and the
  // attach route agree about which entries count. A key the attach route
  // would discard -- a master under "unattached/", or a nonsense width
  // label -- is never picked here.
  const candidates = publishedRenditionCandidates({ variants });
  if (candidates.length > 0) {
    return mediaPublicUrl(candidates[0]!.key);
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
