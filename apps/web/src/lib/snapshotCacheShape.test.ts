import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

/**
 * THE SNAPSHOT MUST NEVER SERVE A STALE DISH.
 *
 * WHY THIS TEST EXISTS
 * --------------------
 * `apps/web/scripts/fetch-live-snapshot.mjs` used to cache each dish's
 * detail and decide whether to re-fetch it by comparing the dish's
 * `updatedAt` against the stamp it cached with, PLUS the SHAPE of the
 * API's response.
 *
 * That was enough for a change to the DISH ROW. It was not enough for
 * a change to the API's RESPONSE SHAPE, and it was not enough at all
 * for a change to the CONTENT.
 *
 * WHAT WENT WRONG ON 2026-11-19
 * -----------------------------
 * The API gained `ingredients[].category` -- the field the dish page
 * needs to fill its "Prepared components" list (PR #271, commit
 * `4ae18c5`).
 *
 * The build directory on the VPS is PERSISTENT and the snapshot cache
 * is gitignored, so `git checkout --force` never cleared it. The
 * cached stamp -- the dish's `updatedAt`, 2026-10-26 -- never moved,
 * because the DISH did not change; only the API's response did.
 *
 * Result: every dish was served from the cache, with `category: null`,
 * and the live moussaka page printed no prepared components at all,
 * while the API -- queried directly -- returned the category
 * correctly. The deployed page had 23 ingredients and 0 categories.
 *
 * WHAT WENT WRONG AGAIN, LATER, AND WORSE
 * ----------------------------------------
 * Widening the stamp fixed THAT case, because a new field changes the
 * shape. It did not fix the case that matters more: a VALUE moving
 * inside a field that already existed.
 *
 * `updatedAt` is the DISH ROW's timestamp, and a content edit does not
 * touch the dish row -- it touches `dish_names`, `dish_ingredients`,
 * `dish_sources` and the journey beats. Measured on the live API,
 * 2026-12-05:
 *
 *     laksa             updatedAt 2026-10-26   13 names  4 ingredients
 *     pho-vietnamese   updatedAt 2026-10-26   17 names  6 ingredients
 *
 * Both carry the SEED date, even though pho-vietnamese was re-bundled
 * live with new names, new ingredients and a new journey. So the cache
 * said "unchanged", served the old detail, and the build shipped the
 * previous run's content -- with every check passing.
 *
 * THE FIX
 * -------
 * The cache no longer SERVES content. The detail and the journey are
 * fetched for every dish on every run, and the cache is kept only to
 * REPORT which dishes changed since the last run.
 *
 * So the class of bug is closed rather than narrowed, and THIS file
 * now proves it. The old assertions -- "the cache records the shape",
 * "the second run serves the dish from the CACHE" -- are gone,
 * because the behaviour they described is the behaviour that was
 * wrong.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
// This test lives in apps/web/src/lib/, so the app root is two levels up.
const FETCHER = join(HERE, "..", "..", "scripts", "fetch-live-snapshot.mjs");

interface Ingredient {
  slug: string;
  name: string;
  category: string | null;
}

interface Detail {
  slug: string;
  name: string;
  updatedAt: string;
  ingredients: Ingredient[];
}

interface ServerState {
  detailRequests: number;
  journeyRequests: number;
}

interface ServerHandle {
  port: number;
  state: ServerState;
  close: () => Promise<void>;
}

/**
 * A stand-in for the live API.
 *
 * `withCategory` is the switch that models the API's SHAPE: when it is
 * false, the ingredients carry no `category` field at all -- which is
 * exactly what the API returned before PR #271.
 *
 * `ingredientName` is the switch that models a VALUE moving: the
 * ingredient is named differently on the second run, with the dish's
 * `updatedAt` UNCHANGED -- which is exactly what a content edit does.
 */
async function startApi(
  opts: {
    withCategory?: boolean;
    ingredientCount?: number;
    ingredientName?: string;
  } = {},
): Promise<ServerHandle> {
  const withCategory = opts.withCategory ?? true;
  const ingredientCount = opts.ingredientCount ?? 4;
  const ingredientName = opts.ingredientName ?? "ingredient";
  const state: ServerState = { detailRequests: 0, journeyRequests: 0 };

  const dish = (slug: string): Detail => {
    const ingredients: Ingredient[] = [];
    for (let i = 0; i < ingredientCount; i++) {
      const base = { slug: `ing-${i}`, name: `${ingredientName} ${i}` };
      ingredients.push(
        withCategory
          ? { ...base, category: i === 0 ? "savoury-sauces" : null }
          : (base as Ingredient),
      );
    }
    return {
      slug,
      name: `the ${slug}`,
      updatedAt: "2026-10-26T00:00:00.000Z",
      ingredients,
    };
  };

  const server: Server = createServer((req, res) => {
    const url = (req.url ?? "").split("?")[0];
    const send = (body: unknown) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };

    if (url === "/api/dishes") {
      send({
        dishes: [
          {
            slug: "moussaka-greek",
            name: "moussaka",
            updatedAt: "2026-10-26T00:00:00.000Z",
            imageUrl: null,
            slugType: null,
          },
        ],
        total: 1,
      });
      return;
    }

    if (url === "/api/dishes/moussaka-greek") {
      state.detailRequests++;
      send(dish("moussaka-greek"));
      return;
    }

    if (url === "/api/dishes/moussaka-greek/journey") {
      state.journeyRequests++;
      send({ slug: "moussaka-greek", status: "published", beats: [] });
      return;
    }

    if (url.startsWith("/api/dishes/")) {
      // Any other DISH detail -- but only if it really IS one.
      //
      // Several kinds of path start with `/api/dishes/` but are NOT dish
      // details: `/journey`, `/atlas` and `/depth` are SUB-RESOURCES of
      // a dish, and `/map` and `/featured` are list endpoints. Counting
      // them would make this counter mean several things at once, so
      // this counter means exactly one thing: how many times a DISH
      // DETAIL was fetched.
      //
      // `/depth` WAS IN THIS LIST ONCE AND SHOULD NOT HAVE BEEN. The
      // filter below was written when the fetcher asked for four
      // sub-resources -- `/journey`, `/atlas`, `/map`, `/featured` --
      // and the exclusion list named all four. Then #379 (c640e94)
      // added a FIFTH sub-resource, `/depth`, and the filter was not
      // updated with it.
      //
      // The effect was that every run counted the depth fetch as a
      // second dish-detail fetch, and the two cache tests that assert
      // the exact number of detail requests started failing:
      //
      //   "REUSES the cache when the API's shape has not changed" --
      //     expected 1 detail request, counted 2
      //   "INVALIDATES the cache when the API's shape changes" --
      //     expected 1 detail request, counted 2
      //
      // The CACHE WAS NEVER WRONG. The probe fetches the dish, and the
      // worker reuses that payload rather than asking for it again --
      // one detail request, exactly as the test intends to assert. The
      // extra count was the depth fetch, which the cache never claimed
      // to avoid.
      //
      // So the fix is to name every sub-resource that the fetcher
      // actually requests. A NEW sub-resource must be added here, or
      // this counter will mean several things at once again.
      const SUB_RESOURCES = /\/(journey|atlas|depth|map|featured)$/;
      const isDetail = !SUB_RESOURCES.test(url);
      if (isDetail) state.detailRequests++;
      send(dish(url.replace("/api/dishes/", "")));
      return;
    }

    send({});
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;

  return {
    port,
    state,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

/**
 * Run the fetcher as a CHILD PROCESS.
 *
 * It must be async, not `execFileSync`: the stand-in API runs in THIS
 * process, and a synchronous child would block the event loop that has
 * to answer the child's requests. The first version of this test used
 * `execFileSync` and every fetch hung until it timed out.
 */
function runFetch(
  port: number,
  out: string,
  cache: string,
  dishes = 5,
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        FETCHER,
        "--api",
        `http://127.0.0.1:${port}`,
        "--out",
        out,
        "--cache",
        cache,
        "--dishes",
        String(dishes),
        "--concurrency",
        "3",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

interface Snapshot {
  details: Record<string, Detail>;
}

interface Cache {
  dishes: Record<string, { version?: string; detail?: Detail }>;
}

describe("the snapshot fetches every dish, every run", () => {
  let dir: string;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), "snapshot-shape-"));
  });

  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("fetches the dish's detail, and the journey, on EVERY run", async () => {
    const api = await startApi({ withCategory: true });
    try {
      const out = join(dir, "s1.json");
      const cacheFile = join(dir, "c1.json");

      const first = await runFetch(api.port, out, cacheFile);
      assert.equal(first.code, 0, first.stderr);
      assert.equal(
        api.state.detailRequests,
        1,
        "the first run fetches the dish",
      );
      assert.equal(
        api.state.journeyRequests,
        1,
        "the first run fetches the journey",
      );

      // The SECOND run, against the SAME API, must fetch the dish
      // AGAIN. There is no cache hit: the cache does not serve
      // content, and a value-level change cannot be seen by a stamp.
      const second = await runFetch(api.port, out, cacheFile);
      assert.equal(second.code, 0, second.stderr);
      assert.equal(
        api.state.detailRequests,
        2,
        "the second run must fetch the dish again -- the cache does not serve content",
      );
      assert.equal(
        api.state.journeyRequests,
        2,
        "the second run must fetch the journey again",
      );

      const snapshot: Snapshot = JSON.parse(readFileSync(out, "utf-8"));
      const moussaka = snapshot.details["moussaka-greek"];
      assert.ok(moussaka, "the snapshot must hold the dish");
      assert.equal(
        moussaka.ingredients[0].category,
        "savoury-sauces",
        "the fetched detail must carry the category",
      );
    } finally {
      await api.close();
    }
  });

  it("does NOT serve the dish from the cache, even when the cache holds one", async () => {
    const api = await startApi({ withCategory: true });
    try {
      const out = join(dir, "s2.json");
      const cacheFile = join(dir, "c2.json");

      const first = await runFetch(api.port, out, cacheFile);
      assert.equal(first.code, 0, first.stderr);

      // THE CACHED DETAIL IS RENAMED, so a fetcher that served from the
      // cache would put "the CACHED moussaka" into the snapshot.
      //
      // This is the proof that the value came from the API and not
      // from the cache. A request COUNT would not be a proof: a count
      // of one is satisfied by two different behaviours, and only one
      // of them is a cache hit.
      const cache: Cache = JSON.parse(readFileSync(cacheFile, "utf-8"));
      cache.dishes["moussaka-greek"] = {
        ...cache.dishes["moussaka-greek"],
        detail: {
          slug: "moussaka-greek",
          name: "the CACHED moussaka",
          updatedAt: "2026-10-26T00:00:00.000Z",
          ingredients: [
            { slug: "ing-0", name: "CACHED ingredient 0", category: null },
          ],
        },
      };
      writeFileSync(cacheFile, JSON.stringify(cache));

      const second = await runFetch(api.port, out, cacheFile);
      assert.equal(second.code, 0, second.stderr);

      const snapshot: Snapshot = JSON.parse(readFileSync(out, "utf-8"));
      assert.equal(
        snapshot.details["moussaka-greek"].name,
        "the moussaka-greek",
        "the snapshot must carry the FETCHED name, not the cached one",
      );
      assert.equal(
        snapshot.details["moussaka-greek"].ingredients[0].name,
        "ingredient 0",
        "the snapshot must carry the FETCHED ingredient, not the cached one",
      );
    } finally {
      await api.close();
    }
  });

  it("sees a VALUE-level change, with the dish's updatedAt UNCHANGED", async () => {
    const out = join(dir, "s3.json");
    const cacheFile = join(dir, "c3.json");

    // First run: the ingredient is called "ingredient".
    const first = await startApi({
      withCategory: true,
      ingredientName: "ingredient",
    });
    try {
      const result = await runFetch(first.port, out, cacheFile);
      assert.equal(result.code, 0, result.stderr);
    } finally {
      await first.close();
    }

    // Second run: the ingredient is RENAMED, and the dish's
    // `updatedAt` is EXACTLY the same -- because a content edit does
    // not touch the dish row.
    const second = await startApi({
      withCategory: true,
      ingredientName: "RENAMED ingredient",
    });
    try {
      const result = await runFetch(second.port, out, cacheFile);
      assert.equal(result.code, 0, result.stderr);

      const snapshot: Snapshot = JSON.parse(readFileSync(out, "utf-8"));
      assert.equal(
        snapshot.details["moussaka-greek"].ingredients[0].name,
        "RENAMED ingredient 0",
        "the snapshot must carry the NEW value -- a stamp on updatedAt could not see this",
      );

      // AND THE CHANGE IS REPORTED, by name.
      assert.match(
        result.stdout,
        /moussaka-greek/,
        "the changed dish must be named in the log",
      );
      assert.match(
        result.stdout,
        /changed since the last run/i,
        "the log must say that a dish changed",
      );
    } finally {
      await second.close();
    }
  });

  it("reports NO change when nothing changed", async () => {
    const api = await startApi({ withCategory: true });
    try {
      const out = join(dir, "s4.json");
      const cacheFile = join(dir, "c4.json");

      const first = await runFetch(api.port, out, cacheFile);
      assert.equal(first.code, 0, first.stderr);

      const second = await runFetch(api.port, out, cacheFile);
      assert.equal(second.code, 0, second.stderr);
      assert.match(
        second.stdout,
        /no dish's content changed since the last run/i,
        "an unchanged run must say so, so the report is trustworthy",
      );
    } finally {
      await api.close();
    }
  });

  it("carries the NEW shape when the API's shape changes", async () => {
    const api = await startApi({ withCategory: true });
    try {
      const out = join(dir, "s5.json");
      const cacheFile = join(dir, "c5.json");

      const first = await runFetch(api.port, out, cacheFile);
      assert.equal(first.code, 0, first.stderr);

      // Now the API changes shape: it stops sending `category`. The
      // dish's `updatedAt` has NOT moved -- this is the exact condition
      // that let the stale cache survive on the VPS.
      const changed = await startApi({ withCategory: false });
      try {
        const second = await runFetch(changed.port, out, cacheFile);
        assert.equal(second.code, 0, second.stderr);

        const snapshot: Snapshot = JSON.parse(readFileSync(out, "utf-8"));
        const moussaka = snapshot.details["moussaka-greek"];
        assert.equal(
          moussaka.ingredients[0].category,
          undefined,
          "the re-fetched detail must carry the NEW shape",
        );
      } finally {
        await changed.close();
      }
    } finally {
      await api.close();
    }
  });

  it("does not trust a cache written before the shape was known", async () => {
    const api = await startApi({ withCategory: true });
    try {
      const out = join(dir, "s6.json");
      const cacheFile = join(dir, "c6.json");

      // A cache written by the OLD code: a `stamp` and a `detail`, and
      // no `version`.
      const cache: Cache = {
        dishes: {
          "moussaka-greek": {
            detail: {
              slug: "moussaka-greek",
              name: "the CACHED moussaka",
              updatedAt: "2026-10-26T00:00:00.000Z",
              ingredients: [
                { slug: "ing-0", name: "CACHED ingredient 0", category: null },
              ],
            },
          },
        },
      };
      writeFileSync(cacheFile, JSON.stringify(cache));

      const result = await runFetch(api.port, out, cacheFile);
      assert.equal(result.code, 0, result.stderr);

      const snapshot: Snapshot = JSON.parse(readFileSync(out, "utf-8"));
      assert.equal(
        snapshot.details["moussaka-greek"].ingredients[0].category,
        "savoury-sauces",
        "an old cache must not be trusted for content",
      );
      assert.equal(
        snapshot.details["moussaka-greek"].name,
        "the moussaka-greek",
        "an old cache must not be trusted for content",
      );
    } finally {
      await api.close();
    }
  });

  it("gives two dishes with DIFFERENT ingredients different versions", async () => {
    // The old shape stamp described the RESPONSE -- the set of keys --
    // so a dish with 4 ingredients and one with 23 had the same shape.
    // That was the right idea for a shape and the WRONG idea for a
    // content version: 4 ingredients and 23 ingredients ARE different
    // content, and a version that did not move would report a change
    // that did not happen.
    //
    // So the version moves. What must NOT move is the version of a
    // dish whose content did not change -- which is the next test.
    const few = await startApi({ withCategory: true, ingredientCount: 4 });
    const many = await startApi({ withCategory: true, ingredientCount: 23 });
    try {
      const outA = join(dir, "s7a.json");
      const outB = join(dir, "s7b.json");
      const cacheA = join(dir, "c7a.json");
      const cacheB = join(dir, "c7b.json");

      const a = await runFetch(few.port, outA, cacheA);
      const b = await runFetch(many.port, outB, cacheB);
      assert.equal(a.code, 0, a.stderr);
      assert.equal(b.code, 0, b.stderr);

      const fewCache: Cache = JSON.parse(readFileSync(cacheA, "utf-8"));
      const manyCache: Cache = JSON.parse(readFileSync(cacheB, "utf-8"));
      assert.notEqual(
        fewCache.dishes["moussaka-greek"].version,
        manyCache.dishes["moussaka-greek"].version,
        "4 ingredients and 23 ingredients are different CONTENT",
      );
    } finally {
      await few.close();
      await many.close();
    }
  });
});
