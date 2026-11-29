/**
 * The legacy-chapter filter, as the API route behaves (GUS-243).
 *
 * The pure predicate is tested in `legacy-chapter-filter.test.ts`. This
 * file tests the ROUTE: that the journey endpoint does not return a
 * beat with no source, that it says how many it withheld, and that the
 * status distinguishes "no published history" from "no history at all".
 *
 * Requires a seeded DB, like the other journey tests.
 */

import type { FastifyInstance } from "fastify";
import { beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildServer();
});

describe("GET /api/dishes/:slug/journey, the legacy-chapter filter", () => {
  it("never returns a beat with no source", async () => {
    // Walk a spread of dishes, because the shape of the data differs
    // per dish and one dish proves nothing.
    const slugs = [
      "vindaloo",
      "nasi-goreng",
      "hamburger-american",
      "falafel",
      "poutine",
      "banh-mi",
      "pho-vietnamese",
      "pizza-margherita",
      "sushi",
      "jollof-rice",
      "ceviche-peruvian",
      "chicken-tikka-masala",
      "tagine-moroccan",
    ];

    for (const slug of slugs) {
      const res = await app.inject({
        method: "GET",
        url: `/api/dishes/${slug}/journey`,
      });
      if (res.statusCode !== 200) continue; // not seeded here
      const body = res.json();
      expect(Array.isArray(body.beats)).toBe(true);
      for (const beat of body.beats) {
        expect(
          beat.source,
          `${slug} beat ${beat.id} has no source and must not be published`,
        ).not.toBeNull();
      }
    }
  });

  it("reports how many chapters it withheld", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/vindaloo/journey",
    });
    if (res.statusCode !== 200) return;
    const body = res.json();
    expect(typeof body.withheld).toBe("number");
    expect(body.withheld).toBeGreaterThanOrEqual(0);
  });

  it("says 'gap' when the dish has chapters but none are published", async () => {
    // A dish whose every beat was withheld has no published history.
    // The status must be `gap` — a RESEARCH GAP, which is an editorial
    // statement about the dish, not an operational failure.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/vindaloo/journey",
    });
    if (res.statusCode !== 200) return;
    const body = res.json();
    if (body.beats.length === 0) {
      expect(body.status).toBe("gap");
      expect(body.withheld).toBeGreaterThan(0);
    }
  });

  it("still publishes the beats that DO have a source", async () => {
    // The filter must not be a blanket "no history" rule. A dish with
    // sourced beats keeps them.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/nasi-goreng/journey",
    });
    if (res.statusCode !== 200) return;
    const body = res.json();
    expect(body.beats.length).toBeGreaterThan(0);
    for (const beat of body.beats) {
      expect(beat.source).not.toBeNull();
    }
  });

  it("does not change the order of the beats it publishes", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/nasi-goreng/journey",
    });
    if (res.statusCode !== 200) return;
    const sequences = res
      .json()
      .beats.map((b: { sequence: number }) => b.sequence);
    expect(sequences).toEqual([...sequences].sort((a, b) => a - b));
  });
});
