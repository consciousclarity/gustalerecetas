import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { activeRedirects, REDIRECT_RULES, redirectFor } from "./redirects.ts";

describe("redirects — the map", () => {
  it("names every old path the blueprint's redirect map requires", () => {
    const froms = REDIRECT_RULES.map((r) => r.from);
    for (const required of [
      "/map",
      "/regions",
      "/lineages",
      "/family",
      "/place",
    ]) {
      assert.ok(froms.includes(required), `${required} is in the redirect map`);
    }
  });

  it("gives every rule a reason and the package that builds its target", () => {
    for (const r of REDIRECT_RULES) {
      assert.ok(r.reason.length > 20, `${r.from} has a reason`);
      assert.ok(
        r.targetBuiltBy.length > 2,
        `${r.from} names its target's package`,
      );
    }
  });

  it("never redirects a path to itself", () => {
    for (const r of REDIRECT_RULES) {
      assert.notEqual(r.from, r.to, `${r.from} does not point at itself`);
    }
  });
});

describe("redirects — WP-C3's three rules are active", () => {
  it("activates /map, /regions and /place now that WP-C3 has landed", () => {
    const active = new Set(activeRedirects().map((r) => r.from));
    assert.ok(active.has("/map"), "/map is redirected to /atlas");
    assert.ok(active.has("/regions"), "/regions is redirected to /places");
    assert.ok(active.has("/place"), "/place is redirected to /places");
  });

  it("sends /lineages and /history to /routes", () => {
    // The route pages were /lineages, then /history, and are /routes
    // since 2026-12-24. Both old paths are what a reader with an old
    // bookmark has, so both redirect -- straight to /routes, no chain.
    const active = new Set(activeRedirects().map((r) => r.from));
    assert.ok(active.has("/lineages"), "/lineages is redirected");
    assert.ok(active.has("/history"), "/history is redirected");
    assert.equal(redirectFor("/lineages"), "/routes");
    assert.equal(redirectFor("/history"), "/routes");
    assert.equal(
      redirectFor("/lineages/curry-spiced-stew"),
      "/routes/curry-spiced-stew",
    );
    assert.equal(
      redirectFor("/history/curry-spiced-stew"),
      "/routes/curry-spiced-stew",
    );
  });

  it("activates /family now that WP-V4 Step 5 builds the plural detail page", () => {
    // WP-V4 Step 5 builds `pages/families/[slug].astro`, so the plural
    // is the family page and the singular -- the OLD spelling, and
    // what the API's search hrefs used to say -- 301s to it.
    const active = new Set(activeRedirects().map((r) => r.from));
    assert.ok(active.has("/family"), "/family is redirected to /families");
    assert.equal(redirectFor("/family/curry"), "/families/curry");
  });

  it("points the three active rules at pages WP-C3 actually builds", () => {
    assert.equal(redirectFor("/map"), "/atlas");
    assert.equal(redirectFor("/regions"), "/places");
    assert.equal(redirectFor("/place"), "/places");
  });

  it("carries the rest of the path onto a prefix rule", () => {
    assert.equal(redirectFor("/place/greece"), "/places/greece");
    assert.equal(redirectFor("/map?family=curry"), null);
  });
});

describe("redirects — the old preparation buckets", () => {
  it("sends each old technique page to a page that exists", () => {
    assert.equal(
      redirectFor("/dishes/technique/fried-rice"),
      "/families/rice-dish",
    );
    assert.equal(redirectFor("/dishes/technique/stew/"), "/families/stew/");
    assert.equal(redirectFor("/dishes/technique/salad/"), "/dishes/");
  });

  it("leaves the real techniques alone", () => {
    assert.equal(redirectFor("/dishes/technique/stewing/"), null);
    assert.equal(redirectFor("/dishes/technique/simmering/"), null);
  });
});
