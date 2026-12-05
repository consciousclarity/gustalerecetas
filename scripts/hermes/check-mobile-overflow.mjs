import { chromium } from "playwright";

/**
 * THE MOBILE OVERFLOW CHECK.
 *
 * The review asked for `document.documentElement.scrollWidth <=
 * window.innerWidth` at 320 and 390. This measures it on the two
 * pages the review named, and also measures the two specific things
 * the review said were broken:
 *
 *   - the ingredient baseline list (the grid that pushed Tamarind off
 *     the right edge);
 *   - the sticky section nav (the thing that wrapped into three rows).
 */

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const WIDTHS = [320, 390];
const PAGES = [
  { path: "/dishes/chongqing-hot-pot/", name: "chongqing" },
  { path: "/dishes/laksa/", name: "laksa" },
  { path: "/preview/field-guide/bibimbap/", name: "bibimbap" },
];

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

let failures = 0;

for (const width of WIDTHS) {
  for (const page of PAGES) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const p = await context.newPage();
    await p.goto(`${BASE}${page.path}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    await p.waitForTimeout(4000);

    const result = await p.evaluate(() => {
      const doc = document.documentElement;
      const nav = document.querySelector(".dsn__list");
      const baseline = document.querySelector(".field-guide-baseline__list");
      const navBox = nav?.getBoundingClientRect();
      const cs = nav ? getComputedStyle(nav.parentElement) : null;

      // A scroller's own content is EXPECTED to be wider than the
      // viewport -- that is what makes it a scroller. So an element
      // inside a horizontal scroller is not an offender.
      const inScroller = (el) => {
        for (let n = el; n; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (
            s.overflowX === "auto" ||
            s.overflowX === "scroll" ||
            s.overflowX === "hidden" ||
            s.overflowX === "clip"
          ) {
            return true;
          }
        }
        return false;
      };

      // THE WIDEST OFFENDER: any element whose right edge is past the
      // viewport. This is what "overflow" means in practice.
      const offenders = [];
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.right > window.innerWidth + 1) {
          // The element itself may BE the scroller (a strip that runs
          // off the edge is the strip, not a defect), so only its
          // DESCENDANTS are exempt.
          if (inScroller(el)) continue;
          offenders.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className || "").slice(0, 60),
            right: Math.round(r.right),
            width: Math.round(r.width),
          });
        }
      }
      const realOffenders = offenders;

      const baselineItems = baseline
        ? Array.from(baseline.querySelectorAll("li")).map((li) => {
            const r = li.getBoundingClientRect();
            return {
              text: (li.textContent || "").trim().slice(0, 24),
              left: Math.round(r.left),
              right: Math.round(r.right),
              top: Math.round(r.top),
            };
          })
        : [];

      return {
        scrollWidth: doc.scrollWidth,
        innerWidth: window.innerWidth,
        overflows: doc.scrollWidth > window.innerWidth,
        offenders: realOffenders.slice(0, 6),
        offenderCount: realOffenders.length,
        navRows: nav
          ? new Set(
              Array.from(nav.children).map((c) =>
                Math.round(c.getBoundingClientRect().top),
              ),
            ).size
          : null,
        navHeight: navBox ? Math.round(navBox.height) : null,
        navWrap: nav ? getComputedStyle(nav).flexWrap : null,
        navOverflowX: nav ? getComputedStyle(nav).overflowX : null,
        navBackground: cs ? cs.backgroundColor : null,
        navPosition: cs ? cs.position : null,
        baselineDisplay: baseline ? getComputedStyle(baseline).display : null,
        baselineWrap: baseline ? getComputedStyle(baseline).flexWrap : null,
        baselineItems,
        baselinePastRight: baselineItems.filter(
          (i) => i.right > window.innerWidth + 1,
        ),
      };
    });

    const label = `${page.name}@${width}`;
    const bad = [];
    if (result.overflows) {
      bad.push(
        `the document scrolls sideways: scrollWidth ${result.scrollWidth} > innerWidth ${result.innerWidth}`,
      );
    }
    if (result.offenderCount > 0) {
      bad.push(
        `${result.offenderCount} element(s) past the right edge: ` +
          result.offenders
            .map((o) => `${o.tag}.${o.cls}@${o.right}`)
            .join(", "),
      );
    }
    if (result.baselinePastRight.length > 0) {
      bad.push(
        "baseline items past the right edge: " +
          result.baselinePastRight.map((i) => i.text).join(", "),
      );
    }
    if (result.navRows !== null && result.navRows > 1) {
      bad.push(`the section nav is ${result.navRows} rows tall`);
    }

    console.log(
      `  ${bad.length === 0 ? "ok  " : "FAIL"} ${label}: ` +
        `scrollWidth ${result.scrollWidth} / innerWidth ${result.innerWidth}` +
        (result.navRows !== null
          ? ` | nav ${result.navRows} row(s), ${result.navHeight}px, wrap=${result.navWrap}, overflowX=${result.navOverflowX}, bg=${result.navBackground}`
          : "") +
        (result.baselineDisplay
          ? ` | baseline display=${result.baselineDisplay} wrap=${result.baselineWrap}`
          : ""),
    );
    for (const b of bad) console.log(`    - ${b}`);

    if (bad.length === 0) failures += 0;
    else failures += 1;

    await context.close();
  }
}

await browser.close();
console.log("");
console.log(`  the pages that failed: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
