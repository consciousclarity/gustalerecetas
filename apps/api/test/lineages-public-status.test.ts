/**
 * A ROUTE MUST NOT GIVE OUT A DISH THAT IS NOT PUBLISHED.
 *
 * GET /api/lineages and /api/lineages/:slug are ANONYMOUS, and the static
 * build reads them. The detail listed every dish of a route whatever its
 * status. Found on live on 2026-12-30: seven draft dishes (jiaozi, momo,
 * dolma, dolmadaki, sarmale, hummus, burmese-fried-rice) were steps on
 * three route pages, with their draft texts, and each linked to a 404.
 */

import { randomUUID } from "node:crypto";
import { db, dishes, dishLineages, lineages } from "@gustale/db";
import { eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

const ROUTE_ID = randomUUID();
const ROUTE_SLUG = "zz-route-status-fixture";
const FIRST_ID = randomUUID();
const DRAFT_ID = randomUUID();
const LAST_ID = randomUUID();
const DISH_IDS = [FIRST_ID, DRAFT_ID, LAST_ID];

beforeAll(async () => {
  app = await buildServer();
  await app.ready();
  await db.insert(lineages).values({
    id: ROUTE_ID,
    slug: ROUTE_SLUG,
    name: "Route status fixture",
    shortDescription: "A fixture.",
  });
  await db.insert(dishes).values([
    {
      id: FIRST_ID,
      slug: "zz-route-status-first",
      canonicalName: "First",
      status: "published",
    },
    {
      id: DRAFT_ID,
      slug: "zz-route-status-draft",
      canonicalName: "Draft",
      status: "draft",
    },
    {
      id: LAST_ID,
      slug: "zz-route-status-last",
      canonicalName: "Last",
      status: "published",
    },
  ]);
  // The draft sits BETWEEN the two published dishes, so the numbering and
  // the neighbours are tested as well.
  await db.insert(dishLineages).values(
    DISH_IDS.map((dishId, index) => ({
      dishId,
      lineageId: ROUTE_ID,
      role: "cousin" as const,
      sortOrder: 9 - index,
    })),
  );
});

afterAll(async () => {
  await db.delete(dishLineages).where(eq(dishLineages.lineageId, ROUTE_ID));
  await db.delete(lineages).where(eq(lineages.id, ROUTE_ID));
  await db.delete(dishes).where(inArray(dishes.id, DISH_IDS));
  await app.close();
});

describe("a route's dishes", () => {
  it("lists only the published ones, numbered without a gap", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/lineages/${ROUTE_SLUG}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(
      body.steps.map((s: { number: number; canonicalName: string }) => [
        s.number,
        s.canonicalName,
      ]),
    ).toEqual([
      [1, "First"],
      [2, "Last"],
    ]);
    // First and Last are neighbours now, and the page says so.
    expect(body.connections).toHaveLength(1);
    // The draft is nowhere in the payload, not even in the old groups.
    expect(res.body).not.toContain("zz-route-status-draft");
  });

  it("counts the same dishes in the list", async () => {
    const res = await app.inject({ method: "GET", url: "/api/lineages" });
    const route = res
      .json()
      .lineages.find((l: { slug: string }) => l.slug === ROUTE_SLUG);
    expect(route.dishCount).toBe(2);
    expect(route.relationCount).toBe(2);
  });
});
