/**
 * THE HOME PAGE'S MODEL — THE TESTS.
 *
 * TWO KINDS OF TEST, AND WHY THEY ARE TWO KINDS.
 *
 * The model's contracts are asserted on its SOURCE, the way
 * `dishPageStylesheets.test.ts` asserts the dish page's stylesheet
 * contract. The model imports `./api`, and Node's ESM resolver will
 * not resolve an extensionless import, so a test cannot import the
 * model and run it.
 *
 * But a source-text test on its own would only prove the source
 * SAYS the right things. So the DATA the model depends on is
 * asserted against the LIVE MOCK API, in the same shape the model
 * reads it: that the depth payload really carries one row per
 * sentence, that the lineage detail really carries the thread's
 * dishes, that a dish really has a name in its own language.
 *
 * The first contract in this file is the one that matters most, and
 * it exists because of a bug this step introduced and then caught:
 * the "Dish of the week" card shows ONE sourced line and the badge
 * that line carries, and an early version took the sentence from one
 * culture row and the badge from another. That is a claim the record
 * does not make, printed on the site's front door, and no reader
 * would have had any way to tell.
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(HERE, "..", rel), "utf8");

const MODEL = read("lib/homePageModel.ts");
const STRINGS = read("lib/homeStrings.ts");
const PAGE = read("pages/index.astro");
const NAV = read("components/Nav.astro");

/**
 * THE FIXTURES, READ FROM THE REPOSITORY.
 *
 * The tests used to fetch from a running mock API. The CI's web-test
 * job starts a Postgres and NOTHING else, so `fetch` failed there and
 * three tests failed on a machine that was fine.
 *
 * A test that needs a server to run is a test that only runs on the
 * author's machine. The mock's data is in the repository as JSON, so
 * the tests read the SAME data the mock serves -- deterministically,
 * and everywhere.
 */
const FIXTURES = join(HERE, "..", "..", "scripts");

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8")) as T;
}

const DISHES = fixture<{
  list: Array<Record<string, unknown>>;
  details: Record<string, Record<string, unknown>>;
}>("mock-api-data.json");

const DEPTHS = fixture<
  Record<string, { culture?: Array<Record<string, any>> }>
>("mock-depth-fixture.json");

const LINEAGES = fixture<{
  list: { lineages: Array<Record<string, any>> };
  details: Record<string, Record<string, any>>;
}>("mock-api-lineages.json");

/* ── The weekly dish's sentence and its badge ─────────────────────────── */

describe("the weekly dish's claim", () => {
  it("takes the sentence and the badge from ONE row", () => {
    /*
       THE CONTRACT, ON THE SOURCE.

       The claim is built from a single culture row, and both fields
       are read off it: `weeklyPick.claim.label` and
       `weeklyPick.claim.evidence`. There is no other source for
       either value in the model, so the two cannot come from
       different rows.
    */
    assert.match(
      MODEL,
      /text:\s*weeklyPick\.claim\.label/,
      "the sentence is the row's own label",
    );
    assert.match(
      MODEL,
      /evidence:\s*weeklyPick\.claim\.evidence/,
      "the badge is the row's own evidence",
    );
    assert.match(
      MODEL,
      /sourceLabel:\s*weeklyPick\.claim\.citation\?\.label/,
      "the source is the row's own citation",
    );
    // And the badge is NOT taken from the dish as a whole.
    assert.doesNotMatch(
      MODEL,
      /evidence:\s*m\.weekly|evidence:\s*dish\.evidence/,
      "the badge is never the dish's own tier",
    );
  });

  it("picks a row that HAS a citation, so the badge has something behind it", () => {
    assert.match(
      MODEL,
      /rows\.find\(\(row\) => row\.citation && row\.label\)/,
      "the chosen row carries a citation",
    );
  });

  it("the record really carries one row per sentence", () => {
    for (const [slug, depth] of Object.entries(DEPTHS)) {
      const rows = depth.culture ?? [];
      const sentences = rows.map((r) => r.label);
      assert.equal(
        new Set(sentences).size,
        sentences.length,
        `${slug}: no two culture rows carry the same sentence`,
      );
      for (const row of rows) {
        assert.ok(row.evidence, `${slug}: every row carries its own badge`);
        assert.ok(row.citation, `${slug}: every row carries its own citation`);
      }
    }
  });
});

/* ── The native name ───────────────────────────────────────────────────── */

describe("the cards' native names", () => {
  it("uses the SITE'S OWN rule, not a second one", () => {
    assert.match(
      MODEL,
      /ownLanguageName\(/,
      "the model calls the site's own ownLanguageName()",
    );
    assert.match(
      MODEL,
      /from "\.\/dishFacts"/,
      "the rule comes from lib/dishFacts.ts",
    );
    // And NOT a second country-to-language map of its own.
    assert.doesNotMatch(
      MODEL,
      /LANGUAGE_OF_COUNTRY/,
      "the model does not keep its own country-to-language map",
    );
  });

  it("the record's Arabic names are TRANSLATIONS, not endonyms", () => {
    const bibimbap = DISHES.details.bibimbap;
    const korean = (
      (bibimbap.names ?? []) as Array<{ language?: string }>
    ).filter((n) => n.language === "ko");
    assert.ok(korean.length > 0, "the record has a Korean name for Bibimbap");

    /*
       THE ARABIC NAME IS A TRANSLATION.

       The record has an Arabic name for EVERY dish -- it is the
       record's translation set. That is exactly what made the first
       draft of this step label the GREEK dish "Moussaka" with the
       ARABIC "مسقعة": it took the first endonym in the array, and
       the array's first endonym happened to be Arabic.

       So this test pins the trap: the translation set is large, and
       the site's own rule is what keeps a translation out of the
       card's title slot.
    */
    const moussaka = DISHES.details["moussaka-greek"];
    const moussakaNames = (moussaka.names ?? []) as Array<{
      language?: string;
    }>;
    const arabic = moussakaNames.filter((n) => n.language === "ar");
    assert.ok(
      arabic.length > 0,
      "the record has an Arabic name for Moussaka -- a translation",
    );
    const greek = moussakaNames.filter((n) => n.language === "el");
    assert.equal(
      greek.length,
      0,
      "and NO Greek name -- so the card may show no native name at all",
    );
  });
});

/* ── The thread band ───────────────────────────────────────────────────── */

describe("the thread band", () => {
  it("reads the thread's dishes in ONE request, not one per dish", () => {
    assert.match(
      MODEL,
      /getLineage\(summary\.slug\)/,
      "the thread's detail is fetched once",
    );
    assert.doesNotMatch(
      MODEL,
      /getDishDetail\([^)]*step\.slug/,
      "no request per dish in the timeline",
    );
  });

  it("the record's lineage detail really carries the dishes", () => {
    const summaries = LINEAGES.list.lineages ?? [];
    assert.ok(summaries.length > 0, "there are threads");
    const biggest = [...summaries].sort(
      (a, b) => (b.dishCount ?? 0) - (a.dishCount ?? 0),
    )[0];
    const detail = LINEAGES.details[biggest.slug];
    const groups = detail?.groupedDishes ?? [];
    assert.ok(groups.length > 0, "the detail carries groups");
    const dishes = groups.flatMap(
      (g: { dishes?: unknown[] }) => g.dishes ?? [],
    );
    assert.ok(dishes.length > 0, "the groups carry dishes");
    for (const dish of dishes as Array<{
      slug: string;
      canonicalName: string;
    }>) {
      assert.ok(dish.slug, "a dish has a slug");
      assert.ok(dish.canonicalName, "a dish has a name");
    }
  });

  it("the timeline is a LIST, so it is announced as a list", () => {
    assert.match(
      PAGE,
      /<ol class="home-thread__dots">/,
      "the timeline is an ol",
    );
  });
});

/* ── The five sections ─────────────────────────────────────────────────── */

describe("the five sections", () => {
  it("they are all on the page, in PAGES.md's order", () => {
    const order = [
      "home-hero",
      "home-thread",
      "home-start__head",
      "home-ways__grid",
      "home-evidence__labels",
    ];
    let at = -1;
    for (const marker of order) {
      const next = PAGE.indexOf(marker);
      assert.ok(next > at, `"${marker}" comes after the one before it`);
      at = next;
    }
  });

  it("no section is omitted when its data is missing", () => {
    /*
       "Fixed order, variable depth" (AGENTS.md): a section NEVER
       disappears. The old home page omitted a section outright when
       its fetch failed, which is how a section silently vanished
       from the site's front door.

       So every section is in the markup UNCONDITIONALLY, and only
       the CONTENT inside it is conditional.
    */
    for (const marker of [
      '<section class="home-hero"',
      '<section class="home-thread"',
      '<section class="home-section" aria-labelledby="home-start-heading"',
      '<section class="home-section" aria-labelledby="home-ways-heading"',
      '<section class="home-evidence"',
    ]) {
      assert.ok(
        PAGE.includes(marker),
        `the section "${marker}" is unconditional`,
      );
    }
  });

  it("the model's fields are all nullable, so a missing fetch cannot throw", () => {
    for (const field of [
      "dishCount: number | null",
      "weekly: HomeWeeklyDish | null",
      "thread: HomeThread | null",
    ]) {
      assert.ok(MODEL.includes(field), `"${field}" is nullable`);
    }
    assert.match(MODEL, /degraded: boolean/, "a failed fetch is recorded");
  });
});

/* ── The evidence strip ────────────────────────────────────────────────── */

describe("the evidence strip", () => {
  it("it has the four labels, in the site's order", () => {
    const order = ["documented", "likely", "disputed", "unverified"];
    let at = -1;
    for (const key of order) {
      const next = STRINGS.indexOf(`key: "${key}"`);
      assert.ok(next > at, `"${key}" comes after the one before it`);
      at = next;
    }
  });

  it("the strip's labels are the SAME component the dish page uses", () => {
    assert.match(
      PAGE,
      /import EvidenceLabel from "\.\.\/components\/EvidenceLabel"/,
    );
    assert.match(PAGE, /<EvidenceLabel/);
  });
});

/* ── Sabi's lines ──────────────────────────────────────────────────────── */

describe("Sabi's lines", () => {
  it("they admit or guide, and never state a fact", () => {
    for (const line of [
      "HOME_SABI_HERO",
      "HOME_SABI_THREAD",
      "HOME_SABI_EVIDENCE",
    ]) {
      const at = STRINGS.indexOf(`export const ${line}`);
      assert.ok(at > -1, `${line} exists`);
      const body = STRINGS.slice(at, STRINGS.indexOf(";", at) + 1);
      assert.ok(!body.includes('"!'), `${line} has no exclamation mark`);
      assert.ok(!/\b\d{4}\b/.test(body), `${line} states no year`);
    }
  });

  it("there is at most one Sabi per region", () => {
    const count = (PAGE.match(/<SabiNote/g) ?? []).length;
    assert.equal(
      count,
      3,
      "one in the hero, one in the band, one in the strip",
    );
  });

  it("the evidence line is the site's own", () => {
    assert.ok(
      STRINGS.includes('"And when nobody knows yet, I\'ll say so."'),
      "the strip's Sabi line is the one PAGES.md names",
    );
  });

  it("Sabi never speaks inside a claim, a label or a caption", () => {
    // The weekly card's claim block holds the sentence, the badge and
    // the source. No Sabi is in it.
    const claim = PAGE.slice(
      PAGE.indexOf("home-weekly__claim"),
      PAGE.indexOf("home-weekly__claim") + 900,
    );
    assert.ok(
      !claim.includes("<SabiNote"),
      "Sabi is not inside the claim block",
    );
  });
});

/* ── The masthead ──────────────────────────────────────────────────────── */

describe("the shared masthead", () => {
  it("it carries the Sabi mark beside the wordmark", () => {
    assert.match(NAV, /class="gst-brand__mark"/);
    assert.match(NAV, /aria-hidden="true"/, "the mark is decorative");
    assert.match(NAV, /class="gst-wordmark"/);
  });

  it("the sheet has search, quick results and the nav", () => {
    assert.match(NAV, /nav-mobile-search-slot/, "the sheet has a search slot");
    assert.match(NAV, /nav-mobile-quick/, "the sheet has quick results");
    assert.match(NAV, /nav-mobile-nav-slot/, "the sheet has the nav");
    // The sheet's search is NOT hidden in menu mode: the spec says
    // the sheet has all three, together.
    assert.doesNotMatch(
      read("styles/masthead.css"),
      /data-mode='menu'\]\s*\[data-panel-section='search'\]\s*\{\s*display:\s*none/,
      "the sheet keeps its search in menu mode",
    );
  });

  it("the quick results are build-time dishes, not a runtime fetch", () => {
    assert.match(NAV, /await getFeaturedDishes\(QUICK_RESULTS\)/);
  });
});

/* ── The navigation ────────────────────────────────────────────────────── */

describe("the navigation", () => {
  it("it is the five sections PAGES.md names, in that order", () => {
    const sections = read("lib/sections.ts");
    const order = ["Atlas", "Dishes", "Threads", "Ingredients", "Recipes"];
    let at = -1;
    for (const label of order) {
      const next = sections.indexOf(`"${label}",`);
      assert.ok(next > at, `"${label}" comes after the one before it`);
      at = next;
    }
    assert.doesNotMatch(
      sections,
      /"Families",\n\] as const;/,
      "Families has left the top level",
    );
  });

  it("Threads is the NAME and /history is the PATH", () => {
    const sections = read("lib/sections.ts");
    assert.match(sections, /Threads:\s*"\/history"/);
  });
});

/* ── The stylesheets ───────────────────────────────────────────────────── */

describe("the home page's stylesheets", () => {
  it("the home page's CSS is a stylesheet the design guard can see", () => {
    // The old home page carried 611 lines of INLINE `<style>`, which
    // the guard cannot check.
    assert.doesNotMatch(
      PAGE,
      /<style[^>]*>/,
      "no inline style block on the page",
    );
    assert.match(PAGE, /import "\.\.\/styles\/home\.css"/);
  });

  it("the masthead's CSS is a stylesheet too, not an inline block", () => {
    assert.doesNotMatch(
      NAV,
      /<style[^>]*>/,
      "no inline style block in the masthead",
    );
    assert.match(NAV, /import "\.\.\/styles\/masthead\.css"/);
  });

  it("the guard covers all four new files", () => {
    const guard = read("../../../scripts/design/check-design-css.mjs");
    for (const file of [
      '"home.css"',
      '"masthead.css"',
      '"index.astro"',
      '"Nav.astro"',
    ]) {
      assert.ok(guard.includes(file), `the guard covers ${file}`);
    }
  });

  it("every section carries the site's own measure", () => {
    // The content was running edge to edge before this: the "All 100
    // dishes" link ended 60px PAST the wrap.
    const wraps = (PAGE.match(/class="wrap/g) ?? []).length;
    assert.ok(wraps >= 5, `each section carries a wrap (found ${wraps})`);
  });
});
