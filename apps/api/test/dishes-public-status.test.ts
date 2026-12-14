/**
 * THE PUBLIC DISH LIST MUST NOT SERVE UNPUBLISHED DISHES.
 *
 * The regression this file exists for
 * -------------------------------
 * GET /api/dishes is ANONYMOUS: no session, no role, no token. It is
 * the endpoint the static build, the sitemaps, the Open Data export and
 * every public page read.
 *
 * Its query schema used to accept `status` with the three values the
 * table has -- draft, published, archived -- and the route filtered on
 * whatever the caller asked for. So `GET /api/dishes?status=draft` and
 * `?status=archived` returned those rows to anyone who typed the
 * query string. Verified against live on 2026-12-14: `?status=archived`
 * returned the 40 archived dishes, full rows, to an unauthenticated
 * caller.
 *
 * That matters most for the Vanguard 100, where ~1,335 dishes move
 * from 'published' to 'draft'. With the parameter honoured, the
 * demotion would have been invisible: the rows would still be there,
 * one query string away.
 *
 * THE FIX
 * -------
 * The public list filters on 'published' and nothing else. `?status`
 * now accepts only 'published' (what the build sends), so `?status=draft`
 * and `?status=archived` are a 400 -- the query schema's own
 * validation, the same mechanism that makes `?content_type=cake` a 400.
 *
 * The admin route is NOT in scope and NOT touched: GET /api/admin/dishes
 * is behind `requireRole(request, "admin")` and keeps its own status
 * filter, so an administrator can still list drafts and archived rows.
 */

import { randomUUID } from "node:crypto";
import { db, dishes } from "@gustale/db";
import { inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

// The three rows this file creates: one per status. The ids are ours,
// so the cleanup can find them without touching the seeded rows.
const DRAFT_ID = randomUUID();
const ARCHIVED_ID = randomUUID();
const PUBLISHED_ID = randomUUID();

const DRAFT_SLUG = "zz-public-status-fixture-draft";
const ARCHIVED_SLUG = "zz-public-status-fixture-archived";
const PUBLISHED_SLUG = "zz-public-status-fixture-published";

async function seedFixtureRows(): Promise<void> {
  await db.insert(dishes).values([
    {
      id: DRAFT_ID,
      slug: DRAFT_SLUG,
      canonicalName: "Public status fixture (draft)",
      status: "draft",
    },
    {
      id: ARCHIVED_ID,
      slug: ARCHIVED_SLUG,
      canonicalName: "Public status fixture (archived)",
      status: "archived",
    },
    {
      id: PUBLISHED_ID,
      slug: PUBLISHED_SLUG,
      canonicalName: "Public status fixture (published)",
      status: "published",
    },
  ]);
}

beforeAll(async () => {
  app = await buildServer();
  await seedFixtureRows();
});

afterAll(async () => {
  await db
    .delete(dishes)
    .where(inArray(dishes.id, [DRAFT_ID, ARCHIVED_ID, PUBLISHED_ID]));
});

describe("GET /api/dishes — the public list never serves unpublished dishes", () => {
  it("serves only published dishes when no status is given", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?limit=100",
    });
    expect(res.statusCode).toBe(200);

    const slugs = (
      res.json() as { dishes: Array<{ slug: string }> }
    ).dishes.map((d) => d.slug);
    expect(slugs).not.toContain(DRAFT_SLUG);
    expect(slugs).not.toContain(ARCHIVED_SLUG);
    // The published fixture is in the list, so the filter is not simply
    // emptying the endpoint.
    expect(slugs).toContain(PUBLISHED_SLUG);
  });

  it("serves only published dishes when status=published is asked for", async () => {
    // This is what the static build, the sitemaps and the build checks
    // all send. It must keep working exactly as before.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?status=published&limit=100",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      dishes: Array<{ slug: string; status: string }>;
    };
    expect(body.dishes.length).toBeGreaterThan(0);
    for (const dish of body.dishes) {
      expect(dish.status).toBe("published");
    }
    expect(body.dishes.map((d) => d.slug)).not.toContain(DRAFT_SLUG);
    expect(body.dishes.map((d) => d.slug)).not.toContain(ARCHIVED_SLUG);
  });

  it("refuses status=draft", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?status=draft",
    });
    // The query schema validates the value, so this is the same 400
    // that `?content_type=cake` gets -- not a list of drafts.
    expect(res.statusCode).toBe(400);
  });

  it("refuses status=archived", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?status=archived",
    });
    expect(res.statusCode).toBe(400);
  });

  it("never returns an unpublished row, whatever the query string says", async () => {
    // Belt and braces: every spelling of the parameter, and the
    // response is checked for the unpublished rows BY NAME, not just
    // for the status field. A row that came back with a published
    // status but a draft slug would still be a leak.
    for (const query of [
      "?status=draft",
      "?status=archived",
      "?status=DRAFT",
      "?status=archived&limit=100",
      "?status=draft&status=published",
      "?limit=100&status=archived",
    ]) {
      const res = await app.inject({
        method: "GET",
        url: `/api/dishes${query}`,
      });
      const body = res.json() as {
        dishes?: Array<{ slug: string; status: string }>;
      };
      const rows = body.dishes ?? [];
      for (const dish of rows) {
        expect(dish.status).toBe("published");
        expect(dish.slug).not.toBe(DRAFT_SLUG);
        expect(dish.slug).not.toBe(ARCHIVED_SLUG);
      }
    }
  });

  it("leaves the admin route alone: it keeps its own status filter", async () => {
    // The admin route is behind requireRole("admin"), so an anonymous
    // caller gets a 401/403 and never the rows. This is the check
    // that says the fix did not open the admin side instead.
    const res = await app.inject({ method: "GET", url: "/api/admin/dishes" });
    expect([401, 403]).toContain(res.statusCode);
  });
});
