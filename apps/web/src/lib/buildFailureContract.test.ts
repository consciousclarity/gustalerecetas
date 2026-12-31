/**
 * The static build must FAIL on a broken API.
 *
 * WHY THIS IS A SOURCE-LEVEL TEST
 * -------------------------------
 * The pages are Astro components and the failure happens at BUILD time,
 * against a live API that a unit test cannot stand up. So this reads the
 * page sources and asserts the SHAPE of the error handling. It is the
 * same approach `dishPublicContract.test.ts` and `dishAnchors.test.ts`
 * already use for this repo's Astro pages.
 *
 * THE BUG THIS GUARDS
 * --------------------
 * The dish page used to catch ANY error from the API and set
 * `notFound = true`. So:
 *
 *   - the page baked a "Dish not found" page instead of the dish;
 *   - that baked file EXISTS on disk, so nginx serves it with HTTP 200;
 *   - so a status-code check cannot see it;
 *   - and the BUILD SUCCEEDED, so nothing in the pipeline objected.
 *
 * The result: a deploy goes green while the site serves not-found pages
 * in place of real dish pages. The deploy's dish-page check (Check 5 in
 * `.github/workflows/ci.yml`) is the backstop; this is the root cause.
 *
 * THE RULE
 * --------
 * A 404 means "this dish does not exist" -- a fact about the content, and
 * the page bakes its not-found state. ANYTHING ELSE is a broken API, and
 * the build must stop.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// HERE = apps/web/src/lib
const ROOT = join(HERE, "..", "..", "..", "..");
const PAGES = join(ROOT, "apps", "web", "src", "pages");
const COMPONENTS = join(ROOT, "apps", "web", "src", "components");

function read(...parts: string[]): string {
  return readFileSync(join(...parts), "utf8");
}

/** The pages that fetch a dish from the API and render a page for it. */
const DISH_PAGES: Array<{ name: string; path: string }> = [
  {
    name: "dishes/[slug].astro",
    path: join(PAGES, "dishes", "[slug].astro"),
  },
  {
    name: "components/DishLocalePage.astro",
    path: join(COMPONENTS, "DishLocalePage.astro"),
  },
];

/**
 * The pages that fetch a dish of their own, and so carry their own
 * 404 contract. They are NOT the dish page: the recipe hub and the
 * ingredient pages are different page types with different rules.
 */
const OTHER_DISH_FETCHING_PAGES: Array<{ name: string; path: string }> = [
  {
    name: "recipes/[slug].astro",
    path: join(PAGES, "recipes", "[slug].astro"),
  },
  {
    name: "ingredients/[slug].astro",
    path: join(PAGES, "ingredients", "[slug].astro"),
  },
];

/**
 * The pages that have NO 404 case, so they abort on EVERY error.
 *
 * Their slug comes from the API's own list, so a fetch failure cannot
 * mean "this does not exist" -- it can only mean the API is broken.
 *
 *   atlas.astro           the map's countries and their dishes
 *   families/[slug].astro one family's dish list
 *   routes/[slug].astro   one route's detail
 *
 * `routes/[slug].astro` is the sharpest case: its old catch fell
 * through to the SAME 404 Response a genuinely-absent thread gets, so a
 * broken API baked a "Thread not found" page for EVERY thread.
 */
const ALWAYS_ABORT_PAGES: Array<{ name: string; path: string }> = [
  { name: "atlas.astro", path: join(PAGES, "atlas.astro") },
  {
    // WP-V4 Step 5 moved the family page to the PLURAL route, which
    // is the site's canonical one: `/families/<slug>`. The singular
    // now 301s to it.
    name: "families/[slug].astro",
    path: join(PAGES, "families", "[slug].astro"),
  },
  {
    name: "routes/[slug].astro",
    path: join(PAGES, "routes", "[slug].astro"),
  },
  {
    // The source page.
    //
    // It had FOUR silent paths: the `PUBLIC_API_BASE`-unset case (that
    // one is legitimate and stays), `!res.ok` in getStaticPaths, the
    // catch in getStaticPaths, and a per-page `loadFailed` that baked
    // "The source could not be loaded" -- a static file nginx serves
    // with HTTP 200.
    //
    // The getStaticPaths failure baked ZERO source pages (240 on the
    // live site) and reported success. Nothing in the pipeline could
    // see it: the sitemap is generated from the routes that exist, so a
    // sitemap with no source URLs is not a mismatch, it is just
    // smaller.
    name: "sources/[id].astro",
    path: join(PAGES, "sources", "[id].astro"),
  },
];

/**
 * The pages that fetch a LIST from the API.
 *
 * Each of these used to degrade to an empty list (or to a single
 * placeholder page) when the API failed, and the build succeeded. A
 * "0 dishes" browse page is a broken site that no check in the pipeline
 * could see.
 */
const LIST_PAGES: Array<{ name: string; path: string }> = [
  { name: "dishes/index.astro", path: join(PAGES, "dishes", "index.astro") },
  {
    name: "dishes/page/[n].astro",
    path: join(PAGES, "dishes", "page", "[n].astro"),
  },
  { name: "routes/index.astro", path: join(PAGES, "routes", "index.astro") },
  {
    name: "ingredients/index.astro",
    path: join(PAGES, "ingredients", "index.astro"),
  },
  {
    name: "places/[slug].astro",
    path: join(PAGES, "places", "[slug].astro"),
  },
  {
    name: "dishes/[slug].astro (getStaticPaths)",
    path: join(PAGES, "dishes", "[slug].astro"),
  },
  {
    name: "[locale]/dishes/[slug].astro (getStaticPaths)",
    path: join(PAGES, "[locale]", "dishes", "[slug].astro"),
  },
];

describe("the static build fails on a broken API", () => {
  /*
   * THE DISH PAGES SHARE ONE MODEL.
   *
   * The dish detail fetch -- and with it the 404 contract and the
   * build abort -- lives in lib/dishPageModel.ts. Both dish routes
   * call it, so the CONTRACT is asserted once, on the model, and the
   * pages are asserted to USE it.
   */
  it("lib/dishPageModel.ts aborts the build on a non-404 error", () => {
    const src = read(join(PAGES, "..", "lib", "dishPageModel.ts"));
    // It must call buildAbort on the failure path.
    assert.match(
      src,
      /buildAbort\(/,
      "lib/dishPageModel.ts does not call buildAbort(): a non-404 API error would still be baked as a not-found page.",
    );
    // And it must distinguish 404 from everything else.
    assert.match(
      src,
      /isApiNotFound\(/,
      'lib/dishPageModel.ts does not use isApiNotFound(): it cannot tell "the dish does not exist" from "the API is broken".',
    );
    // The old shape: a catch that sets notFound for EVERY error.
    assert.doesNotMatch(
      src,
      /notFound\s*=\s*true;[^;]*\/\/\s*Treat fetch failures as not-found/,
      "lib/dishPageModel.ts still swallows non-404 errors into notFound.",
    );
  });

  for (const page of DISH_PAGES) {
    it(`${page.name} uses the shared model's abort contract`, () => {
      const src = read(page.path);
      // The page must go through the model, so the abort applies to it.
      assert.match(
        src,
        /buildDishPageModel\(/,
        `${page.name} does not call buildDishPageModel(): the dish detail fetch and its abort contract live in the shared model.`,
      );
      // And it must NOT keep its own soft-failure shape.
      assert.doesNotMatch(
        src,
        /notFound\s*=\s*true;[^;]*\/\/\s*Treat fetch failures as not-found/,
        `${page.name} still swallows non-404 errors into notFound.`,
      );
    });
  }

  // The recipe and ingredient pages are their own page types, so they
  // keep their own contract: they must still abort the build.
  for (const page of OTHER_DISH_FETCHING_PAGES) {
    it(`${page.name} aborts the build on a non-404 error`, () => {
      const src = read(page.path);
      assert.match(
        src,
        /buildAbort\(/,
        `${page.name} does not call buildAbort(): a non-404 API error would still be baked as a not-found page.`,
      );
      assert.match(
        src,
        /isApiNotFound\(/,
        `${page.name} does not use isApiNotFound(): it cannot tell "the dish does not exist" from "the API is broken".`,
      );
    });
  }

  for (const page of ALWAYS_ABORT_PAGES) {
    it(`${page.name} aborts the build on every error`, () => {
      const src = read(page.path);
      assert.match(
        src,
        /buildAbort\(/,
        `${page.name} does not call buildAbort(): a broken API would still be baked as a broken page.`,
      );
      // And it must not keep the old soft-failure banner: with the
      // build aborting, there is no error to render.
      assert.doesNotMatch(
        src,
        /serverError/,
        `${page.name} still has serverError: the soft-failure banner is what this PR removes.`,
      );
      assert.doesNotMatch(
        src,
        /loadFailed|buildFailed/,
        `${page.name} still has a load-failure flag: the degraded-page fallback is what this PR removes.`,
      );
    });
  }

  it("the dish page has no fetchError fallback left", () => {
    const src = read(PAGES, "dishes", "[slug].astro");
    // `fetchError` was rendered as small grey text inside the
    // not-found block. With the build aborting, there is no error to
    // render: a page that says "error" is just as wrong as a page that
    // says "not found", because both are baked and served with HTTP 200.
    assert.doesNotMatch(
      src,
      /fetchError/,
      "dishes/[slug].astro still has fetchError: the not-found page must not carry an error string any more.",
    );
  });

  /*
   * THE DISH LIST PAGES SHARE ONE BODY.
   *
   * The list fetch -- and with it the build abort -- lives in
   * `components/DishesListBody.astro`, because the page and the
   * paginated pages draw the same list. So the CONTRACT is asserted
   * once, on the body, and the routes are asserted to USE it.
   *
   * The same shape as the dish pages and `lib/dishPageModel.ts`.
   */
  it("the dishes list body aborts instead of baking an empty list", () => {
    const src = read(PAGES, "..", "components", "DishesListBody.astro");
    assert.match(
      src,
      /buildAbort\(/,
      "DishesListBody.astro does not call buildAbort(): a broken API would bake an empty dish list.",
    );
    assert.doesNotMatch(
      src,
      /buildFailed/,
      "DishesListBody.astro still has buildFailed: the empty-list fallback is what this PR removes.",
    );
  });

  it("both dish list routes draw the shared body", () => {
    for (const page of [
      {
        name: "dishes/index.astro",
        path: join(PAGES, "dishes", "index.astro"),
      },
      {
        name: "dishes/page/[n].astro",
        path: join(PAGES, "dishes", "page", "[n].astro"),
      },
    ]) {
      const src = read(page.path);
      assert.match(
        src,
        /DishesListBody/,
        `${page.name} does not use DishesListBody: the list's build abort lives there, and a route that draws its own list would not have it.`,
      );
    }
  });

  it("every list page aborts instead of degrading", () => {
    for (const page of LIST_PAGES) {
      const src = read(page.path);
      // The dish list's abort lives in its SHARED BODY -- the same
      // shape as the dish pages and `lib/dishPageModel.ts` -- so the
      // contract is "the page aborts", and the page may do that by
      // using the body that aborts.
      const body = read(PAGES, "..", "components", "DishesListBody.astro");
      const aborts =
        /buildAbort\(/.test(src) ||
        (/DishesListBody/.test(src) && /buildAbort\(/.test(body));
      assert.ok(
        aborts,
        `${page.name} does not abort the build: a failed fetch would bake an empty list (or a single placeholder page) and report success.`,
      );
    }
  });

  it("no page still carries the empty-list fallback flags", () => {
    for (const page of [...LIST_PAGES, ...DISH_PAGES, ...ALWAYS_ABORT_PAGES]) {
      const src = read(page.path);
      assert.doesNotMatch(
        src,
        /buildFailed/,
        `${page.name} still has buildFailed: the degraded-empty-list fallback is what this PR removes.`,
      );
    }
  });

  it("both dish-list getStaticPaths abort instead of degrading", () => {
    for (const path of [
      join(PAGES, "dishes", "[slug].astro"),
      join(PAGES, "[locale]", "dishes", "[slug].astro"),
    ]) {
      const src = read(path);
      assert.match(
        src,
        /buildAbort\(/,
        `${path} does not call buildAbort(): a failed list fetch would bake a site with one page (or none) and report success.`,
      );
    }
  });

  it("the helper is the only place that decides what a 404 is", () => {
    const src = read(ROOT, "apps", "web", "src", "lib", "buildFailure.ts");
    assert.match(src, /status\s*===\s*404/);
    assert.match(src, /\[build aborted\]/);
  });
});
