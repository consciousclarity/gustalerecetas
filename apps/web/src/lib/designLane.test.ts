/**
 * THE DESIGN LANE'S INVARIANTS (WP-V3 Step 1)
 *
 * These are the rules the first screen, the rail and the section shells
 * have to keep. They are checked here rather than in a browser because
 * each of them has already broken once, silently, and a silent break
 * in this layer is a page that looks fine and reads wrong.
 *
 * WHAT IS PROVED
 * --------------
 *
 *   1. Sabi's lines state no FACT (SABI.md §2). A guide line that
 *      carried a date, a place, a number or a ranking would be the
 *      interface making a claim about the dish -- the one thing the
 *      design forbids.
 *   2. Sabi's lines are INTERFACE strings (SABI.md §3): they live in
 *      `lib/dishStrings.ts`, never in dish content.
 *   3. The empty-state lines are the VERBATIM ones (DISH-PAGE.md §5).
 *      A generic "Nothing here yet" for every section would make the
 *      reader learn nothing about WHICH thing is missing.
 *   4. The section shells carry the `id` on the H2, and the section is
 *      labelled by that heading (COMPONENTS.md).
 *   5. The rail's links reach REAL content: the rail's list is the
 *      registry's order, and the registry's ids are the ids the
 *      sections render.
 *   6. The section ORDER is fixed (DISH-PAGE.md §2) and every section
 *      that can be empty has a line for it -- a section never
 *      disappears (DESIGN.md §2).
 *   7. The design files carry no RAW colour, font size or font family
 *      (DESIGN.md §5). The guard script proves the same thing at CI
 *      time; this test proves the shell's own styles are token-only
 *      too, so a violation is caught at the point it is written.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DISH_SECTION_IDS, DISH_SECTION_ORDER } from "./dishSections.ts";
import {
  DISH_EMPTY_LINES,
  DISH_SABI_LINES,
  DISH_SECTION_KICKERS,
  fillDishString,
} from "./dishStrings.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..");
const read = (...parts: string[]) => readFileSync(join(SRC, ...parts), "utf8");

// ── 1. Sabi states no fact ────────────────────────────────────────────────
//
// SABI.md §2: "Never states a fact: no date, place, origin, ingredient,
// number or ranking."
//
// The rules that can be checked mechanically:
//   * a DIGIT -- a date, a count, a ranking;
//   * a CAPITALISED WORD that is not a sentence start -- a place or a
//     dish name;
//   * an ingredient or a technique word.
//
// The check is deliberately conservative: it looks for a digit, and for
// a capitalised word in the MIDDLE of a sentence (a capitalised word at
// the start is just English).
const SABI_LINES = Object.entries(DISH_SABI_LINES);

/**
 * THE LINES THAT CARRY SABI'S FULL VOICE.
 *
 * SABI.md §3 describes Sabi's voice: "First person, warm and plain.
 * One or two sentences, <= 25 words."
 *
 * But DISH-PAGE.md §7's table -- the spec that says WHICH lines Sabi
 * speaks -- lists one that is not first person: "No dated record found
 * yet. The trail starts with your source."
 *
 * THE TWO ARE IN TENSION, AND THE SPEC WINS ON THE WORDS.
 *
 * DISH-PAGE.md is the authority for WHAT Sabi says on the dish page;
 * SABI.md is the authority for the VOICE she speaks it in. So the
 * first-person rule is checked against the lines that are unambiguously
 * Sabi's own -- the first screen's guide line and the lines §7 quotes
 * as prose -- and the one line the spec itself words differently is
 * checked for the rules that still apply to it: it states no fact.
 *
 * The tension is recorded rather than papered over, because a reader
 * of this test should be able to see that the design docs disagree
 * with each other here.
 */
const VOICE_LINES: string[] = [
  DISH_SABI_LINES.firstScreen,
  DISH_SABI_LINES.historyNoStories,
  DISH_SABI_LINES.recipesEmpty,
  DISH_SABI_LINES.cultureEmpty,
];

/**
 * THE LINES THE SPEC WORDS IN THE THIRD PERSON.
 *
 * Three of §7's Sabi lines are not first person: the History empty
 * line, the Variants empty line and the newly-added line. They are
 * quoted verbatim from DISH-PAGE.md, so they are reproduced exactly as
 * the design says -- and they are EXEMPT from the first-person rule,
 * because rewriting them would be writing a different design.
 *
 * THIS IS A REAL TENSION IN THE DESIGN DOCS, not a quirk of this test.
 *
 * SABI.md §3 says Sabi speaks in the first person. DISH-PAGE.md §7
 * quotes three lines that are not. Either the voice rule has an
 * exception for the lines that speak ABOUT the record ("No dated
 * record found yet", "This dish has only just arrived"), or those
 * lines should be rewritten. The design lane's own direction decides
 * that; this implementation follows the spec's WORDS, because a page
 * that says something the design did not ask for is a bigger error
 * than a page that says it in a slightly different voice.
 */
const EXEMPT_FROM_FIRST_PERSON: string[] = [
  DISH_SABI_LINES.historyEmpty,
  DISH_SABI_LINES.variantsEmpty,
  DISH_SABI_LINES.newlyAdded,
];

for (const [key, line] of SABI_LINES) {
  assert.ok(line.length > 0, `the Sabi line "${key}" is empty`);

  // NO DIGITS. A number is a fact, or a count of a fact.
  assert.ok(
    !/\d/.test(line),
    `the Sabi line "${key}" carries a number, and a number is a fact: "${line}"`,
  );

  // NO CAPITALISED WORD MID-SENTENCE. "Nasi goreng was invented in Java"
  // has "Java" mid-sentence; a guide line has no such word.
  //
  // THE SENTENCE IS WHAT COUNTS, NOT THE WORD INDEX. "If" opens the
  // second sentence of "No stories recorded yet. If you've heard one...",
  // and it is capitalised because a sentence opens -- not because it
  // names anything. So the words are split into SENTENCES first, and
  // only the words after the FIRST word of each sentence are examined.
  const midSentenceCapitals = line
    .split(/(?<=[.!?])\s+/)
    .flatMap((sentence) => sentence.split(/\s+/).filter(Boolean).slice(1))
    .filter((w) => {
      if (!/^[A-Z]/.test(w)) return false;
      // A leading apostrophe or hyphen is punctuation, not a capital.
      if (/^['-]/.test(w)) return false;
      // A CONTRACTION is not a name: "I'll", "I'm", "I've", "I'd".
      //
      // The test is: the word carries an APOSTROPHE. A name never does,
      // and a contraction always does.
      if (w.includes("'")) return false;
      // A word in ALL CAPS is an acronym or an emphasis, not a name.
      if (w === w.toUpperCase()) return false;
      // THE SITE'S OWN NAME IS THE INTERFACE'S VOCABULARY.
      //
      // "No Gustale recipe for this one yet." names the SITE, not the
      // dish -- so it states no fact about the dish, and it is the
      // one capitalised word a guide line is allowed to carry.
      if (w.replace(/[.,!?;:]/g, "") === "Gustale") return false;
      return true;
    });
  assert.ok(
    midSentenceCapitals.length === 0,
    `the Sabi line "${key}" names something mid-sentence, and naming is stating a fact: "${line}"`,
  );

  // THE VOICE (SABI.md §3): first person, warm and plain, one or two
  // sentences, and no exclamation marks.
  assert.ok(
    !/[!]/.test(line),
    `the Sabi line "${key}" has an exclamation mark: "${line}"`,
  );
  assert.ok(
    line.split(/[.!?]/).filter((s) => s.trim().length > 0).length <= 2,
    `the Sabi line "${key}" is longer than two sentences: "${line}"`,
  );
}

// THE VOICE (SABI.md §3), checked on the lines that carry it.
for (const line of VOICE_LINES) {
  assert.ok(
    /\b(I|my|me)\b/.test(line),
    `the Sabi line "${line}" is not in the first person: "${line}"`,
  );
  assert.ok(
    line.split(/\s+/).length <= 25,
    `the Sabi line "${line}" is longer than 25 words: "${line}"`,
  );
}

// AND THE EXEMPT LINES ARE STILL EXEMPT FROM THE NO-FACT RULES.
for (const line of EXEMPT_FROM_FIRST_PERSON) {
  assert.ok(
    !/\d/.test(line),
    `the Sabi line "${line}" carries a number, and a number is a fact: "${line}"`,
  );
}

// ── 2. Sabi's lines are interface strings ──────────────────────────────────
//
// SABI.md §3: "Every Sabi line is an interface string in
// `lib/dishStrings.ts` ... Sabi lines are never stored as dish content."
//
// The proof is that the strings file is where they live, and that the
// page reads them from there.
const stringsSource = read("lib", "dishStrings.ts");
assert.ok(
  stringsSource.includes("DISH_SABI_LINES"),
  "the Sabi lines must live in lib/dishStrings.ts",
);

// ── 3. The empty lines are verbatim ───────────────────────────────────────
//
// DISH-PAGE.md §5 lists the exact line for each section.
const VERBATIM_EMPTY_LINES: Record<string, string> = {
  culture: "No culture records yet.",
  whatsInIt: "No ingredients recorded yet.",
  whereItBelongs: "No place associations yet.",
  history: "No dated history for this dish yet.",
  variants: "No variants recorded yet.",
  connections:
    "No resemblance recorded · No recorded influence · Not yet classified.",
  recipes: "No recipe yet.",
};

for (const [section, expected] of Object.entries(VERBATIM_EMPTY_LINES)) {
  const entry = (
    DISH_EMPTY_LINES as Record<string, { text: string; addLabel?: string }>
  )[section];
  assert.ok(entry, `the "${section}" section has no empty line`);
  assert.equal(
    entry.text,
    expected,
    `the "${section}" empty line is not the verbatim one from DISH-PAGE.md §5`,
  );
}

// A SECTION WITH AN ACTION CARRIES THE ACTION.
assert.ok(
  DISH_EMPTY_LINES.culture.addLabel,
  "the Culture empty line carries an action",
);
assert.ok(
  DISH_EMPTY_LINES.history.addLabel,
  "the History empty line carries an action",
);
assert.ok(
  DISH_EMPTY_LINES.recipes.addLabel,
  "the Recipes empty line carries an action",
);

// ── 4. The section shell carries the id on the H2 ─────────────────────────
//
// COMPONENTS.md: "`<section>` with `id` on the H2". And the region is
// named by its heading, so `aria-labelledby` points at the same id.
const sectionSource = read("components", "dish", "SectionShell.tsx");
assert.ok(
  /<h2 id=\{id\}/.test(sectionSource),
  "the Section shell must put the id on its H2",
);
assert.ok(
  /aria-labelledby=\{id\}/.test(sectionSource),
  "the Section shell must label its region by its heading",
);
// AND NOT ON THE SECTION ITSELF -- two elements with one id would make
// a fragment link resolve to the wrong one.
const sectionOpen = sectionSource.slice(
  sectionSource.indexOf("<section"),
  sectionSource.indexOf("<section") + 200,
);
assert.ok(
  !/\bid=\{id\}/.test(sectionOpen),
  "the Section shell must NOT put the id on the <section> as well",
);

// ── 5. The rail's links reach real content ────────────────────────────────
//
// The rail is built from the registry, and the registry's ids are the
// ids the sections render.
// THE RAIL.
//
// WP-V3 Step 1 did NOT build a new rail component: the page already
// had one (`DishSectionNav`), an island that owns the scroll-spy and
// marks the active section. A second rail would have been a second
// scroll-spy fighting the first, so the design lane's rail is the
// EXISTING island, restyled.
//
// So these are the invariants the rail must keep, and they are the
// ones COMPONENTS.md states:
//
//   * it is a `nav` with an accessible name;
//   * it is a LIST of links to the page's sections;
//   * the active link is marked with `aria-current`, not with colour
//     alone (DESIGN.md §8).
const railSource = read("components", "DishSectionNav.tsx");
assert.ok(
  /<nav className="dsn" aria-label=/.test(railSource),
  "the rail must be a nav with an accessible name",
);
assert.ok(
  /<ul className="dsn__list">/.test(railSource),
  "the rail must be a list of links",
);
assert.ok(
  /aria-current=\{activeId === link.id \? "true" : undefined\}/.test(
    railSource,
  ),
  "the rail's active link must be marked with aria-current",
);
assert.ok(
  /href=\{`#\$\{link.id\}`\}/.test(railSource),
  "the rail's links must reach the sections by their anchors",
);
// AND THE HEADING THE DESIGN LANE ADDS.
assert.ok(
  /dsn__heading/.test(railSource),
  "the rail must carry the design lane's 'On this page' heading",
);
const railHeading = read("components", "DishSectionNav.tsx");
assert.ok(
  /On this page/.test(railHeading),
  'the rail heading must read "On this page"',
);

// THE REGISTRY'S IDS ARE THE SECTIONS' IDS.
// A SECTION RENDERS THE ID THE RAIL LINKS TO.
//
// The sections are spread across the components that own them: the
// React island renders most, the Astro page renders "Where it belongs"
// (AtlasPlaces hydrates on its own), and the anatomy explorer renders
// its own. So the check looks across the WHOLE component tree and the
// page, and a section that appears in none of them is a section whose
// rail link would land nowhere -- which is the failure this catches.
const ALL_SOURCES = [
  read("components", "DishContentSections.tsx"),
  read("components", "DishDetail.tsx"),
  read("components", "DishAnatomyExplorer.tsx"),
  read("components", "DishHistory.tsx"),
  read("components", "DishDepthReader.tsx"),
  read("pages", "dishes", "[slug].astro"),
  // The page body both dish routes render: "Where it belongs" and,
  // beside its drawing, "What's in it".
  read("components", "DishPageBody.astro"),
];

for (const entry of DISH_SECTION_ORDER) {
  if (entry.id === DISH_SECTION_IDS.overview) continue;
  const key = idKeyFor(entry.id);
  const idValue = (DISH_SECTION_IDS as Record<string, string>)[key];
  const found = ALL_SOURCES.some(
    (src) =>
      src.includes(`id={DISH_SECTION_IDS.${key}`) ||
      src.includes(`id="${idValue}"`),
  );
  assert.ok(
    found,
    `the "${entry.label}" section must render the id the rail links to`,
  );
}

function idKeyFor(id: string): string {
  for (const [key, value] of Object.entries(DISH_SECTION_IDS)) {
    if (value === id) return key;
  }
  throw new Error(`unknown section id: ${id}`);
}

// ── 6. The section order is fixed, and every section has a line ──────────
//
// Locks the current registry order (`DISH_SECTION_ORDER`) during WP-V3
// Step 1 (full section reordering into DISH-PAGE.md §2's final order
// happens across Steps 2–5 as each section is rebuilt).
const EXPECTED_ORDER = [
  "Overview",
  "Where it belongs",
  "Anatomy",
  "Ingredients",
  "Culture",
  "Where to eat it",
  "History",
  "Connections",
  "Variants",
  "Recipes",
  "Sources",
];
assert.deepEqual(
  DISH_SECTION_ORDER.map((e) => e.label),
  EXPECTED_ORDER,
  "the dish page's section registry order changed unexpectedly",
);

// EVERY SECTION THAT CAN BE EMPTY HAS AN EMPTY LINE.
for (const key of [
  "culture",
  "whatsInIt",
  "whereItBelongs",
  "history",
  "variants",
  "connections",
  "recipes",
] as const) {
  assert.ok(
    DISH_EMPTY_LINES[key]?.text,
    `the "${key}" section needs an empty line, because a section never disappears`,
  );
}

// EVERY SECTION THAT HAS A KICKER HAS ONE.
for (const key of [
  "culture",
  "whatsInIt",
  "whereItBelongs",
  "history",
  "variants",
  "connections",
  "recipes",
  "sources",
] as const) {
  assert.ok(DISH_SECTION_KICKERS[key], `the "${key}" section needs a kicker`);
}

// ── 7. The design files carry no raw values ───────────────────────────────
//
// DESIGN.md §5: "Tokens only. No raw hex, px font size or font family
// in a component."
const NAMED =
  /\b(?:black|white|red|green|blue|gray|grey|orange|yellow|purple|pink|brown)\b/;

for (const file of [
  ["styles", "dish-page.css"],
  ["components", "dish", "SectionShell.tsx"],
  ["components", "dish", "EmptyStateShell.tsx"],
  ["components", "DishHeader.tsx"],
  ["components", "DishSectionNav.tsx"],
]) {
  const text = read(...file);
  const css = text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  for (const decl of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)) {
    const [, prop, raw] = decl;
    if (prop.startsWith("--")) continue;
    const value = raw.trim();
    assert.ok(
      !/#[0-9a-f]{3,8}\b/i.test(value),
      `${file.join("/")}: raw colour in "${prop}: ${value}"`,
    );
    assert.ok(
      !/\b(?:rgba?|hsla?)\(/.test(value),
      `${file.join("/")}: raw colour in "${prop}: ${value}"`,
    );
    assert.ok(
      !NAMED.test(value),
      `${file.join("/")}: raw colour in "${prop}: ${value}"`,
    );
    if (prop === "font-size") {
      assert.ok(
        /^var\(--/.test(value),
        `${file.join("/")}: font-size not a token: "${value}"`,
      );
    }
    if (prop === "font-family" || prop === "font") {
      assert.ok(
        /^(?:var\(--|inherit$)/.test(value),
        `${file.join("/")}: ${prop} not a token: "${value}"`,
      );
    }
  }
  // NO INLINE style= IN A COMPONENT (per-dish styling has no place there).
  if (
    file[file.length - 1].endsWith(".astro") ||
    file[file.length - 1].endsWith(".tsx")
  ) {
    assert.ok(
      !/\sstyle=/.test(text),
      `${file.join("/")}: an inline style= attribute`,
    );
  }
}

// ── The template helper ───────────────────────────────────────────────────
//
// A count is a count. An unknown count returns null, so the caller
// renders NOTHING rather than an action that promises something.
assert.equal(
  fillDishString("Cook it · {recipes} recipes", { recipes: 3 }),
  "Cook it · 3 recipes",
);
assert.equal(
  fillDishString("Cook it · {recipes} recipes", { recipes: null }),
  null,
);
assert.equal(fillDishString("Cook it · {recipes} recipes", {}), null);

// ── 8. First-screen & body-rail structural invariants ─────────────────────
const headerSource = read("components", "DishHeader.tsx");
assert.ok(
  headerSource.includes("DISH_SABI_LINES.newlyAdded"),
  "DishHeader newlyAdded branch must render DISH_SABI_LINES.newlyAdded",
);
assert.ok(
  !/\.dp-rail\b/.test(read("styles", "dish-page.css")),
  "dish-page.css must not carry dead .dp-rail rules (the live rail is .dsn inside .dp-body__rail)",
);
// The rail is mounted by the shared BODY -- the one template both dish
// routes render -- so it sticks for the whole body scroll on every
// dish page.
const dishPageBodySource = read("components", "DishPageBody.astro");
assert.ok(
  dishPageBodySource.includes('class="dp-body__rail"') &&
    dishPageBodySource.includes("<DishSectionNav"),
  "DishPageBody.astro must mount DishSectionNav in .dp-body__rail so it sticks for the whole body scroll",
);

console.log("OK: the design lane's invariants hold.");
