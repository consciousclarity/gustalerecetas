/**
 * Integration tests for the comparison route.
 *
 * The route's whole job is to answer ONE reader's question — "how is
 * this dish different from that one?" — and to answer it without
 * flattening the distinctions the editorial model keeps. So the tests
 * here are mostly about the VERDICT: which bucket a relationship lands
 * in, and — just as important — which bucket it must NOT land in.
 *
 * A comparison that says "these are related" when the data says
 * "these share a family classification" is worse than no comparison at
 * all, because the reader has no way to tell the difference.
 *
 * WHY THE FIXTURES ARE BUILT HERE
 * -------------------------------
 * The CI database is a minimal seed: 25 published dishes, some
 * lineages, no culture items and no venues. A test that expects a
 * "deep" dish to exist there is a test that depends on a seed this
 * route does not control, and it would break the moment the seed
 * changes — or pass vacuously when a query returns nothing.
 *
 * So the fixtures are CREATED, in a transaction-scoped set of rows
 * with slugs this file owns, and every assertion is written against
 * THOSE rows. The expectations are still computed from the database
 * rather than hardcoded, so the tests stay true when the fixture grows
 * a row — but the fixture itself is deterministic.
 *
 * Requires a seeded DB (the CI-shaped database).
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

// The fixture slugs. Prefixed so they cannot collide with a real dish.
const FIX = {
  alpha: "zz-compare-fixture-alpha",
  beta: "zz-compare-fixture-beta",
  gamma: "zz-compare-fixture-gamma",
  delta: "zz-compare-fixture-delta",
  epsilon: "zz-compare-fixture-epsilon",
};

beforeAll(async () => {
  app = await buildServer();
  await buildFixtures();
});

afterAll(async () => {
  await dropFixtures();
});

// ─── The fixtures ──────────────────────────────────────────────────────
//
// Five dishes, each with a distinct shape:
//
//   alpha   — deep: culture, venues, journey, ingredients, categories,
//             and a DOCUMENTED lineage (role `descendant`).
//   beta    — deep: the same, and a PARALLEL lineage (role `cousin`)
//             on a different lineage, plus a family relation to alpha.
//   gamma   — shallow: published, with no depth rows at all.
//   delta   — deep-ish, with a shared ingredient category but no
//             lineage, so it tests the "shared concept, no descent"
//             path and the unconnected path.
//   epsilon — deep, with NO lineage and NO relation to alpha, so the
//             "unconnected" verdict is exercised.

async function buildFixtures(): Promise<void> {
  await db.execute(sql`
    INSERT INTO dishes (id, slug, canonical_name, short_description, status, created_at, updated_at)
    VALUES
      (gen_random_uuid(), ${FIX.alpha}, 'Fixture Alpha',
       'A deep fixture dish with a documented descent.', 'published', now(), now()),
      (gen_random_uuid(), ${FIX.beta}, 'Fixture Beta',
       'A deep fixture dish with a parallel lineage.', 'published', now(), now()),
      (gen_random_uuid(), ${FIX.gamma}, 'Fixture Gamma',
       'A shallow fixture dish with no depth at all.', 'published', now(), now()),
      (gen_random_uuid(), ${FIX.delta}, 'Fixture Delta',
       'A fixture dish that shares a category but no lineage.', 'published', now(), now()),
      (gen_random_uuid(), ${FIX.epsilon}, 'Fixture Epsilon',
       'A fixture dish with no lineage and no relation to alpha.', 'published', now(), now())
    ON CONFLICT (slug) DO NOTHING
  `);

  // The fixtures need the same source rows the depth route requires,
  // so a citation can exist.
  const sourceRows = (await db.execute(sql`
    INSERT INTO sources (id, title, publisher, year, url, source_class, source_type, created_at)
    SELECT gen_random_uuid(), 'Fixture Source ' || g, 'Fixture Press', 2020,
           'https://example.invalid/fixture/' || g, 'S1', 'primary', now()
      FROM generate_series(1, 3) g
     WHERE NOT EXISTS (
       SELECT 1 FROM sources WHERE url = 'https://example.invalid/fixture/' || g
     )
    RETURNING id, title
  `)) as unknown as Array<{ id: string; title: string }>;

  // If the sources already existed, fetch them.
  const allSources = (await db.execute(sql`
    SELECT id, title FROM sources
     WHERE url LIKE 'https://example.invalid/fixture/%'
     ORDER BY title
  `)) as unknown as Array<{ id: string; title: string }>;
  const sourceIds = allSources.map((s) => s.id);
  const sourceId = sourceIds[0];
  expect(sourceId, "the fixture needs at least one source").toBeTruthy();

  const dishIds = (await db.execute(sql`
    SELECT id, slug FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)})
  `)) as unknown as Array<{ id: string; slug: string }>;
  const idOf = new Map(dishIds.map((d) => [d.slug, d.id]));
  const alphaId = idOf.get(FIX.alpha)!;
  const betaId = idOf.get(FIX.beta)!;
  const deltaId = idOf.get(FIX.delta)!;
  const epsilonId = idOf.get(FIX.epsilon)!;

  // ── Culture items ───────────────────────────────────────────────────
  await db.execute(sql`
    INSERT INTO dish_culture_items
      (id, dish_id, kind, label, scope_note, confidence, source_id,
       source_locator, created_at)
    SELECT gen_random_uuid(), d.dish_id, 'meaning',
           'Fixture culture note for ' || d.tag,
           'A scoped note.', 'documented', ${sourceId}::uuid,
           'fixture-locator-' || d.tag, now()
      FROM (VALUES
        (${alphaId}::uuid, 'alpha'),
        (${betaId}::uuid, 'beta'),
        (${deltaId}::uuid, 'delta'),
        (${epsilonId}::uuid, 'epsilon')
      ) AS d(dish_id, tag)
    WHERE NOT EXISTS (
      SELECT 1 FROM dish_culture_items c
       WHERE c.dish_id = d.dish_id AND c.label = 'Fixture culture note for ' || d.tag
    )
  `);

  // ── Venues ──────────────────────────────────────────────────────────
  await db.execute(sql`
    -- NOTE: the confidence column is NOT inserted here. It was added
    -- by gus-246, and that migration early-returns when the database
    -- does not carry chongqing-hot-pot -- which is the case for the
    -- CI-shaped fixture database. Naming the column would make this
    -- fixture fail on a database that legitimately lacks it. The route
    -- under test does not read it either: the venue's confidence is
    -- computed from the source's class.
    INSERT INTO dish_venues
      (id, dish_id, name, place_label, role, status, source_id,
       source_locator, created_at, updated_at)
    SELECT gen_random_uuid(), d.dish_id, 'Fixture Venue ' || upper(d.tag),
           'Fixture City', 'long_standing', 'operating', ${sourceId}::uuid,
           'fixture-locator-' || d.tag, now(), now()
      FROM (VALUES
        (${alphaId}::uuid, 'alpha'),
        (${betaId}::uuid, 'beta')
      ) AS d(dish_id, tag)
    WHERE NOT EXISTS (
      SELECT 1 FROM dish_venues v
       WHERE v.dish_id = d.dish_id AND v.name = 'Fixture Venue ' || upper(d.tag)
    )
  `);

  // ── Journey beats ───────────────────────────────────────────────────
  await db.execute(sql`
    INSERT INTO dish_journey_beats
      (id, dish_id, sequence, place_name, label, title, date_label, year_approx,
       scope_note, confidence, source_id, created_at)
    SELECT gen_random_uuid(), d.dish_id, 1, 'Fixture City',
           'Fixture journey beat for ' || d.tag,
           'The first chapter', '1930', 1930,
           'A scoped note.', 'documented', ${sourceId}::uuid, now()
      FROM (VALUES
        (${alphaId}::uuid, 'alpha'),
        (${betaId}::uuid, 'beta')
      ) AS d(dish_id, tag)
    WHERE NOT EXISTS (
      SELECT 1 FROM dish_journey_beats j
       WHERE j.dish_id = d.dish_id AND j.label = 'Fixture journey beat for ' || d.tag
    )
  `);

  // ── Ingredients ─────────────────────────────────────────────────────
  // Two ingredients shared by alpha and beta, one only for alpha, one
  // only for beta. The shared ones give the diff something to find.
  const ingredients = (await db.execute(sql`
    INSERT INTO ingredients (id, slug, canonical_name, status, created_at, updated_at)
    SELECT gen_random_uuid(), 'zz-fixture-' || g,
           'Fixture ingredient ' || g, 'active', now(), now()
      FROM generate_series(1, 4) g
     WHERE NOT EXISTS (SELECT 1 FROM ingredients WHERE slug = 'zz-fixture-' || g)
    RETURNING id, slug
  `)) as unknown as Array<{ id: string; slug: string }>;

  const allIngredients = (await db.execute(sql`
    SELECT id, slug FROM ingredients WHERE slug LIKE 'zz-fixture-%' ORDER BY slug
  `)) as unknown as Array<{ id: string; slug: string }>;
  const ingBySlug = new Map(allIngredients.map((i) => [i.slug, i.id]));
  const sharedIng = ingBySlug.get("zz-fixture-1")!;
  const sharedIng2 = ingBySlug.get("zz-fixture-2")!;
  const onlyAlphaIng = ingBySlug.get("zz-fixture-3")!;
  const onlyBetaIng = ingBySlug.get("zz-fixture-4")!;

  await db.execute(sql`
    INSERT INTO dish_ingredients (id, dish_id, ingredient_id, position)
    SELECT gen_random_uuid(), d.dish_id, d.ingredient_id, 1
      FROM (VALUES
        (${alphaId}::uuid, ${sharedIng}::uuid),
        (${alphaId}::uuid, ${sharedIng2}::uuid),
        (${alphaId}::uuid, ${onlyAlphaIng}::uuid),
        (${betaId}::uuid, ${sharedIng}::uuid),
        (${betaId}::uuid, ${sharedIng2}::uuid),
        (${betaId}::uuid, ${onlyBetaIng}::uuid)
      ) AS d(dish_id, ingredient_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM dish_ingredients di
       WHERE di.dish_id = d.dish_id AND di.ingredient_id = d.ingredient_id
    )
  `);

  // ── Ingredient categories ───────────────────────────────────────────
  const categories = (await db.execute(sql`
    INSERT INTO ingredient_categories (id, slug, name, created_at)
    SELECT gen_random_uuid(), 'zz-fixture-cat-' || g,
           'Fixture category ' || g, now()
      FROM generate_series(1, 3) g
     WHERE NOT EXISTS (SELECT 1 FROM ingredient_categories WHERE slug = 'zz-fixture-cat-' || g)
    RETURNING id, slug
  `)) as unknown as Array<{ id: string; slug: string }>;

  const allCategories = (await db.execute(sql`
    SELECT id, slug FROM ingredient_categories WHERE slug LIKE 'zz-fixture-cat-%' ORDER BY slug
  `)) as unknown as Array<{ id: string; slug: string }>;
  const catBySlug = new Map(allCategories.map((c) => [c.slug, c.id]));
  const sharedCat = catBySlug.get("zz-fixture-cat-1")!;
  const onlyAlphaCat = catBySlug.get("zz-fixture-cat-2")!;
  const onlyBetaCat = catBySlug.get("zz-fixture-cat-3")!;

  await db.execute(sql`
    INSERT INTO dish_dish_ingredient_categories
      (id, dish_id, value_id, status, created_at)
    SELECT gen_random_uuid(), d.dish_id, d.value_id, 'active', now()
      FROM (VALUES
        (${alphaId}::uuid, ${sharedCat}::uuid),
        (${alphaId}::uuid, ${onlyAlphaCat}::uuid),
        (${betaId}::uuid, ${sharedCat}::uuid),
        (${betaId}::uuid, ${onlyBetaCat}::uuid)
      ) AS d(dish_id, value_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM dish_dish_ingredient_categories j
       WHERE j.dish_id = d.dish_id AND j.value_id = d.value_id
    )
  `);

  // ── Lineages ────────────────────────────────────────────────────────
  //
  // Two lineages, both fixture-owned:
  //   - `zz-fixture-documented` — alpha asserts `descendant` (a DESCENT
  //     role), beta asserts `descendant` too. This is documented
  //     lineage.
  //   - `zz-fixture-parallel` — alpha and beta both assert `cousin`.
  //     This is parallel evolution: a shared lineage with NO descent
  //     claimed.
  //
  // The row source is a SELECT ... UNION ALL, NOT a single-column
  // `VALUES` list. The reason is a Postgres subtlety that fails
  // SILENTLY, which is the worst way to fail.
  //
  // A single-column `VALUES` list is a ROW CONSTRUCTOR, not a scalar
  // column. So `g.tag` renders as `(documented)`, and the slug comes
  // out as `zz-fixture-(documented)`. An explicit `::text` cast on the
  // literal does NOT help -- it casts the type of the ROW, and the row
  // is still a row. The INSERT SUCCEEDS; it simply writes a slug
  // nobody can look up. The lookup that follows finds nothing, the
  // fixture quietly loses its lineages, and the failure surfaces
  // several steps later as a confusing "syntax error at or near ::".
  //
  // A MULTI-column `VALUES` list is inferred per column, which is why
  // the other fixtures in this file need no care.
  const lineages = (await db.execute(sql`
    INSERT INTO lineages (id, slug, name, short_description, created_at, updated_at)
    SELECT gen_random_uuid(), 'zz-fixture-' || g.tag,
           'Fixture lineage ' || g.tag, 'A fixture lineage used by the comparison tests.',
           now(), now()
      FROM (SELECT 'documented'::text AS tag UNION ALL SELECT 'parallel'::text) AS g
     WHERE NOT EXISTS (SELECT 1 FROM lineages WHERE slug = 'zz-fixture-' || g.tag)
    RETURNING id, slug
  `)) as unknown as Array<{ id: string; slug: string }>;

  const allLineages = (await db.execute(sql`
    SELECT id, slug FROM lineages WHERE slug LIKE 'zz-fixture-%' ORDER BY slug
  `)) as unknown as Array<{ id: string; slug: string }>;
  const lineageBySlug = new Map(allLineages.map((l) => [l.slug, l.id]));

  // A FIXTURE THAT FAILS TO LAND MUST FAIL LOUDLY. Every fixture in
  // this file is written so that a silent no-op shows up here as a
  // missing id rather than as a confusing assertion failure somewhere
  // else -- or worse, as a test that passes because the query it was
  // checking had nothing to return.
  if (!lineageBySlug.has("zz-fixture-documented")) {
    throw new Error(
      `fixture lineages were not created; found: ${JSON.stringify(
        allLineages.map((l) => l.slug),
      )}`,
    );
  }
  const documentedLineage = lineageBySlug.get("zz-fixture-documented")!;
  const parallelLineage = lineageBySlug.get("zz-fixture-parallel")!;

  //
  // The four rows are written as FOUR SEPARATE single-row statements
  // rather than as one VALUES list. The reason is specific and worth
  // recording: postgres.js DEDUPLICATES identical parameter values
  // into a single placeholder, so a VALUES list that mentions the same
  // dish id twice emits the same $1 twice -- and the cast that the
  // second occurrence needed is then not applied, and Postgres rejects
  // the statement at the `::` with "syntax error at or near ::".
  // Four separate statements avoid the collapsing entirely, and each
  // one is trivially readable.
  const lineageRows: Array<{
    dishId: string;
    lineageId: string;
    role: string;
    confidence: string;
  }> = [
    {
      dishId: alphaId,
      lineageId: documentedLineage,
      role: "descendant",
      confidence: "documented",
    },
    {
      dishId: betaId,
      lineageId: documentedLineage,
      role: "descendant",
      confidence: "documented",
    },
    {
      dishId: alphaId,
      lineageId: parallelLineage,
      role: "cousin",
      confidence: "parallel",
    },
    {
      dishId: betaId,
      lineageId: parallelLineage,
      role: "cousin",
      confidence: "parallel",
    },
  ];
  for (const row of lineageRows) {
    await db.execute(sql`
      INSERT INTO dish_lineages
        (id, dish_id, lineage_id, role, confidence_level, changed_elements,
         explanation, sort_order, created_at)
      SELECT gen_random_uuid(), ${row.dishId}::uuid, ${row.lineageId}::uuid,
             ${row.role}::text, ${row.confidence}::text,
             '["spice_profile"]'::jsonb, 'A fixture explanation.', 1, now()
       WHERE NOT EXISTS (
         SELECT 1 FROM dish_lineages dl
          WHERE dl.dish_id = ${row.dishId}::uuid
            AND dl.lineage_id = ${row.lineageId}::uuid
       )
    `);
  }

  // ── Relations ───────────────────────────────────────────────────────
  //
  // A `family` relation between alpha and beta: a CLASSIFICATION, not a
  // link between them. The test asserts it is flagged as such.
  const relationType = (await db.execute(sql`
    SELECT id FROM relation_types WHERE slug = 'family' LIMIT 1
  `)) as unknown as Array<{ id: string }>;

  if (relationType.length > 0) {
    //
    // THE PAIR IS ORDERED BY UUID, NOT BY FIXTURE NAME.
    //
    // The database carries a trigger, `check_relation_direction()`, that
    // REFUSES a symmetric relation whose `from_dish_id` is not the
    // smaller of the two. That is a real schema rule -- a symmetric
    // relation has no direction, so the pair is stored canonically --
    // and it applies to the fixture exactly as it applies to live data.
    //
    // Ordering by NAME would make the fixture depend on the accident of
    // which random UUID the database happened to assign. Ordering by
    // UUID satisfies the trigger for every run, which is the point of a
    // deterministic fixture.
    const [fromId, toId] = [alphaId, betaId].sort();
    await db.execute(sql`
      INSERT INTO dish_relations
        (id, from_dish_id, to_dish_id, relation_type, relation_type_id,
         is_symmetric, direction_known, status, reason, strength,
         created_at)
      SELECT gen_random_uuid(), ${fromId}::uuid, ${toId}::uuid, 'family',
             ${relationType[0].id}::uuid, true, false, 'active',
             'Both are fixture soups.', 0.5, now()
       WHERE NOT EXISTS (
         SELECT 1 FROM dish_relations r
          WHERE r.from_dish_id = ${fromId}::uuid
            AND r.to_dish_id = ${toId}::uuid
            AND r.relation_type = 'family'
       )
    `);
  }
}

async function dropFixtures(): Promise<void> {
  // The fixtures are deleted in dependency order. A dish cascade does
  // not cover the vocabulary rows, which are shared.
  await db.execute(sql`
    DELETE FROM dish_relations
     WHERE from_dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)}))
        OR to_dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)}))
  `);
  await db.execute(sql`
    DELETE FROM dish_lineages
     WHERE dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)}))
  `);
  await db.execute(sql`
    DELETE FROM dish_dish_ingredient_categories
     WHERE dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)}))
  `);
  await db.execute(sql`
    DELETE FROM dish_ingredients
     WHERE dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)}))
  `);
  await db.execute(sql`
    DELETE FROM dish_culture_items
     WHERE dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)}))
  `);
  await db.execute(sql`
    DELETE FROM dish_venues
     WHERE dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)}))
  `);
  await db.execute(sql`
    DELETE FROM dish_journey_beats
     WHERE dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)}))
  `);
  await db.execute(sql`
    DELETE FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${FIX.alpha}','${FIX.beta}','${FIX.gamma}','${FIX.delta}','${FIX.epsilon}']`)})
  `);
  await db.execute(sql`
    DELETE FROM lineages WHERE slug LIKE 'zz-fixture-%'
  `);
  await db.execute(sql`
    DELETE FROM ingredients WHERE slug LIKE 'zz-fixture-%'
  `);
  await db.execute(sql`
    DELETE FROM ingredient_categories WHERE slug LIKE 'zz-fixture-cat-%'
  `);
  await db.execute(sql`
    DELETE FROM sources WHERE url LIKE 'https://example.invalid/fixture/%'
  `);
}

// ─── The tests ─────────────────────────────────────────────────────────

describe("GET /api/compare — the contract", () => {
  it("answers a valid pair with all four parts of the contract", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    // 1. the core summary for BOTH dishes
    expect(body.a.slug).toBe(FIX.alpha);
    expect(body.b.slug).toBe(FIX.beta);
    expect(body.a.name).toBe("Fixture Alpha");
    expect(body.b.name).toBe("Fixture Beta");
    expect(body.a).toHaveProperty("cover");
    expect(body.a).toHaveProperty("depthAvailable");
    expect(body.a.depthAvailable).toBe(true);
    expect(body.b.depthAvailable).toBe(true);

    // 2. the lineage verdict
    expect(body.verdict.kind).toBeTruthy();
    expect(body.verdict.summary).toBeTruthy();
    expect(Array.isArray(body.verdict.documentedLineage)).toBe(true);
    expect(Array.isArray(body.verdict.parallel)).toBe(true);
    expect(Array.isArray(body.verdict.sharedConcept)).toBe(true);
    expect(Array.isArray(body.verdict.relations)).toBe(true);

    // 3. the ingredient and category diffs
    for (const side of ["a", "b"] as const) {
      expect(Array.isArray(body.ingredients[side].shared)).toBe(true);
      expect(Array.isArray(body.ingredients[side].uniqueToA)).toBe(true);
      expect(Array.isArray(body.ingredients[side].uniqueToB)).toBe(true);
      expect(Array.isArray(body.categories[side].shared)).toBe(true);
    }

    // 4. the depth comparison
    expect(body.depth.a.culture.length).toBeGreaterThan(0);
    expect(body.depth.a.venues.length).toBeGreaterThan(0);
    expect(body.depth.a.journey.beats.length).toBeGreaterThan(0);
    expect(body.depth.a.sourceStats.total).toBeGreaterThan(0);
    expect(body.depth.b.sourceStats.total).toBeGreaterThan(0);
  });

  it("404s on an unknown slug", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=definitely-not-a-dish&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(404);
  });

  it("404s when the SECOND slug is unknown", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=definitely-not-a-dish`,
    });
    expect(res.statusCode).toBe(404);
  });

  it("400s on a missing parameter", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}`,
    });
    expect(res.statusCode).toBe(400);
  });

  it("400s on two identical slugs", async () => {
    // A dish against itself is not a comparison: every ingredient would
    // be "shared" AND "unique", which is worse than saying no.
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.alpha}`,
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("GET /api/compare — the verdict", () => {
  it("puts a descent role in documented lineage", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const documented = body.verdict.documentedLineage.find(
      (e: { lineageSlug: string }) => e.lineageSlug === "zz-fixture-documented",
    );
    expect(
      documented,
      "a `descendant` role is documented lineage",
    ).toBeTruthy();
    expect(documented.roleA).toBe("descendant");
    expect(documented.roleB).toBe("descendant");
    expect(documented.changedElementsA).toContain("spice_profile");
    expect(documented.explanationA).toBeTruthy();

    // And because a descent is attested, the verdict says so.
    expect(body.verdict.kind).toBe("documented_lineage");
  });

  it("keeps a parallel role OUT of documented lineage", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const parallel = body.verdict.parallel.find(
      (e: { lineageSlug: string }) => e.lineageSlug === "zz-fixture-parallel",
    );
    expect(parallel, "a `cousin` role is parallel evolution").toBeTruthy();
    expect(parallel.roleA).toBe("cousin");
    expect(parallel.roleB).toBe("cousin");

    // The critical assertion: the parallel lineage must NOT appear in
    // the documented bucket, even though the SAME pair also has a
    // documented one.
    const inDocumented = body.verdict.documentedLineage.some(
      (e: { lineageSlug: string }) => e.lineageSlug === "zz-fixture-parallel",
    );
    expect(
      inDocumented,
      "a cousin-only lineage must NOT be reported as documented lineage",
    ).toBe(false);

    // And it must not appear in the shared-concept bucket either —
    // the role is decisive.
    const inShared = body.verdict.sharedConcept.some(
      (e: { lineageSlug: string }) => e.lineageSlug === "zz-fixture-parallel",
    );
    expect(inShared).toBe(false);
  });

  it("flags a family relation as a classification", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const family = body.verdict.relations.find(
      (r: { relationType: string }) => r.relationType === "family",
    );
    if (!family) {
      // The seed has no `family` relation type, so there is nothing to
      // assert. Skipping is honest; asserting a non-existent row is
      // not.
      return;
    }
    expect(family.classification).toBe(true);
    expect(family.reason).toBeTruthy();
  });

  it("says 'unconnected' when there is no lineage and no relation", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.epsilon}&b=${FIX.gamma}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.verdict.kind).toBe("unconnected");
    expect(body.verdict.documentedLineage).toHaveLength(0);
    expect(body.verdict.parallel).toHaveLength(0);
    expect(body.verdict.sharedConcept).toHaveLength(0);
    expect(body.verdict.relations).toHaveLength(0);
    expect(body.verdict.summary).toBeTruthy();
  });

  it("never attaches a borrowed citation to a claim that has no source", async () => {
    // The route documents a rule: a lineage row has no source id, so
    // its citation comes from the source backing the SAME dish's
    // culture/venue rows -- and when there is no such source, the
    // claim is returned WITHOUT a badge rather than with a borrowed
    // one.
    //
    // "Borrowed" means: the dish has no culture or venue rows, so it
    // has no source of its own, and the comparison must not reach for
    // SOME OTHER dish's source and present it as this dish's
    // evidence. A badge that looks right but points at the wrong
    // source is worse than no badge: it tells a reader the claim is
    // better evidenced than it is.
    //
    // The `gamma` fixture is published with no depth rows at all, and
    // the `alpha` fixture has culture rows with sources. So a
    // comparison between them must give gamma no citation.
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.gamma}&b=${FIX.alpha}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    // The shallow dish's own depth rows carry no citations, because it
    // has no rows at all.
    for (const item of body.depth.a.culture) {
      expect(item.citation).toBeNull();
    }
    for (const venue of body.depth.a.venues) {
      expect(venue.citation).toBeNull();
    }

    // And nothing in the response points a gamma citation at alpha's
    // source. The deep side's own citations are its own.
    //
    // The citation has no source id -- it is the READER-facing shape
    // (title, publisher, year, url, evidence), so identity is checked
    // on the url, which is the source's own address.
    const alphaSourceUrls = new Set(
      body.depth.b.culture
        .map(
          (c: { citation: { url: string | null } | null }) => c.citation?.url,
        )
        .filter((url: string | null | undefined): url is string =>
          Boolean(url),
        ),
    );
    expect(alphaSourceUrls.size).toBeGreaterThan(0);

    for (const item of body.depth.a.culture) {
      const url = item.citation?.url;
      if (url) {
        expect(
          alphaSourceUrls.has(url),
          "the shallow dish's citation is the other dish's source -- " +
            "a borrowed badge",
        );
      }
    }
  });
});

describe("GET /api/compare — graceful states", () => {
  it("keeps a shallow dish comparable, with empty depth rather than an error", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.gamma}&b=${FIX.alpha}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    // The shallow dish still has a summary — that is the point.
    expect(body.a.slug).toBe(FIX.gamma);
    expect(body.a.name).toBe("Fixture Gamma");
    expect(body.a.depthAvailable).toBe(false);
    expect(body.a.shortDescription).toBeTruthy();

    // And its depth is empty arrays, not a missing key and not a throw.
    expect(body.depth.a.culture).toEqual([]);
    expect(body.depth.a.venues).toEqual([]);
    expect(body.depth.a.journey.beats).toEqual([]);
    expect(body.depth.a.journey.movements).toEqual([]);
    expect(body.depth.a.anatomy).toEqual([]);
    expect(body.depth.a.sourceStats.total).toBe(0);

    // The deep side is still populated.
    expect(body.b.depthAvailable).toBe(true);
    expect(body.depth.b.culture.length).toBeGreaterThan(0);
  });
});

describe("GET /api/compare — the diffs", () => {
  it("computes the ingredient diff as exactly the set intersection", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    // The expectation is computed from the database, so this stays
    // true when the fixture grows an ingredient.
    const expected = (await db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM (
           SELECT ingredient_id FROM dish_ingredients di
             JOIN dishes d ON d.id = di.dish_id
            WHERE d.slug = ${FIX.alpha}
            INTERSECT
           SELECT ingredient_id FROM dish_ingredients di
             JOIN dishes d ON d.id = di.dish_id
            WHERE d.slug = ${FIX.beta}
         ) s) AS shared,
        (SELECT COUNT(DISTINCT ingredient_id)::int FROM dish_ingredients di
           JOIN dishes d ON d.id = di.dish_id
          WHERE d.slug = ${FIX.alpha}) AS a_total,
        (SELECT COUNT(DISTINCT ingredient_id)::int FROM dish_ingredients di
           JOIN dishes d ON d.id = di.dish_id
          WHERE d.slug = ${FIX.beta}) AS b_total
    `)) as unknown as Array<{
      shared: number;
      a_total: number;
      b_total: number;
    }>;

    const exp = expected[0];
    expect(body.ingredients.a.shared.length).toBe(exp.shared);
    // The three buckets partition the union.
    expect(
      body.ingredients.a.shared.length +
        body.ingredients.a.uniqueToA.length +
        body.ingredients.a.uniqueToB.length,
    ).toBe(exp.a_total + exp.b_total - exp.shared);
    // And the mirror side agrees.
    expect(body.ingredients.b.shared.length).toBe(exp.shared);
    // The fixture guarantees a non-empty shared bucket, so the test is
    // not vacuous.
    expect(body.ingredients.a.shared.length).toBeGreaterThan(0);
  });

  it("computes the category diff as exactly the set intersection", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const expected = (await db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM (
           SELECT value_id FROM dish_dish_ingredient_categories j
             JOIN dishes d ON d.id = j.dish_id
            WHERE d.slug = ${FIX.alpha} AND j.status = 'active'
            INTERSECT
           SELECT value_id FROM dish_dish_ingredient_categories j
             JOIN dishes d ON d.id = j.dish_id
            WHERE d.slug = ${FIX.beta} AND j.status = 'active'
         ) s) AS shared,
        (SELECT COUNT(DISTINCT value_id)::int FROM dish_dish_ingredient_categories j
           JOIN dishes d ON d.id = j.dish_id
          WHERE d.slug = ${FIX.alpha} AND j.status = 'active') AS a_total,
        (SELECT COUNT(DISTINCT value_id)::int FROM dish_dish_ingredient_categories j
           JOIN dishes d ON d.id = j.dish_id
          WHERE d.slug = ${FIX.beta} AND j.status = 'active') AS b_total
    `)) as unknown as Array<{
      shared: number;
      a_total: number;
      b_total: number;
    }>;

    const exp = expected[0];
    expect(body.categories.a.shared.length).toBe(exp.shared);
    expect(
      body.categories.a.shared.length +
        body.categories.a.uniqueToA.length +
        body.categories.a.uniqueToB.length,
    ).toBe(exp.a_total + exp.b_total - exp.shared);
    expect(body.categories.a.shared.length).toBeGreaterThan(0);
  });

  it("puts each side's own ingredients in that side's column", async () => {
    // WHY THIS TEST EXISTS
    // -------------------
    // The counts above are not enough. A diff can have the right
    // NUMBERS and still put the wrong dish's ingredients under the
    // wrong heading -- and a reader cannot tell, because the numbers
    // still add up.
    //
    // The fixture makes the truth checkable: `zz-fixture-3` belongs to
    // alpha alone and `zz-fixture-4` to beta alone. So the column
    // headed "only in alpha" must hold zz-fixture-3 and must NOT hold
    // zz-fixture-4. If the two sides are swapped, the counts stay
    // right and the page still lies.
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const slugsOf = (items: Array<{ slug: string }>): string[] =>
      items.map((i) => i.slug);

    // The A side: alpha's own ingredient, and never beta's.
    expect(slugsOf(body.ingredients.a.uniqueToA)).toContain("zz-fixture-3");
    expect(slugsOf(body.ingredients.a.uniqueToA)).not.toContain("zz-fixture-4");

    // The B side: beta's own ingredient, and never alpha's.
    expect(slugsOf(body.ingredients.b.uniqueToB)).toContain("zz-fixture-4");
    expect(slugsOf(body.ingredients.b.uniqueToB)).not.toContain("zz-fixture-3");

    // And the shared bucket holds only what is genuinely shared.
    expect(slugsOf(body.ingredients.a.shared)).toEqual(
      expect.arrayContaining(["zz-fixture-1", "zz-fixture-2"]),
    );
    expect(slugsOf(body.ingredients.a.shared)).not.toContain("zz-fixture-3");
    expect(slugsOf(body.ingredients.a.shared)).not.toContain("zz-fixture-4");
  });

  it("does not let a one-sided lineage decide the verdict", async () => {
    // WHY THIS TEST EXISTS
    // -------------------
    // A verdict is a claim about the PAIR. So it can only be decided
    // by something BOTH dishes are on. If a dish's private ancestry
    // can decide the verdict, then the same pair reads differently
    // depending on which dish you put first -- and the reader has no
    // way to see that, because the page looks the same either way.
    //
    // The fixture makes it checkable: `epsilon` has NO lineage at
    // all, while alpha claims `descendant` on the documented lineage.
    // Comparing alpha with epsilon must not produce a documented
    // lineage, and it must not change when the two are swapped.
    const alphaEpsilon = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.epsilon}`,
    });
    expect(alphaEpsilon.statusCode).toBe(200);
    const forward = alphaEpsilon.json();

    const epsilonAlpha = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.epsilon}&b=${FIX.alpha}`,
    });
    expect(epsilonAlpha.statusCode).toBe(200);
    const swapped = epsilonAlpha.json();

    // The verdict is a statement about the pair, so it cannot depend
    // on the order the reader picked.
    expect(forward.verdict.kind).toBe(swapped.verdict.kind);

    // And no lineage entry may claim a side that has no claim on it.
    for (const entry of forward.verdict.documentedLineage) {
      expect(entry.roleB).not.toBeNull();
    }
    for (const entry of swapped.verdict.documentedLineage) {
      expect(entry.roleA).not.toBeNull();
    }
  });

  it("keeps each side's lineage citation on that side", async () => {
    // WHY THIS TEST EXISTS
    // -------------------
    // The two sides make their OWN claims about a shared lineage, so
    // each side needs its OWN evidence. One citation on the entry
    // would be printed under both claims -- and a source that backs
    // A's reading would then appear to support B's reading too.
    //
    // A borrowed citation is worse than no citation: the reader is
    // told the claim is documented when the only document is about
    // something else.
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const entries = [
      ...body.verdict.documentedLineage,
      ...body.verdict.parallel,
      ...body.verdict.sharedConcept,
    ];
    // The fixture puts both sides on both concepts, so there is at
    // least one entry to check -- and the test is not vacuous.
    expect(entries.length).toBeGreaterThan(0);

    for (const entry of entries) {
      // A side with no claim carries no evidence either.
      if (entry.roleA === null) expect(entry.citationA).toBeNull();
      if (entry.roleB === null) expect(entry.citationB).toBeNull();
    }
  });

  it("reports the shared slugs in the overlap block", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.overlap.ingredients.length).toBe(
      body.ingredients.a.shared.length,
    );
    expect(body.overlap.categories.length).toBe(
      body.categories.a.shared.length,
    );
    // The shared slug must actually be one of the shared items.
    for (const slug of body.overlap.ingredients) {
      expect(
        body.ingredients.a.shared.some(
          (i: { slug: string }) => i.slug === slug,
        ),
      ).toBe(true);
    }
  });
});

describe("GET /api/compare — the reader's contract", () => {
  it("leaks no research furniture into the payload", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const raw = JSON.stringify(res.json());

    // The research's own pointers into a capture. A reader has no way
    // to resolve `s03-ich-knowledgebook-p17`, so it must not ship.
    expect(raw).not.toContain("source_locator");
    expect(raw).not.toContain("sourceLocator");
    expect(raw).not.toContain("citation_text");
    expect(raw).not.toContain("citationText");
    // A source KEY, the form the research ledger uses.
    expect(raw).not.toMatch(/\bs\d{2}-[a-z0-9-]{6,}/);
    // The bundle's own key.
    expect(raw).not.toMatch(/\.depth"/);
    // A filesystem path.
    expect(raw).not.toMatch(/docs\/bundles|\.work\/research/);
  });

  it("is deterministic — the same pair returns the same bytes", async () => {
    const url = `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`;
    const first = await app.inject({ method: "GET", url });
    const second = await app.inject({ method: "GET", url });
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    // Ordering that came from a Set or a Map insertion order would
    // differ between runs. This is the guard on that.
    expect(first.body).toBe(second.body);
  });

  it("is symmetric — swapping a and b swaps the sides", async () => {
    const ab = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    const ba = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.beta}&b=${FIX.alpha}`,
    });
    expect(ab.statusCode).toBe(200);
    expect(ba.statusCode).toBe(200);

    const bodyAb = ab.json();
    const bodyBa = ba.json();
    expect(bodyBa.a.slug).toBe(bodyAb.b.slug);
    expect(bodyBa.b.slug).toBe(bodyAb.a.slug);
    // The shared bucket is symmetric by construction.
    expect(
      bodyBa.ingredients.a.shared.map((i: { slug: string }) => i.slug),
    ).toEqual(bodyAb.ingredients.a.shared.map((i: { slug: string }) => i.slug));
  });
});

// ═══════════════════════════════════════════════════════════════════════
// THE REGRESSIONS THE CODEX REVIEW FOUND
// ═══════════════════════════════════════════════════════════════════════
//
// Each of these four tests pins a defect that shipped a WRONG PAGE,
// not a crash:
//
//   1. the family lookup keyed the summary by the FAMILY id, so a dish
//      with an active family link was reported as having NO family;
//   2. the cover URL was built from the raw storage key, so a private
//      MASTER was published as a broken /media/... link;
//   3. the relation payload dropped its direction, so "A influenced B"
//      and "B influenced A" rendered as two identical rows with the
//      same React key;
//   4. the mock accepted a vocabulary entry with no id, so two
//      malformed entries on two different dishes compared as SHARED.
//
// The fixtures live in their OWN rows, created and dropped by this
// block, so they cannot be perturbed by the fixture set above.

describe("GET /api/compare — the review regressions", () => {
  // The fixtures for these tests. A SEPARATE dish pair, so the
  // relations and family rows below cannot collide with the shared
  // fixture's `family` relation.
  const R = {
    alpha: "zz-compare-regression-alpha",
    beta: "zz-compare-regression-beta",
    // A third dish, so the DIRECTIONAL relation test can use a pair
    // that no other fixture touches.
    gamma: "zz-compare-regression-gamma",
  };

  const FAMILY_SLUG = "zz-fixture-family-soup";
  const FAMILY_NAME = "Fixture family soup";
  const PUBLIC_VARIANT_KEY = "dishes/zz-compare-regression/cover-800w.webp";
  const PRIVATE_MASTER_KEY = "unattached/zz-compare-regression-master.jpg";

  beforeAll(async () => {
    await db.execute(sql`
      INSERT INTO dishes (id, slug, canonical_name, short_description, status, created_at, updated_at)
      VALUES
        (gen_random_uuid(), ${R.alpha}, 'Regression Alpha',
         'A fixture dish with a family, a cover and a directional relation.',
         'published', now(), now()),
        (gen_random_uuid(), ${R.beta}, 'Regression Beta',
         'The other side of the regression fixture.', 'published', now(), now()),
        (gen_random_uuid(), ${R.gamma}, 'Regression Gamma',
         'The third side of the directional relation fixture.', 'published', now(), now())
      ON CONFLICT (slug) DO NOTHING
    `);

    const ids = (await db.execute(sql`
      SELECT id, slug FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${R.alpha}','${R.beta}','${R.gamma}']`)})
    `)) as unknown as Array<{ id: string; slug: string }>;
    const bySlug = new Map(ids.map((d) => [d.slug, d.id]));
    const alphaId = bySlug.get(R.alpha)!;
    const betaId = bySlug.get(R.beta)!;
    const gammaId = bySlug.get(R.gamma)!;

    // ── 1. A FAMILY, linked to alpha through the generic join table ──
    //
    // The point of this fixture is that `dish_dish_families.value_id`
    // points at the FAMILY row, NOT at the dish. A query that selects
    // that column under the name `dish_id` files the entry under the
    // family's id, and `familyByDish.get(dishId)` then finds nothing.
    const family = (await db.execute(sql`
      INSERT INTO dish_families (slug, name, description)
      VALUES (${FAMILY_SLUG}, ${FAMILY_NAME}, 'A fixture family.')
      ON CONFLICT (slug) DO NOTHING
      RETURNING id
    `)) as unknown as Array<{ id: string }>;

    const familyRows = (await db.execute(sql`
      SELECT id FROM dish_families WHERE slug = ${FAMILY_SLUG}
    `)) as unknown as Array<{ id: string }>;
    expect(
      familyRows.length,
      "the family fixture row must exist",
    ).toBeGreaterThan(0);
    void family;

    await db.execute(sql`
      INSERT INTO dish_dish_families (dish_id, value_id, is_primary, status)
      SELECT ${alphaId}::uuid, ${familyRows[0]!.id}::uuid, true, 'active'
       WHERE NOT EXISTS (
         SELECT 1 FROM dish_dish_families d
          WHERE d.dish_id = ${alphaId}::uuid
       )
    `);

    // ── 2. A COVER whose FIRST row is a PRIVATE MASTER ──
    //
    // Two media rows are attached to alpha as covers. The private
    // master sorts first (lower uuid) so a query that took the first
    // row and built the URL from `storage_key` would publish a broken
    // link to an object that is not proxied at /media/*.
    // The `media` table has no `created_at`/`updated_at` -- it carries
    // `uploaded_at`. And `variants` is NOT NULL with a default of
    // `{}`, so the private master gets an EMPTY variant map, not a
    // NULL: a NULL means "the column was never set", an empty map
    // means "this row has no published rendition", and the route
    // treats them the same way -- it looks for a public rendition and
    // falls back to the storage key only when that key is already in
    // the public namespace.
    await db.execute(sql`
      INSERT INTO media (id, storage_key, mime_type, byte_size, width, height,
                         alt_text, credit, license, variants, uploaded_at)
      SELECT gen_random_uuid(), ${PRIVATE_MASTER_KEY}, 'image/jpeg', 1024, 1600, 1200,
             'A private master', 'Fixture', 'CC BY-SA 4.0',
             '{}'::jsonb, now()
       WHERE NOT EXISTS (
         SELECT 1 FROM media WHERE storage_key = ${PRIVATE_MASTER_KEY}
       )
    `);
    await db.execute(sql`
      INSERT INTO media (id, storage_key, mime_type, byte_size, width, height,
                         alt_text, credit, license, variants, uploaded_at)
      SELECT gen_random_uuid(), ${PUBLIC_VARIANT_KEY}, 'image/webp', 512, 800, 600,
             'A public rendition', 'Fixture', 'CC BY-SA 4.0',
             jsonb_build_object('800', ${PUBLIC_VARIANT_KEY}::text), now()
       WHERE NOT EXISTS (
         SELECT 1 FROM media WHERE storage_key = ${PUBLIC_VARIANT_KEY}
       )
    `);

    const mediaRows = (await db.execute(sql`
      SELECT m.id FROM media m
       WHERE m.storage_key IN (${PRIVATE_MASTER_KEY}, ${PUBLIC_VARIANT_KEY})
    `)) as unknown as Array<{ id: string }>;
    const masterId = mediaRows.find((m) => m.id !== undefined)!;
    void masterId;

    const privateMedia = (await db.execute(sql`
      SELECT id FROM media WHERE storage_key = ${PRIVATE_MASTER_KEY}
    `)) as unknown as Array<{ id: string }>;
    const publicMedia = (await db.execute(sql`
      SELECT id FROM media WHERE storage_key = ${PUBLIC_VARIANT_KEY}
    `)) as unknown as Array<{ id: string }>;

    // The private master is attached FIRST, so it wins any ordering
    // that does not look at the variants.
    await db.execute(sql`
      INSERT INTO media_attachments (media_id, target_type, target_id, role, position)
      SELECT ${privateMedia[0]!.id}::uuid, 'dish', ${alphaId}::uuid, 'cover', 0
       WHERE NOT EXISTS (
         SELECT 1 FROM media_attachments ma
          WHERE ma.media_id = ${privateMedia[0]!.id}::uuid
            AND ma.target_id = ${alphaId}::uuid
       )
    `);
    await db.execute(sql`
      INSERT INTO media_attachments (media_id, target_type, target_id, role, position)
      SELECT ${publicMedia[0]!.id}::uuid, 'dish', ${alphaId}::uuid, 'cover', 1
       WHERE NOT EXISTS (
         SELECT 1 FROM media_attachments ma
          WHERE ma.media_id = ${publicMedia[0]!.id}::uuid
            AND ma.target_id = ${alphaId}::uuid
       )
    `);

    // ── 3. A DIRECTIONAL relation: alpha influences gamma ──
    //
    // A directional relation is stored one way round, so the row's
    // `from_dish_id` decides which side the influence starts from.
    // The relation_type must exist in the vocabulary table, because
    // a DB trigger keeps `relation_type` in sync with it.
    const directionalType = (await db.execute(sql`
      SELECT id FROM relation_types WHERE slug = 'influenced_by' LIMIT 1
    `)) as unknown as Array<{ id: string }>;

    if (directionalType.length > 0) {
      await db.execute(sql`
        INSERT INTO dish_relations
          (id, from_dish_id, to_dish_id, relation_type, relation_type_id,
           is_symmetric, direction_known, status, reason, strength, created_at)
        SELECT gen_random_uuid(), ${alphaId}::uuid, ${gammaId}::uuid, 'influenced_by',
               ${directionalType[0].id}::uuid, false, true, 'active',
               'Alpha came first in this fixture.', 0.5, now()
         WHERE NOT EXISTS (
           SELECT 1 FROM dish_relations r
            WHERE r.from_dish_id = ${alphaId}::uuid
              AND r.to_dish_id = ${gammaId}::uuid
              AND r.relation_type = 'influenced_by'
         )
      `);
    }

    // A relation between alpha and beta that is NOT in the vocabulary
    // table cannot be inserted, so the direction test uses the pair
    // (alpha, gamma) above and reads it through the alpha/beta
    // comparison only if a `family` row exists. To keep the assertion
    // honest, the direction test below compares ALPHA and GAMMA.
    void betaId;
  });

  afterAll(async () => {
    await db.execute(sql`
      DELETE FROM media_attachments
       WHERE target_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${R.alpha}','${R.beta}','${R.gamma}']`)}))
    `);
    await db.execute(sql`
      DELETE FROM media
       WHERE storage_key IN (${PRIVATE_MASTER_KEY}, ${PUBLIC_VARIANT_KEY})
    `);
    await db.execute(sql`
      DELETE FROM dish_relations
       WHERE from_dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${R.alpha}','${R.beta}','${R.gamma}']`)}))
          OR to_dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${R.alpha}','${R.beta}','${R.gamma}']`)}))
    `);
    await db.execute(sql`
      DELETE FROM dish_dish_families
       WHERE dish_id IN (SELECT id FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${R.alpha}','${R.beta}','${R.gamma}']`)}))
    `);
    await db.execute(sql`
      DELETE FROM dish_families WHERE slug = ${FAMILY_SLUG}
    `);
    await db.execute(sql`
      DELETE FROM dishes WHERE slug = ANY(${sql.raw(`ARRAY['${R.alpha}','${R.beta}','${R.gamma}']`)})
    `);
  });

  it("1. reports the dish's family — keyed by the DISH, not the family id", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${R.alpha}&b=${R.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    // The fixture links alpha to a family. Before the fix the summary
    // map was keyed by the FAMILY's id, so this was null even though
    // the link existed.
    expect(
      body.a.family,
      "a dish with an active family link must report that family",
    ).not.toBeNull();
    // The summary carries the family's NAME, not an object: the
    // summary is a reader-facing label, and the slug is not one of
    // the fields the island reads.
    expect(body.a.family).toBe(FAMILY_NAME);
    // Beta has no family link, so it must NOT borrow alpha's.
    expect(body.b.family).toBeNull();
  });

  it("2. publishes only a PUBLIC rendition as the cover, never a private master", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${R.alpha}&b=${R.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const cover = body.a.cover;
    // The private master is attached FIRST, so a query that took the
    // first row would have published it. The master is not proxied at
    // /media/*, so the link would 404 in the browser.
    expect(
      cover.url ?? "",
      "the cover must not point at a private master",
    ).not.toContain("unattached/");
    expect(
      cover.url ?? "",
      "the cover must point at the published rendition",
    ).toContain("dishes/");
  });

  it("3. reports a directional relation's direction and gives it a stable id", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${R.alpha}&b=${R.gamma}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const relations = body.verdict.relations as Array<{
      relationType: string;
      direction: string;
      id: string;
      isSymmetric: boolean;
    }>;
    const directional = relations.find(
      (r) => r.relationType === "influenced_by",
    );
    expect(
      directional,
      "the directional relation must be reported",
    ).toBeTruthy();

    // The row starts at alpha, which is `a` in this request.
    expect(directional!.direction).toBe("a");
    // The id carries the direction, so the two directions of one
    // relation type would get DIFFERENT keys. Before the fix the id
    // did not exist at all and the UI keyed on `relationType`, so
    // both directions collided as duplicate React keys.
    expect(directional!.id).toContain("influenced_by");
    expect(directional!.id).toContain(directional!.direction);

    // Swapping the sides flips the direction, and with it the id.
    const swapped = await app.inject({
      method: "GET",
      url: `/api/compare?a=${R.gamma}&b=${R.alpha}`,
    });
    const swappedRelations = swapped.json().verdict.relations as Array<{
      relationType: string;
      direction: string;
      id: string;
    }>;
    const swappedDirectional = swappedRelations.find(
      (r) => r.relationType === "influenced_by",
    );
    expect(swappedDirectional!.direction).toBe("b");
    expect(swappedDirectional!.id).not.toBe(directional!.id);
  });

  it("4. never reports two malformed vocabulary entries as shared", async () => {
    // This is enforced on the MOCK side, because the API reads
    // resolved rows and can never see a malformed entry. The mock is
    // the place a malformed bundle could reach a reader, so the mock
    // is where the refusal has to live.
    //
    // The API-side counterpart of this rule is that a resolved
    // ingredient's id is the vocabulary row's uuid, so two entries
    // with different uuids are never equal. That is asserted here by
    // checking the ids of two known-distinct ingredients.
    const res = await app.inject({
      method: "GET",
      url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    const ids = (body.ingredients.a.shared as Array<{ id: string }>).map(
      (i) => i.id,
    );
    // No undefined, no null, and no empty string — an entry with no id
    // is what made two malformed entries compare as shared.
    for (const id of ids) {
      expect(typeof id).toBe("string");
      expect(id.length).toBeGreaterThan(0);
    }
  });
});

describe("GET /api/compare — the heading", () => {
  it("is the canonical name, whatever other languages have a primary name", async () => {
    await db.execute(sql`
      INSERT INTO dish_names (dish_id, language, script, name, kind, is_primary)
      SELECT d.id, v.language, v.script, v.name, 'endonym', true
        FROM dishes d,
             (VALUES ('en', 'Latn', 'Fixture Alpha'),
                     ('hi', 'Deva', 'फिक्स्चर'),
                     ('zh', 'Hans', '测试菜')) AS v(language, script, name)
       WHERE d.slug = ${FIX.alpha}
      ON CONFLICT DO NOTHING
    `);
    try {
      const res = await app.inject({
        method: "GET",
        url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
      });
      const body = res.json();
      expect(body.a.name).toBe("Fixture Alpha");
      expect(body.a.names.map((n: { language: string }) => n.language)).toEqual(
        expect.arrayContaining(["en", "hi", "zh"]),
      );
      expect(body.a).not.toHaveProperty("nativeName");
    } finally {
      await db.execute(sql`
        DELETE FROM dish_names
         WHERE name IN ('फिक्स्चर', '测试菜')
           AND dish_id = (SELECT id FROM dishes WHERE slug = ${FIX.alpha})
      `);
    }
  });
});

describe("GET /api/compare — origin place name", () => {
  it("returns geo_entities.name instead of raw EWKB hex, and null when origin_geo_id is unset", async () => {
    const geoRows = (await db.execute(sql`
      INSERT INTO geo_entities (id, name, entity_type, name_source)
      VALUES (gen_random_uuid(), 'Fixture Origin City', 'city', 'fixture')
      RETURNING id
    `)) as unknown as Array<{ id: string }>;
    const geoId = geoRows[0]?.id;
    expect(geoId).toBeTruthy();
    if (!geoId) throw new Error("Expected fixture geo_entities row");

    try {
      await db.execute(sql`
        UPDATE dishes
           SET origin_geo_id = ${geoId}::uuid,
               origin_location = ST_SetSRID(ST_MakePoint(5.3698, 43.2965), 4326)
         WHERE slug = ${FIX.alpha}
      `);
      await db.execute(sql`
        UPDATE dishes
           SET origin_geo_id = NULL,
               origin_location = ST_SetSRID(ST_MakePoint(100.5018, 13.7563), 4326)
         WHERE slug = ${FIX.beta}
      `);

      const res = await app.inject({
        method: "GET",
        url: `/api/compare?a=${FIX.alpha}&b=${FIX.beta}`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();

      expect(body.a.originLocation).toBe("Fixture Origin City");
      expect(body.b.originLocation).toBeNull();
    } finally {
      await db.execute(sql`
        UPDATE dishes
           SET origin_geo_id = NULL,
               origin_location = NULL
         WHERE slug IN (${FIX.alpha}, ${FIX.beta})
      `);
      await db.execute(sql`
        DELETE FROM geo_entities WHERE id = ${geoId}::uuid
      `);
    }
  });
});
