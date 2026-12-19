import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isSectionActive,
  SECTION_LABELS,
  SECTION_PATHS,
  siteSections,
} from "./sections.ts";

describe("siteSections — the five sections", () => {
  it("has exactly five, in PAGES.md's order", () => {
    // PAGES.md: "All pages share the masthead (Sabi mark + wordmark,
    // Atlas - Dishes - Threads - Ingredients - Recipes, search, 'Add
    // a dish')".
    assert.deepEqual(
      [...SECTION_LABELS],
      ["Atlas", "Dishes", "Threads", "Ingredients", "Recipes"],
    );
  });

  it("carries the Sabi mark's section names, not the old ones", () => {
    // "History" was the thread section's old name; the site calls
    // them threads everywhere else. "Families" is a way IN, not a
    // section of the atlas.
    assert.ok(
      !SECTION_LABELS.includes("History" as never),
      '"History" is now "Threads"',
    );
    assert.ok(
      !SECTION_LABELS.includes("Families" as never),
      '"Families" has left the top level',
    );
  });

  it("retires the old labels", () => {
    assert.ok(
      !SECTION_LABELS.includes("Explore" as never),
      '"Explore" is gone',
    );
    assert.ok(
      !SECTION_LABELS.includes("Dish origins" as never),
      '"Dish origins" is gone',
    );
    assert.ok(
      !SECTION_LABELS.includes("Lineages" as never),
      '"Lineages" is gone',
    );
    assert.ok(
      !SECTION_LABELS.includes("History & connections" as never),
      "the long label is gone",
    );
  });

  it("gives every section a description", () => {
    for (const s of siteSections()) {
      assert.ok(s.description.length > 10, `${s.label} has a description`);
    }
  });
});

describe("siteSections — the single build", () => {
  it("points every section at this host", () => {
    const by = Object.fromEntries(siteSections().map((s) => [s.label, s]));
    // WP-C3 gave the Atlas its own page at /atlas.
    assert.equal(by["Atlas"].path, "/atlas");
    assert.equal(by["Dishes"].path, "/dishes");
    assert.equal(by["Ingredients"].path, "/ingredients");
    // The section is NAMED "Threads" and SERVED at /history: the page
    // has always been there, and the navigation is what changed.
    assert.equal(by["Threads"].path, "/history");
    assert.equal(by["Recipes"].path, "/recipes");
  });

  it("marks NO section as external — the host split is gone", () => {
    // Before the cutover, "Ingredients" and "Recipes" were external on
    // the Atlas build, because they were served by the recipes host.
    // One build serves every section now, so nothing leaves the site.
    for (const s of siteSections()) {
      assert.equal(s.external, false, `${s.label} is local`);
    }
  });

  it("gives every section a relative, same-origin href", () => {
    for (const s of siteSections()) {
      assert.ok(s.path.startsWith("/"), `${s.label} href is relative`);
      assert.ok(!s.path.startsWith("//"), `${s.label} href is same-origin`);
    }
  });
});

describe("SECTION_PATHS", () => {
  it("are the paths the site actually serves", () => {
    // WP-C4 moved the thread section's PATH to "/history". The old
    // "/lineages" path now 301s to it, and the section's NAME became
    // "Threads" in WP-V4 Step 1.
    assert.equal(SECTION_PATHS["Threads"], "/history");
    // WP-C3 gave the Atlas its own page: the map, the filter rail and
    // the place panel live at /atlas, and "/" is the home page again.
    assert.equal(SECTION_PATHS["Atlas"], "/atlas");
  });
});

describe("isSectionActive", () => {
  const cases: Array<[string, string, boolean, string]> = [
    ["/", "/", true, "the home page"],
    ["/", "/dishes/empanada", false, "a dish page is not the home page"],
    ["/atlas", "/atlas", true, "the atlas"],
    ["/atlas", "/atlas/", true, "the atlas with a trailing slash"],
    ["/atlas", "/", false, "the home page is not the atlas"],
    ["/atlas", "/places/greece", false, "a place page is not the atlas"],
    ["/dishes", "/dishes", true, "the dish index"],
    ["/dishes", "/dishes/empanada", true, "a dish page"],
    ["/dishes", "/dishes/", true, "the dish index with a trailing slash"],
    ["/families", "/families", true, "the family index"],
    ["/families", "/families/curry", true, "a family page"],
    [
      "/families",
      "/family/curry",
      true,
      "the SINGULAR family path still counts",
    ],
    ["/families", "/family/", true, "the singular family path, trailing slash"],
    ["/history", "/history", true, "the thread index"],
    ["/history", "/history/threads", true, "a thread page"],
    // The OLD path still lights the History nav, because a reader who
    // lands on /lineages is 301'd into /history.
    ["/history", "/lineages", true, "the old thread index still counts"],
    ["/history", "/lineages/threads", true, "the old thread path still counts"],
    ["/about", "/about/evidence", true, "a sub-page of About"],
    ["/about", "/about", true, "About itself"],
    ["/dishes", "/families/curry", false, "a family page is not a dish"],
    ["/", "/families", false, "a family page is not the Atlas home"],
  ];

  for (const [path, pathname, expected, why] of cases) {
    it(`${path} is ${expected ? "active" : "not active"} on ${pathname} — ${why}`, () => {
      assert.equal(isSectionActive(path, pathname), expected);
    });
  }
});
