/**
 * THE DISHES LIST'S MODEL — THE TESTS.
 *
 * TWO KINDS OF TEST, AND WHY THEY ARE TWO KINDS.
 *
 * The model's contracts are asserted on its SOURCE, the way
 * `homePageModel.test.ts` asserts the home page's contracts. The
 * model imports `./api`, and Node's ESM resolver will not resolve an
 * extensionless import, so a test cannot import the model and run it.
 *
 * But a source-text test on its own would only prove the source SAYS
 * the right things. So the DATA the model depends on is asserted
 * against the mock's FIXTURE FILES — the same files the mock serves.
 *
 * THE FIXTURES, NOT A SERVER
 * --------------------------
 *
 * The tests used to fetch from a running mock API. The CI's web-test
 * job starts a Postgres and NOTHING else, so `fetch` failed there and
 * the tests failed on a machine that was fine.
 *
 * A test that needs a server to run is a test that only runs on the
 * author's machine. The mock's data is in the repository as JSON, so
 * the tests read the SAME data the mock serves -- deterministically,
 * and everywhere.
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(HERE, "..", rel), "utf8");

const MODEL = read("lib/dishesBrowseModel.ts");
const PAGE = read("pages/dishes/index.astro");
const BODY = read("components/DishesListBody.astro");
const CSS = read("styles/dishes.css");
const API = read("../../api/src/routes/dishes-list.ts");
const MOCK = read("../scripts/mock-api.mjs");
const GUARD = read("../../../scripts/design/check-design-css.mjs");

/**
 * THE SOURCE WITHOUT ITS COMMENTS.
 *
 * A contract like "the list is no longer ordered by popularity" is
 * about the CODE, not about the file. And the file's comments quote
 * the old code on purpose -- to say what was changed and why -- so a
 * search over the whole file would match the comment and fail a
 * change that is correct.
 *
 * So the contracts that assert an ABSENCE are asserted over the
 * source with its comments removed. A comment cannot make a contract
 * pass or fail.
 */
function code(rel: string): string {
  return read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ");
}

const FIXTURES = join(HERE, "..", "..", "scripts");

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8")) as T;
}

const CAPTURE = fixture<{
  list: Array<Record<string, unknown>>;
  details: Record<string, Record<string, unknown>>;
  atlas: Record<string, Record<string, unknown>>;
}>("mock-api-data.json");

const COURSES = fixture<{
  kind: string;
  categories: Array<{ slug: string; name: string }>;
}>("mock-courses.json");

/** The dish summary shape the model reads. */
interface Summary {
  id: string;
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  status: string;
  contentType: "dish" | "drink";
  originGeoId: string | null;
  originName: string | null;
  originIsoCode: string | null;
  originEvidenceStatus: string | null;
  viewCount: number;
  updatedAt: string;
  familySlug: string | null;
  familyName: string | null;
  methodSlug: string | null;
  methodName: string | null;
  cover: unknown;
  names: Array<{
    language: string;
    script: string | null;
    name: string;
    kind: string;
    isPrimary: boolean;
  }>;
}

// ── The contracts, on the source ─────────────────────────────────────────

describe("the dishes model — the contracts", () => {
  it("offers exactly two sorts, and neither of them is popularity", () => {
    // The design: "sort (A-Z, Recently updated, never popularity)".
    // A popularity sort is not offered, so it cannot be asked for.
    assert.match(
      MODEL,
      /export type DishesSort = "name_asc" \| "updated_desc"/,
    );
    assert.match(MODEL, /value: "name_asc", label: "A–Z"/);
    assert.match(MODEL, /value: "updated_desc", label: "Recently updated"/);
    // And the word never appears as a value the model can produce.
    assert.doesNotMatch(MODEL, /value:\s*"popularity"/);
    assert.doesNotMatch(MODEL, /"popularity"\s*:/);
  });

  it("the API's sort vocabulary is the same two, and nothing else", () => {
    // The API's schema is the contract. A third value there would be a
    // sort the site offers and the design does not.
    assert.match(API, /sort: z\.enum\(\["name_asc", "updated_desc"\]\)/);
  });

  it("the API's list is no longer ordered by popularity", () => {
    // The order was `view_count DESC`. It is gone: the default is
    // name_asc, and the popularity order does not appear in the
    // query at all.
    //
    // The assertion reads the source WITHOUT ITS COMMENTS, because the
    // file's comments quote the old order on purpose -- to say what
    // changed and why -- and a comment must not make a contract fail.
    const api = code("../../api/src/routes/dishes-list.ts");
    assert.doesNotMatch(api, /ORDER BY d\.view_count DESC/);
    assert.match(api, /ORDER BY d\.canonical_name COLLATE "C" ASC/);
  });

  it("the API pins the collation, because the databases disagree", () => {
    // Live is `C` and the CI database is `en_US.utf8`. Without a
    // pinned collation a `?page=2` means different dishes in
    // production and in the build.
    assert.match(API, /COLLATE "C"/);
  });

  it("the mock sorts the same way the API does", () => {
    // The mock compares by code point, which is what `COLLATE "C"`
    // gives.
    assert.match(MOCK, /function mockCompareByCodePoint/);
    assert.match(MOCK, /mockCompareByCodePoint\(\s*a\.canonicalName/);
    // And NOT by locale: `localeCompare` consults the locale's rules,
    // and the locales disagree.
    const listRoute = MOCK.slice(
      MOCK.indexOf('url.pathname === "/api/dishes"'),
      MOCK.indexOf('url.pathname === "/api/recipes"'),
    );
    assert.doesNotMatch(listRoute, /localeCompare/);
  });

  it("the API's search matches the dish's own names", () => {
    // The endonym, the exonym and the romanization.
    assert.match(API, /n\.kind IN \('endonym', 'exonym', 'romanization'\)/);
    assert.match(API, /n\.name ILIKE/);
  });

  it("the API's LIVE query fragment searches the names", () => {
    // The route builds TWO where-arrays: a `whereClauses` one that is
    // built and NEVER read, and a `whereFragments` one that actually
    // runs. An earlier version of this step put the names clause in
    // the dead array, and the search found nothing in the API while
    // working perfectly in the mock.
    //
    // So the contract is asserted on the FRAGMENT, and the dead array
    // is asserted to be the dead array.
    const fragment = API.slice(
      API.indexOf("const whereFragments"),
      API.indexOf("const whereClause ="),
    );
    assert.match(
      fragment,
      /n\.kind IN \('endonym', 'exonym', 'romanization'\)/,
    );
    assert.match(fragment, /n\.name ILIKE/);

    // And the dead array is still dead: it does not carry the names
    // clause, so nobody is misled into thinking it runs.
    const dead = API.slice(
      API.indexOf("const whereClauses"),
      API.indexOf("const whereFragments"),
    );
    assert.doesNotMatch(dead, /dish_names n/);
  });

  it("the list payload carries the place's evidence, so there is no N+1", () => {
    // The card prints the place, and that is a CLAIM. The evidence
    // has to travel with the list, or the page would need a detail
    // request per dish -- twenty-four requests for one page.
    assert.match(API, /origin_evidence_status/);
    assert.match(API, /originEvidenceStatus/);
    assert.match(API, /dish_place_associations a/);
    assert.match(API, /a\.publication_state = 'published'/);
  });

  it("the list payload carries the dish's own names, for the search", () => {
    // Same reason: a search that cannot see the native name is not
    // the search the design asks for, and fetching the names per
    // dish is the N+1.
    assert.match(API, /FROM dish_names n/);
    assert.match(API, /'isPrimary', n\.is_primary/);
    assert.match(API, /names: \(row\.names \?\? \[\]\)/);
  });

  it("the list payload carries the origin's ISO code", () => {
    // The site's own `ownLanguageName` rule is keyed by it, so the
    // card can show the native name without a second request.
    assert.match(API, /g\.iso_code\s+AS origin_iso_code/);
    assert.match(API, /originIsoCode: row\.origin_iso_code/);
  });

  it("the mock mirrors all of it", () => {
    // A mock that is narrower than the thing it stands in for ships a
    // defect the real API would not have.
    assert.match(MOCK, /originEvidenceStatus: mockOriginEvidenceStatus/);
    assert.match(MOCK, /originIsoCode: mockOriginIsoCode/);
    assert.match(MOCK, /names: mockNames\(/);
    assert.match(MOCK, /mockNamesFor/);
  });

  it("the page's search and the API's search agree", () => {
    // The page filters the catalogue itself, so its search must match
    // the API's: the canonical name, the description, the slug and
    // the dish's own names.
    assert.match(MODEL, /export function namesOfDish/);
    assert.match(MODEL, /\.\.\.namesOfDish\(dish\)/);
  });

  it("a place is printed only when it is Documented or Likely", () => {
    // `evidenced` is Documented; `provisional` is Likely. The other
    // two are not printed at all.
    assert.match(
      MODEL,
      /return status === "evidenced" \|\| status === "provisional"/,
    );
    assert.match(MODEL, /export function cardPlace/);
    assert.match(
      MODEL,
      /if \(!placeIsPrintable\(dish\.originEvidenceStatus\)\) return null/,
    );
  });

  it("the course vocabulary is course-group, not course", () => {
    // The categories table's four-value convention is dish-type,
    // cuisine, family and course-group. There is no `course`.
    assert.match(MODEL, /c\.kind === "course-group"/);
    assert.doesNotMatch(MODEL, /c\.kind === "course"/);
    assert.equal(COURSES.kind, "course-group");
  });

  it("the page is one GET form, so it works with JavaScript off", () => {
    // A plain GET form to /dishes. The `data-dishes-form` marker is
    // how the live-filter island finds it -- the island ADDS behaviour
    // to a form that already works without it.
    assert.match(
      BODY,
      /<form class="dishes-filters__grid" method="get" action="\/dishes"/,
    );
    assert.match(BODY, /name="q"/);
    assert.match(BODY, /name="family"/);
    assert.match(BODY, /name="course"/);
    assert.match(BODY, /name="place"/);
    assert.match(BODY, /name="sort"/);
  });

  it("the pagination is crawlable links", () => {
    // Each page is a real URL with its own HTML: a crawler follows
    // the link and finds that page's dishes in the markup.
    assert.match(BODY, /class="dishes-pagination"/);
    assert.match(BODY, /aria-label="Dish pages"/);
    assert.match(BODY, /rel="prev"/);
    assert.match(BODY, /rel="next"/);
    assert.match(BODY, /aria-current=\{n === page \? "page" : undefined\}/);
  });

  it("the page's number is in the PATH, because the site is static", () => {
    // THE REASON, IN ONE ASSERTION.
    //
    // The site serves `dist/` with nginx's `try_files $uri
    // $uri/index.html =404`, and a query string is not part of `$uri`.
    // So `/dishes?page=2` and `/dishes` are the SAME BYTES, and a
    // `?page=n` honoured only by the client-side enhancement is not
    // crawlable for a crawler that does not run JavaScript.
    //
    // So the page's number is in the path, and each page is a file.
    assert.match(MODEL, /export function dishesPagePath/);
    assert.match(
      MODEL,
      /return page <= 1 \? "\/dishes" : `\/dishes\/page\/\$\{page\}\/`/,
    );
    assert.match(MODEL, /export function pageFromPath/);

    // And the route that serves them exists.
    const route = read("pages/dishes/page/[n].astro");
    assert.match(route, /export async function getStaticPaths/);
    assert.match(route, /params: \{ n: String\(i \+ 1\) \}/);
    // Each page canonicalises to ITSELF, because the layout defaults a
    // page's canonical to its own pathname. A page-2 canonical
    // pointing at page 1 would tell a crawler that page 2 does not
    // exist.
    assert.doesNotMatch(route, /canonical=/);
  });

  it("the index route draws the same body, at page one", () => {
    // One template, two routes -- the site's own convention, the way
    // `DishPageBody.astro` serves the English and the localised dish
    // page.
    assert.match(PAGE, /import DishesListBody/);
    assert.match(PAGE, /page=\{1\}/);
  });

  it("the page reads its query out of the URL, and the number from the path", () => {
    assert.match(BODY, /parseDishesQuery\(new URLSearchParams\(search\)\)/);
  });

  it("the count in the bar is the number that MATCHES", () => {
    assert.match(BODY, /const filtered = filterDishes\(catalogue, query\)/);
    assert.match(BODY, /const count = sorted\.length/);
  });

  it("the page says so when a course has no dishes", () => {
    // The site's eleven courses have no published dish, so the filter
    // would silently return nothing. The page says why.
    assert.match(BODY, /selectedCourseIsEmpty/);
    assert.match(BODY, /no published dish carries one yet/);
  });

  it("the live filter fetches NOTHING, and hides the server's cards", () => {
    // The island's whole design: the page's HTML carries the cards,
    // and the island shows and hides the ones that are already there.
    //
    // If the island fetched, there would be a request per filter
    // change and the N+1 the design forbids would be back in a new
    // place.
    const island = read("components/DishesLiveFilter.tsx");
    assert.doesNotMatch(island, /listDishes\(/);
    assert.doesNotMatch(island, /fetch\(/);
    assert.doesNotMatch(island, /useQuery/);
    // It finds the server's cards by their marker and hides them.
    assert.match(island, /data-dishes-grid/);
    assert.match(island, /data-dish-slug/);
    assert.match(island, /item\.hidden = /);
    // And the server marks every card with its slug.
    assert.match(BODY, /data-dish-slug=\{dish\.slug\}/);
  });

  it("a search searches the whole atlas, not the page in front of the reader", () => {
    // The page is static, so the server never answers `?q=`. When the
    // island held only this page's 24 dishes, "rendang" on page 1
    // said "No dishes match that." while Rendang sat on page 4.
    // Now every card is in the document, the other pages' hidden, and
    // the island's data is the whole catalogue.
    assert.match(BODY, /dishes: sorted\.map\(/);
    assert.match(BODY, /pageSlugs: shown\.map\(/);
    assert.match(BODY, /sorted\.map\(\(dish, index\)/);
    assert.match(BODY, /hidden=\{!onThisPage\}/);
    const island = read("components/DishesLiveFilter.tsx");
    // No filter: this page. A filter: every match, pagination hidden.
    assert.match(island, /data\.pageSlugs/);
    assert.match(
      island,
      /querySelectorAll<HTMLElement>\(\s*"\[data-dishes-pagination\]"/,
    );
    assert.match(island, /el\.hidden = filtered/);
    assert.match(
      BODY,
      /class="dishes-pagination__status" data-dishes-pagination/,
    );
  });

  it("the address is the state, and Enter keeps the results", () => {
    const island = read("components/DishesLiveFilter.tsx");
    assert.match(island, /new URLSearchParams\(location\.search\)/);
    assert.match(island, /params\.get\("q"\)/);
    assert.match(island, /addEventListener\("submit", onSubmit\)/);
    assert.match(island, /e\.preventDefault\(\)/);
  });

  it("a hidden card stays hidden at desktop width", () => {
    // `display: contents` on the item outranked the hidden attribute.
    assert.match(CSS, /\.dishes-grid__item\[hidden\],/);
    assert.match(CSS, /\.dishes-pagination\[hidden\],/);
    assert.match(
      CSS,
      /\.dishes-pagination__status\[hidden\]\s*\{\s*display: none;/,
    );
  });

  it("the count says WHAT it is a count of", () => {
    // With no filter the count is the catalogue's; with a filter it
    // is the number of matches in the whole atlas, all on screen.
    const island = read("components/DishesLiveFilter.tsx");
    assert.doesNotMatch(island, /on this page`/);
    assert.match(BODY, /data-dishes-total=/);
  });

  it("the empty state is in the DOM even when there are results", () => {
    // A page that renders the empty state only when the SERVER knows
    // the answer cannot show it when the answer arrives in the
    // BROWSER -- and the answer arrives in the browser whenever the
    // reader types.
    assert.match(BODY, /data-dishes-empty hidden=\{shown\.length > 0\}/);
  });

  it("the stylesheet uses no raw value", () => {
    // The guard is the real check; this is the cheap one.
    assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b/i);
    assert.doesNotMatch(CSS, /font-size:\s*\d/);
    assert.doesNotMatch(CSS, /font-family:\s*["']/);
  });

  it("the guard covers the dishes page's files", () => {
    assert.match(GUARD, /function dishesFiles/);
    assert.match(GUARD, /join\(web, "styles", "dishes\.css"\)/);
    assert.match(GUARD, /join\(web, "pages", "dishes", "index\.astro"\)/);
    assert.match(GUARD, /join\(web, "lib", "dishesBrowseModel\.ts"\)/);
  });

  it("the guard reads a `.ts` model as SOURCE, not as a stylesheet", () => {
    // A `.ts` model has no `<style>` block, so the CSS reader would
    // find nothing and the file would pass without being read. That
    // is the gap WP-V3 Step 1 found for `.tsx`, in the other file
    // type.
    assert.match(GUARD, /function tsSourceViolations/);
    assert.match(
      GUARD,
      /if \(file\.endsWith\("\.ts"\)\) return tsSourceViolations/,
    );
  });

  it("the sr-only label does not use the -1px margin", () => {
    // The old pattern: `margin: -1px` pushes the box a pixel past the
    // content edge in RIGHT-TO-LEFT, and the page scrolls sideways at
    // 320 px. The site's own fix is `clip-path: inset(50%)` with
    // `margin: 0`.
    const global = code("styles/global.css");
    const start = global.indexOf(".browse-search-sr {");
    assert.ok(start > 0, "the rule is missing");
    // The rule's OWN body, up to its closing brace. A wider window
    // would catch the NEXT rule's `margin: -1px` and fail a change
    // that is correct.
    const rule = global.slice(start, global.indexOf("}", start));
    assert.doesNotMatch(rule, /margin:\s*-1px/);
    assert.match(rule, /margin:\s*0/);
    assert.match(rule, /clip-path: inset\(50%\)/);
  });
});

// ── The data the model depends on, from the fixtures ─────────────────────

describe("the dishes model — the data", () => {
  it("the capture's dishes carry names in other scripts", () => {
    // The search's point. If no dish had a name outside Latin
    // script, the names clause could not be tested against real data.
    let nonLatin = 0;
    let exonym = 0;
    for (const detail of Object.values(CAPTURE.details)) {
      const names = (detail.names ?? []) as Array<{
        script: string | null;
        kind: string;
      }>;
      for (const n of names) {
        if (n.script && n.script !== "Latn") nonLatin++;
        if (n.kind === "exonym") exonym++;
      }
    }
    assert.ok(nonLatin > 0, "the capture has no non-Latin names");
    assert.ok(exonym > 0, "the capture has no exonyms");
  });

  it("the capture's dishes carry a place, and its evidence", () => {
    // The place's evidence is what decides whether the place is
    // printed. The capture's ATLAS data holds it, on the dish's own
    // origin.
    let withPlace = 0;
    let unevidenced = 0;
    let evidenced = 0;
    for (const [slug, atlas] of Object.entries(CAPTURE.atlas)) {
      const originId = (
        (CAPTURE.details[slug]?.origin ?? {}) as { id?: string }
      ).id;
      const places =
        (atlas.placesAndTraditions as Array<{
          entityKind: string;
          entityId: string;
          evidence?: { status?: string };
        }>) ?? [];
      const row = places.find(
        (p) => p.entityKind === "place" && p.entityId === originId,
      );
      if (!row) continue;
      withPlace++;
      const status = row.evidence?.status;
      if (status === "evidenced") evidenced++;
      else unevidenced++;
    }
    assert.ok(withPlace > 0, "no dish has a place row in the capture");
    // And the truth about the published catalogue: most places are
    // unevidenced, so most cards show NO place. The capture says the
    // same thing the live database does.
    assert.ok(unevidenced > evidenced);
  });

  it("the course fixture holds the eleven courses", () => {
    // The live `categories` table has eleven course-group rows. The
    // mock offers the same vocabulary.
    assert.equal(COURSES.categories.length, 11);
    const slugs = COURSES.categories.map((c) => c.slug);
    for (const expected of ["mains", "soups-broths", "breads-doughs"]) {
      assert.ok(slugs.includes(expected), `the fixture is missing ${expected}`);
    }
  });

  it("the course fixture names the kind the API's table uses", () => {
    assert.equal(COURSES.kind, "course-group");
  });

  it("the API projects the category's kind", () => {
    // Without `kind` in the projection there is no way to find the
    // courses at all.
    const taxonomy = read("../../api/src/routes/taxonomy.ts");
    assert.match(taxonomy, /kind: categories\.kind/);
  });

  it("the mock's categories carry the kind too", () => {
    assert.match(MOCK, /kind: "course-group"/);
    assert.match(MOCK, /kind: "dish-type"/);
  });

  it("the capture's dishes are the published ones", () => {
    const published = CAPTURE.list.filter(
      (d) => (d.status as string) === "published",
    );
    assert.ok(published.length > 0);
  });
});
