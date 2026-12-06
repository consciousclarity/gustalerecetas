#!/usr/bin/env node
/**
 * THE PHASE C AXE GATE.
 *
 * The Phase A gate checks the reader's anatomy page. This one checks
 * the TWO things Phase C added:
 *
 *   1. THE READER VIEW of an AI illustration -- the picture, its
 *      markers, its legend and the new "this is an AI illustration"
 *      caption, at 320, 390, 768 and 1280px.
 *
 *   2. THE ADMIN EDITOR -- the brief form, the marker buttons and the
 *      marker fields, which is a page the reader never sees and the
 *      Phase A gate therefore never looks at.
 *
 * WHY A GATE AND NOT "THE PAGE LOOKED FINE"
 * ------------------------------------------
 * Because a page that renders nothing has no violations. So this gate
 * ASSERTS that the things it is checking actually rendered -- the
 * markers, the caption, the fields -- and FAILS if they did not. A
 * gate that judges nothing is not a pass.
 *
 * Usage:
 *   node scripts/hermes/phase-c-axe-gate.mjs
 *   BASE_URL=http://127.0.0.1:4321 ADMIN_COOKIE_FILE=/tmp/cookies.txt \
 *     node scripts/hermes/phase-c-axe-gate.mjs
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

async function loadAxeSource() {
  const pkgPath = fileURLToPath(import.meta.resolve("axe-core/package.json"));
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  const main = pkg.main ?? "axe.js";
  const file = join(dirname(pkgPath), main);
  const source = await readFile(file, "utf8");
  return source;
}

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const DISH = process.env.PREVIEW_DISH ?? "laksa";
const ADMIN_COOKIE_FILE = process.env.ADMIN_COOKIE_FILE;

const WIDTHS = [320, 390, 768, 1280];

/** The rules the repo has committed to holding. The same set as the CI gate. */
const AXE_OPTIONS = {
  runOnly: {
    type: "tag",
    values: [
      "wcag2a",
      "wcag2aa",
      "wcag21a",
      "wcag21aa",
      "wcag22aa",
      "best-practice",
    ],
  },
  rules: {
    // WCAG 2.2's target-size rule is gated behind a flag in axe.
    "target-size": { enabled: true },
  },
};

const axeSource = await loadAxeSource();
const browser = await chromium.launch({
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const allViolations = [];
let failures = 0;

try {
  // ── 1. THE READER VIEW ─────────────────────────────────────────────
  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/dishes/${DISH}/`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.addScriptTag({ content: axeSource });

    // THE MARKERS ARE RENDERED BY REACT, AFTER HYDRATION. So the gate
    // WAITS for them rather than counting them at `domcontentloaded` and
    // reporting zero -- which is the failure mode this gate exists to
    // catch, and it would have caught itself.
    await page
      .waitForSelector(".field-guide-marker", { timeout: 20000 })
      .catch(() => {
        console.log("  WARNING: the markers did not appear");
      });
    await page.waitForTimeout(800);

    // THE THING MUST HAVE RENDERED. A gate that measures an empty page
    // reports no violations and proves nothing.
    const rendered = await page.evaluate(() => {
      const markers = document.querySelectorAll(".field-guide-marker").length;
      const caption = document.querySelector(".field-guide-anatomy__ai-note");
      const legend = document.querySelectorAll(
        ".field-guide-anatomy__legend li",
      ).length;
      const image = document.querySelector(".field-guide-anatomy__image");
      return {
        markers,
        caption: caption ? (caption.textContent?.trim() ?? "") : null,
        legend,
        imageLoaded: image ? image.complete && image.naturalWidth > 0 : false,
      };
    });

    if (rendered.markers === 0) {
      console.log(
        `  FAIL -- NO markers were rendered at ${width}px, so the gate judged NOTHING`,
      );
      failures += 1;
    }
    if (!rendered.caption) {
      console.log(
        `  FAIL -- the AI-illustration caption is NOT on the page at ${width}px`,
      );
      failures += 1;
    }
    if (!rendered.imageLoaded) {
      console.log(`  FAIL -- the illustration did not load at ${width}px`);
      failures += 1;
    }
    if (rendered.legend === 0) {
      console.log(`  FAIL -- the legend is empty at ${width}px`);
      failures += 1;
    }

    const results = await page.evaluate(async (options) => {
      // @ts-expect-error -- axe is injected, not imported.
      return await window.axe.run(document, options);
    }, AXE_OPTIONS);

    for (const violation of results.violations) {
      allViolations.push({ width, violation });
    }
    console.log(
      `  ${width}px: ${results.violations.length} violations, ` +
        `${rendered.markers} markers, caption ${rendered.caption ? "present" : "MISSING"}, ` +
        `legend ${rendered.legend}, image ${rendered.imageLoaded ? "loaded" : "MISSING"}`,
    );
    await context.close();
  }

  // ── 2. THE ADMIN EDITOR ────────────────────────────────────────────
  if (ADMIN_COOKIE_FILE) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();

    const raw = await readFile(ADMIN_COOKIE_FILE, "utf8");
    const cookies = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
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

    await page.goto(`${BASE_URL}/admin/dishes/${DISH}/`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page
      .waitForSelector(".admin-illustration-editor", { timeout: 30000 })
      .catch(() => {
        console.log("  FAIL -- the illustration editor did not render");
        failures += 1;
      });
    await page.waitForTimeout(1500);
    await page.addScriptTag({ content: axeSource });

    const rendered = await page.evaluate(() => {
      const editor = document.querySelector(".admin-illustration-editor");
      const buttons = editor ? editor.querySelectorAll("button").length : 0;
      const inputs = editor
        ? editor.querySelectorAll("input, textarea, select").length
        : 0;
      const picture = editor?.querySelector("figure img");
      return {
        buttons,
        inputs,
        pictureLoaded: picture
          ? picture.complete && picture.naturalWidth > 0
          : false,
      };
    });

    if (rendered.buttons === 0) {
      console.log(
        "  FAIL -- the admin editor has NO buttons, so the gate judged NOTHING",
      );
      failures += 1;
    }
    if (rendered.inputs === 0) {
      console.log(
        "  FAIL -- the admin editor has NO fields, so the gate judged NOTHING",
      );
      failures += 1;
    }

    const results = await page.evaluate(async (options) => {
      // @ts-expect-error -- axe is injected, not imported.
      return await window.axe.run(document, options);
    }, AXE_OPTIONS);

    for (const violation of results.violations) {
      allViolations.push({ width: "admin", violation });
    }
    console.log(
      `  admin: ${results.violations.length} violations, ` +
        `${rendered.buttons} buttons, ${rendered.inputs} fields, ` +
        `picture ${rendered.pictureLoaded ? "loaded" : "MISSING"}`,
    );
    await context.close();
  } else {
    console.log(
      "  (the admin editor was NOT checked: ADMIN_COOKIE_FILE is not set)",
    );
  }
} finally {
  await browser.close();
}

/**
 * THE PRE-EXISTING VIOLATIONS.
 *
 * The admin page has three violations that are NOT Phase C's. They
 * live in `AdminDishEditor.tsx` -- the identity form's `role` and its
 * `aria-labelledby`, and the sidebar's active-link contrast -- and they
 * are on `main` today.
 *
 * They are listed here so the gate's output says plainly WHICH
 * violations are Phase C's and which are not. A gate that fails on
 * pre-existing defects and says nothing about it is a gate nobody can
 * act on.
 */
const PRE_EXISTING = [
  {
    id: "aria-allowed-role",
    because:
      "AdminDishEditor.tsx -- the identity form carries role=tabpanel. On main.",
  },
  {
    id: "aria-valid-attr-value",
    because:
      "AdminDishEditor.tsx -- the identity form's aria-labelledby. On main.",
  },
  {
    id: "color-contrast",
    because: "the admin sidebar's active link. On main.",
  },
];

console.log("\nTHE VIOLATIONS");
const phaseCViolations = [];
const preExisting = [];
for (const entry of allViolations) {
  const match = PRE_EXISTING.find(
    (p) =>
      p.id === entry.violation.id &&
      (entry.width === "admin" ||
        entry.violation.nodes.some((n) =>
          n.target.some((t) => t.includes("admin-")),
        )),
  );
  if (match) preExisting.push({ ...entry, because: match.because });
  else phaseCViolations.push(entry);
}

if (allViolations.length === 0) {
  console.log("  none");
}
for (const { width, violation } of phaseCViolations) {
  console.log(`  [${width}] ${violation.id}: ${violation.help}`);
  for (const node of violation.nodes.slice(0, 3)) {
    console.log(`      ${node.target.join(" ")}`);
  }
}
if (preExisting.length > 0) {
  console.log("\n  PRE-EXISTING, NOT PHASE C's:");
  for (const { width, violation, because } of preExisting) {
    console.log(`  [${width}] ${violation.id} -- ${because}`);
  }
}

if (failures > 0) {
  console.log(
    `\n${failures} CHECK(S) FAILED -- the gate judged nothing it promised to judge.`,
  );
  process.exit(1);
}

console.log(
  `\n${phaseCViolations.length} Phase C violations across ${WIDTHS.length} widths` +
    (ADMIN_COOKIE_FILE ? " and the admin editor" : "") +
    `, and ${preExisting.length} pre-existing on main`,
);
if (phaseCViolations.length > 0) process.exit(1);
