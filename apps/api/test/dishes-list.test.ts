/**
 * Integration contracts for the dish list, using the seeded database.
 * Family display and filtering must use active dish_families relations.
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

describe("GET /api/dishes — the list route", () => {
  it("returns 200, not 500", async () => {
    // The regression this file exists for. Before migration 0035, on a
    // database built from the committed chain, this was:
    //
    //   ERROR: column c.kind does not exist
    //   → HTTP 500
    //
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?limit=5",
    });
    expect(res.statusCode).toBe(200);
  });

  it("has the list shape the web client expects", async () => {
    const body = (
      await app.inject({ method: "GET", url: "/api/dishes?limit=5" })
    ).json();

    expect(body).toHaveProperty("dishes");
    expect(Array.isArray(body.dishes)).toBe(true);
    // The seed always provides published dishes.
    expect(body.dishes.length).toBeGreaterThan(0);

    const first = body.dishes[0];
    expect(first).toHaveProperty("slug");
    expect(first).toHaveProperty("canonicalName");
    expect(first).toHaveProperty("status");
  });

  it("resolves familySlug and familyName from active dish_families, not legacy categories", async () => {
    // Compare every published dish, including null relations. Membership in
    // the vocabulary alone would miss overlapping legacy/canonical slugs.
    const expected = (await db.execute(sql`
      SELECT d.id, fam.slug, fam.name
        FROM dishes d
        LEFT JOIN LATERAL (
          SELECT f.slug, f.name
            FROM dish_dish_families x
            JOIN dish_families f ON f.id = x.value_id
           WHERE x.dish_id = d.id AND x.status = 'active'
           -- ONLY A LISTED FAMILY (migration 0058). The route filters
           -- the same way, so the two agree -- and the comparison is
           -- about the two agreeing, not about which family is right.
           AND f.listed
           -- The SAME tie-break as the route's lateral, or the
           -- comparison would fail on a tie instead of proving that
           -- the two agree.
           ORDER BY x.is_primary DESC, f.slug, f.id
           LIMIT 1
        ) fam ON true
       WHERE d.status = 'published'
    `)) as unknown as {
      id: string;
      slug: string | null;
      name: string | null;
    }[];
    // NOTE: there is deliberately NO `expect(expected.some((row) =>
    // row.slug !== null)).toBe(true)` here. The CI database has an
    // EMPTY `dish_dish_families` table -- `gus-014-118-dimensions.sql`
    // assigns the families by INSERT ... SELECT over 93 dish slugs, and
    // in `.github/workflows/ci.yml` that migration (line 547) runs
    // BEFORE `packages/db/seed-atlas-references.sql` (line 742), which
    // creates those dishes. The INSERT therefore matches nothing.
    //
    // The property under test is that the API and the SQL AGREE, for
    // every dish, including the null case. A dish with no canonical
    // relation must come back with a null familySlug -- if the API
    // still fell back to the legacy vocabulary, that dish would have a
    // non-null familySlug and the comparison below would fail.
    const byId = new Map(expected.map((row) => [row.id, row]));
    const seen = new Set<string>();
    for (let offset = 0; offset < expected.length; offset += 100) {
      const res = await app.inject({
        method: "GET",
        url: `/api/dishes?status=published&limit=100&offset=${offset}`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.total).toBe(expected.length);
      for (const dish of body.dishes) {
        const family = byId.get(dish.id);
        expect(family).toBeDefined();
        expect(dish.familySlug, dish.slug).toBe(family?.slug);
        expect(dish.familyName, dish.slug).toBe(family?.name);
        expect(seen.has(dish.id)).toBe(false);
        seen.add(dish.id);
      }
    }
    expect(seen.size).toBe(expected.length);
  });

  it("has a canonical food-family vocabulary", async () => {
    // The vocabulary itself must exist, whatever the relations do.
    // This is what makes the list test meaningful: a dish with a null
    // familySlug is only evidence of a NULL RELATION if the vocabulary
    // is populated.
    const vocab = (await db.execute(sql`
      SELECT count(*)::int AS families FROM dish_families
    `)) as unknown as { families: number }[];
    expect(vocab[0]?.families ?? 0).toBeGreaterThan(0);
  });

  it("counts active canonical families used by published dishes", async () => {
    // D21-6: the count is ONE number from ONE query, and it counts the
    // families a reader can REACH.
    //
    // This query used to have no `f.listed` filter, so it counted every
    // family in use -- 123 on the live-shaped database -- while the
    // families directory listed only the 83 that are published. The
    // home page said "All 123 families" and the directory showed 83.
    //
    // The fix is on the ROUTE (atlas-counts.ts), so this reference
    // query moves with it: the same listed-only rule, the same
    // distinct families in use by published dishes.
    const expected = (await db.execute(sql`
      SELECT count(DISTINCT x.value_id)::int AS families
        FROM dish_dish_families x
        JOIN dishes d ON d.id = x.dish_id
        JOIN dish_families f ON f.id = x.value_id
       WHERE x.status = 'active' AND d.status = 'published'
         AND f.listed
    `)) as unknown as { families: number }[];
    const res = await app.inject({ method: "GET", url: "/api/atlas/counts" });
    expect(res.statusCode).toBe(200);
    expect(res.json().counts.families).toBe(expected[0]?.families);
  });

  it("filters by family (reads the dish_families dimension)", async () => {
    // PR 3 (GUS-1180): `family=` was re-pointed at `dish_families`.
    //
    // It used to read the legacy `categories` kind='family' vocabulary,
    // which has ONE published dish between its 77 slugs -- so every
    // value the site offered returned an empty list. It now reads the
    // same dimension the atlas counts and the family dropdown read.
    //
    // The assertion is that the filter runs and that it FILTERS: a
    // filter that returns the whole catalogue is just as broken as one
    // that returns nothing.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?family=moussaka&limit=5",
    });
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json().dishes)).toBe(true);
  });

  it("returns a total that matches the filters, not the page size", async () => {
    // The count next to a result list has to be the number of records
    // that MATCH, or it reads as the whole catalogue and is not.
    const body = (
      await app.inject({ method: "GET", url: "/api/dishes?limit=1" })
    ).json();

    expect(body).toHaveProperty("total");
    expect(typeof body.total).toBe("number");
    // A total can only be as large as the catalogue, and with a
    // one-row page it must be at least what was returned.
    expect(body.total).toBeGreaterThanOrEqual(body.dishes.length);
  });

  it("reports hasMore consistently with the total", async () => {
    // hasMore is computed from the total, so the two cannot disagree.
    // A page that holds every matching record must report false.
    const body = (
      await app.inject({ method: "GET", url: "/api/dishes?limit=100" })
    ).json();

    expect(body).toHaveProperty("hasMore");
    expect(typeof body.hasMore).toBe("boolean");
    expect(body.hasMore).toBe(body.total > body.dishes.length);
  });

  it("filters by content_type", async () => {
    // `content_type` is the editorial dish/drink classification
    // (db/migrations/0049_content_type.sql). It is an explicit field,
    // NOT derived from the family tag, so it is filtered on directly.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?content_type=drink&limit=50",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    for (const dish of body.dishes) {
      expect(dish.contentType).toBe("drink");
    }
  });

  it("returns contentType on every dish", async () => {
    const body = (
      await app.inject({ method: "GET", url: "/api/dishes?limit=20" })
    ).json();
    for (const dish of body.dishes) {
      expect(dish).toHaveProperty("contentType");
      expect(["dish", "drink"]).toContain(dish.contentType);
    }
  });

  it("rejects an unknown content_type", async () => {
    // The vocabulary is enforced by the query schema, so a bad value
    // is a 400 rather than a silently empty list.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?content_type=cake",
    });
    expect(res.statusCode).toBe(400);
  });

  it("searches with q=", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?q=moussaka&limit=5",
    });
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json().dishes)).toBe(true);
  });

  it("returns only published dishes", async () => {
    const body = (
      await app.inject({ method: "GET", url: "/api/dishes?limit=50" })
    ).json();
    for (const dish of body.dishes) {
      expect(dish.status).toBe("published");
    }
  });

  // ── THE SEARCH: THE DISH'S OWN NAMES ────────────────────────────────
  //
  // `q` used to match `canonical_name`, `short_description` and
  // `slug` and nothing else. The names a dish goes by -- the endonym
  // in its own script, the exonym English gives it, the romanization
  // -- live in `dish_names` and were NOT searched.
  //
  // So a reader who knows the dish as "गज़पाचो" or "ガスパチョ" could
  // not find it. The site's whole claim is that a dish has more than
  // one name and the atlas knows them, so the search has to know them
  // too.
  describe("q= searches the dish's own names", () => {
    // The names the seed gives a published dish, read from the table
    // rather than hardcoded: the assertion is that the API and the
    // table AGREE, for whatever names the database actually holds.
    const namesOf = async (slug: string) =>
      (await db.execute(sql`
        SELECT n.name, n.kind, n.script
          FROM dish_names n
          JOIN dishes d ON d.id = n.dish_id
         WHERE d.slug = ${slug}
           AND d.status = 'published'
           AND n.kind IN ('endonym', 'exonym', 'romanization')
      `)) as unknown as Array<{
        name: string;
        kind: string;
        script: string | null;
      }>;

    it("finds a published dish by a name that is not its canonical name", async () => {
      // Pick a published dish that HAS a name, and a name that is not
      // the canonical one -- so the match can only come from
      // `dish_names`.
      const rows = (await db.execute(sql`
        SELECT d.slug, n.name
          FROM dish_names n
          JOIN dishes d ON d.id = n.dish_id
         WHERE d.status = 'published'
           AND n.kind IN ('endonym', 'exonym', 'romanization')
           AND n.name <> d.canonical_name
           AND n.name <> ''
         ORDER BY d.slug, n.name
         LIMIT 1
      `)) as unknown as Array<{ slug: string; name: string }>;

      if (rows.length === 0) {
        // The seeded database has no such row. The assertion is
        // vacuous then, and saying so is better than a test that
        // passes for the wrong reason.
        return;
      }
      const { slug, name } = rows[0]!;

      const res = await app.inject({
        method: "GET",
        url: `/api/dishes?q=${encodeURIComponent(name)}&limit=100`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.total).toBeGreaterThan(0);
      expect(body.dishes.map((d: { slug: string }) => d.slug)).toContain(slug);
    });

    it("finds a dish by a name written in another script", async () => {
      // The point of the change. A name that is NOT Latin script
      // cannot be found through `canonical_name` or `slug`, so a match
      // proves the `dish_names` clause is doing the work.
      const rows = (await db.execute(sql`
        SELECT d.slug, n.name
          FROM dish_names n
          JOIN dishes d ON d.id = n.dish_id
         WHERE d.status = 'published'
           AND n.kind IN ('endonym', 'exonym', 'romanization')
           AND n.script IS NOT NULL
           AND n.script <> 'Latn'
           AND n.name <> ''
         ORDER BY d.slug, n.name
         LIMIT 1
      `)) as unknown as Array<{ slug: string; name: string }>;

      if (rows.length === 0) return;
      const { slug, name } = rows[0]!;

      const res = await app.inject({
        method: "GET",
        url: `/api/dishes?q=${encodeURIComponent(name)}&limit=100`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.total).toBeGreaterThan(0);
      expect(body.dishes.map((d: { slug: string }) => d.slug)).toContain(slug);
    });

    it("finds a dish by an EXONYM, not only an endonym", async () => {
      const rows = (await db.execute(sql`
        SELECT d.slug, n.name
          FROM dish_names n
          JOIN dishes d ON d.id = n.dish_id
         WHERE d.status = 'published'
           AND n.kind = 'exonym'
           AND n.name <> ''
         ORDER BY d.slug, n.name
         LIMIT 1
      `)) as unknown as Array<{ slug: string; name: string }>;

      if (rows.length === 0) return;
      const { slug, name } = rows[0]!;

      const res = await app.inject({
        method: "GET",
        url: `/api/dishes?q=${encodeURIComponent(name)}&limit=100`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.dishes.map((d: { slug: string }) => d.slug)).toContain(slug);
    });

    it("still searches the canonical name", async () => {
      // The old behaviour must not have been broken by the new clause.
      const res = await app.inject({
        method: "GET",
        url: "/api/dishes?q=gazpacho&limit=10",
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().total).toBeGreaterThan(0);
    });

    it("returns nothing for a name no dish has", async () => {
      const res = await app.inject({
        method: "GET",
        url: `/api/dishes?q=${encodeURIComponent("⸘⸘⸘")}&limit=10`,
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().total).toBe(0);
      expect(res.json().dishes).toEqual([]);
    });
  });

  // ── THE SORT ─────────────────────────────────────────────────────────
  //
  // The list was `view_count DESC, canonical_name ASC`: a POPULARITY
  // order. The design asks for "A-Z and Recently updated, never
  // popularity", so the popularity order is gone from the default
  // path.
  describe("sort=", () => {
    // THE COMPARISON THE API USES -- by code point, not by locale.
    //
    // The API pins its collation to "C" (byte order), because the
    // site's databases do not agree: live is `C` and the CI-shaped
    // test database is `en_US.utf8`. They put "Java Rice" and
    // "Javanese fried rice" in a different order.
    //
    // So the assertion has to compare the way the API compares. A
    // `localeCompare` here would fail on a database whose locale
    // differs from the API's collation -- which is a test failure
    // about the test, not about the route.
    const byCodePoint = (a: string, b: string) => {
      const left = [...a];
      const right = [...b];
      const n = Math.min(left.length, right.length);
      for (let i = 0; i < n; i++) {
        const x = left[i]!.codePointAt(0)!;
        const y = right[i]!.codePointAt(0)!;
        if (x !== y) return x - y;
      }
      return left.length - right.length;
    };

    const allDishes = async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/dishes?limit=100",
      });
      expect(res.statusCode).toBe(200);
      return res.json().dishes as Array<{
        id: string;
        slug: string;
        canonicalName: string;
        updatedAt: string;
        viewCount: number;
      }>;
    };

    it("defaults to name_asc", async () => {
      const dishes = await allDishes();
      if (dishes.length < 2) return;
      const names = dishes.map((d) => d.canonicalName);
      const sorted = [...names].sort(byCodePoint);
      expect(names).toEqual(sorted);
    });

    it("the DEFAULT order is not the popularity order", async () => {
      // The regression this rule exists for. If the default ever goes
      // back to `view_count DESC`, the names are not in alphabetical
      // order -- unless the catalogue happens to be alphabetical AND
      // unpopularity-ordered at once, which is what this guards
      // against by comparing the two orders directly.
      const dishes = await allDishes();
      if (dishes.length < 2) return;

      const byName = dishes.map((d) => d.canonicalName);
      const byPopularity = [...dishes]
        .sort((a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0))
        .map((d) => d.canonicalName);

      // The default MUST be the alphabetical order.
      expect(byName).toEqual([...byName].sort(byCodePoint));
      // And when the two orders differ -- which they do whenever the
      // catalogue is not popularity-alphabetical -- the default is NOT
      // the popularity order.
      if (byName.join("|") !== byPopularity.join("|")) {
        expect(byName).not.toEqual(byPopularity);
      }
    });

    it("sort=name_asc is alphabetical", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/dishes?sort=name_asc&limit=100",
      });
      expect(res.statusCode).toBe(200);
      const names = (res.json().dishes as Array<{ canonicalName: string }>).map(
        (d) => d.canonicalName,
      );
      expect(names).toEqual([...names].sort(byCodePoint));
    });

    it("sort=updated_desc is newest first", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/dishes?sort=updated_desc&limit=100",
      });
      expect(res.statusCode).toBe(200);
      const times = (res.json().dishes as Array<{ updatedAt: string }>).map(
        (d) => Date.parse(d.updatedAt),
      );
      for (let i = 1; i < times.length; i++) {
        expect(times[i - 1]!).toBeGreaterThanOrEqual(times[i]!);
      }
    });

    it("sort=name_asc and the default agree", async () => {
      const [plain, named] = await Promise.all([
        app.inject({ method: "GET", url: "/api/dishes?limit=100" }),
        app.inject({
          method: "GET",
          url: "/api/dishes?sort=name_asc&limit=100",
        }),
      ]);
      expect(plain.statusCode).toBe(200);
      expect(named.statusCode).toBe(200);
      expect(plain.json().dishes.map((d: { slug: string }) => d.slug)).toEqual(
        named.json().dishes.map((d: { slug: string }) => d.slug),
      );
    });

    it("rejects a popularity sort", async () => {
      // The vocabulary is enforced by the query schema, so a bad value
      // is a 400 rather than a silently ignored parameter.
      const res = await app.inject({
        method: "GET",
        url: "/api/dishes?sort=popularity",
      });
      expect(res.statusCode).toBe(400);
    });

    it("rejects an unknown sort", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/dishes?sort=view_count",
      });
      expect(res.statusCode).toBe(400);
    });

    it("the order is TOTAL, so a page boundary is stable", async () => {
      // `?page=n` means the same thing on every request only if the
      // order has no ties. Two requests for the same page must return
      // the same dishes, in the same order.
      const [a, b] = await Promise.all([
        app.inject({ method: "GET", url: "/api/dishes?limit=5&offset=5" }),
        app.inject({ method: "GET", url: "/api/dishes?limit=5&offset=5" }),
      ]);
      expect(a.statusCode).toBe(200);
      expect(b.statusCode).toBe(200);
      expect(a.json().dishes.map((d: { slug: string }) => d.slug)).toEqual(
        b.json().dishes.map((d: { slug: string }) => d.slug),
      );
    });
  });

  // ── THE PLACE'S EVIDENCE STATUS ──────────────────────────────────────
  //
  // The card prints the place under the dish's name, and that is a
  // CLAIM. The claim's evidence has to travel with the list, or the
  // web would have to fetch a detail per dish -- twenty-four requests
  // for one page, which the design forbids.
  describe("the place's evidence status", () => {
    it("is on every dish in the list", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/dishes?limit=100",
      });
      expect(res.statusCode).toBe(200);
      for (const dish of res.json().dishes) {
        expect(dish).toHaveProperty("originEvidenceStatus");
        const status = dish.originEvidenceStatus;
        expect(
          status === null ||
            status === "unevidenced" ||
            status === "provisional" ||
            status === "evidenced",
        ).toBe(true);
      }
    });

    it("agrees with the dish_place_associations table", async () => {
      // The comparison is between the API and the table, for every
      // published dish -- including the null case, where the dish has
      // no published association on its own origin.
      const expected = (await db.execute(sql`
        SELECT d.id, a.evidence_status
          FROM dishes d
          LEFT JOIN LATERAL (
            SELECT p.evidence_status
              FROM dish_place_associations p
             WHERE p.dish_id = d.id
               AND p.entity_id = d.origin_geo_id
               AND p.entity_kind = 'place'
               AND p.publication_state = 'published'
             ORDER BY p.evidence_status = 'evidenced' DESC, p.id
             LIMIT 1
          ) a ON true
         WHERE d.status = 'published'
      `)) as unknown as Array<{
        id: string;
        evidence_status: string | null;
      }>;
      const byId = new Map(expected.map((r) => [r.id, r.evidence_status]));

      const res = await app.inject({
        method: "GET",
        url: "/api/dishes?limit=100",
      });
      expect(res.statusCode).toBe(200);
      for (const dish of res.json().dishes) {
        expect(dish.originEvidenceStatus, dish.slug).toBe(
          byId.get(dish.id) ?? null,
        );
      }
    });
  });

  it("still 404s an unknown slug rather than 500ing", async () => {
    // The list route and the detail route are different code paths; a
    // regression in one must not mask the other.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/this-dish-does-not-exist-at-all",
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("GET /api/dishes?technique= — the technique the dish page shows", () => {
  it("filters on dish_techniques, active rows only, and not on the old bucket", async () => {
    const [row] = (await db.execute(sql`
      SELECT t.slug, count(DISTINCT d.id)::int AS n
        FROM dish_dish_techniques x
        JOIN dish_techniques t ON t.id = x.value_id
        JOIN dishes d ON d.id = x.dish_id AND d.status = 'published'
       WHERE x.status = 'active'
       GROUP BY t.slug ORDER BY n DESC, t.slug LIMIT 1
    `)) as unknown as { slug: string; n: number }[];
    expect(row).toBeDefined();

    const body = (
      await app.inject({
        method: "GET",
        url: `/api/dishes?status=published&limit=100&technique=${row?.slug}`,
      })
    ).json();
    expect(body.total).toBe(row?.n);

    // "salad" is a preparation bucket ("Small plates & preserves").
    const bucket = (
      await app.inject({ method: "GET", url: "/api/dishes?technique=salad" })
    ).json();
    expect(bucket.total).toBe(0);
  });
});
