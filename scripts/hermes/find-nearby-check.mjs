/**
 * Browser check for "Find it near you" on a dish page.
 *
 *   BASE_URL=https://gustale.com node scripts/hermes/find-nearby-check.mjs
 *   BASE_URL=http://127.0.0.1:4321 MOCK=1 node scripts/hermes/find-nearby-check.mjs
 *
 * Asserts:
 *   1. "Start a conversation" is gone; the section is #find-nearby,
 *      headed "Find it near you".
 *   2. "Use my location" (with a granted, faked position) asks the API
 *      with coordinates rounded to two decimals — never the exact point.
 *   3. The list renders (or, live, an honest empty state), the legend
 *      shows its three keys, and numbered markers match the list when
 *      the map draws.
 *   4. "Search on the map" points at Google Maps' search URL with the
 *      active name and the rounded position.
 *   5. A typed place that cannot be found says so.
 *
 * MOCK=1 answers /api/dishes/<slug>/nearby with a fixture, for a local
 * build with no API behind it. Without it, the check exercises the real
 * API and OpenStreetMap, so a live run proves the whole path.
 *
 * Screenshots go to SHOTS_DIR (default ./shots/find-nearby).
 */

import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const SLUG = process.env.SLUG ?? "chongqing-hot-pot";
const MOCK = process.env.MOCK === "1";
const SHOTS = process.env.SHOTS_DIR ?? "shots/find-nearby";
// Jiefangbei, Chongqing — six decimals on purpose, so rounding shows.
const POSITION = { latitude: 29.557_312, longitude: 106.577_041 };

const fixture = {
  center: { lat: 29.56, lng: 106.58, label: null, source: "point" },
  radiusMeters: 10_000,
  widened: false,
  terms: [
    { label: "Chongqing hot pot", kind: "primary" },
    { label: "重庆火锅", kind: "alias" },
    { label: "mala hot pot", kind: "alias" },
  ],
  activeTerms: ["Chongqing hot pot", "重庆火锅", "mala hot pot"],
  venues: [
    {
      id: "osm:node/1",
      name: "解放碑重庆火锅",
      lat: 29.5585,
      lng: 106.5772,
      distanceMeters: 150,
      tier: "exact_match",
      matchedOn: { kind: "name", value: "重庆火锅" },
      address: "八一路",
      cuisine: ["hot_pot"],
      osmUrl: "https://www.openstreetmap.org/node/1",
    },
    {
      id: "osm:node/2",
      name: "Spicy Corner",
      lat: 29.561,
      lng: 106.571,
      distanceMeters: 700,
      tier: "cuisine_match",
      matchedOn: { kind: "cuisine", value: "sichuan" },
      address: null,
      cuisine: ["sichuan"],
      osmUrl: "https://www.openstreetmap.org/node/2",
    },
    {
      id: "osm:node/3",
      name: "Mala Hotpot House",
      lat: 29.552,
      lng: 106.585,
      distanceMeters: 1000,
      tier: "exact_match",
      matchedOn: { kind: "name", value: "Mala Hotpot" },
      address: "民族路 12",
      cuisine: [],
      osmUrl: "https://www.openstreetmap.org/node/3",
    },
  ],
  attribution: "Places © OpenStreetMap contributors (ODbL)",
};

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
  if (!ok) failures.push(what);
};

await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch();

for (const width of [1440, 390]) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    geolocation: POSITION,
    permissions: ["geolocation"],
  });
  const page = await context.newPage();
  const asked = [];
  page.on("request", (r) => {
    if (r.url().includes("/nearby")) asked.push(r.url());
  });
  if (MOCK) {
    await page.route("**/api/dishes/*/nearby?**", (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("q") === "Nowhereville") {
        return route.fulfill({
          status: 404,
          json: { error: "place_not_found", code: 404 },
        });
      }
      return route.fulfill({ json: fixture });
    });
  }

  await page.goto(`${BASE}/dishes/${SLUG}`, { waitUntil: "domcontentloaded" });
  const section = page.locator("#find-nearby");
  await section.scrollIntoViewIfNeeded();
  await section.waitFor();
  // Wait for the island to hydrate (Astro drops `ssr` from the wrapper);
  // a click before that lands on static HTML and does nothing.
  await page.waitForFunction(
    () =>
      !document
        .querySelector("#find-nearby")
        ?.closest("astro-island")
        ?.hasAttribute("ssr"),
    null,
    { timeout: 30_000 },
  );

  if (width === 1440) {
    check(
      (await page.getByText("Start a conversation").count()) === 0,
      '"Start a conversation" is gone',
    );
    check(
      (
        await section.getByRole("heading", { level: 2 }).textContent()
      )?.trim() === "Find it near you",
      'the section is headed "Find it near you"',
    );
  }

  await section.getByRole("button", { name: "Use my location" }).click();
  await page.waitForFunction(
    () => {
      const s =
        document.querySelector("#find-nearby .nearby__status")?.textContent ??
        "";
      return /closest first|Nothing found|did not answer|Too many/.test(s);
    },
    null,
    { timeout: 45_000 },
  );

  const req = asked.at(-1) ?? "";
  const lat = new URL(req, BASE).searchParams.get("lat") ?? "";
  check(
    /^-?\d+\.\d{2}$/.test(lat),
    `[${width}] the request carries a rounded point (lat=${lat})`,
  );
  check(
    !req.includes("557312"),
    `[${width}] the exact position never leaves the browser`,
  );

  const items = await section
    .locator(".nearby__item:not(.nearby__item--skeleton)")
    .count();
  const empty = await section.locator(".nearby__empty").count();
  check(
    items > 0 || empty > 0,
    `[${width}] a list (${items} places) or an honest empty state`,
  );
  if (MOCK)
    check(items === 3, `[${width}] all three fixture places are listed`);

  const legend = await section.locator(".nearby__legend li").allInnerTexts();
  check(legend.length === 3, `[${width}] the legend shows its three keys`);

  const href = await section
    .locator("a.nearby__maps-link")
    .first()
    .getAttribute("href");
  const maps = new URL(href ?? "about:blank");
  check(
    maps.origin === "https://www.google.com" &&
      maps.pathname === "/maps/search/",
    `[${width}] "Search on the map" opens a Google Maps search`,
  );
  check(
    /Chongqing hot pot near -?\d+\.\d{2},-?\d+\.\d{2}$/.test(
      maps.searchParams.get("query") ?? "",
    ),
    `[${width}] the map search carries the dish and the rounded position`,
  );

  // Markers match the list, when the map could draw.
  await page.waitForTimeout(2500);
  const pins = await section
    .locator(".nearby__pin--exact, .nearby__pin--cuisine")
    .count();
  const mapFailed = await section.locator(".nearby__map-failed").count();
  check(
    pins === items || mapFailed > 0,
    `[${width}] numbered markers match the list (${pins}/${items})${mapFailed ? " — map could not draw here" : ""}`,
  );

  await section.screenshot({ path: `${SHOTS}/${SLUG}-${width}.png` });

  if (width === 1440 && MOCK) {
    // Clicking a list name marks it active.
    await section.locator(".nearby__name").first().click();
    check(
      (await section.locator(".nearby__item[data-active]").count()) === 1,
      "clicking a place in the list marks it active",
    );
    // A typed place that cannot be found says so.
    await section.getByLabel("Your city or neighbourhood").fill("Nowhereville");
    await section.getByRole("button", { name: "Search", exact: true }).click();
    await page.waitForFunction(
      () =>
        /could not be found/.test(
          document.querySelector("#find-nearby .nearby__status")?.textContent ??
            "",
        ),
      null,
      { timeout: 10_000 },
    );
    check(true, "an unknown place gets a plain message");
  }

  await context.close();
}

await browser.close();
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
