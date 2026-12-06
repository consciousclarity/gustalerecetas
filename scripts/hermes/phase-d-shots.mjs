#!/usr/bin/env node
/**
 * THE REVIEW SCREENSHOTS.
 *
 * Three of them, each answering one question a reviewer would ask:
 *
 *   century-egg-tofu-study-1280.png
 *       Does the OPTIONAL STUDY render? -- scrolled to the study
 *       widget itself, not the hero.
 *
 *   nasi-padang-study-1280.png
 *       The same, for a dish whose study is a different shape.
 *
 *   shakshuka-practice-1280.png
 *       Does the COMPARISON read? -- with clean header clearance above
 *       "How Shakshuka is prepared".
 *
 * THE ASTRO DEV TOOLBAR IS REMOVED BEFORE EVERY CAPTURE. It is a
 * floating control that sits over the content in the bottom-left
 * corner, and in a review screenshot it reads as a piece of the site.
 * It is removed from the DOM -- not hidden with CSS -- so it cannot
 * cast a shadow into the capture.
 *
 * THE SCROLL IS TAKEN AND THEN CHECKED.
 *
 * The page GROWS while the islands hydrate, so a scroll taken too
 * early lands somewhere else entirely -- and the screenshot looks
 * plausible while showing the wrong section. That happened: the first
 * attempt scrolled to the study and captured the History section.
 *
 * So the scroll is taken, the position is measured, and if the module
 * is not fully in frame the shot FAILS. A screenshot that shows the
 * wrong part of the page is worse than no screenshot.
 *
 * The shots are taken against the LOCAL PREVIEW stack, never live.
 *
 * USAGE
 * -----
 *     BASE_URL=http://127.0.0.1:4331 node scripts/hermes/phase-d-shots.mjs
 */
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4331";
const OUT = process.env.SHOT_DIR ?? "/tmp/phase-d-shots";

// The toolbar, and the overlay it mounts. Both are removed.
const STRIP_TOOLBAR = () => {
  for (const el of document.querySelectorAll(
    "astro-dev-toolbar, astro-dev-overlay",
  )) {
    el.remove();
  }
};

const SHOTS = [
  {
    // The INTERACTIVE study. This is the one that has to be shown, because
    // it is the only study shape that RESPONDS -- and a screenshot of a
    // static page cannot show that. The chooser is the whole point of
    // the optional study, so it gets a shot of its own.
    slug: "beyaynetu",
    file: "beyaynetu-study-1280.png",
    width: 1280,
    // The STUDY CARD, not just the chooser inside it. The chooser's own
    // prompt line sits BELOW the card's first line ("Beyaynetu is eaten
    // with the hands..."), and focusing on the chooser alone scrolls that
    // first line up under the sticky header. Focusing on the card keeps
    // the whole study in frame.
    focus: ".field-guide-practice__study",
    pad: 24,
  },
  {
    slug: "century-egg-tofu",
    file: "century-egg-tofu-study-1280.png",
    width: 1280,
    focus: ".field-guide-practice__study",
    pad: 24,
  },
  {
    slug: "nasi-padang",
    file: "nasi-padang-study-1280.png",
    width: 1280,
    focus: ".field-guide-practice__study",
    pad: 24,
  },
  {
    slug: "shakshuka",
    file: "shakshuka-practice-1280.png",
    width: 1280,
    // The COMPARISON, with clearance above it -- the page's own section
    // nav would otherwise crowd the heading.
    focus: ".field-guide-practice",
    pad: 40,
  },
];

// THE STICKY HEADER.
//
// The site's header is `position: sticky` and 69px tall, so it stays
// at the top of the viewport however far the page is scrolled. A
// module scrolled to the very top of the viewport is therefore UNDER
// the header -- the shot shows the header's lower half where the
// module's heading should be.
//
// So the clearance is the header's height PLUS the requested padding,
// and the height is MEASURED rather than assumed.
const scrollTo = ({ sel, pad }) => {
  const el = document.querySelector(sel);
  if (!el) return;
  const header = document.querySelector("header");
  const headerHeight = header ? header.getBoundingClientRect().height : 0;
  const r = el.getBoundingClientRect();
  window.scrollTo(0, Math.max(0, r.top + window.scrollY - pad - headerHeight));
};

let failures = 0;

const browser = await chromium.launch();

for (const shot of SHOTS) {
  const page = await browser.newPage({
    viewport: { width: shot.width, height: 900 },
    deviceScaleFactor: 1,
  });
  // NOT `networkidle`: the Astro dev server holds a connection open,
  // so the network never goes idle and the wait always times out.
  const res = await page.goto(`${BASE_URL}/dishes/${shot.slug}/`, {
    waitUntil: "domcontentloaded",
  });
  if (res?.status() !== 200) {
    console.error(`  FAIL -- ${shot.slug} answered ${res?.status()}`);
    failures += 1;
    await page.close();
    continue;
  }

  // Let the islands hydrate: the practice modules are interactive, and
  // the page's height changes as they do.
  await page.waitForSelector(shot.focus, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);

  // Take the scroll, settle, take it AGAIN: the page may have grown
  // while the islands hydrated, and a scroll taken against the old
  // height lands in the wrong place.
  await page.evaluate(scrollTo, { sel: shot.focus, pad: shot.pad });
  await page.waitForTimeout(400);
  await page.evaluate(scrollTo, { sel: shot.focus, pad: shot.pad });
  await page.waitForTimeout(400);

  // The toolbar is re-mounted by Astro's dev client after hydration.
  await page.evaluate(STRIP_TOOLBAR);
  await page.waitForTimeout(150);

  // AND CHECK THAT THE RIGHT THING IS IN FRAME. A screenshot of the
  // wrong section is worse than no screenshot.
  const inFrame = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { ok: false, why: "the element is not in the DOM" };
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight;
    const header = document.querySelector("header");
    const headerHeight = header ? header.getBoundingClientRect().height : 0;
    if (r.bottom < 0 || r.top > vh) {
      return { ok: false, why: `it is off screen (top ${Math.round(r.top)})` };
    }
    if (r.top < headerHeight) {
      return {
        ok: false,
        why: `it starts under the sticky header (top ${Math.round(r.top)}, the header is ${Math.round(headerHeight)}px tall)`,
      };
    }
    if (r.bottom > vh) {
      return {
        ok: false,
        why: `it runs past the bottom of the viewport (bottom ${Math.round(r.bottom)}, the viewport is ${vh})`,
      };
    }
    return { ok: true, top: Math.round(r.top), bottom: Math.round(r.bottom) };
  }, shot.focus);

  if (!inFrame.ok) {
    console.error(
      `  FAIL -- ${shot.slug}: ${shot.focus} is not fully in frame: ${inFrame.why}`,
    );
    failures += 1;
    await page.close();
    continue;
  }

  await page.screenshot({ path: `${OUT}/${shot.file}` });
  console.log(
    `  ok   ${shot.file} -- ${shot.slug}, ${shot.focus} at ${inFrame.top}..${inFrame.bottom}`,
  );
  await page.close();
}

await browser.close();

if (failures) {
  console.error(`\nTHE SHOTS FAILED -- ${failures} failure(s)`);
  process.exit(1);
}
console.log(`\nTHE SHOTS ARE READY -- ${SHOTS.length} capture(s) in ${OUT}`);
