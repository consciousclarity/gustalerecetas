import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("dish divergence taxonomy & 1-hop slug redirects (0077)", () => {
  let app: FastifyInstance;
  let createdRamen = false;

  beforeAll(async () => {
    app = await buildServer();
    await app.ready();

    // Ensure a published ramen HUB row exists in minimal CI test DBs where
    // seed-data only loaded a 3-dish subset.
    const existing = (await db.execute(
      sql`SELECT id FROM public.dishes WHERE slug = 'ramen' LIMIT 1`,
    )) as unknown as Array<{ id: string }>;
    if (existing.length === 0) {
      await db.execute(sql`
        INSERT INTO public.dishes (
          canonical_name, slug, short_description, status,
          divergence_tier, entity_role, modeling_pattern, disambiguation_summary
        ) VALUES (
          'Ramen', 'ramen', 'Alkaline wheat noodle soup framework.', 'published',
          1, 'HUB', 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
          'Broad East Asian noodle soup framework.'
        )
      `);
      createdRamen = true;
    }
  });

  afterAll(async () => {
    if (createdRamen) {
      await db.execute(sql`DELETE FROM public.dishes WHERE slug = 'ramen'`);
    }
    await db.execute(
      sql`DELETE FROM public.dish_slug_redirects WHERE from_slug IN ('test-ramen-chain', 'test-ramen-hop2')`,
    );
    await app.close();
  });

  it("serves canonical /api/dishes/ramen as 200 HUB and redirects /api/dishes/ramen-japanese 301 -> /api/dishes/ramen", async () => {
    const hubRes = await app.inject({
      method: "GET",
      url: "/api/dishes/ramen",
    });
    expect(hubRes.statusCode).toBe(200);
    const hubBody = hubRes.json();
    expect(hubBody.dish.slug).toBe("ramen");
    expect(hubBody.divergence).not.toBeNull();
    expect(hubBody.divergence.tier).toBe(1);
    expect(hubBody.divergence.entityRole).toBe("HUB");

    const redirRes = await app.inject({
      method: "GET",
      url: "/api/dishes/ramen-japanese",
    });
    expect(redirRes.statusCode).toBe(301);
    expect(redirRes.headers.location).toBe("/api/dishes/ramen");
    expect(redirRes.json().toSlug).toBe("ramen");
  });

  it("lists 1-hop DB-backed redirects and flattens chained inserts via trigger", async () => {
    const listRes = await app.inject({
      method: "GET",
      url: "/api/redirects/dishes",
    });
    expect(listRes.statusCode).toBe(200);
    const redirects = listRes.json().redirects as Array<{
      fromSlug: string;
      toSlug: string;
    }>;
    expect(
      redirects.some(
        (r) => r.fromSlug === "ramen-japanese" && r.toSlug === "ramen",
      ),
    ).toBe(true);

    // Inserting test-ramen-chain -> ramen-japanese must auto-flatten to -> ramen.
    await db.execute(sql`
      INSERT INTO public.dish_slug_redirects (from_slug, to_slug, http_status, reason)
      VALUES ('test-ramen-chain', 'ramen-japanese', 301, 'chain flatten test')
      ON CONFLICT (from_slug) DO UPDATE SET to_slug = EXCLUDED.to_slug
    `);
    const flatRows = (await db.execute(
      sql`SELECT to_slug FROM public.dish_slug_redirects WHERE from_slug = 'test-ramen-chain'`,
    )) as unknown as Array<{ to_slug: string }>;
    expect(flatRows[0]?.to_slug).toBe("ramen");

    // Cycle insert (ramen -> ramen-japanese while ramen-japanese -> ramen) must fail.
    await expect(
      db.execute(sql`
        INSERT INTO public.dish_slug_redirects (from_slug, to_slug, http_status, reason)
        VALUES ('ramen', 'ramen-japanese', 301, 'cycle test')
      `),
    ).rejects.toThrow();
  });

  it("serves pindang as a Tier 4 HOMONYM_HUB with 3 homonyms, divergence axes, and 3 variation pins", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/pindang",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.divergence.tier).toBe(4);
    expect(body.divergence.entityRole).toBe("HOMONYM_HUB");
    expect(body.divergence.modelingPattern).toBe("DISAMBIGUATION_HUB");
    expect(
      body.divergence.homonyms.map((h: { slug: string }) => h.slug),
    ).toEqual(["pindang-kudus", "pindang-patin", "pindang-serani"]);
    expect(body.divergence.variants).toHaveLength(3);
    expect(body.divergence.variationPins).toHaveLength(3);

    const childRes = await app.inject({
      method: "GET",
      url: "/api/dishes/pindang-patin",
    });
    expect(childRes.statusCode).toBe(200);
    expect(childRes.json().divergence.parentHub?.slug).toBe("pindang");
  });

  it("serves ayam-betutu as a Tier 2 HUB with Gianyar vs Gilimanuk deltas and Bali variation pins", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/ayam-betutu",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.divergence.tier).toBe(2);
    expect(body.divergence.entityRole).toBe("HUB");
    expect(body.divergence.variants).toHaveLength(2);
    expect(body.divergence.variants[0].label).toContain("Gianyar");
    expect(body.divergence.variants[1].label).toContain("Gilimanuk");
    expect(body.divergence.variants[0].axes.cooking_method).toContain(
      "rice husks",
    );
    expect(body.divergence.variants[1].axes.cooking_method).toContain(
      "wet-braised",
    );
    expect(body.divergence.variationPins).toHaveLength(2);

    const mapRes = await app.inject({
      method: "GET",
      url: "/api/dishes/map",
    });
    expect(mapRes.statusCode).toBe(200);
    const mapBody = mapRes.json();
    const pins = mapBody.variationPins as Array<{ dishSlug: string }>;
    expect(pins.some((p) => p.dishSlug === "ayam-betutu")).toBe(true);
    expect(pins.some((p) => p.dishSlug === "pindang")).toBe(true);
    // Mapped dishes project divergenceTier & entityRole (0078 Phase 3)
    expect(
      (
        mapBody.dishes as Array<{
          divergenceTier?: number | null;
          entityRole?: string;
        }>
      ).every(
        (d) =>
          (d.divergenceTier === null ||
            (typeof d.divergenceTier === "number" &&
              d.divergenceTier >= 1 &&
              d.divergenceTier <= 4)) &&
          typeof d.entityRole === "string",
      ),
    ).toBe(true);
  });

  it("GET /api/compare detects Tier 4 lexical_homonym false friends and independent tiers (Phase 3)", async () => {
    const homonymRes = await app.inject({
      method: "GET",
      url: "/api/compare?a=pindang-patin&b=pindang-kudus",
    });
    expect(homonymRes.statusCode).toBe(200);
    const homonymBody = homonymRes.json();
    expect(homonymBody.divergence).toBeTruthy();
    expect(homonymBody.divergence.relationship).toBe("lexical_homonym");
    expect(homonymBody.divergence.evidence).toBe("unverified");

    const tierRes = await app.inject({
      method: "GET",
      url: "/api/compare?a=ramen&b=ayam-betutu",
    });
    expect(tierRes.statusCode).toBe(200);
    const tierBody = tierRes.json();
    expect(tierBody.divergence).toBeTruthy();
    expect(tierBody.divergence.relationship).toBe("independent_tiers");
    expect(tierBody.divergence.a.tier).toBe(1);
    expect(tierBody.divergence.b.tier).toBe(2);
    expect(tierBody.divergence.b.disambiguationSummary).toContain("Gianyar");
  });
});
