#!/usr/bin/env node
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
/**
 * PR 1 — the axe accessibility gate.
 *
 * WHY THIS EXISTS
 * ---------------
 * The Startpage redesign found three WCAG 2.2 violations that had been
 * shipping to production for months and that no existing check caught:
 *
 *   - SC 2.5.8 Target Size (Minimum): the header search submit button
 *     was 22x14px, on every page of the site.
 *   - SC 2.5.8 again: the "Sign in" button was partially obscured by
 *     the overflowing primary nav on every page.
 *   - SC 2.4.7 Focus Visible: seven form controls had `outline: none`
 *     and no replacement, so a keyboard user saw nothing at all.
 *
 * A gate is the only thing that stops the same class of defect from
 * coming back in the six PRs that follow. This script runs axe-core
 * against the BUILT site (not the live one) and fails the build on any
 * violation of the rules this repo claims to meet.
 *
 * WHAT IT RUNS AGAINST
 * --------------------
 * The built `apps/web/dist/` served over a local static server. It
 * does NOT hit production: CI must be reproducible, and the production
 * site is one merge behind by definition. Use BASE_URL to point it
 * somewhere else (the live site, a preview deploy).
 *
 * WHAT IT FAILS ON
 * ----------------
 * Only the rules this repo has committed to holding:
 *   - wcag2a, wcag2aa  (WCAG 2.0/2.1 Level A + AA)
 *   - wcag21a, wcag21aa
 *   - wcag22aa         (SC 2.5.8 Target Size, SC 2.4.11 Focus Not Obscured)
 *   - best-practice    (the landmark structure rules)
 *
 * `target-size` is enabled explicitly: it is a WCAG 2.2 AA rule and
 * axe gates some 2.2 rules behind a flag.
 *
 * EXCLUSIONS
 * ----------
 * Each exclusion carries a reason string. An exclusion without a
 * reason is a bug — the script fails if one is found, so "just disable
 * the rule" cannot quietly become the fix for a real defect.
 *
 * Usage:
 *   node scripts/hermes/axe-accessibility-gate.mjs
 *   BASE_URL=https://gustale.com node scripts/hermes/axe-accessibility-gate.mjs
 *   OUTPUT_DIR=/tmp/axe node scripts/hermes/axe-accessibility-gate.mjs
 *
 * Exit code 0 = clean, 1 = violations found.
 */
import { createServer } from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(HERE, "..", "..");
const DIST = join(REPO, "apps", "web", "dist");
const OUTPUT_DIR = process.env.OUTPUT_DIR ?? "/tmp/axe-gate";

/** The pages the gate covers. Each is a real route in the built site. */
const PATHS = [
  { path: "/", slug: "home" },
  { path: "/about", slug: "about" },
  { path: "/about/evidence", slug: "about-evidence" },
  { path: "/contribute", slug: "contribute" },
  { path: "/dishes/new", slug: "dishes-new" },
  { path: "/families", slug: "families" },
  { path: "/regions", slug: "regions" },
  { path: "/history", slug: "history" },
  // WP-C4: the source index is Journey 4's last leg's landing page.
  { path: "/sources", slug: "sources" },
  // WP-V4 Step 6: the recipes hub (herb-green theme).
  { path: "/recipes", slug: "recipes" },
  { path: "/dishes/empanada", slug: "dish" },
  /*
   * WP-V4 STEP 2: THE DISHES LIST.
   *
   * The list is the site's front door for the catalogue, and it has
   * the most controls on any page: a search field, three selects, a
   * submit button and a row of pagination links. Every one of them
   * is a target size and a label, so the list is gated -- and so is
   * a PAGINATED page, because the pagination links are only on the
   * pages after the first.
   */
  { path: "/dishes", slug: "dishes" },
  { path: "/dishes/page/2/", slug: "dishes-page-2" },
  /*
   * WP-V4 STEP 3: THE ATLAS.
   *
   * The atlas is a map, a filter rail, a key and a list, and every
   * one of those is a set of things axe has an opinion about: the
   * map frame is a `region` with a name, the "Skip the map" link is
   * a target, the filter controls are labels and targets, and the
   * place list is a list of rows.
   *
   * The page's own gate (`scripts/hermes/atlas-screenshots.mjs`)
   * measures the sideways scroll and the 44 px targets; THIS gate
   * reads the page with axe and finds the things a measurement
   * cannot -- a name that is not unique, a contrast that is too
   * low, a heading level that skips.
   */
  { path: "/atlas", slug: "atlas" },
  /*
   * THE THREAD PAGE -- WP-V4 STEP 4.
   *
   * The scroll story is a page of NEW elements: the kicker, the
   * numbered steps, the gap lines, the key's marks, the small
   * multiples' SVG and its captions.
   *
   * The map island is `client:visible`, so it does not start until it
   * is scrolled near -- and a scan taken at first paint would read
   * the SERVER's markup. The wait is for the map's own ready signal
   * and the scroll comes first, or the wait times out on something
   * that was never asked to load.
   *
   * `curry-spiced-stew` is the fixture: it is the thread with EIGHT
   * placed steps, so it exercises the steps, the marks, the key and
   * the small multiples -- and it is the one thread with a RECORDED
   * MOVEMENT, so the movements section is on the page too.
   */
  {
    path: "/history/curry-spiced-stew",
    slug: "thread",
    /*
     * THE WAIT DEPENDS ON THE WIDTH, BECAUSE THE PAGE HAS TWO
     * LAYOUTS.
     *
     * "< 1200 px: steps stacked, each with a static locator; no
     * scroll-driven map." So at 1280px the page has the MAP, and the
     * wait is for the map's frame. At 393px the page has NO map --
     * it is `display: none`, so the island never hydrates and
     * MapLibre is never fetched -- and the wait is for the STEPS.
     *
     * So the wait is per viewport, and the gate reads
     * `waitForMobile` when the viewport is the phone.
     *
     * (A single wait for the map's frame at EVERY width was the first
     * attempt, and it failed the mobile scan with "never rendered
     * .thread-map__canvas" -- which reads like a broken page and is
     * the PAGE'S OWN LAYOUT, not a defect. A stale wait selector is
     * the shape of this failure.)
     */
    waitFor: ".thread-map__canvas",
    waitForMobile: ".thread-steps",
    scrollTo: ".thread-story",
  },
  /*
   * THE DISHES WITH A JOURNEY.
   *
   * Phase B puts the journey on the dish page: the map cards, the
   * rail, the position indicator, the inline citations and the
   * grouped bibliography. All of it is a set of NEW elements on a
   * page that the gate already checked -- but `empanada` has NO
   * journey, so it exercises none of them.
   *
   * So the journey dishes are gated too. The wait is for the rail's
   * `data-hydrated` marker, because the journey is an island: a scan
   * taken at first paint would read the SERVER's markup, which has
   * the section's shell and none of its content.
   *
   * `moussaka-greek` is the zero-chapter dish. It has no cards, and
   * that is a state of its own: the gap wording has to be as accessible
   * as the cards are.
   *
   * IT WAS `moussaka` UNTIL #479. The Phase 2 duplicate merges retired
   * the bare `moussaka` slug and kept `moussaka-greek`, which is the
   * same dish under its built-out name. The build asks the API for
   * `?status=published`, so the archived slug no longer has a page at
   * all, and the gate's wait for `.dj__state--gap` timed out on a 404.
   * The gap state is a state of the DISH, not of the slug, and
   * `moussaka-greek` is that dish: verified against the capture, it is
   * published, its journey is `status: "gap"`, and it has zero beats.
   */
  {
    path: "/dishes/bouillabaisse",
    slug: "dish-journey",
    /*
     * THE JOURNEY MAP, HYDRATED.
     *
     * WP-V3 Step 4 replaced the old `DishJourneyIsland` -- which drew
     * the journey as MAP CARDS -- with the History section and a
     * MapLibre island beside it. So the wait is now the MAP's own
     * readiness mark, and it is the same mark the screenshot script
     * waits for: `.dp-jmap__canvas.is-ready`.
     *
     * The map is `client:visible`, so it hydrates when it scrolls
     * INTO VIEW -- and a dish page puts the History section well down
     * the page. So the gate scrolls it into view before it waits, or
     * the wait times out on a map that was never asked to load.
     */
    waitFor: ".dp-jmap__canvas.is-ready",
    scrollTo: ".dp-jmap__frame",
  },
  {
    path: "/dishes/moussaka-greek",
    slug: "dish-journey-gap",
    /*
     * THE ZERO-CHAPTER DISH HAS NO MAP.
     *
     * A dish with no verified chronology has no chapters, so it has no
     * map to hydrate -- the section shows the GAP state instead. What
     * it has is the gap wording, and THAT is what has to be on the
     * page before the scan: a scan of the shell proves nothing.
     *
     * The class is the new one: `.dp-history__empty` is the History
     * section's own empty state, and it is SERVER-RENDERED -- so it is
     * on the page before any island runs, which is the point of
     * waiting for it.
     */
    waitFor: ".dp-history__empty",
  },
  {
    path: "/dishes/ramen",
    slug: "dish-step5",
    /*
     * THE STEP 5 SECTIONS.

     * §4.7 Variants · §4.8 Connections · §4.9 Recipes ·
     * §4.10 Continue exploring · §4.11 Sources.

     * This dish is the one that exercises all of them at once: it has
     * a resemblance (Phở), two family members (Khao Soi, Udon), a
     * thread for each, and a source list with a Wikipedia row.

     * The wait is for the CONNECTIONS COLUMNS, because they are the
     * part with the MARKS -- the dashed line, the arrow, the absence of
     * a mark -- and a mark that is only a colour fails the contrast
     * rules in a way a heading never does.
     */
    waitFor: ".dp-connections__key",
    scrollTo: ".dp-connections",
  },
  {
    path: "/dishes/pindang",
    slug: "dish-divergence-homonym",
    waitFor: ".dp-divergence-banner--homonym",
  },
  {
    path: "/dishes/ayam-betutu",
    slug: "dish-divergence-tier2",
    waitFor: ".dp-divergence-card",
  },
  /*
     THE PLACE PAGE.

     "/places/greece" and NOT "/place/greece".

     `/place/greece` is the LEGACY url: the place DETAIL page used to
     live there, and `/places/greece` is its new home -- so the
     redirect carries the old url to the new one. But the gate serves
     the build from its own static server, which serves the FILES and
     does not apply the redirects, so `/place/greece` is a 404 there
     and the gate would fail on a URL that works in production.

     The page itself is worth gating: it server-renders its dish list,
     so its markup is real HTML.
  */
  { path: "/places/greece", slug: "place" },
  /*
   * THE FOUR ENTITY PAGES -- WP-V4 STEP 5.
   *
   * All four are NEW page types, so all four are gated. Each one has
   * an element the others do not, and each of those is something axe
   * has an opinion about:
   *
   *   /search              a search FIELD and a submit button (a target
   *                        size and a label), and the result groups
   *   /ingredients/<slug>  the fact list, the plate frame, the dish
   *                        grid and the journey chapters
   *   /families/<slug>     the card grid and the two chip rows
   *   /places/<slug>       the map frame (a `region` with a name), the
   *                        "Skip the map" link (a target) and the
   *                        dish rows with their evidence labels
   *
   * THE FIXTURES ARE CHOSEN FOR WHAT THEY CARRY.
   *
   *   /places/china       the venue fixture: China is the place whose
   *                        dishes carry venues (Chongqing hot pot), so
   *                        the "Historic venues here" section is not
   *                        empty. A place with no venues renders the
   *                        empty state instead, and that state has its
   *                        own wording to be accessible.
   *   /ingredients/fish-sauce
   *                        the journey fixture: fish sauce is used by
   *                        dishes whose journeys have chapters, so the
   *                        "How it travelled" section renders its real
   *                        content rather than the gap line.
   *   /families/dumpling  the dish grid's fixture: the dumpling family
   *                        has dishes behind it.
   *
   * THE SEARCH PAGE'S RESULTS ARE AN ISLAND, so the gate waits for
   * them -- a scan at first paint would read an empty page as a
   * passing page. But the search page is scanned with a QUERY, because
   * without one the island has nothing to fetch.
   */
  {
    path: "/search?q=eggplant",
    slug: "search",
    waitFor: ".search-group__title",
  },
  { path: "/ingredients/fish-sauce", slug: "ingredient" },
  { path: "/families/dumpling", slug: "family" },
  {
    path: "/places/china",
    slug: "place-venues",
    /*
     * THE MAP, HYDRATED.
     *
     * The map is `client:visible`, so it starts when it scrolls near.
     * And the place map has NO POINT to draw -- `geo_entities.centroid`
     * is empty for every place -- so the island shows its EMPTY state
     * and never fetches MapLibre. So the wait is for the island's own
     * frame, not for a canvas: the empty state IS the page's honest
     * state and it has to be on the page before the scan.
     */
    waitFor: ".ent-map__frame",
  },
  // The comparison page renders its verdict, its two dish columns and
  // its diff lists entirely client-side, so its real content only
  // exists once the island has hydrated. The gate has to WAIT for
  // that content: a scan taken at first paint would read an empty
  // page as a passing page.
  {
    path: "/compare/?a=tom-yum&b=laksa",
    slug: "compare",
    waitFor: ".compare-verdict",
  },

  /*
   * THE LOCALISED DISH PAGES.
   *
   * Step 6 gave the localised dish route the SAME body as the English
   * one, so the localised page now carries all twelve sections, the
   * rail, the inline evidence labels and the source anchors. That is
   * new markup in a language route, and the gate has to see it: an
   * axe run over the English page says nothing about the Arabic one,
   * because `dir=rtl` moves the landmarks and the reading order.
   *
   * The Spanish page is the LTR locale, and the Arabic one is the
   * RTL build, so between them they cover both directions.
   */
  { path: "/es/dishes/empanada", slug: "dish-es" },
  { path: "/ar/dishes/bulgur", slug: "dish-ar" },
];

/**
 * Viewports. 1280 is the width the overlap defect reproduced at; 393
 * is a phone. Both are checked because the header collapses below
 * 1200px, so the desktop nav and the mobile menu are different code
 * paths and both need to pass.
 */
const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 393, height: 851 },
];

const TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
  "best-practice",
];

/**
 * Rule-level exclusions, each with a reason.
 *
 * These are the rules axe reports on the built site that are NOT
 * defects in this repo. Every one of them was checked by hand against
 * the rendered DOM before being excluded — an exclusion is a decision,
 * not a silencer.
 */
const RULE_EXCLUSIONS = {
  // The recipe pages are not built by this job (the geo variant has no
  // recipe routes), and the dish page's alt-text work is PR 5.
  "image-alt": "PR 5 — dish page alt text in the page language",
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

/**
 * Start the repo's mock API and wait until it answers.
 *
 * The mock is the SAME one the site is built against (`apps/web/scripts/
 * mock-api.mjs`), so the gate audits the pages a reader would actually
 * get from a mock build. The gate starts it itself so that auditing a
 * page which needs the API never depends on the caller having left
 * something running.
 */
async function startMockApi() {
  const script = join(REPO, "apps", "web", "scripts", "mock-api.mjs");
  if (!existsSync(script)) {
    throw new Error(`the mock API is missing: ${script}`);
  }

  // The mock refuses `--port 0` (it falls back to its default), so the
  // gate picks a free port itself and hands it over. A fixed port
  // would collide with a developer's own mock.
  const port = await findFreePort();
  const child = spawn(process.execPath, [script, "--port", String(port)], {
    stdio: ["ignore", "pipe", "pipe"],
  });

  // The mock prints the port it bound to; read it rather than trusting
  // the one we asked for.
  const origin = await new Promise((resolve, reject) => {
    let buffered = "";
    const timer = setTimeout(
      () => reject(new Error("the mock API did not report a port in time")),
      20000,
    );
    child.stdout.on("data", (chunk) => {
      buffered += chunk.toString();
      const match = buffered.match(/listening on http:\/\/[^:]+:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      reject(new Error(`the mock API exited with code ${code}`)),
    );
  });

  // The gate must not leave a process behind.
  //
  // `child.kill("SIGTERM")` SENDS the signal; it does not wait for the
  // child to die. The mock holds its port until it actually exits, so
  // a gate that returns without waiting can leave the port bound for
  // as long as the child takes to shut down -- measured at about a
  // second and a half. The gate therefore waits for the exit, and
  // says so if the child will not go.
  //
  // The wait is bounded: a child that ignores SIGTERM must not hang
  // the gate, so SIGKILL follows and the wait is capped.
  const stop = () => {
    if (!child.killed) child.kill("SIGTERM");
  };
  process.once("exit", stop);

  const waitForExit = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, "exit");
    stop();
    const timer = new Promise((resolve) =>
      setTimeout(resolve, 5000, "timeout"),
    );
    const result = await Promise.race([exited.then(() => "exited"), timer]);
    if (result === "timeout") {
      // The child ignored SIGTERM. Take it down the hard way, then
      // wait again -- briefly -- so the port is actually released.
      child.kill("SIGKILL");
      await Promise.race([
        once(child, "exit").catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
      return "killed";
    }
    return "exited";
  };

  return { origin, stop, waitForExit };
}

/** Ask the OS for a free TCP port. */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/**
 * Serve `dist/` as a static site, mirroring the nginx config's SPA fallback.
 *
 * `/api/*` IS PROXIED to `apiOrigin`, because a page whose content
 * arrives from the API has nothing to audit until the API answers.
 * The comparison page is exactly that: its verdict, its two dish
 * columns and its diff lists are all rendered from `/api/compare`.
 * Without the proxy, the SPA fallback would answer `/api/compare` with
 * `index.html`, the island would never render, and the gate would
 * scan an empty page -- which passes for the wrong reason.
 */
function startServer(root, apiOrigin) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

    // ── Proxy `/api/*` to the mock API ──────────────────────────
    if (apiOrigin && url.pathname.startsWith("/api/")) {
      try {
        const upstream = await fetch(
          `${apiOrigin}${url.pathname}${url.search}`,
        );
        const body = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, {
          "content-type":
            upstream.headers.get("content-type") ?? "application/json",
        });
        res.end(body);
      } catch (err) {
        res.writeHead(502).end(`api proxy failed: ${err.message}`);
      }
      return;
    }

    let file = join(root, decodeURIComponent(url.pathname));
    if (!file.startsWith(root)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    try {
      const info = await stat(file);
      if (info.isDirectory()) file = join(file, "index.html");
    } catch {
      // SPA fallback: unknown route -> index.html
      file = join(root, "index.html");
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": MIME[extname(file)] ?? "application/octet-stream",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  return new Promise((res) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      res({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

/**
 * Read axe-core's minified source so it can be injected into the page.
 *
 * `page.addScriptTag({ path })` would do this, but it needs the path
 * and the source is needed before the browser starts, so the file is
 * read once and reused for every page.
 */
async function loadAxeSource() {
  // axe-core's package.json points at the built file.
  const pkgPath = fileURLToPath(import.meta.resolve("axe-core/package.json"));
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  const main = pkg.main ?? "axe.js";
  const file = join(dirname(pkgPath), main);
  const source = await readFile(file, "utf8");
  if (!source.includes("axe"))
    throw new Error(`axe-core at ${file} looks wrong`);
  return source;
}

/**
 * Build the axe `rules` option from RULE_EXCLUSIONS.
 *
 * axe disables a rule with `{ enabled: false }` — passing a bare
 * reason string is not a rule option and axe throws on it. The reason
 * stays in RULE_EXCLUSIONS for the humans; only the flag goes to axe.
 */
function buildRuleOptions() {
  const rules = {};
  for (const [id, reason] of Object.entries(RULE_EXCLUSIONS)) {
    if (!reason?.trim()) continue;
    rules[id] = { enabled: false };
  }
  return rules;
}

async function main() {
  const base = process.env.BASE_URL;
  let server = null;
  let origin = base;
  let mock = null;
  // The browser handle lives OUTSIDE the try, so the finally block can
  // close it even when the scan threw. See the teardown note below.
  let browser = null;

  if (!base) {
    if (!existsSync(DIST)) {
      console.error(
        `The built site is missing: ${DIST}\n` +
          "  Build it first:  PUBLIC_DOMAIN=geo pnpm --filter @gustale/web run build:geo\n" +
          "  Or point the gate at a live site:  BASE_URL=https://gustale.com",
      );
      process.exit(2);
    }

    // ── Start the mock API ───────────────────────────────────────
    //
    // The gate needs it for the pages whose content comes from the
    // API. It is started HERE, by the gate, rather than by the CI
    // job: the CI job's mock is killed by its EXIT trap before this
    // gate runs, and a gate that depends on something the caller
    // remembered to leave running is a gate that fails for the wrong
    // reason on someone else's machine.
    mock = await startMockApi();

    const started = await startServer(DIST, mock.origin);
    server = started.server;
    origin = started.base;
  }
  console.log(`axe gate: ${origin}`);
  if (mock) console.log(`axe gate api: ${mock.origin}`);

  await mkdir(OUTPUT_DIR, { recursive: true });

  const report = [];
  let violationCount = 0;

  // THE TEARDOWN ALWAYS RUNS.
  //
  // The scan is inside the try and the teardown is in the finally.
  // Before this change the teardown was on the happy path only: if
  // the scan threw -- an axe-core that would not inject, an evaluate
  // that rejected, a browser crash -- the catch handler called
  // `process.exit(2)` and the browser was NEVER closed.
  //
  // That matters because Playwright's browser is a SEPARATE OS
  // PROCESS. Node exiting does not reap it by itself; Playwright
  // registers its own cleanup, so the browser does not in fact
  // survive today -- MEASURED, on the crash path, with the mock
  // running and the browser open: the gate exited and left zero
  // Chromium processes.
  //
  // So this is a ROBUSTNESS change, not a bug fix. The teardown
  // used to depend on an exit handler and on Playwright's
  // cooperation; it now depends on the code in this file.
  //
  // The two lines that were unprotected are `await
  // page.addScriptTag(...)` and `await page.evaluate(...)`: neither
  // is wrapped in a try/catch, and either can throw.
  try {
    let axeSource;
    try {
      axeSource = await loadAxeSource();
    } catch (err) {
      console.error(
        `axe-core could not be loaded: ${err.message}\n` +
          "  Install it:  pnpm add -Dw axe-core\n" +
          "  (it is a workspace devDependency, next to playwright)",
      );
      // Set the exit code and RETURN, rather than exit()ing here: an
      // exit() would skip the finally block below, and the mock API
      // is already running by this point. Returning lets the teardown
      // stop it.
      process.exitCode = 2;
      return;
    }

    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox"],
      ...(process.env.CHROMIUM_PATH
        ? { executablePath: process.env.CHROMIUM_PATH }
        : {}),
    });

    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 1,
      });
      const page = await ctx.newPage();

      for (const target of PATHS) {
        const url = `${origin}${target.path}`;
        let response;
        try {
          // WAIT FOR THE DOM, NOT FOR THE NETWORK.
          //
          // `networkidle` was the wrong condition. The pages fetch from
          // the API at run time — in the browser `API_BASE` is empty, so
          // those requests go to the SAME ORIGIN as the page. When the
          // gate serves the build from its own static server there is no
          // API behind it, so those requests hang, the network is never
          // idle, and the navigation times out.
          //
          // The failure looked random — one run timed out on `/`, the
          // next on `/about` and `/families` — because it was a race
          // between the timeout and the requests settling, not a
          // property of any particular page.
          //
          // Every page this gate audits is server-rendered by Astro, so
          // its content is in the HTML that `domcontentloaded`
          // guarantees. The islands are then given their own explicit
          // wait, below, which is what the audit actually needs.
          response = await page.goto(url, {
            waitUntil: "domcontentloaded",
            timeout: 45000,
          });
        } catch (err) {
          console.error(`  FAIL ${vp.name} ${target.path}: ${err.message}`);
          violationCount += 1;
          continue;
        }
        if (response && response.status() >= 400) {
          console.error(
            `  FAIL ${vp.name} ${target.path}: HTTP ${response.status()}`,
          );
          violationCount += 1;
          continue;
        }

        // Let the islands hydrate: the Atlas island renders its filters
        // client-side, and an unhydrated page would hide real violations.
        await page.waitForTimeout(1200);

        // Some pages fetch their content after hydration and only THEN
        // have anything to audit -- the comparison page's verdict, its
        // two dish columns and its diff lists are all rendered from an
        // API response. A fixed wait is a race: on a slow runner the
        // scan can land before the answer arrives, and an empty page
        // passes the gate for the wrong reason.
        //
        // So when a target declares a `waitFor` selector, WAIT FOR IT.
        // If it never appears, that is a FAILURE -- the page is broken
        // and the gate must say so rather than report a clean scan of
        // an empty document.
        if (target.scrollTo) {
          /*
           * BRING IT INTO VIEW FIRST.
           *
           * A `client:visible` island hydrates when it scrolls INTO
           * VIEW -- so a page whose island sits below the fold needs
           * the scroll before the wait, or the wait times out on
           * something that was never asked to load.
           */
          try {
            await page.locator(target.scrollTo).first().scrollIntoViewIfNeeded({
              timeout: 10000,
            });
          } catch {
            // The element is not there -- the waitFor below will say
            // what was missing, which is the useful message.
          }
        }

        /*
           THE WAIT, FOR THIS VIEWPORT.

           A target may declare a different selector for the phone:
           a page with two layouts has different things to wait for at
           each width, and a wait that names the desktop's element
           fails the phone's scan on the page's own layout.
        */
        const waitSelector =
          vp.name === "mobile" && target.waitForMobile
            ? target.waitForMobile
            : target.waitFor;
        if (waitSelector) {
          try {
            await page.waitForSelector(waitSelector, { timeout: 20000 });
          } catch {
            console.error(
              `  FAIL ${vp.name} ${target.path}: never rendered ${waitSelector}`,
            );
            violationCount += 1;
            continue;
          }
        }

        // axe-core is injected into the page as a script tag, the way a
        // real page-load audit does it. `addScriptTag` with a file:// URL
        // is not supported, so the source is read and injected inline.
        await page.addScriptTag({ content: axeSource });

        const results = await page.evaluate(
          async ([tags, rules]) => {
            const axe = window.axe;
            if (!axe) throw new Error("axe-core did not load");
            const run = await axe.run(document, {
              runOnly: { type: "tag", values: tags },
              rules,
            });
            return {
              violations: run.violations.map((v) => ({
                id: v.id,
                impact: v.impact,
                help: v.help,
                helpUrl: v.helpUrl,
                tags: v.tags,
                nodes: v.nodes.slice(0, 5).map((n) => ({
                  target: n.target,
                  html: (n.html ?? "").slice(0, 240),
                  failureSummary: (n.failureSummary ?? "").slice(0, 400),
                })),
                nodeCount: v.nodes.length,
              })),
              passes: run.passes.length,
              incomplete: run.incomplete.map((v) => v.id),
            };
          },
          [TAGS, buildRuleOptions()],
        );

        const pageViolations = results.violations.filter(
          (v) => v.nodeCount > 0,
        );

        // axe-core 4.10.2 has NO rule for a visible focus indicator
        // (verified: its 104 rules include none matching /focus|outline/).
        // SC 2.4.7 Focus Visible is therefore checked here, separately.
        //
        // The check walks every focusable element, focuses it, and asks
        // whether the element itself paints an outline or a box-shadow.
        // `:focus-visible` is honoured, so a mouse click on a control does
        // not count as a failure — only a keyboard-reachable control with
        // no indicator does.
        const focusFailures = await page.evaluate(() => {
          const SEL = [
            "a[href]",
            "button:not([disabled])",
            "input:not([disabled]):not([type=hidden])",
            "select:not([disabled])",
            "textarea:not([disabled])",
            '[tabindex]:not([tabindex="-1"])',
          ].join(",");
          const bad = [];
          for (const el of Array.from(document.querySelectorAll(SEL))) {
            if (
              el.offsetParent === null &&
              getComputedStyle(el).position !== "fixed"
            )
              continue;
            el.focus();
            if (!el.matches(":focus-visible")) continue;
            const cs = getComputedStyle(el);
            const outlined =
              cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
            const shadowed = cs.boxShadow && cs.boxShadow !== "none";
            if (outlined || shadowed) continue;
            const r = el.getBoundingClientRect();
            bad.push({
              tag: el.tagName.toLowerCase(),
              cls: el.getAttribute("class") || "",
              id: el.id || "",
              w: Math.round(r.width),
              h: Math.round(r.height),
              label: (
                el.getAttribute("aria-label") ||
                el.getAttribute("placeholder") ||
                el.textContent ||
                ""
              )
                .trim()
                .slice(0, 40),
            });
          }
          return bad;
        });

        if (focusFailures.length > 0) {
          console.error(
            `  VIOLATION ${vp.name} ${target.path} [focus-visible] (serious) x${focusFailures.length}\n` +
              "      Elements that are keyboard-focusable but paint no focus indicator",
          );
          for (const f of focusFailures) {
            const sel = `${f.tag}${f.id ? `#${f.id}` : ""}${f.cls ? `.${f.cls.split(/\s+/).join(".")}` : ""}`;
            console.error(`      target: ${sel} (${f.w}x${f.h}) "${f.label}"`);
          }
          violationCount += 1;
        }

        const shot = join(OUTPUT_DIR, `${target.slug}-${vp.name}.png`);
        await page.screenshot({ path: shot });

        if (pageViolations.length === 0 && focusFailures.length === 0) {
          console.log(
            `  ok   ${vp.name} ${target.path} (${results.passes} rules passed)`,
          );
        } else {
          for (const v of pageViolations) {
            console.error(
              `  VIOLATION ${vp.name} ${target.path} [${v.id}] (${v.impact}) x${v.nodeCount}\n` +
                `      ${v.help}\n` +
                v.nodes
                  .map(
                    (n) =>
                      `      target: ${JSON.stringify(n.target)}\n        ${n.html}`,
                  )
                  .join("\n"),
            );
          }
          violationCount += pageViolations.length;
        }

        report.push({
          viewport: vp.name,
          path: target.path,
          violations: pageViolations,
          focusFailures,
          passes: results.passes,
          incomplete: results.incomplete,
          screenshot: shot,
        });
      }
      await ctx.close();
    }

    await writeFile(
      join(OUTPUT_DIR, "report.json"),
      JSON.stringify({ base: origin, report, violationCount }, null, 2),
    );

    // A rule excluded without a reason is a silent regression: the next
    // person to read this file cannot tell why the rule was dropped.
    const unreasoned = Object.entries(RULE_EXCLUSIONS).filter(
      ([, reason]) => !reason?.trim(),
    );
    if (unreasoned.length > 0) {
      console.error(
        `axe gate: ${unreasoned.length} rule exclusion(s) have no reason: ` +
          unreasoned.map(([id]) => id).join(", "),
      );
      violationCount += unreasoned.length;
    }

    if (violationCount > 0) {
      console.error(
        `\naxe gate: FAILED — ${violationCount} violation group(s).`,
      );
      console.error(`  report: ${join(OUTPUT_DIR, "report.json")}`);
      // Do NOT exit here. `process.exit()` skips the finally block, and
      // the finally block is the teardown. The exit code is set here
      // and the process ends after the finally has run.
      process.exitCode = 1;
    } else {
      console.log(
        `\naxe gate: PASSED — 0 violations across ${PATHS.length} pages x ${VIEWPORTS.length} viewports.`,
      );
      console.log(`  report: ${join(OUTPUT_DIR, "report.json")}`);
    }
  } finally {
    // THE TEARDOWN. It runs on the happy path AND on the crash path.
    //
    // The order matters: the browser first (it is talking to the
    // mock), then the static server, then the mock -- and the mock's
    // exit is WAITED FOR, because it holds a port until it actually
    // dies. `child.kill()` sends a signal; it does not wait.
    if (browser) {
      try {
        await browser.close();
      } catch (err) {
        // A browser that will not close must not stop the rest of the
        // teardown. Say so, and carry on.
        console.error(
          `axe gate: the browser did not close cleanly: ${err.message}`,
        );
      }
    }
    if (server) server.close();
    // The mock API is the gate's own child process: stop it, so the
    // gate leaves nothing running behind it.
    if (mock) {
      try {
        await mock.waitForExit();
      } catch (err) {
        console.error(
          `axe gate: the mock API did not stop cleanly: ${err.message}`,
        );
      }
    }
  }
}

main().catch((err) => {
  console.error(`axe gate: crashed — ${err.stack ?? err.message}`);
  process.exit(2);
});
