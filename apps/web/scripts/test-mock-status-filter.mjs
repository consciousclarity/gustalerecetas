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
 *       listQuerySchema: status: z.literal("published").optional()
 *       the handler:     sql`d.status = ${PUBLIC_LIST_STATUS}`
 *
 * -- so `GET /api/dishes?status=published` returns only published
 * dishes, and nothing else is served from this route.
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
 * THE CONTRACT CHANGED, AND SO DID THIS TEST
 * ------------------------------------------
 * The public list used to accept the three statuses and filter on
 * whichever the caller asked for. It does not any more:
 *
 *     GET /api/dishes is ANONYMOUS -- no session, no role, no token.
 *
 * A status parameter on an anonymous route is a hole, not a filter.
 * Verified against live on 2026-12-14: `?status=archived` returned the
 * 40 archived dishes, full rows, to an unauthenticated caller.
 *
 * That matters most for the Vanguard 100, where ~1,335 dishes move
 * from 'published' to 'draft': with the parameter honoured, the
 * demotion would have been invisible -- the rows would still be
 * there, one query string away.
 *
 * So the real API now accepts ONLY 'published' there, and 'draft' and
 * 'archived' are a 400 -- the query schema's own validation, the same
 * mechanism that makes `?content_type=cake` a 400.
 *
 * THIS TEST USED TO ASSERT THE OLD CONTRACT ("?status=archived
 * returns only the archived dishes"). It now asserts the new one. A
 * test that pins a contract must be updated when the contract changes
 * -- otherwise it pins the OLD one, fails, and tempts whoever is
 * looking into deleting it instead of moving it.
 *
 * An administrator who wants to filter by status uses
 * GET /api/admin/dishes, which is behind requireRole("admin") and
 * keeps its own status filter. That route is not mocked here.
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
import { existsSync, readFileSync } from "node:fs";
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

/**
 * The unpublished slugs in the capture, read from the capture itself.
 *
 * The list endpoint can no longer be asked for them -- that is the
 * whole point of the change -- so the test reads the file the mock
 * itself reads, which is where the truth about the capture lives.
 */
function unpublishedSlugsFromTheCapture() {
  const path = join(root, "scripts", "mock-api-data.json");
  if (!existsSync(path)) return [];
  const data = JSON.parse(readFileSync(path, "utf-8"));
  const list = Array.isArray(data.list) ? data.list : (data.list?.dishes ?? []);
  return list
    .filter((d) => (d.status ?? "published") !== "published")
    .map((d) => d.slug);
}

describe("the mock's list serves published dishes, as the real API does", () => {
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

  it("refuses ?status=archived, as the API's schema now does", async () => {
    // The real API's query schema accepts ONLY 'published' on this
    // anonymous route, so anything else is a validation error -- the
    // same 400 that `?content_type=cake` gets.
    const r = await fetch(`${BASE}/api/dishes?limit=100&status=archived`);
    assert.equal(r.status, 400, "the mock must not serve archived dishes");
  });

  it("refuses ?status=draft, as the API's schema now does", async () => {
    const r = await fetch(`${BASE}/api/dishes?limit=100&status=draft`);
    assert.equal(r.status, 400, "the mock must not serve draft dishes");
  });

  it("refuses an unknown status, as zod's enum rejection does", async () => {
    // Before the change this yielded an EMPTY list. It is a 400 now:
    // the vocabulary is enforced by the query schema, exactly like
    // content_type.
    const r = await fetch(`${BASE}/api/dishes?limit=100&status=bogus`);
    assert.equal(r.status, 400, "an unknown status must not fall back");
  });

  it("the published set excludes every unpublished dish in the capture", async () => {
    // The capture holds unpublished rows too. They must not be in the
    // published set -- that is the whole contract.
    const { dishes } = await list("status=published");
    const publishedSlugs = new Set(dishes.map((d) => d.slug));
    for (const slug of unpublishedSlugsFromTheCapture()) {
      assert.ok(
        !publishedSlugs.has(slug),
        `${slug} is not published and must not be in the published set`,
      );
    }
  });
});

describe("the mock's detail endpoint 404s a dish that is not published", () => {
  it("the real API answers 404 for an archived dish", async () => {
    // The real API's detail route looks the dish up with
    // `eq(dishes.status, "published")`; anything else is a 404.
    const slugs = unpublishedSlugsFromTheCapture();
    assert.ok(slugs.length > 0, "the capture has an unpublished dish to test");

    for (const slug of slugs) {
      const r = await fetch(`${BASE}/api/dishes/${slug}`);
      assert.equal(r.status, 404, `${slug} should not be served`);
    }
  });

  it("a published dish is still served", async () => {
    const { dishes } = await list("status=published");
    const r = await fetch(`${BASE}/api/dishes/${dishes[0].slug}`);
    assert.equal(r.status, 200);
  });
});
