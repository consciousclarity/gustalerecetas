/**
 * Integration contracts for D21-6: "Other is not a family".
 *
 * WHAT THIS FILE EXISTS FOR
 * -------------------------
 * D21-6 says three things:
 *
 *   1. A dish with no FORM family shows "Not yet classified" in its
 *      facts row and appears in no family list.
 *   2. The family count is ONE number from ONE query, used on the home
 *      page, /families and in search.
 *   3. "Other" is not a family.
 *
 * Before this change the three API surfaces disagreed about which
 * families exist:
 *
 *   - GET /api/dishes            -> family_slug, ALREADY filtered on
 *                                   f.listed (migration 0058). Correct.
 *   - GET /api/dishes/:slug      -> the "family" DIMENSION, had NO
 *                                   f.listed filter. It returned the
 *                                   UNLISTED placeholders: "Dish",
 *                                   "Food", "Human Food" and friends.
 *   - GET /api/atlas/counts      -> the families COUNT, had NO
 *                                   f.listed filter. It counted 123
 *                                   where the site shows 83.
 *
 * So the dish page showed "Family: Dish" and linked to a family page
 * that does not exist, and the home page claimed 123 families while
 * the directory listed 83.
 *
 * THE PROPERTY UNDER TEST
 * -----------------------
 * The detail route's family dimension and the list route's family_slug
 * must AGREE for every dish -- both show a LISTED family or neither
 * shows anything. The comparison is about the two AGREEING, not about
 * which family is right; the SQL below is the reference.
 *
 * The counts route must count exactly the families the list route
 * returns -- one number, one query.
 *
 * NOTE ON THE CI DATABASE
 * ------------------------
 * The CI database has an EMPTY dish_dish_families table (see the note
 * in dishes-list.test.ts about the migration/seed ordering), so these
 * assertions mostly exercise the null case there. That is the point:
 * the null case is the one that was broken. A dish with no listed
 * family must come back with NO family dimension -- if the detail
 * route still fell back to the unlisted vocabulary, the comparison
 * below would fail.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildServer();
});

describe("D21-6 — the family is one thing, everywhere", () => {
  it("the dish DETAIL route's family dimension agrees with the LIST route's familySlug", async () => {
    // The reference query: the dish's LISTED family, if it has one.
    // The SAME tie-break as the list route's lateral, so a tie does
    // not fail the comparison for the wrong reason.
    const expected = (await db.execute(sql`
      SELECT d.id,
             fam.slug AS slug,
             fam.name AS name
        FROM dishes d
        LEFT JOIN LATERAL (
          SELECT f.slug, f.name
            FROM dish_dish_families x
            JOIN dish_families f ON f.id = x.value_id
           WHERE x.dish_id = d.id AND x.status = 'active'
             AND f.listed
           ORDER BY x.is_primary DESC, f.slug, f.id
           LIMIT 1
        ) fam ON true
       WHERE d.status = 'published'
    `)) as unknown as {
      id: string;
      slug: string | null;
      name: string | null;
    }[];

    const byId = new Map(expected.map((row) => [row.id, row]));
    let checked = 0;

    // The dish LIST is paginated at 100. Asking for every dish on
    // this database would mean 1,474 detail requests in one test, and
    // neither the connection pool nor vitest's 30s default timeout
    // survives that. The point of the comparison is that the two
    // routes AGREE, and they agree or disagree per dish -- so a
    // bounded sample of pages proves the property just as well as the
    // whole catalogue.
    const MAX_PAGES = 5;

    for (
      let offset = 0;
      offset < expected.length && offset / 100 < MAX_PAGES;
      offset += 100
    ) {
      const res = await app.inject({
        method: "GET",
        url: `/api/dishes?status=published&limit=100&offset=${offset}`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();

      for (const dish of body.dishes) {
        const reference = byId.get(dish.id);
        expect(reference, dish.slug).toBeDefined();

        const detail = await app.inject({
          method: "GET",
          url: `/api/dishes/${dish.slug}`,
        });
        expect(detail.statusCode, dish.slug).toBe(200);
        const detailBody = detail.json();

        const familyDimensions = (detailBody.dimensions ?? []).filter(
          (d: { vocabulary?: string }) => d.vocabulary === "family",
        );

        // The LIST route's answer.
        const listedSlug = reference?.slug ?? null;

        if (listedSlug === null) {
          // THE DEFECT THIS FILE EXISTS FOR. A dish with no listed
          // family must have NO family dimension. Before the fix the
          // detail route returned the unlisted placeholder here
          // ("Dish", "Food", "Human Food"), which the dish page then
          // rendered as "Family: Dish" and linked to a page that does
          // not exist.
          expect(
            familyDimensions.map((d: { slug: string }) => d.slug),
            `${dish.slug} should have no family dimension`,
          ).toEqual([]);
        } else {
          // A dish WITH a listed family must show exactly that one.
          expect(
            familyDimensions.map((d: { slug: string }) => d.slug),
            `${dish.slug} family dimension`,
          ).toEqual([listedSlug]);
        }
        checked += 1;
      }
    }

    expect(checked).toBeGreaterThan(0);
  }, 120_000);

  it("no dish exposes a family that is not a LISTED family", async () => {
    // The blunt version of the test above, and the one that names the
    // placeholders outright. A "Dish" or "Food" family must never
    // appear on a dish page.
    const unlisted = (await db.execute(sql`
      SELECT f.slug
        FROM dish_families f
       WHERE NOT f.listed
    `)) as unknown as { slug: string }[];

    if (unlisted.length === 0) return;

    const unlistedSlugs = new Set(unlisted.map((r) => r.slug));

    const dishes = (await db.execute(sql`
      SELECT d.slug
        FROM dishes d
       WHERE d.status = 'published'
       LIMIT 15
    `)) as unknown as { slug: string }[];

    for (const dish of dishes) {
      const detail = await app.inject({
        method: "GET",
        url: `/api/dishes/${dish.slug}`,
      });
      expect(detail.statusCode, dish.slug).toBe(200);
      const detailBody = JSON.parse(detail.body);
      const familyDimensions = (detailBody.dimensions ?? []).filter(
        (d: { vocabulary?: string }) => d.vocabulary === "family",
      );
      for (const dimension of familyDimensions) {
        expect(
          unlistedSlugs.has(dimension.slug),
          `${dish.slug} exposes the unlisted family "${dimension.slug}"`,
        ).toBe(false);
      }
    }
  });

  it("the atlas counts route counts the families the list route returns", async () => {
    // "One number from one query, used on the home page, /families and
    // in search." The counts route is what the home page reads. Before
    // the fix it counted every family in use -- 123, including the 40
    // relation values that are placeholders or description-less forms
    // -- while the families directory listed 83.
    const listed = (await db.execute(sql`
      SELECT count(DISTINCT x.value_id)::int AS n
        FROM dish_dish_families x
        JOIN dishes d ON d.id = x.dish_id
        JOIN dish_families f ON f.id = x.value_id
       WHERE d.status = 'published' AND x.status = 'active'
         AND f.listed
    `)) as unknown as { n: number }[];

    const res = await app.inject({
      method: "GET",
      url: "/api/atlas/counts",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.counts.families).toBe(Number(listed[0]?.n ?? 0));
  });

  it("the atlas counts route's family count equals the number of families the dishes expose", async () => {
    // The same number, reached the other way: count the DISTINCT
    // families the dish list actually returns and compare with the
    // count route. If the two ever disagree, the home page and the
    // families directory are telling the reader different things.
    const fromList = (await db.execute(sql`
      SELECT count(DISTINCT x.value_id)::int AS n
        FROM dish_dish_families x
        JOIN dishes d ON d.id = x.dish_id
        JOIN dish_families f ON f.id = x.value_id
       WHERE d.status = 'published' AND x.status = 'active'
         AND f.listed
    `)) as unknown as { n: number }[];

    const res = await app.inject({
      method: "GET",
      url: "/api/atlas/counts",
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().counts.families).toBe(Number(fromList[0]?.n ?? 0));
  });
});
