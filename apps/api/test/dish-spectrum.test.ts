/**
 * Dish Data Spectrum API contract tests (migration 0076).
 *
 * Verifies:
 *  1. `GET /api/dishes/:slug` returns `dimensions` including `course`.
 *  2. `GET /api/dishes/:slug` returns `sensoryProfile`, `servingProfile`,
 *     and `accompaniments` as flat siblings with computed evidence labels.
 *  3. Evidence honesty: an unsourced row can NEVER surface as `documented`
 *     or `likely` (always `unverified`); S1/S2 yields `documented`;
 *     S3-S5 yields `likely`; `disputed = true` wins as `disputed`.
 *  4. Accompaniments only expose `pairedDishSlug` for PUBLISHED paired dishes
 *     (never leaking draft slugs as dead links).
 *  5. Ingredient `role`, `regionalScope`, and compound `components` flow
 *     through both `/api/dishes/:slug` and `/api/ingredients/:slug`.
 *  6. `names[].regionLabel` is preserved in `/api/dishes/:slug`.
 */

import { randomUUID } from "node:crypto";
import {
  db,
  dishAccompaniments,
  dishCourses,
  dishDishCourses,
  dishes,
  dishIngredients,
  dishNames,
  dishSensoryProfiles,
  dishServingProfiles,
  ingredientComponents,
  ingredients,
  sources,
} from "@gustale/db";
import { inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

const cleanupDishIds: string[] = [];
const cleanupIngredientIds: string[] = [];
const cleanupSourceIds: string[] = [];

beforeAll(async () => {
  app = await buildServer();
});

afterAll(async () => {
  if (cleanupDishIds.length > 0) {
    await db.delete(dishes).where(inArray(dishes.id, cleanupDishIds));
  }
  if (cleanupIngredientIds.length > 0) {
    await db
      .delete(ingredients)
      .where(inArray(ingredients.id, cleanupIngredientIds));
  }
  if (cleanupSourceIds.length > 0) {
    await db.delete(sources).where(inArray(sources.id, cleanupSourceIds));
  }
  await app.close();
});

describe("Dish Data Spectrum (0076)", () => {
  it("serves sensoryProfile, servingProfile, accompaniments, courses, regional names, and compound ingredients with computed evidence", async () => {
    const suffix = randomUUID().slice(0, 8);
    const [mainDish] = await db
      .insert(dishes)
      .values({
        canonicalName: `Spectrum Fixture ${suffix}`,
        slug: `spectrum-fixture-${suffix}`,
        status: "published",
      })
      .returning({ id: dishes.id, slug: dishes.slug });
    const [pubSide] = await db
      .insert(dishes)
      .values({
        canonicalName: `Published Side ${suffix}`,
        slug: `pub-side-${suffix}`,
        status: "published",
      })
      .returning({ id: dishes.id, slug: dishes.slug });
    const [draftSide] = await db
      .insert(dishes)
      .values({
        canonicalName: `Draft Side ${suffix}`,
        slug: `draft-side-${suffix}`,
        status: "draft",
      })
      .returning({ id: dishes.id, slug: dishes.slug });

    if (!mainDish || !pubSide || !draftSide) {
      throw new Error("failed to create fixture dishes");
    }
    cleanupDishIds.push(mainDish.id, pubSide.id, draftSide.id);

    // Sources: S2 (Documented) and S4 (Likely)
    const [s2] = await db
      .insert(sources)
      .values({
        sourceType: "article",
        sourceClass: "S2",
        title: "Culinary Monograph on Spectrum Fixture",
        publisher: "Journal of Food History",
        year: 2024,
        url: "https://example.org/spectrum-s2",
      })
      .returning({ id: sources.id });
    const [s4] = await db
      .insert(sources)
      .values({
        sourceType: "book",
        sourceClass: "S4",
        title: "Regional Kitchen Handbook",
        publisher: "Practitioner Press",
        year: 2021,
      })
      .returning({ id: sources.id });
    if (!s2 || !s4) throw new Error("failed to create fixture sources");
    cleanupSourceIds.push(s2.id, s4.id);

    // Regional name alias
    await db.insert(dishNames).values([
      {
        dishId: mainDish.id,
        language: "en",
        name: `Spectrum Fixture ${suffix}`,
        kind: "exonym",
        isPrimary: true,
      },
      {
        dishId: mainDish.id,
        language: "hi",
        script: "Deva",
        name: "गोलगप्पा",
        kind: "endonym",
        isPrimary: false,
        regionLabel: "North India",
      },
    ]);

    // Course dimension
    const [course] = await db
      .insert(dishCourses)
      .values({
        slug: `course-${suffix}`,
        name: `Course ${suffix}`,
      })
      .returning({ id: dishCourses.id });
    if (!course) throw new Error("failed to create fixture course");
    await db.insert(dishDishCourses).values({
      dishId: mainDish.id,
      valueId: course.id,
      isPrimary: true,
      status: "active",
    });

    // Compound ingredient (spice paste -> chili + garlic)
    const [paste] = await db
      .insert(ingredients)
      .values({
        canonicalName: `Bumbu Paste ${suffix}`,
        slug: `bumbu-paste-${suffix}`,
        status: "published",
      })
      .returning({ id: ingredients.id, slug: ingredients.slug });
    const [garlic] = await db
      .insert(ingredients)
      .values({
        canonicalName: `Garlic ${suffix}`,
        slug: `garlic-${suffix}`,
        status: "published",
      })
      .returning({ id: ingredients.id, slug: ingredients.slug });
    if (!paste || !garlic)
      throw new Error("failed to create fixture ingredients");
    cleanupIngredientIds.push(paste.id, garlic.id);

    await db.insert(ingredientComponents).values({
      parentIngredientId: paste.id,
      componentIngredientId: garlic.id,
      position: 1,
      note: "Pounded into the base",
      evidenceStatus: "documented",
      sourceId: s2.id,
      locator: "p. 12",
    });

    await db.insert(dishIngredients).values({
      dishId: mainDish.id,
      ingredientId: paste.id,
      position: 1,
      isOptional: false,
      role: "core",
      regionalScope: "Java",
    });

    // Sensory profile with S2 -> Documented
    await db.insert(dishSensoryProfiles).values({
      dishId: mainDish.id,
      flavorTags: ["savory", "umami", "smoky"],
      heatLevel: "medium",
      textureTags: ["crispy", "tender"],
      evidenceStatus: "documented",
      sourceId: s2.id,
      locator: "p. 14",
      scopeNote: "Street-cart style",
    });

    // Serving profile: stored `documented` WITHOUT a source MUST compute as `unverified`!
    await db.insert(dishServingProfiles).values({
      dishId: mainDish.id,
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["street_food", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 30,
      cookTimeMin: 10,
      cookTimeMax: 20,
      evidenceStatus: "documented",
      sourceId: null,
    });

    // Accompaniments: S4 -> Likely + published link; unsourced -> Unverified + draft link hidden
    await db.insert(dishAccompaniments).values([
      {
        dishId: mainDish.id,
        pairedDishId: pubSide.id,
        label: "Published Side",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        sourceId: s4.id,
        locator: "p. 88",
      },
      {
        dishId: mainDish.id,
        pairedDishId: draftSide.id,
        label: "Draft Side",
        role: "side",
        frequency: "optional",
        sequence: 2,
        evidenceStatus: "documented",
        sourceId: null,
      },
    ]);

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${mainDish.slug}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    // 1. Course dimension is now returned!
    expect(
      body.dimensions.some(
        (d: { vocabulary: string; slug: string }) =>
          d.vocabulary === "course" && d.slug === `course-${suffix}`,
      ),
    ).toBe(true);

    // 2. Regional name label returned
    const regionalName = body.names.find(
      (n: { name: string }) => n.name === "गोलगप्पा",
    );
    expect(regionalName?.regionLabel).toBe("North India");

    // 3. Compound ingredient + role + regionalScope
    expect(body.ingredients).toHaveLength(1);
    expect(body.ingredients[0].role).toBe("core");
    expect(body.ingredients[0].regionalScope).toBe("Java");
    expect(body.ingredients[0].components).toHaveLength(1);
    expect(body.ingredients[0].components[0].slug).toBe(garlic.slug);
    expect(body.ingredients[0].components[0].evidence).toBe("documented");

    // 4. Sensory profile: S2 -> documented + clean citation
    expect(body.sensoryProfile).toMatchObject({
      flavorTags: ["savory", "umami", "smoky"],
      heatLevel: "medium",
      textureTags: ["crispy", "tender"],
      evidence: "documented",
      scopeNote: "Street-cart style",
    });
    expect(body.sensoryProfile.citation?.publisher).toBe(
      "Journal of Food History",
    );

    // 5. Serving profile: unsourced MUST downgrade to unverified
    expect(body.servingProfile).toMatchObject({
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["street_food", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 30,
      cookTimeMin: 10,
      cookTimeMax: 20,
      evidence: "unverified",
      citation: null,
    });

    // 6. Accompaniments: S4 -> likely + published link; draft link omitted + unverified
    expect(body.accompaniments).toHaveLength(2);
    const cond = body.accompaniments.find(
      (a: { label: string }) => a.label === "Published Side",
    );
    expect(cond.evidence).toBe("likely");
    expect(cond.pairedDishSlug).toBe(pubSide.slug);

    const draftAcc = body.accompaniments.find(
      (a: { label: string }) => a.label === "Draft Side",
    );
    expect(draftAcc.evidence).toBe("unverified");
    expect(draftAcc.pairedDishSlug).toBeNull();

    // 7. Ingredient detail endpoint also returns compound components
    const ingRes = await app.inject({
      method: "GET",
      url: `/api/ingredients/${paste.slug}`,
    });
    expect(ingRes.statusCode).toBe(200);
    const ingBody = ingRes.json();
    expect(ingBody.components).toHaveLength(1);
    expect(ingBody.components[0].slug).toBe(garlic.slug);

    // 8. Spectrum-powered list discovery: course + sensory + serving + regional name
    const listRes = await app.inject({
      method: "GET",
      url: `/api/dishes?course=course-${suffix}&flavor=umami,smoky&heat=medium&texture=crispy&serving_temp=hot&serving_format=plated_individual&meal_timing=street_food`,
    });
    expect(listRes.statusCode).toBe(200);
    const listBody = listRes.json();
    expect(listBody.total).toBe(1);
    expect(listBody.dishes).toHaveLength(1);
    expect(listBody.dishes[0]).toMatchObject({
      slug: mainDish.slug,
      courseSlug: `course-${suffix}`,
      sensory: {
        flavorTags: ["savory", "umami", "smoky"],
        heatLevel: "medium",
        textureTags: ["crispy", "tender"],
      },
      serving: {
        servingTemp: "hot",
        servingFormat: "plated_individual",
        mealTimings: ["street_food", "dinner"],
      },
    });

    // Regional name label is searchable via ?q=
    const regionRes = await app.inject({
      method: "GET",
      url: `/api/dishes?q=${encodeURIComponent("North India")}&course=course-${suffix}`,
    });
    expect(regionRes.statusCode).toBe(200);
    expect(
      regionRes
        .json()
        .dishes.some((d: { slug: string }) => d.slug === mainDish.slug),
    ).toBe(true);

    // Invalid flavor tag is rejected with 400
    const badFlavorRes = await app.inject({
      method: "GET",
      url: "/api/dishes?flavor=not_a_real_flavor",
    });
    expect(badFlavorRes.statusCode).toBe(400);

    // 9. Live facets endpoint returns course and spectrum counts
    const facetsRes = await app.inject({
      method: "GET",
      url: "/api/dishes/facets",
    });
    expect(facetsRes.statusCode).toBe(200);
    const facets = facetsRes.json();
    expect(
      facets.courses.some(
        (c: { slug: string; count: number }) =>
          c.slug === `course-${suffix}` && c.count >= 1,
      ),
    ).toBe(true);
    expect(
      facets.flavors.some(
        (f: { value: string; count: number }) =>
          f.value === "smoky" && f.count >= 1,
      ),
    ).toBe(true);
    expect(
      facets.heatLevels.some(
        (h: { value: string; count: number }) =>
          h.value === "medium" && h.count >= 1,
      ),
    ).toBe(true);
    expect(
      facets.servingTemps.some(
        (t: { value: string; count: number }) =>
          t.value === "hot" && t.count >= 1,
      ),
    ).toBe(true);

    // 10. Global search matches dishes by flavor tag
    const searchRes = await app.inject({
      method: "GET",
      url: "/api/search?q=smoky&type=dish&limit=20",
    });
    expect(searchRes.statusCode).toBe(200);
    const dishGroup = searchRes
      .json()
      .groups.find((g: { type: string }) => g.type === "dish");
    const flavorHit = dishGroup?.results.find(
      (r: { slug: string }) => r.slug === mainDish.slug,
    );
    expect(flavorHit?.matchedOn).toBe("flavor");
  });
});
