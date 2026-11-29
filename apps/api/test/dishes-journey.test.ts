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
    // The seed data gives vindaloo three beats. All three cite a
    // WIKIPEDIA article, and Wikipedia is not a source (G2), and
    // none of them carries a locator — so under the strict rule all
    // three are withheld and the section is a RESEARCH GAP.
    //
    // That is the intended consequence of the owner's decision of
    // 2026-11-29: twelve of the thirteen dishes that have a History
    // section lose it until their deep pass gives them a real,
    // located, non-Wikipedia source. The section says so rather than
    // showing an unchecked claim.
    expect(body.beats.length).toBe(0);
    expect(body.status).toBe("gap");
    // The withheld ones are COUNTED, not silently dropped.
    expect(body.withheld).toBe(3);
  });

  it("publishes a beat that has a located, non-Wikipedia source", async () => {
    // The rule must not be a blanket "no history" rule. A dish whose
    // beats carry a real locator and a primary-record source keeps
    // them, and they come back in sequence order.
    //
    // nasi-goreng is that dish: its seven beats cite S1 archival
    // records and an S5 specialist cookbook, each with a locator
    // ("Art. 26", "pp. 38-39"). All seven publish.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/nasi-goreng/journey",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe("history");
    expect(body.beats.length).toBeGreaterThan(0);
    expect(body.withheld).toBe(0);
    const sequences = body.beats.map((b: { sequence: number }) => b.sequence);
    expect(sequences).toEqual([...sequences].sort((a, b) => a - b));
  });

  it("does not publish a beat that has no located, non-Wikipedia source", async () => {
    // All three seed beats for vindaloo cite a Wikipedia article and
    // carry no locator, so all three are withheld. The rule must hold
    // for every published beat: one with a source and a locator whose
    // source is not a reference work.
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
      expect(
        beat.locator,
        "a published beat must carry a locator",
      ).toBeTruthy();
      expect(beat.source.sourceClass).not.toBe("S6");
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
