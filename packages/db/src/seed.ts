/**
 * Gustale — seed script
 *
 * Seeds a canonical Moussaka record with supporting detail, PLUS a curated
 * encyclopedia of 120 iconic world dishes sourced from Wikipedia.
 * Idempotent: re-running with the same slug skips the dish insert while
 * preserving the existing published record.
 *
 * Usage:  pnpm --filter @gustale/db run seed
 *   or:   DATABASE_URL=... tsx packages/db/src/seed.ts
 */

import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";
import {
  reportSeedValidation,
  validateSeedData,
} from "./seed-data/validate.js";
import {
  CUISINE_CATEGORIES,
  DISH_LINEAGES,
  DISH_RELATIONS,
  DISH_TYPE_CATEGORIES,
  DISHES,
  JOURNEY_BEATS,
  LINEAGE_METHODS,
  LINEAGES,
  SEED_INGREDIENT_COMPONENTS,
  VANGUARD_100_SPECTRUM,
} from "./seed-data.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

// Fail loud on seed-data bugs before any DB write. Reference orphans
// (DISH_RELATIONS / DISH_LINEAGES / JOURNEY_BEATS) downgrade to warnings
// when SEED_ALLOW_ORPHANS=1 — see packages/db/src/seed-data/validate.ts.
{
  const validation = validateSeedData();
  const code = reportSeedValidation(validation);
  if (code !== 0) {
    process.exit(code);
  }
}

const client = postgres(url, { max: 1 });

// Drizzle's `drizzle({ schema })` chokes on non-table exports (enums,
// type-only exports). Filter down to actual pgTable objects.
const DRIZZLE_BASE_NAME = Symbol.for("drizzle:BaseName");
const isDrizzleTable = (
  v: unknown,
): v is { readonly [DRIZZLE_BASE_NAME]: string } =>
  !!v && typeof v === "object" && DRIZZLE_BASE_NAME in v;
const schemaTablesOnly = Object.fromEntries(
  Object.entries(schema).filter(([, v]) => isDrizzleTable(v)),
);

const db = drizzle(client, { schema: schemaTablesOnly });

async function main(): Promise<void> {
  // THE MIGRATIONS ARE NOT RUN HERE.
  //
  // This seed used to call the drizzle-kit migrator first:
  //
  //     await migrate(db, { migrationsFolder: "./drizzle" });
  //
  // That was a SECOND runner for the base schema, and it was not
  // merely redundant — it was wrong. The migrator applies what
  // `drizzle/meta/_journal.json` records, and the journal recorded only
  // 10 of the 17 committed SQL files (0003, 0005_food_geography, 0007,
  // 0012, 0013, 0014 and 0015 were absent). So the migrator built a
  // schema missing the geography tables, the media variants, the
  // passkey column and the geo provenance.
  //
  // The authoritative runner is `scripts/ci-migration-chain.sh`, which
  // applies every committed file by name, in order, with psql. Run that
  // before seeding.
  //
  // 1. Seed user (the "creator" and "last editor")
  const userId = "00000000-0000-0000-0000-000000000001";
  await db
    .insert(schema.users)
    .values({
      id: userId,
      email: "alex@example.com",
      displayName: "Alejandro Aguilar",
      role: "admin",
    })
    .onConflictDoNothing();

  // 3. Categories
  const moussakaCat = "moussaka";
  const greekCat = "greek-cuisine";
  await db
    .insert(schema.categories)
    .values([
      {
        slug: moussakaCat,
        name: "Moussaka",
        description: "Layered eggplant and meat dishes",
      },
      {
        slug: greekCat,
        name: "Greek cuisine",
        description: "Cuisine of Greece",
      },
    ])
    .onConflictDoNothing();

  // 4. Preparation methods — the 16 lineage methods. These MUST stay 1:1
  //    with the LINEAGE_LABELS map in apps/web/src/pages/lineages.astro;
  //    the /lineages page groups dishes by their first preparation method.
  await db
    .insert(schema.preparationMethods)
    .values(LINEAGE_METHODS)
    .onConflictDoNothing();

  // 5. Geo entity: Greece
  const greeceId = "00000000-0000-0000-0000-000000000010";
  await db
    .insert(schema.geoEntities)
    .values({
      id: greeceId,
      name: "Greece",
      isoCode: "GR",
      entityType: "country",
    })
    .onConflictDoNothing();

  // 6. Dish: Moussaka (the canonical Greek one)
  const moussakaSlug = "moussaka-greek";
  const existing = await db
    .select({ id: schema.dishes.id })
    .from(schema.dishes)
    .where(eq(schema.dishes.slug, moussakaSlug))
    .limit(1);

  let dishId: string;
  if (existing.length > 0) {
    dishId = existing[0]!.id;
    console.log(
      `Dish "${moussakaSlug}" already exists (${dishId}), skipping inserts`,
    );
  } else {
    // Insert the dish with origin location as a PostGIS geometry literal
    const inserted = await db
      .insert(schema.dishes)
      .values({
        slug: moussakaSlug,
        canonicalName: "Moussaka",
        shortDescription:
          "A layered casserole of eggplant, minced meat, and béchamel sauce, baked until golden. The national dish of Greece.",
        longDescription:
          "Greek moussaka combines fried or roasted eggplant layers with a spiced meat sauce (lamb or beef) and a thick, cheese-topped béchamel. The dish is baked until the top turns golden brown. Regional variants exist across the Balkans, Levant, and Egypt.",
        status: "published",
        originGeoId: greeceId,
        originDateEarliest: 1920,
        originDateLatest: 1950,
        createdBy: userId,
        lastEditedBy: userId,
      })
      .returning({ id: schema.dishes.id });

    dishId = inserted[0]!.id;
    console.log(`Inserted dish ${moussakaSlug} (${dishId})`);

    // Set origin_location via raw SQL (Drizzle's geometry custom type round-trips as string)
    await db.execute(
      sql`UPDATE dishes SET origin_location = ST_SetSRID(ST_MakePoint(23.7275, 37.9838), 4326) WHERE id = ${dishId}::uuid`,
    );

    // 7. The English name — ADR-003 layer 2's `dish_names`.
    //    GUS-239: the legacy `dish_translations` write is gone. The
    //    description is carried by `description_sentences`, which
    //    `populate_description_sentences.py` derives from the dish's
    //    own `short_description`.
    await db.insert(schema.dishNames).values({
      dishId,
      language: "en",
      name: "Moussaka",
      kind: "endonym",
      isPrimary: true,
    });

    // 8. Categories link
    const cats = await db
      .select({ id: schema.categories.id, slug: schema.categories.slug })
      .from(schema.categories)
      .where(sql`${schema.categories.slug} IN (${moussakaCat}, ${greekCat})`);
    if (cats.length > 0) {
      await db.insert(schema.dishCategories).values(
        cats.map((c) => ({
          dishId,
          categoryId: c.id,
          isPrimary: c.slug === moussakaCat,
        })),
      );
    }

    // 9. Ingredients
    // (dish_variants retired — Turkish Musakka is a full dish linked via
    // dish_relations role/type regional-cousin; see seed-data DISHES +
    // DISH_RELATIONS.)
    const ingredientSlugs = [
      "eggplant",
      "lamb-mince",
      "tomato",
      "bechamel-sauce",
    ];
    const ingredientNames: Record<string, string> = {
      eggplant: "Eggplant",
      "lamb-mince": "Lamb, minced",
      tomato: "Tomato",
      "bechamel-sauce": "Béchamel sauce",
    };
    const ingredients = await Promise.all(
      ingredientSlugs.map(async (slug) => {
        const rows = await db
          .select({ id: schema.ingredients.id })
          .from(schema.ingredients)
          .where(eq(schema.ingredients.slug, slug))
          .limit(1);
        if (rows[0]) return rows[0].id;
        const inserted = await db
          .insert(schema.ingredients)
          .values({
            slug,
            canonicalName: ingredientNames[slug]!,
            status: "published",
            createdBy: userId,
          })
          .returning({ id: schema.ingredients.id });
        return inserted[0]!.id;
      }),
    );

    await db.insert(schema.dishIngredients).values([
      {
        dishId,
        ingredientId: ingredients[0]!,
        position: 0,
        quantity: "4",
        unit: "medium",
      },
      {
        dishId,
        ingredientId: ingredients[1]!,
        position: 1,
        quantity: "500",
        unit: "g",
      },
      {
        dishId,
        ingredientId: ingredients[2]!,
        position: 2,
        quantity: "400",
        unit: "g",
      },
      {
        dishId,
        ingredientId: ingredients[3]!,
        position: 3,
        quantity: "500",
        unit: "ml",
      },
    ]);

    // 11. Preparations — Moussaka's lineage is "fried & topped" (fried eggplant
    //     layered with meat sauce, topped with béchamel, baked). Drives methodSlug.
    const friedTopped = (
      await db
        .select({ id: schema.preparationMethods.id })
        .from(schema.preparationMethods)
        .where(eq(schema.preparationMethods.slug, "fried-and-topped"))
        .limit(1)
    )[0];
    if (friedTopped) {
      await db.insert(schema.dishPreparations).values({
        dishId,
        methodId: friedTopped.id,
        sequenceOrder: 0,
        durationMinutes: 90,
        difficulty: 3,
        steps:
          "Brown the minced lamb with onion, garlic, cinnamon, and allspice; simmer until thick. Fry the eggplant slices. Layer eggplant and meat sauce in a baking dish, top with béchamel and kefalotyri, and bake at 180°C until golden.",
      });
    }

    // 12. Media (one cover image)
    const mediaId = "00000000-0000-0000-0000-000000000100";
    await db
      .insert(schema.media)
      .values({
        id: mediaId,
        storageKey: "dishes/moussaka-greek/cover.jpg",
        mimeType: "image/jpeg",
        byteSize: 245678,
        width: 1600,
        height: 1067,
        altText:
          "A Greek moussaka fresh from the oven, golden béchamel on top.",
        credit: "Photo by test seed",
        license: "CC-BY-SA-4.0",
        uploadedBy: userId,
      })
      .onConflictDoNothing();
    await db
      .insert(schema.mediaAttachments)
      .values({
        mediaId,
        targetType: "dish",
        targetId: dishId,
        role: "cover",
        position: 0,
      })
      .onConflictDoNothing();

    // 13. Source + citation (Wikipedia: Moussaka)
    const sourceId = "00000000-0000-0000-0000-000000000200";
    await db
      .insert(schema.sources)
      .values({
        id: sourceId,
        sourceType: "web",
        title: "Moussaka",
        authors: ["Wikipedia contributors"],
        year: 2024,
        publisher: "Wikipedia, The Free Encyclopedia",
        url: "https://en.wikipedia.org/wiki/Moussaka",
        citationText:
          "Wikipedia. (2024). Moussaka. Retrieved from https://en.wikipedia.org/wiki/Moussaka",
        language: "en",
        reliability: "secondary",
        createdBy: userId,
      })
      .onConflictDoNothing();
    await db
      .insert(schema.citations)
      .values({
        sourceId,
        targetType: "dish",
        targetId: dishId,
        claimText:
          "Moussaka is a dish popular in Greece, the Balkans, and the Levant.",
        location: "History section",
        addedBy: userId,
      })
      .onConflictDoNothing();
  }

  // ─── Encyclopedia bulk seed ────────────────────────────────────────────
  await seedEncyclopedia(db, userId);

  // ─── Dish lineage preparations (methodSlug on the list endpoint) ──────
  await seedDishLineages(db);

  // ─── Dish relations (the food-genealogy network) ──────────────────────
  await seedDishRelations(db);

  // ─── Dish journey beats (P1-1 flagship timelines) ─────────────────────
  await seedJourneyBeats(db, userId);

  // ─── Dish data spectrum (migration 0076) ──────────────────────────────
  await seedDishSpectrum(db, userId);

  console.log(`\nSeed complete. Test dish: ${moussakaSlug}`);
  console.log(
    `\nTry: curl http://localhost:4000/api/dishes/${moussakaSlug} | jq .`,
  );
  await client.end();
}

/**
 * Seed the curated encyclopedia of 120 dishes with proper origin geometry,
 * cuisine categories, dish-type categories, and per-dish Wikipedia citations.
 *
 * Idempotent: existing slugs are skipped (just like the Moussaka block).
 */
async function seedEncyclopedia(
  db: ReturnType<typeof drizzle>,
  userId: string,
): Promise<void> {
  // 1. Categories (cuisine + dish-type). onConflictDoNothing keeps re-runs safe.
  //    Note: the existing Moussaka seed already inserts "greek-cuisine" and
  //    "moussaka", so we filter those out to avoid noisy conflict logs.
  const existingCatSlugs = new Set(
    (
      await db.select({ slug: schema.categories.slug }).from(schema.categories)
    ).map((r) => r.slug),
  );
  const newCuisines = CUISINE_CATEGORIES.filter(
    (c) => !existingCatSlugs.has(c.slug),
  );
  const newDishTypes = DISH_TYPE_CATEGORIES.filter(
    (c) => !existingCatSlugs.has(c.slug),
  );
  if (newCuisines.length + newDishTypes.length > 0) {
    await db
      .insert(schema.categories)
      .values([...newCuisines, ...newDishTypes])
      .onConflictDoNothing();
    console.log(
      `  + ${newCuisines.length} cuisine + ${newDishTypes.length} dish-type categories`,
    );
  }

  // 2. Geo entities — one per country. Idempotent via onConflictDoNothing.
  const newCountries = Array.from(
    new Map(
      DISHES.map((d) => [
        d.isoCode,
        { name: d.countryName, isoCode: d.isoCode },
      ]),
    ).values(),
  );
  // Only insert countries we haven't seen — query first to avoid noise.
  const existingCountries = new Set(
    (
      await db
        .select({ isoCode: schema.geoEntities.isoCode })
        .from(schema.geoEntities)
    ).map((r) => r.isoCode),
  );
  const toInsert = newCountries.filter(
    (c) => !existingCountries.has(c.isoCode),
  );
  if (toInsert.length > 0) {
    await db
      .insert(schema.geoEntities)
      .values(
        toInsert.map((c) => ({
          name: c.name,
          isoCode: c.isoCode,
          entityType: "country" as const,
        })),
      )
      .onConflictDoNothing();
    console.log(`  + ${toInsert.length} country geo entities`);
  }

  // 3. Build slug → categoryId lookup for all category types (cuisine + dish-type).
  const allCategories = await db
    .select({ id: schema.categories.id, slug: schema.categories.slug })
    .from(schema.categories);
  const catIdBySlug = new Map(allCategories.map((c) => [c.slug, c.id]));

  // 4. Build isoCode → geoEntityId lookup for origin FKs.
  const allGeo = await db
    .select({ id: schema.geoEntities.id, isoCode: schema.geoEntities.isoCode })
    .from(schema.geoEntities);
  const geoIdByIso = new Map(allGeo.map((g) => [g.isoCode, g.id]));

  // 5. Existing dish slugs — skip them on re-run.
  const existingDishSlugs = new Set(
    (await db.select({ slug: schema.dishes.slug }).from(schema.dishes)).map(
      (r) => r.slug,
    ),
  );

  // 6. Iterate over curated DISHES, inserting each one with its full citation trail.
  let inserted = 0;
  let skipped = 0;
  for (const d of DISHES) {
    if (existingDishSlugs.has(d.slug)) {
      skipped++;
      continue;
    }

    const countryId = geoIdByIso.get(d.isoCode);
    if (!countryId) {
      console.warn(
        `  ! skipping ${d.slug}: missing geo entity for ${d.isoCode}`,
      );
      continue;
    }

    // Insert the dish row
    const insertedRows = await db
      .insert(schema.dishes)
      .values({
        slug: d.slug,
        canonicalName: d.canonicalName,
        shortDescription: d.shortDescription,
        longDescription: d.longDescription ?? null,
        status: "published",
        originGeoId: countryId,
        originDateEarliest: d.originDateEarliest ?? null,
        originDateLatest: d.originDateLatest ?? null,
        createdBy: userId,
        lastEditedBy: userId,
      })
      .returning({ id: schema.dishes.id });
    const dishId = insertedRows[0]!.id;

    // Set origin_location via raw SQL (PostGIS geometry — Drizzle's custom
    // geometry type round-trips as a string, so we use raw SQL for the SET).
    await db.execute(
      sql`UPDATE dishes SET origin_location = ST_SetSRID(ST_MakePoint(${d.lng}, ${d.lat}), 4326) WHERE id = ${dishId}::uuid`,
    );

    // The English name — ADR-003 layer 2's `dish_names`.
    //
    // GUS-239: this used to write to the legacy `dish_translations`
    // table, whose name and description were the fallback for the
    // API's dish read. The API now reads `dish_names` and
    // `description_sentences` instead, and the legacy table is
    // archived. The description is no longer stored here at all: the
    // sentences carry it, and `populate_description_sentences.py`
    // derives them from `short_description`.
    await db.insert(schema.dishNames).values({
      dishId,
      language: "en",
      name: d.canonicalName,
      kind: "endonym",
      isPrimary: true,
    });

    // Category links: 1 cuisine + N dish-types. Use the primary flag on cuisine.
    const categoryLinks: Array<{
      dishId: string;
      categoryId: string;
      isPrimary: boolean;
    }> = [];

    const cuisineId = catIdBySlug.get(d.cuisineSlug);
    if (cuisineId) {
      categoryLinks.push({ dishId, categoryId: cuisineId, isPrimary: true });
    }

    for (const dishType of d.dishTypes) {
      const typeId = catIdBySlug.get(dishType);
      if (typeId) {
        categoryLinks.push({ dishId, categoryId: typeId, isPrimary: false });
      }
    }

    if (categoryLinks.length > 0) {
      await db
        .insert(schema.dishCategories)
        .values(categoryLinks)
        .onConflictDoNothing();
    }

    // Wikipedia source + citation — the encyclopedia DNA: every claim has a trail.
    const url = `https://en.wikipedia.org/wiki/${d.wikipediaSlug}`;
    const year = new Date().getFullYear();
    const sourceRows = await db
      .insert(schema.sources)
      .values({
        sourceType: "web",
        title: d.canonicalName,
        authors: ["Wikipedia contributors"],
        year,
        publisher: "Wikipedia, The Free Encyclopedia",
        url,
        citationText: `Wikipedia. (${year}). ${d.canonicalName}. Retrieved from ${url}`,
        language: "en",
        reliability: "secondary",
        createdBy: userId,
      })
      .onConflictDoNothing()
      .returning({ id: schema.sources.id });

    const sourceId =
      sourceRows[0]?.id ??
      (
        await db
          .select({ id: schema.sources.id })
          .from(schema.sources)
          .where(eq(schema.sources.url, url))
          .limit(1)
      )[0]?.id;

    if (sourceId) {
      await db.insert(schema.citations).values({
        sourceId,
        targetType: "dish",
        targetId: dishId,
        claimText: d.shortDescription,
        location: "Lead paragraph",
        addedBy: userId,
      });
    }

    inserted++;
  }

  console.log(
    `  + ${inserted} new dishes inserted, ${skipped} already existed`,
  );
  console.log(`  Total in encyclopedia: ${DISHES.length} dishes`);
}

/**
 * Seed the curated dish-relations network.
 *
 * For each entry in DISH_RELATIONS we insert TWO rows: the directed edge
 * (from → to) and the reverse edge (to → from), both with the same reason
 * and strength. The UI looks up relations by dish id from either side so
 * we always see them when navigating from either dish.
 *
 * Skips relations whose slugs reference a dish that doesn't exist (with a
 * warning), so partial seeder runs don't fail loudly.
 *
 * Idempotent: uses onConflictDoNothing on the (from, to, relation_type)
 * unique index. Re-running is a no-op except for any newly-added edges.
 */
async function seedDishRelations(
  db: ReturnType<typeof drizzle>,
): Promise<void> {
  // Build slug → dishId lookup for all currently published dishes.
  const allDishes = await db
    .select({ id: schema.dishes.id, slug: schema.dishes.slug })
    .from(schema.dishes);
  const idBySlug = new Map(allDishes.map((d) => [d.slug, d.id]));

  // Collect every directed edge: original + reverse.
  type Edge = {
    fromDishId: string;
    toDishId: string;
    relationType: schema.DishRelationType;
    reason: string | null;
    strength: number;
  };
  const edges: Edge[] = [];
  let missing = 0;
  for (const r of DISH_RELATIONS) {
    const fromId = idBySlug.get(r.from);
    const toId = idBySlug.get(r.to);
    if (!fromId || !toId) {
      missing++;
      continue;
    }
    edges.push({
      fromDishId: fromId,
      toDishId: toId,
      relationType: r.relationType,
      reason: r.reason,
      strength: r.strength,
    });
    edges.push({
      fromDishId: toId,
      toDishId: fromId,
      relationType: r.relationType,
      reason: r.reason,
      strength: r.strength,
    });
  }

  if (missing > 0) {
    console.warn(
      `  ! ${missing} relation entries reference unknown dish slugs (skipped)`,
    );
  }

  // Insert in chunks of 100 to avoid huge single-statement payloads.
  const CHUNK = 100;
  let inserted = 0;
  for (let i = 0; i < edges.length; i += CHUNK) {
    const slice = edges.slice(i, i + CHUNK);
    const res = await db
      .insert(schema.dishRelations)
      .values(slice)
      .onConflictDoNothing()
      .returning({ id: schema.dishRelations.id });
    inserted += res.length;
  }

  console.log(
    `  + ${inserted} dish-relation edges inserted (${DISH_RELATIONS.length} curated pairs × 2)`,
  );
}

/**
 * Seed dish_preparations from DISH_LINEAGES — every published dish gets exactly
 * one row at sequence 0 linking it to its primary preparation method (its
 * "lineage"). This is what populates methodSlug on the list endpoint and
 * drives the /lineages page.
 *
 * Idempotent: dishes that already have a preparation row are skipped.
 */
async function seedDishLineages(db: ReturnType<typeof drizzle>): Promise<void> {
  const methodIdBySlug = new Map(
    (
      await db
        .select({
          id: schema.preparationMethods.id,
          slug: schema.preparationMethods.slug,
        })
        .from(schema.preparationMethods)
    ).map((m) => [m.slug, m.id]),
  );

  const dishIdBySlug = new Map(
    (
      await db
        .select({ id: schema.dishes.id, slug: schema.dishes.slug })
        .from(schema.dishes)
    ).map((d) => [d.slug, d.id]),
  );

  const dishesWithPrep = new Set(
    (
      await db
        .select({ dishId: schema.dishPreparations.dishId })
        .from(schema.dishPreparations)
        .where(eq(schema.dishPreparations.sequenceOrder, 0))
    ).map((r) => r.dishId),
  );

  let prepInserted = 0;
  for (const [dishSlug, lineage] of Object.entries(DISH_LINEAGES)) {
    const dishId = dishIdBySlug.get(dishSlug);
    if (!dishId || dishesWithPrep.has(dishId)) continue;
    const methodId = methodIdBySlug.get(lineage);
    if (!methodId) {
      console.warn(
        `  ! ${dishSlug}: lineage method "${lineage}" missing from preparation_methods`,
      );
      continue;
    }
    await db
      .insert(schema.dishPreparations)
      .values({ dishId, methodId, sequenceOrder: 0 });
    prepInserted++;
  }

  console.log(`  + ${prepInserted} dish_preparations (lineage) inserted`);

  // ─── Lineages (new domain, migration 0006) ─────────────────────────────
  // Reuse the dishIdBySlug map we just built.
  await seedLineages(dishIdBySlug);
}

/**
 * Seed the new Lineages domain (migration 0006).
 *
 * For each entry in LINEAGES:
 *   - insert the lineage row (idempotent on slug)
 *   - for each dishMapping, insert a dish_lineages row linking the dish
 *     to the lineage with role/explanation/changed_elements/confidence
 *
 * Idempotent: re-running skips lineages that already exist and skips
 * dish-lineage edges whose (dish_id, lineage_id) PK already exists.
 */
async function seedLineages(dishIdBySlug: Map<string, string>): Promise<void> {
  console.log("Seeding lineages…");

  // 1. Existing lineage slugs (so we can skip them on re-seed).
  const existing = new Set(
    (await db.select({ slug: schema.lineages.slug }).from(schema.lineages)).map(
      (r) => r.slug,
    ),
  );

  // 2. Build a slug → id map for lineages so dish-lineage edges can FK correctly.
  const lineageIdBySlug = new Map<string, string>(
    (
      await db
        .select({ id: schema.lineages.id, slug: schema.lineages.slug })
        .from(schema.lineages)
    ).map((r) => [r.slug, r.id]),
  );

  let lineageInserted = 0;
  for (const lin of LINEAGES) {
    if (existing.has(lin.slug)) {
      console.log(`  = lineage "${lin.slug}" already seeded`);
      continue;
    }
    const inserted = await db
      .insert(schema.lineages)
      .values({
        slug: lin.slug,
        name: lin.name,
        shortDescription: lin.shortDescription,
        longDescription: lin.longDescription,
        conceptSummary: lin.conceptSummary,
        originSummary: lin.originSummary,
        originRegions: lin.originRegions,
        relatedRegions: lin.relatedRegions,
        historicalForces: lin.historicalForces,
        primaryTechnique: lin.primaryTechnique,
        techniques: lin.techniques,
        baseIngredients: lin.baseIngredients,
        courseGroups: lin.courseGroups,
        relatedFamilies: lin.relatedFamilies,
        representativeDishes: lin.representativeDishes,
        confidenceLevel: lin.confidenceLevel,
        uncertaintyNote: lin.uncertaintyNote,
        culturalPracticeNote: lin.culturalPracticeNote,
        routeHints: [],
        sourceNotes: lin.sourceNotes,
        displayOrder: lin.displayOrder,
      })
      .returning({ id: schema.lineages.id, slug: schema.lineages.slug });
    const row = inserted[0]!;
    lineageIdBySlug.set(row.slug, row.id);
    lineageInserted++;
    console.log(`  + lineage "${lin.slug}"`);
  }

  // 3. Seed dish-lineage edges. Look up which edges already exist (PK).
  const existingEdges = new Set(
    (
      await db
        .select({
          dishId: schema.dishLineages.dishId,
          lineageId: schema.dishLineages.lineageId,
        })
        .from(schema.dishLineages)
    ).map((r) => `${r.dishId}::${r.lineageId}`),
  );

  let edgesInserted = 0;
  let edgesSkipped = 0;
  for (const lin of LINEAGES) {
    const lineageId = lineageIdBySlug.get(lin.slug);
    if (!lineageId) continue; // shouldn't happen — we just inserted
    for (const edge of lin.dishMappings) {
      const dishId = dishIdBySlug.get(edge.dishSlug);
      if (!dishId) {
        console.warn(
          `  ! ${lin.slug} → ${edge.dishSlug}: dish not found in seeded set, skipping edge`,
        );
        edgesSkipped++;
        continue;
      }
      const edgeKey = `${dishId}::${lineageId}`;
      if (existingEdges.has(edgeKey)) {
        edgesSkipped++;
        continue;
      }
      await db.insert(schema.dishLineages).values({
        dishId,
        lineageId,
        role: edge.role,
        explanation: edge.explanation,
        changedElements: edge.changedElements,
        confidenceLevel: edge.confidenceLevel,
        sortOrder: edge.sortOrder,
      });
      edgesInserted++;
    }
  }

  console.log(
    `  + ${lineageInserted} lineages inserted, ${edgesInserted} dish-lineage edges inserted, ${edgesSkipped} edges skipped`,
  );
}

/**
 * Seed P1-1 dish journey beats for flagship dishes.
 * Idempotent: dishes that already have any journey beat are skipped.
 * Warns (and counts as skipped) when a JOURNEY_BEATS key is not in DISHES /
 * the seeded dish set — silent skip would look like success.
 */
async function seedJourneyBeats(
  db: ReturnType<typeof drizzle>,
  userId: string,
): Promise<void> {
  console.log("Seeding dish journey beats…");

  const dishIdBySlug = new Map(
    (
      await db
        .select({ id: schema.dishes.id, slug: schema.dishes.slug })
        .from(schema.dishes)
    ).map((d) => [d.slug, d.id]),
  );

  const dishesWithBeats = new Set(
    (
      await db
        .selectDistinct({ dishId: schema.dishJourneyBeats.dishId })
        .from(schema.dishJourneyBeats)
    ).map((r) => r.dishId),
  );

  let dishesSeeded = 0;
  let beatsInserted = 0;
  let dishesSkipped = 0;
  let slugMissing = 0;

  for (const [dishSlug, beats] of Object.entries(JOURNEY_BEATS)) {
    const dishId = dishIdBySlug.get(dishSlug);
    if (!dishId) {
      console.warn(
        `  ! journey "${dishSlug}": dish slug not found in DB — skipping`,
      );
      slugMissing++;
      continue;
    }
    if (dishesWithBeats.has(dishId)) {
      console.log(`  = journey "${dishSlug}" already seeded`);
      dishesSkipped++;
      continue;
    }

    for (const beat of beats) {
      let sourceId: string | null = null;
      if (beat.source) {
        const inserted = await db
          .insert(schema.sources)
          .values({
            sourceType: "web",
            title: beat.source.title,
            authors: ["Wikipedia contributors"],
            year: beat.source.year ?? 2024,
            publisher: "Wikipedia, The Free Encyclopedia",
            url: beat.source.url,
            citationText: beat.source.citationText,
            language: "en",
            reliability: "secondary",
            createdBy: userId,
          })
          .returning({ id: schema.sources.id });
        sourceId = inserted[0]?.id ?? null;
      }

      await db.insert(schema.dishJourneyBeats).values({
        dishId,
        sequence: beat.sequence,
        placeName: beat.placeName,
        lat: beat.lat,
        lng: beat.lng,
        yearApprox: beat.yearApprox,
        label: beat.label,
        confidence: beat.confidence,
        sourceId,
      });
      beatsInserted++;
    }
    dishesSeeded++;
  }

  console.log(
    `  + ${dishesSeeded} dishes seeded (${beatsInserted} beats); ${dishesSkipped} already present; ${slugMissing} unknown slugs`,
  );
  if (slugMissing > 0) {
    console.warn(
      `  ! ${slugMissing} JOURNEY_BEATS slug(s) missing — fix seed-data before shipping`,
    );
  }
}

/**
 * Seed the Dish Data Spectrum (migration 0076): sensory profiles, serving
 * profiles, accompaniments ("served with"), regional name aliases, and
 * compound ingredient breakdowns.
 *
 * Capability-checked: skips cleanly when migration 0076 has not yet been
 * applied (e.g. during early bootstrap in `repro-ci-db.sh`). Idempotent via
 * ON CONFLICT DO NOTHING so re-runs never overwrite curated edits.
 */
async function seedDishSpectrum(
  db: ReturnType<typeof drizzle>,
  userId: string,
): Promise<void> {
  const probe = (await db.execute(sql`
    SELECT to_regclass('public.dish_sensory_profiles') IS NOT NULL AS ready
  `)) as unknown as Array<{ ready: boolean }>;

  if (!probe[0]?.ready) {
    console.log(
      "Skipping dish spectrum seed (migration 0076 tables not yet present).",
    );
    return;
  }

  console.log("Seeding dish data spectrum…");

  const dishIdBySlug = new Map(
    (
      await db
        .select({ id: schema.dishes.id, slug: schema.dishes.slug })
        .from(schema.dishes)
    ).map((d) => [d.slug, d.id]),
  );

  const ingredientIdBySlug = new Map(
    (
      await db
        .select({ id: schema.ingredients.id, slug: schema.ingredients.slug })
        .from(schema.ingredients)
    ).map((i) => [i.slug, i.id]),
  );

  const ensureSource = async (
    src: {
      id: string;
      sourceClass: "S1" | "S2" | "S3" | "S4" | "S5";
      title: string;
    } | null,
  ): Promise<string | null> => {
    if (!src) return null;
    await db
      .insert(schema.sources)
      .values({
        id: src.id,
        sourceType: "web",
        sourceClass: src.sourceClass,
        title: src.title,
        language: "en",
        createdBy: userId,
      })
      .onConflictDoNothing();
    return src.id;
  };

  let sensoryCount = 0;
  let servingCount = 0;
  let accompanimentCount = 0;
  let aliasCount = 0;

  for (const entry of VANGUARD_100_SPECTRUM) {
    const dishId = dishIdBySlug.get(entry.slug);
    if (!dishId) continue;

    const sensorySourceId = await ensureSource(entry.sensoryProfile.source);
    await db
      .insert(schema.dishSensoryProfiles)
      .values({
        dishId,
        flavorTags: entry.sensoryProfile.flavorTags,
        heatLevel: entry.sensoryProfile.heatLevel,
        textureTags: entry.sensoryProfile.textureTags,
        evidenceStatus: entry.sensoryProfile.evidenceStatus,
        sourceId: sensorySourceId,
        locator: entry.sensoryProfile.source?.locator ?? null,
        scopeNote: entry.sensoryProfile.scopeNote,
      })
      .onConflictDoNothing();
    sensoryCount++;

    const servingSourceId = await ensureSource(entry.servingProfile.source);
    await db
      .insert(schema.dishServingProfiles)
      .values({
        dishId,
        servingTemp: entry.servingProfile.servingTemp,
        servingFormat: entry.servingProfile.servingFormat,
        mealTimings: entry.servingProfile.mealTimings,
        seasonality: entry.servingProfile.seasonality,
        prepTimeMin: entry.servingProfile.prepTimeMin,
        prepTimeMax: entry.servingProfile.prepTimeMax,
        cookTimeMin: entry.servingProfile.cookTimeMin,
        cookTimeMax: entry.servingProfile.cookTimeMax,
        evidenceStatus: entry.servingProfile.evidenceStatus,
        sourceId: servingSourceId,
        locator: entry.servingProfile.source?.locator ?? null,
        scopeNote: entry.servingProfile.scopeNote,
      })
      .onConflictDoNothing();
    servingCount++;

    for (const acc of entry.accompaniments) {
      const accSourceId = await ensureSource(acc.source);
      const pairedDishId = acc.pairedDishSlug
        ? (dishIdBySlug.get(acc.pairedDishSlug) ?? null)
        : null;
      const pairedIngredientId = acc.pairedIngredientSlug
        ? (ingredientIdBySlug.get(acc.pairedIngredientSlug) ?? null)
        : null;

      await db
        .insert(schema.dishAccompaniments)
        .values({
          dishId,
          pairedDishId: pairedDishId === dishId ? null : pairedDishId,
          pairedIngredientId,
          label: acc.label,
          labelLocal: acc.labelLocal ?? null,
          role: acc.role,
          frequency: acc.frequency,
          regionNote: acc.regionNote ?? null,
          sequence: acc.sequence,
          evidenceStatus: acc.evidenceStatus,
          sourceId: accSourceId,
          locator: acc.source?.locator ?? null,
          scopeNote: acc.scopeNote,
        })
        .onConflictDoNothing();
      accompanimentCount++;
    }

    for (const alias of entry.regionalAliases) {
      await db
        .insert(schema.dishNames)
        .values({
          dishId,
          language: alias.language,
          script: alias.script ?? null,
          name: alias.name,
          kind: alias.kind,
          isPrimary: false,
          regionLabel: alias.regionLabel,
          source: "editorial-seed",
        })
        .onConflictDoNothing();
      aliasCount++;
    }
  }

  let componentCount = 0;
  for (const comp of SEED_INGREDIENT_COMPONENTS) {
    const parentId = ingredientIdBySlug.get(comp.parentIngredientSlug);
    const componentId = ingredientIdBySlug.get(comp.componentIngredientSlug);
    if (!parentId || !componentId || parentId === componentId) continue;

    await db
      .insert(schema.ingredientComponents)
      .values({
        parentIngredientId: parentId,
        componentIngredientId: componentId,
        isOptional: comp.isOptional ?? false,
        position: comp.position,
        note: comp.note ?? null,
        evidenceStatus: comp.evidenceStatus,
        scopeNote: comp.scopeNote,
      })
      .onConflictDoNothing();
    componentCount++;
  }

  console.log(
    `  + spectrum seeded: ${sensoryCount} sensory, ${servingCount} serving, ${accompanimentCount} accompaniments, ${aliasCount} regional names, ${componentCount} ingredient components`,
  );
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
