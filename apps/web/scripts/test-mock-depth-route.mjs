/**
 * The mock must SERVE the depth sections from the snapshot.
 *
 * THE BUG THIS GUARDS
 * -------------------
 * `/api/dishes/<slug>/depth` returns the five depth sections: culture,
 * venues, the name trail, the stories and the anatomy. The dish page
 * renders them.
 *
 * The mock had NO route for it. Every dish's depth fetch fell through to
 * the mock's "Unknown route" and answered 404, the page logged "the
 * depth sections will not render", and the build SUCCEEDED -- 1,438
 * dishes in the `b44983c` deploy, every depth section missing from every
 * page, and a green build.
 *
 * So this test starts the REAL mock with a snapshot that carries depth
 * data, and asks for the depth of a dish.
 *
 * It also checks the two neighbours, because a new route can shadow an
 * existing one: the /api/dishes/:slug route matches /api/dishes/<slug>
 * exactly, so a depth route registered after it would never be reached.
 *
 * USAGE
 * -----
 *     node --test apps/web/scripts/test-mock-depth-route.mjs
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8792;
const BASE = `http://127.0.0.1:${PORT}`;

// THE DEPTH BODY THE MOCK SERVES.
//
// It mirrors the API's own shape exactly, including the sections that
// are ALWAYS present but may be EMPTY -- the anatomy has no media for
// a dish without a picture, and the practice section has no notes for
// a dish that has not been given any.
//
// The practice section is here because the API always returns it: it
// is empty on a database that has not run migration 0075, not absent.
// A mock that omitted the section would prove the web code tolerates
// a MISSING section, which is not the contract -- the contract is
// that the section is present and empty.
const DEPTH_BODY = {
  dish: { slug: "d1" },
  culture: [{ id: "c1", name: "A custom" }],
  venues: { today: [{ id: "v1", name: "A hall" }], history: [] },
  nameTrail: [{ id: "n1", name: "A name" }],
  stories: [{ id: "s1", headline: "A story" }],
  anatomy: { media: [], parts: [{ id: "p1", name: "A part" }] },
  practice: { notes: [] },
};

let server;
let tmp;

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), "gustale-mock-depth-"));
  const snapshot = join(tmp, "snap.json");
  writeFileSync(
    snapshot,
    JSON.stringify({
      generatedFrom: "test",
      list: [
        {
          // A dish the depth fixture also names. See "the snapshot wins".
          slug: "ramen",
          canonicalName: "Ramen",
          status: "published",
          updatedAt: "2026-01-01 00:00:00.000+00",
          contentType: "dish",
          id: "00000000-0000-0000-0000-000000000002",
        },
        {
          slug: "d1",
          canonicalName: "Dish One",
          status: "published",
          updatedAt: "2026-01-01 00:00:00.000+00",
          contentType: "dish",
          id: "00000000-0000-0000-0000-000000000001",
        },
      ],
      details: {
        d1: { dish: { slug: "d1", name: "Dish One" } },
        ramen: { dish: { slug: "ramen", name: "Ramen" } },
      },
      atlas: {},
      depth: {
        d1: DEPTH_BODY,
        ramen: { ...DEPTH_BODY, dish: { slug: "ramen" } },
      },
    }),
  );

  server = spawn(
    process.execPath,
    [join(root, "scripts", "mock-api.mjs"), "--port", String(PORT)],
    {
      cwd: root,
      stdio: "ignore",
      env: { ...process.env, SNAPSHOT_FILE: snapshot },
    },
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
  rmSync(tmp, { recursive: true, force: true });
});

describe("the mock serves the depth sections from the snapshot", () => {
  it("answers 200 with the depth payload", async () => {
    const r = await fetch(`${BASE}/api/dishes/d1/depth`);
    assert.equal(r.status, 200, `the depth route answered ${r.status}`);
    const body = await r.json();
    assert.deepEqual(
      body,
      DEPTH_BODY,
      "the depth payload was not served as captured",
    );
  });

  it("carries every section, including the practice notes", async () => {
    const r = await fetch(`${BASE}/api/dishes/d1/depth`);
    const body = await r.json();
    for (const section of [
      "culture",
      "venues",
      "nameTrail",
      "stories",
      "anatomy",
      "practice",
    ]) {
      assert.ok(
        section in body,
        `the depth payload has no "${section}" section -- the page would render nothing for it`,
      );
    }
  });

  it("always carries the practice section, even when it is empty", async () => {
    // The API returns `practice: { notes: [...] }` on EVERY depth
    // response -- empty on a database that has not run migration 0075,
    // but PRESENT. So the mock must add it to a captured body that
    // predates Phase D, rather than leaving the section out.
    //
    // A missing section and an empty one are DIFFERENT contracts, and
    // the web code should only ever have to handle the second.
    const r = await fetch(`${BASE}/api/dishes/d1/depth`);
    const body = await r.json();
    assert.deepEqual(
      body.practice,
      { notes: [] },
      "the practice section is not present and empty",
    );
  });

  it("the snapshot wins over the fixture for a dish both name", async () => {
    // The live build runs this mock on the live snapshot. The fixture was
    // spread over it, so five public pages showed invented records.
    const fixture = JSON.parse(
      readFileSync(join(root, "scripts", "mock-depth-fixture.json"), "utf-8"),
    );
    assert.ok(fixture.ramen, "the fixture no longer names ramen; pick another");
    const r = await fetch(`${BASE}/api/dishes/ramen/depth`);
    const body = await r.json();
    assert.deepEqual(body.culture, DEPTH_BODY.culture);
    assert.deepEqual(body.stories, DEPTH_BODY.stories);
  });

  it("never fills a dish the snapshot has no depth for", async () => {
    const r = await fetch(`${BASE}/api/dishes/bulgur/depth`);
    assert.equal(r.status, 404, "bulgur was served from the fixture");
  });

  it("does not shadow the dish detail route", async () => {
    // The /api/dishes/:slug route matches /api/dishes/<slug> exactly.
    // A depth route registered after it would never be reached.
    const r = await fetch(`${BASE}/api/dishes/d1`);
    assert.equal(r.status, 200, `the dish detail route answered ${r.status}`);
    const body = await r.json();
    assert.ok(body.dish, "the dish detail route did not serve the dish");
  });

  it("answers 404 for a dish with no depth, and does not hang", async () => {
    // The mock's own detail store has only "d1". A dish with no detail
    // is a 404, which is what the fetcher now fails closed on.
    const r = await fetch(`${BASE}/api/dishes/nope/depth`);
    assert.equal(r.status, 404, `the depth route answered ${r.status}`);
  });
});
