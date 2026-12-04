import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveGustaleDomain } from "./domain.ts";

describe("resolveGustaleDomain", () => {
  it("reads the two names it is given", () => {
    assert.equal(resolveGustaleDomain("geo"), "geo");
    assert.equal(resolveGustaleDomain("recipes"), "recipes");
    assert.equal(resolveGustaleDomain("staging"), "staging");
  });

  it("DEFAULTS TO GEO WHEN UNSET", () => {
    // THE DEFAULT THAT MATTERS.
    //
    // This used to resolve to "recipes", which is the variant being
    // retired, and which has no anatomy, no depth reader and no
    // baseline on the dish page.
    //
    // A preview started without PUBLIC_DOMAIN therefore served a page
    // that renders NONE of the Field Guide -- and every check passed,
    // because a page that renders nothing has no console errors and no
    // axe violations. The only tell was the page title.
    //
    // A default that fails SILENTLY is the worst shape of default, so
    // unset now means the site that exists.
    assert.equal(resolveGustaleDomain(undefined), "geo");
    assert.equal(resolveGustaleDomain(null), "geo");
    assert.equal(resolveGustaleDomain(""), "geo");
  });

  it("falls back to geo on a typo rather than to the retired variant", () => {
    // "geoo", "GEO", "atlas" -- none of them is "geo", and none of
    // them is "recipes" either. The safe answer is the site that
    // exists.
    assert.equal(resolveGustaleDomain("geoo"), "geo");
    assert.equal(resolveGustaleDomain("GEO"), "geo");
    assert.equal(resolveGustaleDomain("atlas"), "geo");
  });

  it("still selects the retired variant BY NAME", () => {
    // The recipes build still exists and still asks for itself
    // explicitly. Nothing about the default change takes that away.
    assert.equal(resolveGustaleDomain("recipes"), "recipes");
  });
});
