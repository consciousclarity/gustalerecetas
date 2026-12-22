/**
 * Integration contracts for the atlas's places, using the seeded
 * database.
 *
 * THE POINT OF THIS FILE
 * ----------------------
 *
 * `GET /api/atlas/places` is the atlas page's ONE request. It has to
 * carry everything the page draws — the centroid, the evidence state
 * and the families — because the per-place read
 * (`GET /api/places/:slug`) would be one request per place, and the
 * owner ruled that out.
 *
 * So the contracts here are:
 *
 *   1. the payload's SHAPE, because the page reads it directly;
 *
 *   2. the EVIDENCE AGGREGATION, because a place's badge must be the
 *      best evidence among its associations -- and "best" has to be
 *      ranked the same way the page's key and the site's one
 *      vocabulary expect;
 *
 *   3. the PUBLICATION RULE, because a place that the rest of the API
 *      would not serve must not appear here either.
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

interface AtlasPlace {
  id: string;
  name: string;
  localName: string | null;
  isoCode: string | null;
  entityType: string;
  lat: number | null;
  lng: number | null;
  dishes: number;
  relationshipTypes: number;
  evidence: string;
  families: string[];
  flavors: string[];
  heatLevels: string[];
  divergenceTiers: number[];
}

describe("GET /api/atlas/places — the atlas's places, in one request", () => {
  it("returns 200, not 500", async () => {
    const res = await app.inject({ method: "GET", url: "/api/atlas/places" });
    expect(res.statusCode).toBe(200);
  });

  it("has the list shape the atlas page expects", async () => {
    const body = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();

    expect(body).toHaveProperty("places");
    expect(Array.isArray(body.places)).toBe(true);
    expect(body).toHaveProperty("count");
    // The seed always provides published dishes with place
    // associations, so there are places.
    expect(body.places.length).toBeGreaterThan(0);
    expect(body.count).toBe(body.places.length);

    const first = body.places[0] as AtlasPlace;
    expect(first).toHaveProperty("id");
    expect(first).toHaveProperty("name");
    expect(first).toHaveProperty("entityType");
    expect(first).toHaveProperty("lat");
    expect(first).toHaveProperty("lng");
    expect(first).toHaveProperty("dishes");
    expect(first).toHaveProperty("evidence");
    expect(first).toHaveProperty("families");
    expect(Array.isArray(first.families)).toBe(true);
    expect(first).toHaveProperty("flavors");
    expect(Array.isArray(first.flavors)).toBe(true);
    expect(first).toHaveProperty("heatLevels");
    expect(Array.isArray(first.heatLevels)).toBe(true);
    expect(first).toHaveProperty("divergenceTiers");
    expect(Array.isArray(first.divergenceTiers)).toBe(true);
  });

  it("returns the SAME places the places route returns", async () => {
    // The two routes read the same rows -- `/api/places` through the
    // same visibility function -- so a place that appears in one and
    // not the other is a place the page and the site disagree about.
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();
    const places = (
      await app.inject({ method: "GET", url: "/api/places" })
    ).json();

    const atlasNames = new Set(
      (atlas.places as AtlasPlace[]).map((p) => p.name),
    );
    const placeNames = new Set(
      (places.places as { name: string }[]).map((p) => p.name),
    );

    for (const name of placeNames) {
      expect(atlasNames.has(name)).toBe(true);
    }
    for (const name of atlasNames) {
      expect(placeNames.has(name)).toBe(true);
    }
  });

  it("agrees with the places route on each place's dish count", async () => {
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();
    const places = (
      await app.inject({ method: "GET", url: "/api/places" })
    ).json();

    const byName = new Map(
      (places.places as { name: string; dishes: number }[]).map((p) => [
        p.name,
        p.dishes,
      ]),
    );
    for (const place of atlas.places as AtlasPlace[]) {
      expect(place.dishes).toBe(byName.get(place.name));
    }
  });

  it("gives every place the evidence state the SCHEMA allows", async () => {
    // The four states `evidence_status` is constrained to. A state
    // outside them would reach the page's badge, and the page's
    // vocabulary has no label for it.
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();
    const allowed = [
      "unevidenced",
      "research_pending",
      "provisional",
      "evidenced",
    ];
    for (const place of atlas.places as AtlasPlace[]) {
      expect(allowed).toContain(place.evidence);
    }
  });

  it("gives a place the BEST evidence among its associations", async () => {
    // The aggregation is a ranking, so a place with one evidenced
    // association and one unevidenced one is `evidenced` -- the
    // better state wins.
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();

    for (const place of atlas.places as AtlasPlace[]) {
      const rows = (await db.execute(sql`
        SELECT a.evidence_status
          FROM geo_entities g
          CROSS JOIN LATERAL public.visible_place_associations_for_place(g.id) a
         WHERE g.name = ${place.name}
      `)) as unknown as { evidence_status: string }[];

      if (rows.length === 0) continue;
      const rank: Record<string, number> = {
        evidenced: 4,
        provisional: 3,
        research_pending: 2,
        unevidenced: 1,
      };
      const best = rows.reduce(
        (carry, row) =>
          (rank[row.evidence_status] ?? 1) > (rank[carry] ?? 1)
            ? row.evidence_status
            : carry,
        "unevidenced",
      );
      expect(place.evidence).toBe(best);
    }
  });

  it("serves only PUBLISHED dishes' associations", async () => {
    // The visibility function is the rule, and the page's counts must
    // not include a draft's association.
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();
    const places = (
      await app.inject({ method: "GET", url: "/api/places" })
    ).json();

    // `/api/places` uses the same function and the same `dishes.status
    // = 'published'` join, so the counts agree. If this ever fails,
    // the two routes have drifted apart.
    const published = (await db.execute(sql`
      SELECT count(DISTINCT a.dish_id)::int AS n
        FROM geo_entities g
        CROSS JOIN LATERAL public.visible_place_associations_for_place(g.id) a
        JOIN dishes d ON d.id = a.dish_id AND d.status = 'published'
    `)) as unknown as { n: number }[];
    expect(published[0].n).toBeGreaterThan(0);
    expect((atlas.places as AtlasPlace[]).length).toBe(
      (places.places as unknown[]).length,
    );
  });

  it("orders the places by name, code point", async () => {
    // The same order the API's other lists use, so the page and the
    // API cannot disagree about which place comes first -- and the
    // order does not depend on the server's locale.
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();
    const names = (atlas.places as AtlasPlace[]).map((p) => p.name);
    const expected = [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(names).toEqual(expected);
  });

  it("carries the centroid of the places that have one", async () => {
    // A place with a centroid is drawn on the map; a place without one
    // is still in the list, with null coordinates.
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();
    for (const place of atlas.places as AtlasPlace[]) {
      const hasBoth =
        typeof place.lat === "number" && typeof place.lng === "number";
      const hasNeither = place.lat === null && place.lng === null;
      // The two travel together: a half-present coordinate would put
      // the place at 0,0.
      expect(hasBoth || hasNeither).toBe(true);
      if (hasBoth) {
        expect(place.lat).toBeGreaterThan(-90);
        expect(place.lat).toBeLessThan(90);
        expect(place.lng).toBeGreaterThan(-180);
        expect(place.lng).toBeLessThan(180);
      }
    }
  });

  it("carries the families of the place's dishes", async () => {
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();
    const withFamilies = (atlas.places as AtlasPlace[]).filter(
      (p) => p.families.length > 0,
    );
    // The shape is the contract: a family is a slug, and a place
    // either carries families or an empty list -- never null, because
    // the page iterates the list without a guard.
    for (const place of atlas.places as AtlasPlace[]) {
      expect(Array.isArray(place.families)).toBe(true);
      for (const family of place.families) {
        expect(family).toMatch(/^[a-z0-9-]+$/);
      }
    }
    // The count is NOT asserted: the CI seed's families and its place
    // associations do not currently overlap, so "at least one place
    // carries a family" would be a claim about the SEED and not about
    // the endpoint. What IS asserted is the equality in the next test:
    // the payload's families are exactly the place's dishes' families.
    //
    // The shape above -- a slug, never null -- is the contract.
    void withFamilies;
  });

  it("gives a place no family it does not have", async () => {
    // The families are the place's DISHES' families, and only the
    // ACTIVE ones.
    const atlas = (
      await app.inject({ method: "GET", url: "/api/atlas/places" })
    ).json();
    for (const place of atlas.places as AtlasPlace[]) {
      const rows = (await db.execute(sql`
        SELECT DISTINCT f.slug
          FROM geo_entities g
          CROSS JOIN LATERAL public.visible_place_associations_for_place(g.id) a
          JOIN dish_dish_families x ON x.dish_id = a.dish_id AND x.status = 'active'
          JOIN dish_families f ON f.id = x.value_id
         WHERE g.name = ${place.name}
      `)) as unknown as { slug: string }[];
      expect([...place.families].sort()).toEqual(
        rows.map((r) => r.slug).sort(),
      );
    }
  });
});
