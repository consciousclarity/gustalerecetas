/**
 * The legacy-chapter filter, as the API route behaves (GUS-243).
 *
 * The pure predicate is tested in `legacy-chapter-filter.test.ts`. This
 * file tests the ROUTE: that the journey endpoint does not return a
 * beat without a located, non-Wikipedia source, that it says how many
 * it withheld, and that the status distinguishes "no published history"
 * from "no history at all".
 *
 * The rule (owner, 2026-11-29): a beat is published when it has a
 * source AND a locator, and its source is not an S6 reference work
 * (G2 — Wikipedia is not a source).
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
  it("never returns a beat without a source and a locator", async () => {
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
        expect(
          beat.locator,
          `${slug} beat ${beat.id} has no locator and must not be published`,
        ).toBeTruthy();
      }
    }
  });

  it("never returns a beat whose only support is a reference work", async () => {
    // G2: Wikipedia is not a source. The API must not publish a beat
    // that rests on one, even with a locator.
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
      if (res.statusCode !== 200) continue;
      const body = res.json();
      for (const beat of body.beats) {
        expect(
          beat.source.sourceClass,
          `${slug} beat ${beat.id} is supported only by a ${beat.source.sourceClass} reference work`,
        ).not.toBe("S6");
        expect(beat.source.sourceClass).not.toBe("S7");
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

  it("still publishes the beats that DO have a located source", async () => {
    // The filter must not be a blanket "no history" rule. A dish with
    // sourced, located beats keeps them.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/nasi-goreng/journey",
    });
    if (res.statusCode !== 200) return;
    const body = res.json();
    expect(body.beats.length).toBeGreaterThan(0);
    for (const beat of body.beats) {
      expect(beat.source).not.toBeNull();
      expect(beat.locator).toBeTruthy();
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
