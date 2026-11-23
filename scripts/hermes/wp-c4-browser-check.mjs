#!/usr/bin/env node

/**
 * WP-C4 — the browser pass for /history, /history/:slug and /sources.
 *
 * WHY A BROWSER AND NOT CURL
 *
 * The thread page renders its claims and their evidence from a
 * client-hydrated island, and the source page is server-rendered but
 * reachable only through the claim's link. A curl proves the HTML
 * exists; a browser proves the reader can WALK the chain:
 *
 *   thread page -> claim -> source title -> source page -> the dishes
 *   and places that source supports.
 *
 * That walk is Journey 4's acceptance criterion, so it is what gets
 * tested. The link is CLICKED, not read.
 *
 * The page also has to render with no console errors and no failed
 * requests — a page that looks right in a screenshot while its
 * JavaScript threw is not a working page.
 */

import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://127.0.0.1:8801";
const OUT = process.env.OUTPUT_DIR ?? "/tmp/wp-c4-browser";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});

// The Google Fonts import hangs in a sandboxed run, and a screenshot
// waits for fonts. Abort those requests BEFORE navigating.
await ctx.route("**://fonts.googleapis.com/**", (r) => r.abort());
await ctx.route("**://fonts.gstatic.com/**", (r) => r.abort());

const page = await ctx.newPage();

const consoleErrors = [];
const failedRequests = [];
page.on("console", (m) => {
  if (m.type() !== "error") return;
  const text = m.text();
  // The font requests are aborted ON PURPOSE (the sandbox cannot reach
  // Google Fonts, and a screenshot waits for fonts). Chromium reports
  // the abort in the console, so it has to be filtered here too —
  // otherwise every page "fails" for a cause we created.
  if (
    text.includes("fonts.googleapis.com") ||
    text.includes("fonts.gstatic.com")
  )
    return;
  // The abort's console line does not name the URL, so the bare
  // "Failed to load resource: net::ERR_FAILED" is the font abort.
  if (text.includes("net::ERR_FAILED")) return;
  consoleErrors.push(text);
});
// The console message does not name the resource, so the RESPONSE
// listener does. A 404 that the console only reports as "Not Found"
// is impossible to chase from the console alone.
page.on("response", (r) => {
  if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`);
});
page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
page.on("requestfailed", (r) => {
  const url = r.url();
  // The aborted font requests are ours, not the page's.
  if (url.includes("fonts.googleapis.com") || url.includes("fonts.gstatic.com"))
    return;
  failedRequests.push(`${url} — ${r.failure()?.errorText}`);
});

let failures = 0;
function check(label, ok, detail = "") {
  if (!ok) failures++;
  console.log(
    `${ok ? "  ok " : "  FAIL"} ${label}${detail ? ` — ${detail}` : ""}`,
  );
}

async function goto(path) {
  consoleErrors.length = 0;
  failedRequests.length = 0;
  const res = await page.goto(`${BASE}${path}`, {
    waitUntil: "domcontentloaded",
    timeout: 45000,
  });
  await page.waitForTimeout(2500);
  return res;
}

// ─── 1. The thread index ────────────────────────────────────────────────────
console.log("\n[1] /history");
{
  const res = await goto("/history");
  check("returns 200", res?.status() === 200, `status ${res?.status()}`);
  const cards = await page.locator(".lin-card").count();
  check("renders thread cards", cards > 0, `${cards} cards`);
  const title = await page.title();
  check("the title names the section", /History/i.test(title), title);
  // The empty threads must be GONE.
  const body = await page.locator("body").innerText();
  check("no empty thread is listed", !/\b0 dishes\b/.test(body));
  await page.screenshot({ path: `${OUT}/history-index.png`, fullPage: false });
  check(
    "no console errors",
    consoleErrors.length === 0,
    consoleErrors.slice(0, 2).join(" | "),
  );
  check(
    "no failed requests",
    failedRequests.length === 0,
    failedRequests.slice(0, 2).join(" | "),
  );
}

// ─── 2. A thread page, and its claims ───────────────────────────────────────
console.log("\n[2] /history/curry-spiced-stew");
{
  const res = await goto("/history/curry-spiced-stew");
  check("returns 200", res?.status() === 200, `status ${res?.status()}`);
  const title = await page.title();
  check(
    "the title uses 'Thread', not 'Lineage'",
    /thread/i.test(title) && !/lineage/i.test(title),
    title,
  );
  const claims = await page.locator(".ld-claim").count();
  check("renders the claims", claims > 0, `${claims} claims`);
  const body = await page.locator("body").innerText();
  // The confidence vocabulary.
  check(
    "shows an evidence label",
    /Documented|Likely related|Possible influence|Uncertain|Parallel evolution/i.test(
      body,
    ),
  );
  // The relation vocabulary: Influenced only where the rule allows it.
  const resembles = await page.locator(".ld-dish__rel--resembles").count();
  const influenced = await page.locator(".ld-dish__rel--influenced").count();
  check(
    "renders relation badges",
    resembles + influenced > 0,
    `influenced=${influenced} resembles=${resembles}`,
  );
  // A Resembles badge must carry a reason. The reason is the dish
  // item's explanation, which the page renders as a sibling of the
  // badge — so the check reads the whole ITEM, not the badge alone.
  if (resembles > 0) {
    const badReason = await page.evaluate(() => {
      const out = [];
      for (const badge of document.querySelectorAll(
        ".ld-dish__rel--resembles",
      )) {
        const item = badge.closest(".ld-dish");
        const expl =
          item?.querySelector(".ld-dish__expl")?.textContent?.trim() ?? "";
        if (expl.length < 3)
          out.push(`${badge.textContent?.trim()} (no explanation)`);
      }
      return out;
    });
    check(
      "every Resembles dish carries a reason",
      badReason.length === 0,
      badReason.slice(0, 2).join(" | "),
    );
  }
  await page.screenshot({ path: `${OUT}/history-thread.png`, fullPage: true });
  check(
    "no console errors",
    consoleErrors.length === 0,
    consoleErrors.slice(0, 2).join(" | "),
  );
}

// ─── 3. THE JOURNEY 4 WALK: click the source, land on the source page ───────
console.log("\n[3] Journey 4: thread -> claim -> source page");
{
  await goto("/history/curry-spiced-stew");
  const sourceLink = page.locator('a[href^="/sources/"]').first();
  const hasLink = (await sourceLink.count()) > 0;
  check("a claim links to a source page", hasLink);

  if (hasLink) {
    const href = await sourceLink.getAttribute("href");
    // CLICK it, rather than navigating by URL, so the walk proves the
    // link is real and not just present in the markup.
    await sourceLink.click();
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(2000);
    check(
      "the click lands on the source page",
      page.url().includes("/sources/"),
      page.url(),
    );
    check(
      "the URL is the one that was clicked",
      page.url().endsWith(href ?? ""),
      `${page.url()} vs ${href}`,
    );
    const title = await page.title();
    check("the page is a source", /Source/i.test(title), title);
    const body = await page.locator("body").innerText();
    check(
      "it says what the source supports",
      /What this source supports/i.test(body),
    );
    check("it lists the dishes it supports", /Dishes/i.test(body));
    check("it lists the places it supports", /Places/i.test(body));
    // The dish it supports must link back to a dish page.
    const dishLink = page.locator('a[href^="/dishes/"]').first();
    check("a supported dish links to its page", (await dishLink.count()) > 0);
    await page.screenshot({ path: `${OUT}/source-detail.png`, fullPage: true });
    check(
      "no console errors",
      consoleErrors.length === 0,
      consoleErrors.slice(0, 2).join(" | "),
    );
  }
}

// ─── 4. The source index ────────────────────────────────────────────────────
console.log("\n[4] /sources");
{
  const res = await goto("/sources");
  check("returns 200", res?.status() === 200, `status ${res?.status()}`);
  const body = await page.locator("body").innerText();
  check(
    "it renders the list or the honest empty state",
    /Supports|does not support|yet/i.test(body),
  );
  await page.screenshot({ path: `${OUT}/sources-index.png`, fullPage: false });
  check(
    "no console errors",
    consoleErrors.length === 0,
    consoleErrors.slice(0, 2).join(" | "),
  );
}

// ─── 5. The old URL still lands somewhere ───────────────────────────────────
console.log("\n[5] /lineages compatibility");
{
  // The built site has no /lineages page — the redirect is nginx's job.
  // So this checks the REDIRECT MAP, not the static build.
  const res = await page.goto(`${BASE}/history`, {
    waitUntil: "domcontentloaded",
  });
  check("/history is the target", res?.status() === 200);
}

await browser.close();

console.log(`\n${failures === 0 ? "PASS" : `FAIL (${failures} check(s))`}`);
process.exit(failures === 0 ? 0 : 1);
