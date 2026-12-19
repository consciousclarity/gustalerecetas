"""Point the source-text assertions at the code's new home.

The dish page's markup moved from pages/dishes/[slug].astro into
components/DishPageBody.astro, and its data moved into
lib/dishPageModel.ts.

Each test is updated so it asserts the SAME THING about the new
structure -- the intent is preserved, only the file it reads changes.
"""
import re

WD = "/home/alex/projects/wt-v3-step6"


def patch(rel, pairs):
    path = f"{WD}/{rel}"
    s = open(path).read()
    before = s
    for old, new in pairs:
        if old not in s:
            print(f"  !! NOT FOUND in {rel}: {old[:90]!r}")
            continue
        s = s.replace(old, new)
    if s != before:
        open(path, "w").write(s)
        print(f"  patched {rel}")


# ── designLaneStep3.test.ts ───────────────────────────────────────────
# "below 900 px the list comes first and the map is 4:3"
# The list and the map are in the shared BODY now.
patch(
    "apps/web/src/lib/designLaneStep3.test.ts",
    [
        (
            '''  const page = read("pages", "dishes", "[slug].astro");
  const listInPage = page.indexOf("<DishWhere");
  const mapInPage = page.indexOf("<DishMapFrame");''',
            '''  // The list and the map are in the shared BODY -- the one template
  // both dish routes render -- so the DOM order is asserted there.
  const page = read("components", "DishPageBody.astro");
  const listInPage = page.indexOf("<DishWhere");
  const mapInPage = page.indexOf("<DishMapFrame");''',
        ),
    ],
)

# ── designLaneStep4.test.ts ───────────────────────────────────────────
# "the map is a sibling of the section, never a prop of it"
patch(
    "apps/web/src/lib/designLaneStep4.test.ts",
    [
        (
            '''  assert.match(page, /<JourneyMap[\\s\\S]*?client:visible/);
  assert.match(page, /<DishHistorySection/);''',
            '''  // The islands are mounted by the shared BODY, so the boundary is
  // asserted there.
  const pageBody = read("components", "DishPageBody.astro");
  assert.match(pageBody, /<JourneyMap[\\s\\S]*?client:visible/);
  assert.match(pageBody, /<DishHistorySection/);''',
        ),
    ],
)

# ── dishAnchors.test.ts ───────────────────────────────────────────────
# The flags, the island's props and the preparations are all in the
# shared BODY now.
patch(
    "apps/web/src/lib/dishAnchors.test.ts",
    [
        (
            '''test("the page passes a flag for every section the nav can link to", () => {
  const source = read(PAGES, "[slug].astro");''',
            '''test("the page passes a flag for every section the nav can link to", () => {
  // The flags are passed by the shared BODY -- the one template both
  // dish routes render.
  const source = read(COMPONENTS, "DishPageBody.astro");''',
        ),
        (
            '''test("the overview island does not receive the data of sections it does not render", () => {
  const source = read(PAGES, "[slug].astro");''',
            '''test("the overview island does not receive the data of sections it does not render", () => {
  const source = read(COMPONENTS, "DishPageBody.astro");''',
        ),
        (
            '''test("the Technique row carries the preparation method", () => {
  const source = read(PAGES, "[slug].astro");''',
            '''test("the Technique row carries the preparation method", () => {
  const source = read(COMPONENTS, "DishPageBody.astro");''',
        ),
    ],
)

# ── dishFirstScreen.test.ts ───────────────────────────────────────────
# The ingredient slugs are loaded by the shared MODEL and passed by the
# shared BODY, so the assertion follows the code.
patch(
    "apps/web/src/lib/dishFirstScreen.test.ts",
    [
        (
            '''  it("passes serialisable ingredientPageSlugs into DishDetail on both dish page templates", () => {
    const defaultPage = readSrc("pages/dishes/[slug].astro");
    const localePage = readSrc("components/DishLocalePage.astro");

    assert.match(
      defaultPage,
      /<DishDetail[\\s\\S]*?knownIngredientSlugs=\\{ingredientPageSlugs\\}/,
      "pages/dishes/[slug].astro must pass ingredientPageSlugs to DishDetail",
    );
    assert.match(
      localePage,
      /getIngredientPageIndex/,
      "DishLocalePage.astro must load getIngredientPageIndex()",
    );
    assert.match(
      localePage,
      /<DishDetail[\\s\\S]*?knownIngredientSlugs=\\{ingredientPageSlugs\\}/,
      "DishLocalePage.astro must pass ingredientPageSlugs to DishDetail",
    );
  });''',
            '''  it("passes serialisable ingredientPageSlugs into DishDetail on both dish page templates", () => {
    // Both dish routes render the SAME body, and the body gets the
    // slugs from the SAME model. So the ingredient list is loaded once,
    // in the model, and passed once, in the body.
    const model = readSrc("lib/dishPageModel.ts");
    const body = readSrc("components/DishPageBody.astro");
    const defaultPage = readSrc("pages/dishes/[slug].astro");
    const localePage = readSrc("components/DishLocalePage.astro");

    // The model loads the index and sorts it into the ARRAY the island
    // can carry -- a Set does not survive Astro's island serialisation.
    assert.match(
      model,
      /getIngredientPageIndex/,
      "lib/dishPageModel.ts must load getIngredientPageIndex()",
    );
    assert.match(
      model,
      /ingredientPageSlugs = \\[\\.\\.\\.ingredientPageIndex\\]\\.sort\\(\\)/,
      "lib/dishPageModel.ts must pass the slugs as a sorted array, not a Set",
    );
    // And the body passes them to the island.
    assert.match(
      body,
      /<DishDetail[\\s\\S]*?knownIngredientSlugs=\\{ingredientPageSlugs\\}/,
      "components/DishPageBody.astro must pass ingredientPageSlugs to DishDetail",
    );
    // And BOTH routes render that body -- which is the whole point of
    // the shared template: the localised page gets the slugs too,
    // because it is the same page.
    for (const [name, src] of [
      ["pages/dishes/[slug].astro", defaultPage],
      ["components/DishLocalePage.astro", localePage],
    ]) {
      assert.match(
        src,
        /<DishPageBody/,
        `${name} must render the shared DishPageBody`,
      );
    }
  });''',
        ),
    ],
)

# ── dishPublicContract.test.ts ────────────────────────────────────────
# The nav flag is passed by the shared BODY.
patch(
    "apps/web/src/lib/dishPublicContract.test.ts",
    [
        (
            '''    for (const page of ["[slug].astro"]) {
      const source = code(join(PAGES, "dishes", page));
      assert.ok(
        source.includes("hasConnections={true}"),
        `${page} hides the Connections nav link when the section is empty`,
      );
    }''',
            '''    // The flag is passed by the shared BODY -- the one template both
    // dish routes render -- so the Connections link is always offered.
    const source = code(join(COMPONENTS, "DishPageBody.astro"));
    assert.ok(
      source.includes("hasConnections={true}"),
      "DishPageBody.astro hides the Connections nav link when the section is empty",
    );''',
        ),
    ],
)

print("done")
