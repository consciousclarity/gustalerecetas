#!/usr/bin/env node
/**
 * THE DISH REDIRECTS, checked against the BUILT SITE.
 *
 * WHY THIS EXISTS
 * ---------------
 * The generator's rules are about the MAP: one hop, no self-redirect,
 * a valid slug shape. They say nothing about whether the pages exist.
 *
 * And that is the part that actually loses a reader:
 *
 *   - if the TARGET has no page, the redirect sends the reader to a
 *     404. A 301 to a 404 is worse than no redirect at all, because
 *     it tells the search engine the real page is gone too.
 *   - if the SOURCE still has a page, the redirect SHADOWS it. The
 *     reader lands on the new slug and the old content is still
 *     there, being served, but unreachable -- and the merge and the
 *     redirect were not applied together.
 *
 * Both are the same mistake seen from two sides: the redirect and the
 * data change that retires the slug were not applied in the same
 * commit. So the check is that they WERE.
 *
 * HOW IT WORKS
 * ------------
 * It looks at the built site -- the `dist` directory the Astro build
 * produces -- and checks, for every pair in the map:
 *
 *   1. the target HAS a page (in some locale);
 *   2. the source has NO page (in ANY locale).
 *
 * THE BUILD DIRECTORY IS AN ARGUMENT, so this runs against whatever
 * was actually built, not against a source tree that might not match.
 *
 * Usage:
 *   node apps/web/scripts/check-dish-redirects-dist.mjs <dist-dir>
 *
 * Exits non-zero and prints every problem it finds.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import {
  localeAlternation,
  readDishRedirects,
  readSiteLocales,
  validateDishRedirects,
} from "./generate-redirect-rules.mjs";

const distDir = process.argv[2];

if (!distDir) {
  console.error("usage: node check-dish-redirects-dist.mjs <dist-dir>");
  process.exit(2);
}

if (!existsSync(distDir)) {
  console.error(`FAILED: the built site is not there: ${distDir}`);
  process.exit(1);
}

const pairs = readDishRedirects();

/**
 * Every page the build produced, as paths relative to the dist root.
 *
 * The set is collected once, because a build has thousands of files
 * and the check asks about a handful of paths.
 */
const pages = new Set();

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full);
    } else {
      pages.add(relative(distDir, full).split("\\").join("/"));
    }
  }
}
walk(distDir);

const pageCount = pages.size;

/**
 * Is this actually a BUILT SITE?
 *
 * The guard runs against `dist/`, and it has to be able to tell the
 * difference between "the build produced no pages" and "the build
 * produced pages and none of them is a dish". Those are very different
 * facts, and only the second one is a redirect problem.
 *
 * So the build is checked for the things a real Astro build always
 * has:
 *
 *   - an index page at the root;
 *   - the dishes directory, with at least one dish in it.
 *
 * A build with neither is not a site the redirects can be right about,
 * whatever the map says.
 */
function sanityCheckTheBuild(dir) {
  const problems = [];

  const indexHtml = join(dir, "index.html");
  if (!existsSync(indexHtml)) {
    problems.push(
      `there is no index.html at the root of the build (${indexHtml})`,
    );
  }

  const dishesDir = join(dir, "dishes");
  if (!existsSync(dishesDir)) {
    problems.push(`there is no dishes/ directory in the build (${dishesDir})`);
  } else {
    const dishes = readdirSync(dishesDir).filter((e) =>
      statSync(join(dishesDir, e)).isDirectory(),
    );
    if (dishes.length === 0) {
      problems.push(
        "the dishes/ directory is empty -- the build produced no dish pages",
      );
    }
  }

  return problems;
}

// THE EMPTY MAP IS A LEGITIMATE STATE, BUT IT MUST NOT BE A VACUOUS
// PASS.
//
// The map ships empty -- the mechanism is installed before any merge,
// so that a merge can never happen before the redirect exists. That
// state has to build, so the check has to pass there.
//
// But "the map is empty" is not the same as "there was nothing to
// check". If the BUILD itself is broken -- an empty dist, a dist with
// no pages in it -- then an empty map would report success while
// checking nothing at all. The check would pass on a site that has no
// pages, which is not a site the redirects can be right about.
//
// So the build is sanity-checked FIRST, and the empty-map case is only
// allowed to pass when the build is a real one.
const sanity = sanityCheckTheBuild(distDir);
if (sanity.length > 0) {
  console.error(`FAILED: the built site at ${distDir} is not a usable build:`);
  for (const s of sanity) console.error(`  - ${s}`);
  process.exit(1);
}

if (pairs.length === 0) {
  // Nothing is retired yet, so there is nothing to check. This is NOT
  // a skip: it is the state the mechanism ships in, and the build must
  // pass in that state -- and the build has just been proved to be a
  // real one, so the pass is not vacuous.
  console.log(
    "no dish slug is retired yet -- nothing to check against the built site " +
      `(the build itself is sound: ${pageCount} page(s)).`,
  );
  process.exit(0);
}

// THE MAP ITSELF MUST BE VALID.
const errors = validateDishRedirects(pairs);
if (errors.length > 0) {
  console.error("the dish redirect map is invalid:");
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

/**
 * Does this dish have a page in the built site?
 *
 * A dish page is built at `dishes/<slug>/index.html` (the locale-less
 * English one) and at `<locale>/dishes/<slug>/index.html` for every
 * other locale.
 *
 * The locale prefix is matched with the SAME alternation the nginx
 * rules use -- built from the site's own locale list.
 *
 * It used to be a two-letter guess, `[a-z]{2}`, and that was a trap:
 * the guard's pattern and the redirect rule's pattern failed the SAME
 * way for a locale they did not match, so a retired slug in a
 * three-letter locale would be served as a live page AND its redirect
 * would not fire -- and the guard, which is what is supposed to catch
 * exactly that, would have reported nothing wrong.
 *
 * Reading the locale list means the guard and the rules can never
 * disagree about which locales exist.
 */
const LOCALE_ALTERNATION = localeAlternation(readSiteLocales());

function dishPages(slug) {
  const found = [];
  for (const page of pages) {
    const m = new RegExp(
      `^(?:(${LOCALE_ALTERNATION})/)?dishes/([^/]+)/(?:index\\.html)?$`,
    ).exec(page);
    if (m && m[2] === slug) {
      found.push({ locale: m[1] ?? null, page });
    }
  }
  return found;
}

let failures = 0;

for (const { from, to } of pairs) {
  const targetPages = dishPages(to);
  const sourcePages = dishPages(from);

  // RULE 3: THE TARGET MUST HAVE A PAGE.
  if (targetPages.length === 0) {
    console.error(
      `FAILED: "${from}" redirects to "${to}", but "${to}" has NO page in the built site. ` +
        `A 301 to a 404 loses the reader and tells the search engine the real page is gone.`,
    );
    failures++;
  }

  // RULE 4: THE SOURCE MUST NOT STILL HAVE A PAGE.
  if (sourcePages.length > 0) {
    console.error(
      `FAILED: "${from}" is redirected, but it STILL has ${sourcePages.length} page(s) in the built site ` +
        `(${sourcePages.map((p) => p.page).join(", ")}). The redirect would shadow it -- ` +
        `so the merge and the redirect were not applied together.`,
    );
    failures++;
  }
}

if (failures > 0) {
  console.error(
    `=== ${failures} dish redirect problem(s) against the built site ===`,
  );
  process.exit(1);
}

console.log(
  `all ${pairs.length} dish redirect(s) agree with the built site: ` +
    `the targets have pages and the retired slugs do not.`,
);
