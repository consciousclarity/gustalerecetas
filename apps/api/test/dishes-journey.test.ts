/**
 * Integration tests for GET /api/dishes/:slug/journey (P1-1).
 *
 * Requires a seeded DB. Flagship journeys (e.g. vindaloo) come from
 * JOURNEY_BEATS in packages/db seed-data; dishes without beats return [].
 */

import type { FastifyInstance } from "fastify";
import { beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildServer();
});

describe("GET /api/dishes/:slug/journey", () => {
  it("returns ordered beats with confidence for a flagship dish", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/vindaloo/journey",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.slug).toBe("vindaloo");
    expect(Array.isArray(body.beats)).toBe(true);
    // The seed data gives vindaloo three beats, but the third has no source, so the legacy-chapter
    // filter withholds it and two are published. See legacy-chapter-filter.test.ts.
    expect(body.beats.length).toBeGreaterThanOrEqual(2);
    const sequences = body.beats.map((b: { sequence: number }) => b.sequence);
    expect(sequences).toEqual([...sequences].sort((a, b) => a - b));
    for (const beat of body.beats) {
      expect(beat).toHaveProperty("placeName");
      expect(beat).toHaveProperty("label");
      expect(["documented", "likely", "possible", "parallel"]).toContain(
        beat.confidence,
      );
    }
    // Every PUBLISHED beat must carry its source. A beat with no source is withheld, not shown.
    for (const beat of body.beats) {
      expect(beat.source).not.toBeNull();
    }
    // The withheld ones are counted, not silently dropped.
    expect(body.withheld).toBe(1);
    // First vindaloo beat should cite a source when seeded.
    expect(
      body.beats[0].source === null || body.beats[0].source?.title,
    ).toBeTruthy();
  });

  it("does not publish a beat that has no source", async () => {
    // The beat with no source is the third vindaloo beat in the seed data. It must not appear.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/vindaloo/journey",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    for (const beat of body.beats) {
      expect(
        beat.source,
        "a published beat must carry a source",
      ).not.toBeNull();
    }
    expect(
      body.beats.map((b: { sequence: number }) => b.sequence),
    ).not.toContain(3);
  });

  it("returns 200 with an empty beats array when the dish has no journey", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/gazpacho/journey",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.slug).toBe("gazpacho");
    expect(body.beats).toEqual([]);
  });

  it("returns 404 for an unknown slug", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/definitely-not-a-real-dish-xyz/journey",
    });
    expect(res.statusCode).toBe(404);
  });
});
