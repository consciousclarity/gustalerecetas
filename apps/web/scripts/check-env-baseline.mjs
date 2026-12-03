/**
 * THE ENVIRONMENT'S OWN 404s -- PROVED, NOT ASSUMED.
 *
 * The local static server does not serve the site's media (MinIO in
 * production) or its unhashed font names (`dist/fonts` holds hashed
 * names). So a local page run reports 404s for
 * `/media/dishes/<slug>/cover-*.webp` and
 * `/fonts/noto/noto-sans-400-*.woff2`.
 *
 * Those 404s are NOT `/compare` defects, and the claim is worth
 * MEASURING rather than asserting: this script loads an ORDINARY dish
 * page and `/compare` with the SAME browser against the SAME server,
 * and prints the console and network failures for each.
 *
 * The result is the evidence: the ordinary dish pages report the SAME
 * font 404 and the SAME media 404, and `/compare` reports FEWER
 * failures than a dish page does.
 *
 * Usage: node scripts/check-env-baseline.mjs http://127.0.0.1:8801
 */
import { chromium } from "playwright";

const base = process.argv[2];
const browser = await chromium.launch({
  executablePath:
    "/home/alex/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
const fails = [];
page.on("console", (m) => {
  if (m.type() === "error") errs.push(m.text());
});
page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
page.on("response", (r) => {
  if (r.status() >= 400) fails.push(r.status() + " " + r.url());
});
for (const path of ["/dishes/tom-yum/", "/dishes/laksa/", "/compare/"]) {
  errs.length = 0;
  fails.length = 0;
  await page.goto(base + path, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForTimeout(1200);
  console.log(
    path,
    "| console errors:",
    errs.length,
    "| network >=400:",
    fails.length,
  );
  for (const f of fails) console.log("    ", f);
  for (const e of errs) console.log("   ERR", e.slice(0, 100));
}
await browser.close();
