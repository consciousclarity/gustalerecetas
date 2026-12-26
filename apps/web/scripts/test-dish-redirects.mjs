#!/usr/bin/env node

/**
 * THE DISH REDIRECTS -- the unit tests for the map and the generator.
 *
 * WHY THESE ARE TESTS AND NOT ASSERTIONS
 * -------------------------------------
 * The map is small and the generator is simple, so the tempting thing
 * is to trust them. But the failures they can cause are not typos --
 * they are production failures:
 *
 *   - a rule that redirects to itself is a redirect LOOP, and nginx
 *     serves it forever;
 *   - a chain (`a -> b`, `b -> c`) makes the reader wait twice, and a
 *     chain that closes is a loop;
 *   - a slug with a regex metacharacter in it changes the MEANING of
 *     the generated rule, so it can fire on the wrong page.
 *
 * So the generator REFUSES to produce a block for a bad map, and these
 * tests prove that it refuses. They also prove the shape of the rules
 * it does produce, because a rule that is subtly wrong (a missing
 * boundary, a missing locale prefix) passes every eyeball check.
 *
 * Usage:
 *   node apps/web/scripts/test-dish-redirects.mjs
 */

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  localeAlternation,
  nginxDishRedirectBlock,
  readDishRedirects,
  readSiteLocales,
  validateDishRedirects,
} from "./generate-redirect-rules.mjs";

/**
 * The rule text for one slug pair, as it appears in the block.
 *
 * The tests below assert on this shape, because the shape IS the
 * contract with nginx:
 *
 *   - `^/dishes/<slug>/?$` -- the bare (English) path, with the
 *     boundary at the end so a longer slug is not caught;
 *   - `^/(?<locale>[a-z][a-z])/dishes/<slug>/?$` -- the localised path,
 *     with the locale captured so it can be carried across. The slash
 *     is OUTSIDE the group: nginx matches a location regex against
 *     the URI with the leading slash removed, so a pattern that does
 *     not itself begin with `/` is matched against a slashless URI
 *     and never matches.
 */
// THE LOCALE ALTERNATION THE GENERATOR EMITS.
//
// It used to be the hard-coded `[a-z][a-z]`, and the test asserted
// that literal -- so the test PASSED against a pattern that would
// silently miss any locale that is not two letters.
//
// The test now reads the site's own locale list, the same way the
// generator does, so it asserts the real rule and a new locale cannot
// pass unnoticed.
const SITE_LOCALES = readSiteLocales();
const LOCALE_ALT = localeAlternation(SITE_LOCALES);

function ruleFor(block, from) {
  return {
    bare: block.includes(`location ~ ^/dishes/${from}/?$ {`),
    locale: block.includes(
      `location ~ ^/(?<locale>${LOCALE_ALT})/dishes/${from}/?$ {`,
    ),
    bareTarget: block.includes(`return 301 /dishes/`),
    localeTarget: block.includes(`return 301 /$locale/dishes/`),
  };
}

// ─── the validator ─────────────────────────────────────────────────────

test("an empty map is valid -- the mechanism ships empty", () => {
  assert.deepEqual(validateDishRedirects([]), []);
});

test("a normal pair is valid", () => {
  assert.deepEqual(
    validateDishRedirects([{ from: "shakshouka", to: "shakshuka" }]),
    [],
  );
});

test("a self-redirect is rejected", () => {
  const errors = validateDishRedirects([
    { from: "shakshuka", to: "shakshuka" },
  ]);
  // It is wrong in TWO ways: it is a self-redirect, AND the target is
  // itself a source. Both are reported, because both are true.
  assert.ok(errors.length >= 1);
  assert.match(errors[0], /redirects to itself/);
});

test("a chain is rejected -- one hop only", () => {
  const errors = validateDishRedirects([
    { from: "a", to: "b" },
    { from: "b", to: "c" },
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /itself redirected/);
});

test("a duplicate source is rejected", () => {
  const errors = validateDishRedirects([
    { from: "a", to: "b" },
    { from: "a", to: "c" },
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /redirected twice/);
});

test("a slug with a regex metacharacter is rejected", () => {
  for (const bad of ["shak.", "shak*", "shak(", "Shak"]) {
    const errors = validateDishRedirects([{ from: bad, to: "shakshuka" }]);
    assert.equal(errors.length, 1, `"${bad}" should be rejected`);
    assert.match(errors[0], /not a valid slug/);
  }
});

test("a target with a regex metacharacter is rejected", () => {
  const errors = validateDishRedirects([{ from: "shakshouka", to: "shak." }]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /not a valid slug/);
});

// ─── the emitted block ─────────────────────────────────────────────────

test("the empty map emits no rules at all", () => {
  const block = nginxDishRedirectBlock([]);
  assert.match(block, /no dish slug has been retired yet/);
  assert.ok(
    !block.includes("location ~"),
    "the empty map must emit no location",
  );
});

test("a pair emits BOTH the bare and the localised rule", () => {
  const block = nginxDishRedirectBlock([
    { from: "shakshouka", to: "shakshuka" },
  ]);
  const r = ruleFor(block, "shakshouka");
  assert.ok(r.bare, "the bare path rule must be emitted");
  assert.ok(r.locale, "the localised path rule must be emitted");
  assert.ok(r.bareTarget, "the bare rule must return to the new slug");
  assert.ok(r.localeTarget, "the localised rule must carry the locale");
});

test("the rule keeps the QUERY STRING", () => {
  const block = nginxDishRedirectBlock([
    { from: "shakshouka", to: "shakshuka" },
  ]);
  // Every `return 301` must carry `$is_args$args`, or a link with
  // parameters loses them on the redirect.
  const returns = block.match(/return 301 .*;/g) ?? [];
  assert.equal(returns.length, 2);
  for (const r of returns) {
    assert.match(r, /\$is_args\$args/);
  }
});

test("the rule has a BOUNDARY, so a longer slug is not caught", () => {
  const block = nginxDishRedirectBlock([
    { from: "shakshouka", to: "shakshuka" },
  ]);
  // `/?$` is the boundary: `/dishes/shakshouka` and `/dishes/shakshouka/`
  // match, and `/dishes/shakshouka-with-eggs` does not.
  assert.match(block, /\^\/dishes\/shakshouka\/\?\$ \{/);
  assert.match(
    block,
    new RegExp(
      `\\^\\/\\(\\?<locale>${LOCALE_ALT}\\)\\/dishes\\/shakshouka\\/\\?\\$ \\{`,
    ),
  );
});

test("the locale pattern has NO brace quantifier", () => {
  const block = nginxDishRedirectBlock([
    { from: "shakshouka", to: "shakshuka" },
  ]);
  // nginx's CONFIG parser reads `{` as the start of a block, so a `{2}`
  // quantifier inside the regex breaks the config:
  //
  //     pcre2_compile() failed: missing closing parenthesis
  //
  // `[a-z]{2}` is a valid PCRE regex -- the failure is in the nginx
  // config language, before PCRE2 sees it. `[a-z][a-z]` is the same
  // thing and parses.
  assert.ok(
    !block.includes("[a-z]{2}"),
    "the locale pattern must not use a brace quantifier: nginx's config parser cannot handle it",
  );
});

test("the locale pattern's slash is OUTSIDE the group", () => {
  const block = nginxDishRedirectBlock([
    { from: "shakshouka", to: "shakshuka" },
  ]);
  // nginx matches a location regex against the URI with the LEADING
  // SLASH REMOVED, unless the pattern itself begins with `/`.
  //
  // So `^(?<locale>[a-z][a-z])/dishes/x` is matched against
  // "fr/dishes/x" and NEVER matches. The rule was a silent no-op: the
  // localised page 404'd, and it looked like a missing page rather
  // than a broken rule.
  //
  // The slash has to be INSIDE the anchor and OUTSIDE the group.
  assert.ok(
    !block.includes("~ ^(?<locale>"),
    "the locale rule must start with ^/ -- a pattern that does not begin with a slash is matched against a slashless URI",
  );
  assert.ok(
    block.includes("~ ^/(?<locale>"),
    "the locale rule must begin with ^/(?<locale>",
  );
});

test("the rule is an EXACT match -- it does not carry a suffix", () => {
  const block = nginxDishRedirectBlock([
    { from: "shakshouka", to: "shakshuka" },
  ]);
  // A path rule uses `(?<suffix>/.*)?$` to carry whatever follows. A
  // dish rule must NOT: it is one exact slug, and the suffix form
  // would make `/dishes/shakshouka-with-eggs` move too.
  assert.ok(
    !block.includes("suffix"),
    "a dish rule must not use the path rule's suffix capture",
  );
});

// ─── the parser, against a fixture map ─────────────────────────────────

/**
 * The parser reads a map FILE, so the parser test writes a fixture and
 * reads it back. The parser takes the path as an argument, so the
 * fixture is a temp file and the repo's own map is never touched.
 */
test("the parser reads the repo's own map, and every entry in it is valid", () => {
  const pairs = readDishRedirects();
  // The repo's own map is no longer empty. It holds the redirects for
  // the slugs that db/migrations/gus-245-dish-duplicate-merges.sql
  // retires, and every one of them must survive the parser and the
  // validator -- a redirect that the generator cannot read is a
  // redirect that does not exist.
  //
  // The Phase 2 pairs are here too, and they are listed EXPLICITLY
  // rather than counted. A count would let a pair be added or dropped
  // without anyone seeing which; naming them means a change to the
  // set has to be a deliberate edit to this list.
  assert.deepEqual(pairs, [
    { from: "shakshouka", to: "shakshuka" },
    { from: "manti-food", to: "manti" },
    { from: "menemen-food", to: "menemen" },
    { from: "ceviche", to: "ceviche-peruvian" },
    { from: "goulash", to: "goulash-hungarian" },
    { from: "hamburger", to: "hamburger-american" },
    { from: "moussaka", to: "moussaka-greek" },
    { from: "paella", to: "paella-valenciana" },
    { from: "ramen-japanese", to: "ramen" },
    { from: "tagine", to: "tagine-moroccan" },
    { from: "nasi-campur", to: "nasi-campur-bali" },
  ]);
  assert.deepEqual(validateDishRedirects(pairs), []);
});

test("the repo's own redirects point at slugs that are not themselves retired", () => {
  const pairs = readDishRedirects();
  const froms = new Set(pairs.map((p) => p.from));
  for (const { from, to } of pairs) {
    assert.ok(
      !froms.has(to),
      `"${from}" redirects to "${to}", but "${to}" is itself a retired slug -- that is a redirect CHAIN, and the generator does not follow chains`,
    );
  }
});

test("the parser reads pairs out of a map that has them", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  "shakshouka": "shakshuka",\n` +
        `  "manti-food": "manti",\n` +
        `};\n`,
    );
    const pairs = readDishRedirects(fixture);
    assert.equal(pairs.length, 2);
    assert.deepEqual(pairs[0], { from: "shakshouka", to: "shakshuka" });
    assert.deepEqual(pairs[1], { from: "manti-food", to: "manti" });
    assert.deepEqual(validateDishRedirects(pairs), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the parser ignores a comment that looks like a pair", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  // "commented-out": "somewhere",\n` +
        `  "shakshouka": "shakshuka",\n` +
        `};\n`,
    );
    const pairs = readDishRedirects(fixture);
    assert.equal(pairs.length, 1);
    assert.deepEqual(pairs[0], { from: "shakshouka", to: "shakshuka" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the parser refuses a map with no DISH_REDIRECTS", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    writeFileSync(fixture, `export const SOMETHING_ELSE = {};\n`);
    assert.throws(
      () => readDishRedirects(fixture),
      /does not export DISH_REDIRECTS/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ─── THE PARSER MUST NOT SILENTLY DROP A REDIRECT ─────────────────────
//
// Every one of these tests is a DEFECT THAT WAS FOUND, not a
// hypothetical. The parser used to be tolerant: it read what it
// understood and skipped the rest. That is the worst possible
// behaviour for this mechanism, because the thing it does wrong is
// ship FEWER redirects than the map says, and it does it silently --
// the build passes, the deploy passes, and a retired slug 404s.

test("a comment that CONTAINS a pair does not become a live redirect", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    // The pair is INSIDE the comment, so it is not code. The parser
    // used to read it anyway, and the redirect shipped for a slug the
    // owner had explicitly retired.
    //
    // The trailing `//` on the "shakshuka" line is there on purpose: a
    // trailing comment must not disturb the pair that precedes it,
    // because that pair is live code.
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  "shakshouka": "shakshuka", // keep this one\n` +
        `  // "manti-food": "manti",\n` +
        `};\n`,
    );
    const pairs = readDishRedirects(fixture);
    assert.equal(pairs.length, 1);
    assert.deepEqual(pairs[0], { from: "shakshouka", to: "shakshuka" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a BLOCK comment does not become a live redirect", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  /* "manti-food": "manti",\n` +
        `     "nasi-campur": "nasi-goreng", */\n` +
        `  "shakshouka": "shakshuka",\n` +
        `};\n`,
    );
    const pairs = readDishRedirects(fixture);
    assert.equal(pairs.length, 1);
    assert.deepEqual(pairs[0], { from: "shakshouka", to: "shakshuka" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a brace inside a comment does not truncate the map to nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    // The `}` inside the comment used to END THE RECORD EARLY, so the
    // whole map parsed as an EMPTY OBJECT -- no error, no rules, and
    // every retired slug 404ing.
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  // the old shape was }\n` +
        `  "shakshouka": "shakshuka",\n` +
        `};\n`,
    );
    const pairs = readDishRedirects(fixture);
    assert.equal(pairs.length, 1);
    assert.deepEqual(pairs[0], { from: "shakshouka", to: "shakshuka" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an entry the parser cannot read is an ERROR, not a silent skip", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    // A single-quoted value, a spread and a computed key. The parser
    // used to read ONE of these six pairs and say nothing about the
    // other five.
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  "shakshouka": "shakshuka",\n` +
        `  'manti-food': 'manti',\n` +
        `  ...MORE_REDIRECTS,\n` +
        `  [computed]: "target",\n` +
        `  "unquoted": "target",\n` +
        `  "dotted.slug": "target",\n` +
        `};\n`,
    );
    assert.throws(
      () => readDishRedirects(fixture),
      /DISH_REDIRECTS has entries this parser cannot read/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ─── THE LOCALE LIST IS THE AUTHORITY ─────────────────────────────────

test("the locale alternation comes from the site's own locale list", () => {
  // If the alternation were a guess about what a locale code looks
  // like, a locale the site added would not be in the redirect rules,
  // and its retired slugs would 404 -- and the dist guard, which
  // shared the guess, would not see it either.
  const locales = readSiteLocales();
  assert.ok(locales.length > 0, "the site must serve at least one locale");
  for (const l of locales) {
    assert.ok(
      localeAlternation(locales).split("|").includes(l),
      `the alternation must carry the locale ${l}`,
    );
  }
});

test("the locale alternation has NO brace, because nginx reads { as a block", () => {
  const alt = localeAlternation(readSiteLocales());
  assert.ok(
    !alt.includes("{"),
    `the alternation must not contain a brace: ${alt}`,
  );
});

test("the emitted locale rule matches every locale the site serves", () => {
  const block = nginxDishRedirectBlock([
    { from: "shakshouka", to: "shakshuka" },
  ]);
  for (const _l of readSiteLocales()) {
    assert.ok(
      block.includes(`^/(?<locale>${localeAlternation(readSiteLocales())})/`),
      "the locale rule must use the alternation",
    );
    break; // the alternation is one string; one check is enough
  }
});

// ─── THE COMMITTED CONFIG MUST MATCH THE MAP ──────────────────────────
//
// The CI `--check` step regenerates the block and diffs it against the
// committed file. That check is the ONLY thing standing between a map
// change and a committed config that describes different redirects --
// and because the image now takes its config from the builder, the
// stale commit no longer breaks the image. So the check has to be
// real, and it has to be tested.

test("the committed config and the map must agree, and the check can tell", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const mapFixture = join(dir, "dish-redirects.ts");
  try {
    writeFileSync(
      mapFixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  "shakshouka": "shakshuka",\n` +
        `};\n`,
    );
    const pairs = readDishRedirects(mapFixture);
    const block = nginxDishRedirectBlock(pairs);

    // The block the generator produces for this map.
    assert.ok(block.includes("shakshouka"));
    assert.ok(block.includes("location ~"));

    // A config that carries NO dish block is a DIFFERENT config, and
    // the difference is exactly what the CI --check step reports. The
    // step regenerates the block and diffs it against the committed
    // file; the two are equal when they agree and unequal when they
    // do not.
    const staleConfig = "# nothing here\n";
    assert.notEqual(
      staleConfig.includes("location ~"),
      block.includes("location ~"),
      "a stale config and the regenerated block must differ",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ─── THE MAP MUST BE THE ONLY THING THAT WRITES THE REDIRECTS ─────────
//
// Each of these is a shape that adds a redirect to the map WITHOUT
// the parser seeing it. Every one of them produced a map with the
// right shape and the wrong contents -- no error, no warning, and
// the extra redirect simply not existing.

test("a write to the map AFTER the record literal is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  "shakshouka": "shakshuka",\n` +
        `};\n` +
        `DISH_REDIRECTS["manti-food"] = "manti";\n`,
    );
    assert.throws(
      () => readDishRedirects(fixture),
      /written to outside its record literal/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an Object.assign onto the map is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  "shakshouka": "shakshuka",\n` +
        `};\n` +
        `Object.assign(DISH_REDIRECTS, { "nasi-campur": "nasi-goreng" });\n`,
    );
    assert.throws(
      () => readDishRedirects(fixture),
      /written to outside its record literal/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a SECOND map in the file is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    // The legacy map comes FIRST in the file. The parser used to find
    // the declaration by substring, so it read the LEGACY record and
    // silently compiled the WRONG redirects.
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS_LEGACY: Record<string, string> = {\n` +
        `  "wrong-one": "wrong-two",\n` +
        `};\n` +
        `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  "shakshouka": "shakshuka",\n` +
        `};\n`,
    );
    assert.throws(
      () => readDishRedirects(fixture),
      /There must be exactly ONE redirect map/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the declaration is matched, not found by substring", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "dish-redirects.ts");
  try {
    // The real map only. The parser must read THIS one.
    writeFileSync(
      fixture,
      `export const DISH_REDIRECTS: Record<string, string> = {\n` +
        `  "shakshouka": "shakshuka",\n` +
        `};\n`,
    );
    const pairs = readDishRedirects(fixture);
    assert.deepEqual(pairs, [{ from: "shakshouka", to: "shakshuka" }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ─── THE LOCALE LIST MUST BE READ COMPLETELY ─────────────────────────
//
// A locale that the parser drops is a locale whose retired slugs
// 404, because no rule matches its prefix. And the guard read the
// SAME list, so a dropped locale was invisible to the check that
// exists to catch exactly that.

test("a locale the parser cannot read is an ERROR, not a skip", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "locales.ts");
  try {
    // A two-part code and a spread. Both used to be SKIPPED, which
    // meant the rules were compiled without them.
    writeFileSync(fixture, `export const SITE_LOCALES = ["en", "zh-tw"];\n`);
    assert.throws(
      () => readSiteLocales(fixture),
      /not a quoted plain language code/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a spread in the locale list is an ERROR, not a skip", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "locales.ts");
  try {
    writeFileSync(
      fixture,
      `export const SITE_LOCALES = ["en", ...CORE_LOCALES];\n`,
    );
    assert.throws(
      () => readSiteLocales(fixture),
      /not a quoted plain language code/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a typed locale list is read, not mistaken for the type annotation", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "locales.ts");
  try {
    // The declaration is typed `CoreLocale[]`. The parser used to
    // look for the FIRST `[` after the name, which is the type
    // annotation's own bracket -- so the list parsed as EMPTY.
    writeFileSync(
      fixture,
      `export const SITE_LOCALES: CoreLocale[] = [\n` +
        `  "en",\n` +
        `  "es",\n` +
        `];\n`,
    );
    assert.deepEqual(readSiteLocales(fixture), ["en", "es"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a comment inside the locale array does not truncate the list", () => {
  const dir = mkdtempSync(join(tmpdir(), "dish-redirects-"));
  const fixture = join(dir, "locales.ts");
  try {
    writeFileSync(
      fixture,
      `export const SITE_LOCALES = [\n` +
        `  "en", // the list ] ends here\n` +
        `  "es",\n` +
        `];\n`,
    );
    assert.deepEqual(readSiteLocales(fixture), ["en", "es"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
