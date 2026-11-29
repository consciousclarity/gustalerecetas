#!/usr/bin/env node
/**
 * The mock API must mirror the real API's `?status=` contract.
 *
 * Run: node --test apps/web/scripts/test-mock-status-filter.mjs
 *
 * WHY THIS EXISTS
 * ---------------
 * The mock's list endpoint used to IGNORE `?status=`. The real API
 * filters the list on the dish's own status column --
 *
 *     apps/api/src/routes/dishes.ts
 *       listQuerySchema: status: z.enum(["draft", "published", "archived"])
 *                          .default("published")
 *       the handler:     eq(dishes.status, params.status)
 *
 * -- so `GET /api/dishes?status=published` returns only published
 * dishes and `?status=archived` returns only archived ones.
 *
 * The mock returned everything regardless, and the Astro build asks for
 * `?status=published` when it collects the slugs to bake. So the build
 * baked a page for EVERY dish in the capture, including the three
 * duplicate slugs that migration gus-245 retires. The check that exists
 * to prove a merge and its redirect ship together --
 * `check-dish-redirects-dist.mjs`, Rule 4 -- then failed on them:
 *
 *     FAILED: "shakshouka" is redirected, but it STILL has N page(s)
 *     in the built site. The redirect would shadow it -- so the merge
 *     and the redirect were not applied together.
 *
 * That check was right and the mock was wrong. This test pins the
 * mock's behaviour to the real API's so the gap cannot reopen.
 *
 * THE DETAIL ENDPOINT TOO
 * -----------------------
 * The real API's detail route looks the dish up with
 * `eq(dishes.status, "published")` and answers 404 for anything else --
 * an archived dish does not exist to the public. The mock used to serve
 * every captured dish regardless of status. Both endpoints are pinned
 * here, because the build needs both to agree: the list decides which
 * slugs to bake, and the detail decides what the page says.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8791;
const BASE = `http://127.0.0.1:${PORT}`;

let server;

before(async () => {
  server = spawn(
    process.execPath,
    [join(root, "scripts", "mock-api.mjs"), "--port", String(PORT)],
    { cwd: root, stdio: "ignore" },
  );
  // Wait for the server to answer its health check.
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("the mock API did not come up");
});

after(() => {
  server?.kill();
});

async function list(query) {
  const r = await fetch(`${BASE}/api/dishes?limit=100&${query}`);
  assert.equal(r.status, 200, `the list answered ${r.status}`);
  return r.json();
}

describe("the mock's list honours ?status= the way the real API does", () => {
  it("defaults to published, as the API's schema default does", async () => {
    const withDefault = await list("");
    const withPublished = await list("status=published");
    assert.equal(
      withDefault.total,
      withPublished.total,
      "no status parameter must mean published, not every dish",
    );
  });

  it("returns only published dishes for ?status=published", async () => {
    const { dishes, total } = await list("status=published");
    for (const d of dishes) {
      assert.equal(d.status, "published", `${d.slug} is not published`);
    }
    assert.ok(total > 0, "there are published dishes");
  });

  it("returns only archived dishes for ?status=archived", async () => {
    const { dishes, total } = await list("status=archived");
    for (const d of dishes) {
      assert.equal(d.status, "archived", `${d.slug} is not archived`);
    }
    assert.equal(
      total,
      dishes.length,
      "the archived set is small enough to fit on one page",
    );
  });

  it("the two sets are disjoint and together they are the whole capture", async () => {
    const pub = await list("status=published");
    const arc = await list("status=archived");
    const pubSlugs = new Set(pub.dishes.map((d) => d.slug));
    for (const d of arc.dishes) {
      assert.ok(
        !pubSlugs.has(d.slug),
        `${d.slug} is in both the published and the archived set`,
      );
    }
    assert.ok(
      arc.total < pub.total,
      "there are far more published dishes than archived ones",
    );
  });

  it("an unknown status yields nothing, as zod's enum rejection does", async () => {
    const { total } = await list("status=bogus");
    assert.equal(
      total,
      0,
      "an unknown status must not fall back to everything",
    );
  });
});

describe("the mock's detail endpoint 404s a dish that is not published", () => {
  it("the real API answers 404 for an archived dish", async () => {
    // The real API's detail route looks the dish up with
    // `eq(dishes.status, "published")`; anything else is a 404.
    const { dishes } = await list("status=archived");
    assert.ok(dishes.length > 0, "the capture has an archived dish to test");

    for (const d of dishes) {
      const r = await fetch(`${BASE}/api/dishes/${d.slug}`);
      assert.equal(r.status, 404, `${d.slug} should not be served`);
    }
  });

  it("a published dish is still served", async () => {
    const { dishes } = await list("status=published");
    const r = await fetch(`${BASE}/api/dishes/${dishes[0].slug}`);
    assert.equal(r.status, 200);
  });
});
