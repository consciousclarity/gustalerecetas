#!/usr/bin/env node
/**
 * THE PHASE C SCREENSHOTS.
 *
 * Takes the two families of picture the Phase C review needs:
 *
 *   1. THE PUBLIC READER VIEW -- the `DishAnatomyExplorer` with the
 *      REAL MiniMax illustration, at 1280px and at 390px, with the
 *      markers where the editor put them.
 *
 *   2. THE ADMIN EDITOR -- the click-to-annotate editor with a marker
 *      placed, and the SAME editor in its invalidated-after-replacement
 *      state.
 *
 * NO DEV TOOLBAR. The Astro dev toolbar is stripped from the page
 * before the screenshot, because a toolbar in a review screenshot is
 * noise the reviewer has to look past.
 *
 * Usage:
 *   node scripts/hermes/phase-c-screenshots.mjs
 *   BASE_URL=http://127.0.0.1:4321 node scripts/hermes/phase-c-screenshots.mjs
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = process.env.SHOT_DIR ?? "/tmp/phasec-shots";
const DISH = process.env.PREVIEW_DISH ?? "laksa";

/**
 * The Astro dev toolbar is a `<astro-dev-toolbar>` element, fixed to
 * the bottom-left. It is removed, not hidden, so it cannot overlap
 * anything in the picture.
 */
const STRIP_DEV_TOOLBAR = `
  const toolbar = document.querySelector('astro-dev-toolbar');
  if (toolbar) toolbar.remove();
  const style = document.createElement('style');
  style.textContent = 'astro-dev-toolbar, astro-dev-overlay { display: none !important; }';
  document.head.appendChild(style);
`;

async function shoot(page, name, options = {}) {
  await page.screenshot({ path: `${OUT}/${name}.png`, ...options });
  console.log(`  wrote ${OUT}/${name}.png`);
}

/**
 * The anatomy section is far down the page. Scroll it into view so the
 * screenshot is of the anatomy, not of the header.
 */
async function scrollToAnatomy(page) {
  await page.evaluate(() => {
    const el = document.querySelector(".field-guide-anatomy");
    if (el) el.scrollIntoView({ block: "start" });
  });
  await page.waitForTimeout(700);
}

async function main() {
  await mkdir(OUT, { recursive: true });

  const browser = await chromium.launch({
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    // ── 1. THE PUBLIC READER VIEW ───────────────────────────────────
    for (const [label, width, height] of [
      ["1280", 1280, 900],
      ["390", 390, 844],
    ]) {
      const context = await browser.newContext({
        viewport: { width: Number(width), height: Number(height) },
        deviceScaleFactor: 2,
      });
      const page = await context.newPage();
      await page.goto(`${BASE_URL}/dishes/${DISH}/`, {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.addScriptTag({ content: STRIP_DEV_TOOLBAR });
      // The dev server holds a websocket open, so `networkidle` never
      // settles. Wait for the ANATOMY itself instead -- that is the
      // thing the screenshot is of, and waiting for it is what makes
      // the picture show the markers rather than an empty frame.
      await page
        .waitForSelector(".field-guide-anatomy", { timeout: 30000 })
        .catch(() => {
          console.log("  WARNING: the anatomy did not reach the page");
        });
      await page.waitForTimeout(1500);
      await scrollToAnatomy(page);
      await shoot(page, `public-anatomy-${label}`);

      // THE WHOLE ANATOMY SECTION.
      //
      // The viewport shot is the one a reader sees, but it cuts the
      // legend in half at 1280px, and a reviewer cannot check that all
      // eight entries are there from a picture that shows four. So
      // there is a second picture: the anatomy section, whole.
      const section = page.locator(".field-guide-anatomy").first();
      if (await section.count()) {
        await section.screenshot({ path: `${OUT}/public-anatomy-section-${label}.png` });
        console.log(`  wrote ${OUT}/public-anatomy-section-${label}.png`);
      }

      // The scope dialog, open, with the AI provenance in it.
      const scope = page.locator(".field-guide-anatomy__scope").first();
      if (await scope.count()) {
        await scope.click();
        await page.waitForTimeout(500);
        await shoot(page, `public-scope-dialog-${label}`);
        await page.keyboard.press("Escape");
      }

      await context.close();
      console.log(`  the public view at ${label}px`);
    }

    // ── 2. THE ADMIN EDITOR ─────────────────────────────────────────
    // The admin page needs a session. The preview signs one in through
    // the API's own sign-in, using the seeded editor's credentials.
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    // THE ADMIN SESSION.
    //
    // The admin page is admin-only, so the preview signs in through the
    // API's own sign-in and adds the session cookies to the browser
    // context. The cookies come from a FILE -- they are never written
    // into this script, and never printed.
    const cookieFile = process.env.ADMIN_COOKIE_FILE;
    if (cookieFile) {
      const { readFile } = await import("node:fs/promises");
      const raw = await readFile(cookieFile, "utf8");
      const cookies = [];
      for (const line of raw.split("\n")) {
        if (!line.trim()) continue;
        // A Netscape cookie file marks a HttpOnly cookie with a
        // `#HttpOnly_` PREFIX, not with a leading `#`. A cookie file
        // whose HttpOnly cookies are skipped by a naive `startsWith("#")`
        // carries no session at all -- which is exactly what happened
        // the first time this ran.
        const isHttpOnly = line.startsWith("#HttpOnly_");
        if (!isHttpOnly && line.startsWith("#")) continue;
        const parts = line.replace(/^#HttpOnly_/, "").split("\t");
        if (parts.length < 7) continue;
        cookies.push({
          name: parts[5],
          value: parts[6],
          domain: parts[0],
          path: parts[2],
        });
      }
      await context.addCookies(cookies);
      console.log(`  the admin session carries ${cookies.length} cookies`);
    }

    const adminUrl = `${BASE_URL}/admin/dishes/${DISH}/`;
    await page.goto(adminUrl, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.addScriptTag({ content: STRIP_DEV_TOOLBAR });
    // The editor fetches the dish and the illustration panel, so the
    // panel is WAITED FOR rather than slept on. A screenshot taken
    // while it says "Loading the illustration panel..." proves nothing
    // about the editor.
    await page
      .waitForSelector(".admin-illustration-editor", { timeout: 30000 })
      .catch(() => {
        console.log("  WARNING: the illustration editor did not render");
      });
    await page.waitForTimeout(2000);

    if (page.url().includes("/login") || page.url().includes("sign-in")) {
      console.log(
        "  the admin page redirected to a sign-in; capturing that instead",
      );
      await shoot(page, "admin-signin");
      await context.close();
      return;
    }

    await page.waitForTimeout(1200);
    await shoot(page, "admin-editor");

    // The editor's own region, so the reviewer sees the picture and
    // the marker fields together.
    const editor = page.locator(".admin-illustration-editor").first();
    if (await editor.count()) {
      await editor.scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await shoot(page, "admin-editor-detail");
    }

    // THE APPROVED PANEL.
    //
    // It is BELOW the brief form and the generations list, so a
    // viewport shot of the editor's top shows the FORM and nothing
    // else. The reviewer needs the picture, the markers and the marker
    // fields -- which is what this shot is for.
    const approved = page.locator(".admin-illustration-editor img").first();
    if (await approved.count()) {
      await approved.scrollIntoViewIfNeeded();
      await page.waitForTimeout(800);
      await shoot(page, "admin-editor-approved");
    } else {
      console.log("  WARNING: no approved illustration is shown");
    }

    // The whole editor, so nothing is cut off.
    if (await editor.count()) {
      await editor.screenshot({ path: `${OUT}/admin-editor-whole.png` });
      console.log(`  wrote ${OUT}/admin-editor-whole.png`);
    }

    // A SELECTED MARKER.
    //
    // The marker FIELDS -- number, label, the native label, what it
    // does, the component reference and the percentages -- are shown
    // for the SELECTED marker. So the reviewer has to see one
    // selected, or the shot shows a picture with pins on it and no
    // way to tell that the fields are editable.
    const markerButton = page
      .locator('.admin-illustration-editor button[aria-label^="Marker "]')
      .first();
    if (await markerButton.count()) {
      await markerButton.click();
      await page.waitForTimeout(700);
      await markerButton.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await shoot(page, "admin-marker-selected");

      // THE MARKER FIELDS THEMSELVES.
      //
      // They are in a panel BELOW the picture, and the picture is tall,
      // so a viewport shot of the selected marker shows the picture and
      // the top edge of the panel and nothing else. This shot is of the
      // PANEL, so the reviewer sees the fields and their values.
      const fields = page.locator(".admin-illustration-fields").first();
      if (await fields.count()) {
        await fields.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        await fields.screenshot({ path: `${OUT}/admin-marker-fields.png` });
        console.log(`  wrote ${OUT}/admin-marker-fields.png`);
      } else {
        console.log("  WARNING: the marker fields panel is not there");
      }

      // THE INVALIDATED STATE.
      //
      // A picture was replaced, so the annotations on it were measured
      // against the OLD picture and are now flagged. This is the state
      // the editor must make obvious -- a reader must never be shown a
      // coordinate that was measured on a different picture.
      const invalidated = page
        .locator(".admin-illustration-editor")
        .getByText(/re-confirm|needs review|invalid/i)
        .first();
      if (await invalidated.count()) {
        await invalidated.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        await shoot(page, "admin-invalidated");
        console.log(`  wrote ${OUT}/admin-invalidated.png`);
      } else {
        console.log(
          "  NOTE: no invalidated-annotation warning is showing",
        );
      }

      // THE PICTURE, ON ITS OWN.
      //
      // The invalidated marker is RED and the confirmed ones are dark
      // green, but in a full-page shot that difference is a few pixels
      // across. So the picture is shot by itself, where the reviewer
      // can see which markers are flagged.
      const picture = page.locator(".admin-illustration-editor figure").first();
      if (await picture.count()) {
        await picture.scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await picture.screenshot({ path: `${OUT}/admin-markers.png` });
        console.log(`  wrote ${OUT}/admin-markers.png`);
      }
    } else {
      console.log("  WARNING: no marker button was found to select");
    }

    await context.close();
  } finally {
    await browser.close();
  }

  console.log(`\nTHE SCREENSHOTS ARE IN ${OUT}`);
}

main().catch((error) => {
  console.error("THE SCREENSHOTS FAILED:", error);
  process.exit(1);
});
