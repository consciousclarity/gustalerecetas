#!/usr/bin/env node
/**
 * Generate the per-locale sitemaps and the sitemap index.
 *
 * ADR-003: "**Sitemap** — **Per-locale** sitemap, referenced from
 * `sitemap.xml` by index."
 *
 * The output is:
 *
 *     sitemap.xml          the index, listing one sitemap per locale
 *     sitemap-en.xml       the English URLs
 *     sitemap-es.xml       the Spanish URLs
 *     ...
 *
 * The URLs are read from the built dist/ directory, so the sitemap lists
 * exactly the pages that exist — no 404s in a sitemap, which is the
 * whole point of generating it from the build output rather than from
 * the database.
 *
 * Each locale's sitemap lists that locale's pages, and every dish entry
 * carries the `xhtml:link` alternates for the other locales, so a
 * search engine that reads them learns the whole locale set from one
 * entry.
 *
 * WHY NODE AND NOT PYTHON: this runs inside the web Docker image
 * (`node:22-slim`), which has no Python. The Python version failed the
 * build with ENOENT.
 *
 * Output: <dist>/sitemap.xml
 *         <dist>/sitemap-<locale>.xml
 */

import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// The locales that get a sitemap. English is the base, at the root.
const LOCALES = ["en", "es", "de", "fr", "pt", "id", "zh", "ja", "ar", "hi"];

/**
 * The pages that are not dish pages, per locale. The homepage and the
 * dish list are in every locale.
 *
 * `/recipes` and `/ingredients` are here because one build serves
 * everything now. They used to be absent from the sitemap because the
 * geo build stripped them and the recipes build's sitemap was a
 * separate document on a separate host.
 *
 * The trailing slash is NOT part of these paths, and that is
 * deliberate: nginx 301s `/recipes/` to `/recipes` (one hop, query
 * preserved), so the slash form is a redirect. A sitemap that lists a
 * redirected URL sends a crawler at the redirect instead of at the
 * page, and the canonical the page declares would disagree with the
 * sitemap. One form, the one the server serves with 200.
 *
 * The RECIPES INDEX is listed even while it is empty, because the
 * empty state is a real page with a real URL and a reader can reach
 * it from the navigation. (The page itself carries `noindex` while
 * the collection is empty, and the sitemap and the page agree -- a
 * page that says "do not index me" is not listed once it has content
 * either, until the build that has content says otherwise.)
 *
 * WP-C3 ADDED TWO PAGES HERE.
 *
 * `/atlas` is the map, the filter rail and the place panel -- the page
 * the whole Atlas section points at. `/places` is its list view.
 *
 * Both are listed because both are pages the site serves and a reader
 * reaches from the navigation. A page the site serves but does not
 * list in the sitemap is a page the crawler has to find by accident.
 *
 * The RETIRED routes are not listed: `/map` and `/regions` are
 * redirects now, and a sitemap that lists a redirected URL points a
 * crawler at the redirect instead of at the page.
 */
const SHARED_PAGES = [
  "",
  "dishes",
  "recipes",
  "ingredients",
  "atlas",
  "places",
  // WP-C4: the source index. Journey 4's last leg needs a home, and a
  // page nobody can reach from a sitemap is a page nobody finds.
  "sources",
];

/**
 * The origin the sitemap's URLs are built on.
 *
 * ONE SITE. Every variant's sitemap points at `https://gustale.com`.
 *
 * It used to be `https://gustale.recipes` for the recipes variant,
 * because that was the recipes property's origin. That host is now a
 * 301, and a sitemap that lists redirected URLs is a sitemap that
 * points a crawler at the wrong place.
 *
 * The staging origin is the exception, and it is the RIGHT exception:
 * a staging sitemap must point at the staging host, not at production,
 * or it advertises the production URLs for a site that is not
 * production.
 */
function siteOrigin(domain) {
  if (domain === "staging") return "https://staging.gustale.com";
  return "https://gustale.com";
}

function localePrefix(locale) {
  // English is at the root; the others are prefixed.
  return locale === "en" ? "" : `/${locale}`;
}

/**
 * The build date, as a W3C date (YYYY-MM-DD), or null when it is not
 * known.
 *
 * A sitemap's <lastmod> must be a date the search engine can compare
 * against the page's real modification time, so it has to be a plain
 * calendar date -- no time, no timezone offset. The spec allows the
 * full W3C datetime form, but a date alone is what the other sitemaps
 * in the wild carry and it is unambiguous.
 *
 * THE VALUE IS VALIDATED rather than trusted. A build arg is a string
 * that arrived from outside this file, and a malformed date in the
 * sitemap is worse than no date at all: a crawler that cannot parse
 * it may discard the entry, and we would never know, because the file
 * would still look correct.
 *
 * A date like 2026-02-30 parses in JavaScript (it rolls over to
 * 2 March), so the round-trip has to be checked.
 *
 * A MISSING date is not an error here. The generator returns null, and
 * the caller OMITS the <lastmod> entirely -- which is what the locale
 * sitemaps used to do, and which is honest: no date is better than a
 * false one. A build that knows its commit date passes it in (the
 * BUILD_DATE build arg, the commit date of the commit being built) and
 * gets a real <lastmod>.
 *
 * A MALFORMED date IS an error. It means somebody passed something
 * that looks like a date but is not, and shipping it would put a
 * value in the sitemap that no reader can trust.
 */
function resolveBuildDate(raw) {
  const value = String(raw ?? "").trim();

  // No date, or the placeholder the Dockerfile carries when the build
  // did not supply one.
  if (!value || value === "unknown") return null;

  // Accept YYYY-MM-DD, and the first 10 characters of a full ISO
  // timestamp (which is what `git log --date=short` and most CI
  // variables hand over).
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]|$)/.exec(value);
  if (!match) {
    throw new Error(
      `[sitemap] the build date "${value}" is not a YYYY-MM-DD date. ` +
        "The BUILD_DATE build arg must be the commit date of the commit " +
        "being built, as YYYY-MM-DD.",
    );
  }

  // A value that LOOKS like a full timestamp must BE one. Truncating
  // "2026-11-17T25:99" to its date part would accept a timestamp that
  // is not a timestamp at all -- and the same truncation would hide a
  // typo'd time in a value that came from somewhere else.
  if (/[T ]/.test(value)) {
    const timestamp = new Date(value);
    if (Number.isNaN(timestamp.getTime())) {
      throw new Error(
        `[sitemap] the build date "${value}" is not a valid timestamp. ` +
          "The BUILD_DATE build arg must be the commit date of the commit " +
          "being built, as YYYY-MM-DD.",
      );
    }
  }

  const [, year, month, day] = match;
  const parsed = new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(
      `[sitemap] the build date "${value}" is not a real date. ` +
        "The BUILD_DATE build arg must be the commit date of the commit " +
        "being built, as YYYY-MM-DD.",
    );
  }

  // A date like 2026-02-30 parses in JavaScript (it rolls over to
  // March 2), so the round-trip has to be checked.
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(month) ||
    parsed.getUTCDate() !== Number(day)
  ) {
    throw new Error(
      `[sitemap] the build date "${value}" is not a real date. ` +
        "The BUILD_DATE build arg must be the commit date of the commit " +
        "being built, as YYYY-MM-DD.",
    );
  }

  return `${year}-${month}-${day}`;
}

/** The XML-escaped form of a URL for a <loc> element. */
function esc(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * The dish slugs that exist in the build.
 *
 * The geo build flattens dist/dishes/<slug>/index.html to
 * dist/dishes/<slug>.html; the recipes build keeps the nested form.
 * Both are handled here.
 */
async function collectDishSlugs(dist) {
  const slugs = new Set();
  const dishes = join(dist, "dishes");
  let entries;
  try {
    entries = await readdir(dishes, { withFileTypes: true });
  } catch {
    return [];
  }
  // "dishes/new" is the ROUTE for the "add a dish" form, not a dish.
  // It is a real page in the build output, so a naive directory scan
  // counted it — and the sitemap then listed a form URL as if it were
  // a dish page. These are the reserved routes under /dishes/.
  const RESERVED = new Set(["new", "edit", "create", "search"]);
  // The FILTER-KIND parents are not dishes either. WP-01b added the
  // static filtered pages at /dishes/<kind>/<slug>/ (region, category,
  // technique), so the build output now contains:
  //
  //   dishes/category/indonesian-cuisine/index.html
  //   dishes/region/indonesia/index.html
  //   dishes/technique/curry/index.html
  //
  // and a naive scan of dist/dishes/ saw "category", "region" and
  // "technique" as dish slugs. The sitemap then listed three URLs
  // that 404:
  //
  //   /dishes/category   /dishes/region   /dishes/technique
  //
  // Hardcoding those three names would fix it today and break again
  // the next time a filter kind is added. So they are detected
  // STRUCTURALLY instead: a dish directory contains its own
  // index.html, while a filter-kind parent contains only
  // subdirectories. That is a property of the build output, not a
  // duplicate of the route table, so it cannot go stale.
  const isFilterKindParent = async (name) => {
    const dir = join(dishes, name);
    let children;
    try {
      children = await readdir(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    if (children.length === 0) return false;
    // It has its own page -> it is a dish (or a reserved route).
    if (children.some((c) => c.isFile() && c.name === "index.html")) {
      return false;
    }
    // It has only subdirectories -> it is a filter-kind parent.
    return children.every((c) => c.isDirectory());
  };

  const isReserved = async (name) => {
    if (RESERVED.has(name)) return true;
    return isFilterKindParent(name);
  };

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!(await isReserved(entry.name))) slugs.add(entry.name);
    } else if (entry.name.endsWith(".html") && entry.name !== "index.html") {
      // Node's Dirent has no `.stem` — that is Python's pathlib API.
      // Strip the extension by hand.
      const slug = entry.name.slice(0, -".html".length);
      if (!RESERVED.has(slug)) slugs.add(slug);
    }
  }
  return [...slugs].sort();
}

/**
 * Does this built page link to at least one dish?
 *
 * THE TEST IS "LINKS TO A DISH", not "mentions the word dish".
 *
 * A family page with no dishes behind it still renders — it carries the
 * explanation of what the family is and the invitation to map more
 * dishes. It mentions dishes in prose. What it does NOT do is link to
 * one, because there is none to link to.
 *
 * So the test counts the anchors whose href points at a real dish page.
 * A page with zero such anchors has nothing behind it, and:
 *
 *   - it is NOT listed in the sitemap;
 *   - it is marked noindex, so it is not indexed either.
 *
 * The two decisions come from ONE test, so the sitemap and the robots
 * meta can never disagree about which pages have content.
 *
 * WHY IT READS THE HTML AND NOT THE DATABASE: the sitemap is generated
 * from the build output so that it lists exactly the pages that exist.
 * A page that failed to build is not in the dist, and therefore not in
 * the sitemap — no 404 in a sitemap. Reading the same HTML the crawler
 * will read keeps that guarantee for the content test as well.
 */
async function pageLinksToDish(htmlPath) {
  let html;
  try {
    html = await readFile(htmlPath, "utf-8");
  } catch {
    return false;
  }
  // The anchors are what matter. A dish link is href="/dishes/<slug>".
  // The hreflang alternates also contain "/dishes/", but they point at
  // the SAME dish in another locale, so they are excluded by requiring
  // the anchor to start the attribute.
  //
  // "/dishes/new" IS NOT A DISH. It is the link to the "add a dish"
  // form, and EVERY family page carries it — the invitation to map
  // more dishes to the family. Counting it made all 152 families look
  // content-bearing, so the sitemap listed all of them and the 109
  // empty ones were indexed anyway. That is exactly the defect the
  // data-derived sitemap was written to close, so the form link is
  // excluded explicitly.
  const dishAnchors = html.match(/<a\s[^>]*href="\/dishes\/[^"]+"/g);
  if (!Array.isArray(dishAnchors)) return false;
  return dishAnchors.some(
    (anchor) => !/href="\/dishes\/(new|edit|create|search)"/.test(anchor),
  );
}

/**
 * The family and lineage slugs that have content behind them.
 *
 * A "content-bearing" page is one that links to at least one dish.
 * The rest are omitted from the sitemap and marked noindex.
 *
 * The page's HTML is found the same way the dish slugs are: the geo
 * build keeps the nested dist/<section>/<slug>/index.html form, and the
 * recipes build flattens to dist/<section>/<slug>.html.
 */
async function collectContentBearingSlugs(dist, section) {
  const dir = join(dist, section);
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return { withDishes: [], withoutDishes: [] };
  }

  const withDishes = [];
  const withoutDishes = [];
  for (const entry of entries) {
    // The section's own index page (dist/<section>/index.html) is not a
    // slug. It is a directory in the geo build and a file in the
    // recipes build, and neither is a page that belongs in the
    // sitemap under a slug.
    if (entry.isDirectory() && entry.name === "index.html") continue;
    if (!entry.isDirectory() && entry.name === "index.html") continue;
    if (!entry.isDirectory() && !entry.name.endsWith(".html")) continue;

    const slug = entry.isDirectory()
      ? entry.name
      : entry.name.slice(0, -".html".length);
    const htmlPath = entry.isDirectory()
      ? join(dir, entry.name, "index.html")
      : join(dir, entry.name);

    const hasDishes = await pageLinksToDish(htmlPath);
    if (hasDishes) withDishes.push(slug);
    else withoutDishes.push(slug);
  }
  return {
    withDishes: withDishes.sort(),
    withoutDishes: withoutDishes.sort(),
  };
}

/**
 * Whether a built HTML file carries `<meta name="robots" content="noindex...">`.
 * Used so untranslated (English-fallback) locale dish pages stay out of both
 * their locale's sitemap and every `xhtml:link` hreflang set.
 */
async function isDishLocaleIndexable(dist, locale, slug) {
  if (locale === "en") return true;
  const candidates = [
    join(dist, locale, "dishes", slug, "index.html"),
    join(dist, locale, "dishes", `${slug}.html`),
  ];
  for (const p of candidates) {
    try {
      const html = await readFile(p, "utf-8");
      return !/<meta\s+[^>]*name="robots"[^>]*content="[^"]*noindex/i.test(
        html,
      );
    } catch {
      // Try next path shape.
    }
  }
  return false;
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };

  const dist = getArg("dist", "apps/web/dist");
  const domain = getArg("domain", "recipes");
  const requested = getArg("locales", LOCALES.join(","))
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);

  // The build date -- the date the content was last changed.
  //
  // It is the COMMIT date of the commit being built, not the wall
  // clock. Two reasons, and the second is the important one:
  //
  //   1. The wall clock makes the sitemap change on every rebuild, even
  //      when the content did not. A search engine is told "this page
  //      changed today" when it did not, and a site that says that
  //      every day is a site whose lastmod is worth nothing.
  //
  //   2. The commit date is the truth about the CONTENT. A dish page
  //      that was edited in the commit of 3 November was last changed on
  //      3 November, no matter which day the image was built.
  //
  // It arrives as the BUILD_DATE build arg (see apps/web/Dockerfile),
  // computed by whoever ran the build, because the build container has
  // no git and could not work it out for itself.
  //
  // It can be null, when the build did not supply one -- and then the
  // <lastmod> is OMITTED rather than filled with a guess. An omitted
  // <lastmod> is valid sitemap and is honest; a wrong one is neither.
  const buildDate = resolveBuildDate(
    getArg("build-date", process.env.BUILD_DATE),
  );

  // The <lastmod> element, or the empty string when there is no date.
  const lastmod = buildDate ? `\n    <lastmod>${buildDate}</lastmod>` : "";

  const origin = siteOrigin(domain);
  const slugs = await collectDishSlugs(dist);

  // The families and the THREADS, split by whether they have a dish
  // behind them.
  //
  // THE SITEMAP IS GENERATED FROM THE DATA, so a page enters it as soon
  // as it has a dish mapped to it — there is no list of slugs to keep
  // in step with the database. The next build after a dish is mapped
  // picks it up.
  const families = await collectContentBearingSlugs(dist, "family");
  // The route pages: /lineages/<slug>, then /history/<slug>, now
  // /routes/<slug> (2026-12-24). The directory in the build output is
  // the page directory, so it is "routes" now.
  const lineages = await collectContentBearingSlugs(dist, "routes");
  // WP-C4: the SOURCE pages (Journey 4's last leg). A source page is
  // identified by its UUID, not by a slug, so it cannot go through
  // `collectContentBearingSlugs` — that helper derives a slug from the
  // directory name, and the directory name IS the UUID. That is
  // exactly what the URL needs, so the helper's output is used
  // directly.
  const sources = await collectContentBearingSlugs(dist, "sources");
  // The INGREDIENTS and the RECIPES.
  //
  // One build serves everything now, so these are pages this site
  // serves -- and a page the site serves but does not list in the
  // sitemap is a page the crawler has to find by accident.
  //
  // The same content-bearing rule applies: an ingredient page with
  // dishes behind it is listed, and one without is omitted (and is
  // marked noindex by the build).
  const ingredients = await collectContentBearingSlugs(dist, "ingredients");
  const recipes = await collectContentBearingSlugs(dist, "recipes");

  // THE PLACES (WP-C3).
  //
  // The place pages moved from /place/:slug to /places/:slug when the
  // atlas grew, and they are listed like the other content-bearing
  // pages: a place page that links to at least one dish is listed, and
  // one without is omitted (and is marked noindex by the build).
  //
  // A place with no dishes has no page at all -- the build does not
  // generate it -- so the sitemap cannot list a place page that does
  // not exist. The collection rule below and the page generation are
  // the same rule.
  const places = await collectContentBearingSlugs(dist, "places");

  // The locale pages are only built for the geo domain for now, and
  // the sitemap must not list URLs that 404.
  const locales = domain === "geo" ? requested : ["en"];

  console.log(`[sitemap] domain=${domain} origin=${origin}`);
  console.log(`[sitemap] ${slugs.length} dishes, ${locales.join(", ")}`);
  console.log(
    `[sitemap] families: ${families.withDishes.length} with dishes, ` +
      `${families.withoutDishes.length} without (omitted)`,
  );
  console.log(
    `[sitemap] threads: ${lineages.withDishes.length} with dishes, ` +
      `${lineages.withoutDishes.length} without (omitted)`,
  );
  console.log(
    `[sitemap] ingredients: ${ingredients.withDishes.length} with dishes, ` +
      `${ingredients.withoutDishes.length} without (omitted)`,
  );
  console.log(
    `[sitemap] recipes: ${recipes.withDishes.length} with dishes, ` +
      `${recipes.withoutDishes.length} without (omitted)`,
  );
  console.log(
    `[sitemap] places: ${places.withDishes.length} with dishes, ` +
      `${places.withoutDishes.length} without (omitted)`,
  );
  console.log(
    `[sitemap] sources: ${sources.withDishes.length} with dishes, ` +
      `${sources.withoutDishes.length} without (omitted)`,
  );

  const hasExplorePage = await access(join(dist, "explore", "index.html"))
    .then(() => true)
    .catch(() => false);

  // Determine which locales have an indexable (translated, non-noindex) dish
  // page for each slug so untranslated pages leave the sitemap and hreflang.
  const indexableLocalesBySlug = new Map();
  for (const slug of slugs) {
    const kept = [];
    for (const l of locales) {
      if (await isDishLocaleIndexable(dist, l, slug)) {
        kept.push(l);
      }
    }
    indexableLocalesBySlug.set(slug, kept);
  }

  for (const locale of locales) {
    const prefix = localePrefix(locale);
    const urls = [];

    // The shared pages.
    for (const page of SHARED_PAGES) {
      const path = page ? `${prefix}/${page}` : `${prefix}/`;
      urls.push(
        `  <url>\n    <loc>${esc(origin + path)}</loc>${lastmod}\n  </url>`,
      );
    }

    // Root-only interactive Atlas Explorer (`/explore`), listed only when
    // built in `dist/explore/index.html` so the sitemap never emits a 404.
    if (locale === "en" && hasExplorePage) {
      urls.push(
        `  <url>\n    <loc>${esc(`${origin}/explore`)}</loc>${lastmod}\n  </url>`,
      );
    }

    // The dishes. Only indexable (translated) locale pages are listed, and
    // each entry carries alternates only for indexable locales + x-default.
    for (const slug of slugs) {
      const dishLocales = indexableLocalesBySlug.get(slug) ?? ["en"];
      if (!dishLocales.includes(locale)) continue;
      const links = [];
      for (const l of dishLocales) {
        links.push(
          `    <xhtml:link rel="alternate" hreflang="${l}" href="${esc(
            `${origin}${localePrefix(l)}/dishes/${slug}`,
          )}" />`,
        );
      }
      links.push(
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(
          `${origin}/dishes/${slug}`,
        )}" />`,
      );
      urls.push(
        `  <url>\n    <loc>${esc(
          `${origin}${prefix}/dishes/${slug}`,
        )}</loc>${lastmod}\n${links.join("\n")}\n  </url>`,
      );
    }

    // The families and the threads that have a dish behind them.
    //
    // These carry the alternates too, so a search engine that reads one
    // of them learns the whole locale set.
    //
    // The families and the threads are NOT locale-scoped in the build
    // yet — only the English pages are built for them — so they are
    // listed under the English prefix only. Listing a locale URL that
    // was never built would put a 404 in a sitemap, which is the one
    // thing this generator exists to prevent.
    for (const [section, group] of [
      ["family", families],
      ["routes", lineages],
    ]) {
      for (const slug of group.withDishes) {
        const links = [];
        for (const l of locales) {
          links.push(
            `    <xhtml:link rel="alternate" hreflang="${l}" href="${esc(
              `${origin}${localePrefix(l)}/${section}/${slug}`,
            )}" />`,
          );
        }
        links.push(
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(
            `${origin}/${section}/${slug}`,
          )}" />`,
        );
        urls.push(
          `  <url>\n    <loc>${esc(
            `${origin}/${section}/${slug}`,
          )}</loc>${lastmod}\n${links.join("\n")}\n  </url>`,
        );
      }
    }

    // The INGREDIENT and RECIPE pages that have content behind them.
    //
    // They are listed under the English prefix only, like the
    // families and the threads: only the English pages are built for
    // them, and listing a locale URL that was never built would put a
    // 404 in a sitemap.
    for (const [section, group] of [
      ["ingredients", ingredients],
      ["recipes", recipes],
      ["places", places],
      ["sources", sources],
    ]) {
      for (const slug of group.withDishes) {
        const links = [];
        for (const l of locales) {
          links.push(
            `    <xhtml:link rel="alternate" hreflang="${l}" href="${esc(
              `${origin}${localePrefix(l)}/${section}/${slug}`,
            )}" />`,
          );
        }
        links.push(
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(
            `${origin}/${section}/${slug}`,
          )}" />`,
        );
        urls.push(
          `  <url>\n    <loc>${esc(
            `${origin}/${section}/${slug}`,
          )}</loc>${lastmod}\n${links.join("\n")}\n  </url>`,
        );
      }
    }

    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" ' +
      'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
      `${urls.join("\n")}\n</urlset>\n`;
    await writeFile(join(dist, `sitemap-${locale}.xml`), xml, "utf-8");
    console.log(`[sitemap] wrote sitemap-${locale}.xml (${urls.length} urls)`);
  }

  // The index.
  //
  // The index's lastmod is the build date, like every entry in the
  // locale sitemaps. It used to be a hardcoded constant -- a date
  // from late October 2026 -- which was a day the file's own history
  // had moved on from: the index claimed to have last changed on a
  // day that had nothing to do with when the sitemaps it pointed at
  // were actually generated.
  const index = locales
    .map(
      (l) =>
        `  <sitemap>\n    <loc>${esc(
          `${origin}/sitemap-${l}.xml`,
        )}</loc>${lastmod}\n  </sitemap>`,
    )
    .join("\n");
  const indexXml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `${index}\n</sitemapindex>\n`;
  await writeFile(join(dist, "sitemap.xml"), indexXml, "utf-8");
  console.log(`[sitemap] wrote sitemap.xml (${locales.length} sitemaps)`);

  // The robots.txt points at the index, so a crawler finds the locale
  // sitemaps without guessing.
  //
  // It is WRITTEN here, not merely amended. The previous version only
  // appended a Sitemap: line to an existing robots.txt, and caught the
  // "no such file" case with an empty catch block — so when there was
  // no robots.txt, nothing happened and the site shipped WITHOUT one.
  // A missing robots.txt on a public site is not a neutral absence:
  // the 404 page was served in its place, so a crawler read a page of
  // HTML where it expected rules, and never found the sitemap pointer.
  //
  // It is written here rather than in apps/web/public/ because there is
  // ONE web app and TWO builds (geo and recipes), and the two
  // properties have different authoring surfaces to disallow.
  const robotsPath = join(dist, "robots.txt");
  const disallowed =
    domain === "geo"
      ? ["/admin", "/login", "/api/"]
      : [
          "/dishes/new",
          "/dishes/*/edit",
          "/admin",
          "/login",
          "/api/",
          "/ingredients",
        ];

  // A STAGING site disallows EVERYTHING.
  //
  // Staging is a copy of the site, built from a branch, and some of
  // it may be broken by definition -- it is where you SEE the
  // breakage. A crawler that indexes it competes with production in
  // the search results, and a sitemap pointing at it invites exactly
  // that.
  //
  // The noindex RESPONSE HEADER (set by Caddy) is the primary
  // signal; this is the belt to that braces, because some crawlers
  // read robots.txt and ignore headers.
  const isStaging = domain === "staging";

  const robots = isStaging
    ? [
        "# Gustale — STAGING (staging.gustale.com)",
        "#",
        "# This is the staging environment. It is a copy of the site",
        "# built from a branch, and some of it may be broken by",
        "# definition -- it is where breakage is seen before it goes",
        "# to production.",
        "#",
        "# Nothing here should be indexed. Everything is disallowed.",
        "",
        "User-agent: *",
        "Disallow: /",
        "",
      ].join("\n")
    : [
        `# Gustale — ${domain === "geo" ? "Atlas (gustale.com)" : "Recipes (gustale.recipes)"}`,
        "#",
        "# The archive is public and meant to be read and indexed. The",
        "# authoring surfaces are not: they are behind an account, and a",
        "# crawler that submits them wastes the site's crawl budget on",
        "# forms that always answer the same way.",
        "",
        "User-agent: *",
        "Allow: /",
        ...disallowed.map((path) => `Disallow: ${path}`),
        "",
        "# Sitemap: the index, which points at one sitemap per locale.",
        `Sitemap: ${origin}/sitemap.xml`,
        "",
      ].join("\n");

  await writeFile(robotsPath, robots, "utf-8");
  console.log(
    isStaging
      ? "[sitemap] wrote robots.txt (staging: everything disallowed)"
      : `[sitemap] wrote robots.txt (${disallowed.length} disallowed paths)`,
  );
}

main().catch((err) => {
  console.error("[sitemap] FAILED:", err);
  process.exit(1);
});
