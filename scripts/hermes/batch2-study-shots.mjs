/**
 * The Batch 2 STUDY captures.
 *
 * The two study screenshots the PR carries -- `tom-yum-study-1280.png`
 * and `chongqing-hot-pot-study-1280.png` -- are captured here, and
 * NOT by the study gate.
 *
 * WHY A SEPARATE SCRIPT. The study gate screenshots the page as it
 * stands after its interaction checks, which is the TOP of the page:
 * the OVERVIEW hero. That is a picture of the dish, not of the study,
 * so a reader cannot see the thing the file is named after. It also
 * leaves Astro's dev toolbar in the frame.
 *
 * So this script scrolls the study's own steps into view and removes
 * the toolbar from the DOM before the capture. The capture then shows
 * the three study steps, which is what the file claims to be.
 *
 * THE DEV TOOLBAR IS REMOVED FROM THE DOM
 * ----------------------------------------
 * Not hidden with CSS -- removed -- so it cannot cast a shadow into
 * the capture. Astro's dev client re-mounts it after hydration, so it
 * is removed again immediately before each capture.
 *
 * A capture that found nothing would be a capture that PROVED
 * NOTHING, so this script fails in that case rather than writing a
 * picture of an empty page.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = process.env.SHOT_DIR ?? "/tmp/batch2-study-shots";

const DISHES = [
  { slug: "tom-yum", label: "tom-yum" },
  { slug: "chongqing-hot-pot", label: "chongqing-hot-pot" },
];

const TOOLBAR_SELECTOR = "astro-dev-toolbar, astro-dev-overlay";

/**
 * Blank the toolbar's SHADOW DOM, then remove the element.
 *
 * The element `astro-dev-toolbar` has `display: contents` and a
 * shadow root holding the visible bar -- so removing the element is
 * the right way to take it out of the frame, and blanking the
 * shadow root first is what stops a re-mounted copy from painting
 * while it is on its way in.
 *
 * The `display: none` rule on the HOST does not hide the shadow
 * content: the shadow's own children carry their own display
 * values, so they keep painting. The rule that works is the one
 * that reaches INTO the shadow root.
 */
/**
 * Remove the dev toolbar, and KEEP IT REMOVED.
 *
 * Astro's dev client mounts its toolbar inside an ASYNC
 * `DOMContentLoaded` handler, and it mounts a custom element that
 * renders its own shadow DOM. So:
 *
 *   * a single removal can be undone a frame later, and
 *   * the count has to be taken AFTER the removal, or the check
 *     fails for a toolbar that is not in the capture.
 *
 * So a MutationObserver is installed on the document and removes
 * the toolbar the instant it is appended. The observer is what makes
 * the removal STICK; the polling is what proves it stuck.
 */
const installToolbarRemover = (page) =>
  page.evaluate((selector) => {
    if (window.__gustaleToolbarRemover) return;
    window.__gustaleToolbarRemover = true;

    const strip = () => {
      for (const el of document.querySelectorAll(selector)) {
        // Blank the shadow root first: the visible bar lives in there.
        if (el.shadowRoot) {
          for (const node of el.shadowRoot.querySelectorAll("*")) {
            node.style.setProperty("display", "none", "important");
          }
        }
        el.remove();
      }
    };

    const style = document.createElement("style");
    style.setAttribute("data-gustale-toolbar-backstop", "true");
    style.textContent = `${selector} { display: none !important; }`;
    document.head.appendChild(style);

    const observer = new MutationObserver(strip);
    const start = () => {
      strip();
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    };
    if (document.documentElement) {
      start();
    } else {
      document.addEventListener("DOMContentLoaded", start, { once: true });
    }
  }, TOOLBAR_SELECTOR);

/**
 * Poll until the toolbar has been absent for several consecutive
 * checks -- so the capture is taken only when it is certain to be
 * gone, not merely gone at one instant.
 */
const stripToolbarUntilStable = async (page, polls = 15, gapMs = 120) => {
  let quiet = 0;
  for (let i = 0; i < polls; i += 1) {
    const count = await page.evaluate((selector) => {
      for (const el of document.querySelectorAll(selector)) {
        if (el.shadowRoot) {
          for (const node of el.shadowRoot.querySelectorAll("*")) {
            node.style.setProperty("display", "none", "important");
          }
        }
        el.remove();
      }
      return document.querySelectorAll(selector).length;
    }, TOOLBAR_SELECTOR);
    if (count === 0) {
      quiet += 1;
      // Five quiet polls in a row: the toolbar is not coming back.
      if (quiet >= 5) return 0;
    } else {
      quiet = 0;
    }
    await page.waitForTimeout(gapMs);
  }
  return quiet >= 5 ? 0 : 1;
};

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

let failures = 0;
const fail = (msg) => {
  console.log(`  FAIL  ${msg}`);
  failures += 1;
};

for (const dish of DISHES) {
  const label = `${dish.label}-study-1280`;
  console.log(`\n-- ${label}`);

  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 1400 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  // The remover is installed on `addInitScript`, so it is in place
  // BEFORE the page's own scripts run -- the dev client mounts its
  // toolbar while the page is loading, and an observer installed
  // after that would miss the first mount.
  await page.addInitScript((selector) => {
    const strip = () => {
      for (const el of document.querySelectorAll(selector)) {
        // Blank the shadow root first: the visible bar lives in there,
        // and it paints even when the host is display:none.
        if (el.shadowRoot) {
          for (const node of el.shadowRoot.querySelectorAll("*")) {
            node.style.setProperty("display", "none", "important");
          }
        }
        el.remove();
      }
    };
    const style = document.createElement("style");
    style.setAttribute("data-gustale-toolbar-backstop", "true");
    style.textContent = `${selector} { display: none !important; }`;
    (document.head ?? document.documentElement).appendChild(style);
    const observer = new MutationObserver(strip);
    const start = () => {
      strip();
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    };
    if (document.documentElement) {
      start();
    } else {
      document.addEventListener("DOMContentLoaded", start, { once: true });
    }
  }, TOOLBAR_SELECTOR);

  await page.goto(`${BASE}/dishes/${dish.slug}/`, {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector(".field-guide-study__steps", { timeout: 30000 });

  // The study module is NOT in a hidden tab panel -- it renders at the
  // bottom of the practice section -- so there is nothing to open. It
  // is simply a long way down the document.
  //
  // SCROLL THE STEPS INTO VIEW. The capture is a viewport capture, so
  // without this it is a picture of whatever was at the top of the page:
  // the OVERVIEW hero.
  await page.evaluate(() => {
    const steps = document.querySelector(".field-guide-study__steps");
    if (steps) {
      steps.scrollIntoView({ block: "center", behavior: "instant" });
    }
  });
  await page.waitForTimeout(600);

  // The toolbar is removed from the DOM BEFORE the measurement, because
  // Astro's dev client re-mounts it after hydration -- so a count taken
  // first would count a toolbar that is about to be removed, and the
  // check would fail for a frame that is not in the capture.
  //
  // And it is removed UNTIL IT STAYS REMOVED, because the dev client
  // can re-mount it a frame later.
  const toolbarStable = await stripToolbarUntilStable(page);
  if (toolbarStable !== 0) {
    fail(`${label}: the dev toolbar would not stay removed from the DOM`);
  }

  const state = await page.evaluate(() => {
    const steps = Array.from(
      document.querySelectorAll(".field-guide-study__step"),
    );
    const labels = steps.map((s) =>
      (s.querySelector(".field-guide-study__step-label")?.textContent ?? "").trim(),
    );
    const texts = steps.map((s) =>
      (s.querySelector(".field-guide-study__step-text")?.textContent ?? "").trim(),
    );
    const module = document.querySelector(".field-guide-practice__study");
    const heading = module?.querySelector("h2,h3,h4")?.textContent?.trim() ?? "";
    const toolbar = document.querySelectorAll(
      "astro-dev-toolbar, astro-dev-overlay",
    ).length;
    const rect = document
      .querySelector(".field-guide-study__steps")
      ?.getBoundingClientRect();
    // Is EVERY step inside the captured viewport? A capture that shows
    // two of the three steps is a capture that proves less than it
    // claims to.
    const allInFrame = steps.every((s) => {
      const r = s.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    });
    return {
      steps: steps.length,
      labels,
      texts,
      heading,
      toolbar,
      inFrame: rect ? rect.top < window.innerHeight && rect.bottom > 0 : false,
      allInFrame,
      top: rect ? Math.round(rect.top) : null,
      scrollY: Math.round(window.scrollY),
    };
  });

  // One more strip IMMEDIATELY before the capture: the observer keeps
  // the toolbar out, but the check below counts what is in the DOM.
  await page.evaluate((selector) => {
    for (const el of document.querySelectorAll(selector)) {
      el.remove();
    }
  }, TOOLBAR_SELECTOR);

  if (state.steps < 2) {
    fail(`${label}: the study shows ${state.steps} step(s), expected 2 or more`);
  }
  if (!state.inFrame) {
    fail(`${label}: the study steps were not in the frame (top=${state.top})`);
  }
  if (!state.allInFrame) {
    fail(`${label}: not every study step fits in the captured viewport`);
  }
  if (state.toolbar !== 0) {
    fail(`${label}: ${state.toolbar} dev-toolbar element(s) were in the DOM`);
  }
  if (state.texts.some((t) => !t)) {
    fail(`${label}: a study step has no text`);
  }

  await page.screenshot({
    path: `${OUT}/${label}.png`,
    fullPage: false,
  });

  console.log(
    `  ok    ${label}.png  heading="${state.heading}"  steps=${state.steps}  labels=[${state.labels.join(
      " | ",
    )}]  toolbar=${state.toolbar}  scrollY=${state.scrollY}`,
  );
  await ctx.close();
}

await browser.close();

console.log("");
if (failures) {
  console.log(`THE BATCH 2 STUDY SHOTS FAILED -- ${failures} failure(s)`);
  process.exit(1);
}
console.log("THE BATCH 2 STUDY SHOTS ARE GOOD");
