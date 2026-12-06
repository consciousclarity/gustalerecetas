#!/usr/bin/env node
/**
 * NO CSS MAY USE A TOKEN THE SITE DOES NOT DEFINE.
 *
 * THE BUG THIS GUARDS
 * -------------------
 * `field-guide.css` used `--rule` for its borders and `--ink-soft` for
 * its secondary text. Neither token is defined ANYWHERE in the site's
 * CSS. Nor was `--ink-muted`.
 *
 * A CSS custom property that is not defined is not an error. The
 * browser drops the whole DECLARATION and uses the inherited value
 * instead. So `border-top: 1px solid var(--rule)` draws NO BORDER at
 * all, and `color: var(--ink-soft)` paints no colour at all -- the
 * text silently inherits whatever its parent had.
 *
 * That is the worst kind of defect: the CSS is valid, the build is
 * green, the axe gate is green, and the page looks almost right. The
 * borders are simply missing, and nobody notices because a missing
 * hairline is easy to mistake for a deliberate design.
 *
 * THE RULE
 * --------
 * A token used in a stylesheet must be either
 *
 *   1. DEFINED -- it appears as `--name:` somewhere in the site's CSS;
 *   2. SET AT RUNTIME -- it is written by the components as an inline
 *      style or a React `style` object (`--marker-left` and its
 *      siblings, which the anatomy explorer writes onto the marker);
 *   3. USED WITH A FALLBACK -- it appears as `var(--name, <something>)`,
 *      so the browser has something to use when it is not defined.
 *
 * Anything else is a declaration that silently does nothing.
 *
 * THE SCOPE, AND WHY IT IS THIS NARROW
 * ------------------------------------
 * This gate covers `field-guide.css` -- the Field Guide's own
 * stylesheet, which is where the three broken tokens were.
 *
 * `global.css` has SEVEN more undefined tokens of its own -- `--link`,
 * `--feat`, `--cardcol`, `--accent-text`, `--font-sans`, `--border`
 * and `--text` -- across about twenty-five declarations. Those are
 * real, live defects: `.atlas-filters__reset` has no colour, and
 * `.auth-avatar-btn` has no text colour and no border colour.
 *
 * They are NOT fixed here. Two of them (`--cardcol`, `--feat`) are
 * per-component colour variables whose intended palette is a DESIGN
 * decision, not a rename -- picking the wrong token would colour a
 * card wrong rather than make it right. The other five are renames
 * with an obvious answer, but they belong with the stylesheet that
 * owns them, not smuggled in here.
 *
 * So the global ones are LISTED, not fixed: this gate names them so
 * they cannot be forgotten, and a separate change fixes them.
 *
 * USAGE
 * -----
 *     node --test apps/web/scripts/test-css-tokens.mjs
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const stylesDir = join(web, "src", "styles");

// The tokens that are SET AT RUNTIME by the components.
const runtimeTokens = new Set([
  "--marker-left",
  "--marker-top",
  "--marker-target",
  "--marker-width",
  "--marker-height",
]);

function definedTokens() {
  const defined = new Set();
  for (const file of readdirSync(stylesDir).filter((f) => f.endsWith(".css"))) {
    const s = readFileSync(join(stylesDir, file), "utf8");
    for (const m of s.matchAll(/(--[a-z0-9-]+)\s*:/g)) defined.add(m[1]);
  }
  return defined;
}

// Every `var(--name` use, with whether it carries a fallback.
function tokenUses(file) {
  const s = readFileSync(file, "utf8");
  const uses = [];
  for (const [i, line] of s.split("\n").entries()) {
    for (const m of line.matchAll(/var\(\s*(--[a-z0-9-]+)\s*([,)])/g)) {
      uses.push({
        token: m[1],
        hasFallback: m[2] === ",",
        line: i + 1,
        text: line.trim(),
      });
    }
  }
  return uses;
}

const defined = definedTokens();

function undefinedUses(file) {
  const out = [];
  for (const use of tokenUses(join(stylesDir, file))) {
    if (defined.has(use.token)) continue;
    if (runtimeTokens.has(use.token)) continue;
    if (use.hasFallback) continue;
    out.push(use);
  }
  return out;
}

test("the Field Guide's stylesheet uses no undefined token", () => {
  const broken = undefinedUses("field-guide.css");
  assert.deepEqual(
    broken,
    [],
    `these Field Guide declarations are silently dropped by the browser:\n  ${broken
      .map((b) => `${b.token} at line ${b.line} -- ${b.text}`)
      .join("\n  ")}`,
  );
});

test("the undefined tokens in global.css are KNOWN, not forgotten", () => {
  // The list of what global.css still gets wrong. While this test
  // passes, that list is EXACTLY these seven tokens -- so a new
  // broken token fails the gate, and a FIXED token has to come off the
  // list in the same commit that fixed it.
  //
  // That is the point: the list cannot rot. A forgotten defect stays
  // visible; a repaired one cannot be quietly re-listed.
  const KNOWN_GLOBAL_GAPS = new Set([
    "--link",
    "--feat",
    "--cardcol",
    "--accent-text",
    "--font-sans",
    "--border",
    "--text",
  ]);

  const broken = undefinedUses("global.css");
  const found = new Set(broken.map((b) => b.token));

  for (const token of found) {
    assert.ok(
      KNOWN_GLOBAL_GAPS.has(token),
      `global.css uses the undefined token ${token}, which is not on the known list -- ` +
        `either fix it here or add it to the list in this test`,
    );
  }
  for (const token of KNOWN_GLOBAL_GAPS) {
    assert.ok(
      found.has(token),
      `the known gap ${token} no longer appears in global.css -- it has been fixed, ` +
        `so remove it from the known list in this test`,
    );
  }
});

test("the token names the site uses are the ones it defines", () => {
  // A spot-check on the three that were wrong, so the fix cannot be
  // quietly reverted by a well-meaning rename elsewhere.
  const fieldGuide = readFileSync(join(stylesDir, "field-guide.css"), "utf8");
  for (const gone of ["--rule", "--ink-soft", "--ink-muted"]) {
    assert.ok(
      !fieldGuide.includes(`var(${gone}`),
      `field-guide.css uses ${gone}, which the site does not define`,
    );
  }
  assert.ok(
    fieldGuide.includes("var(--line)"),
    "field-guide.css does not use --line, the site's border token",
  );
  assert.ok(
    fieldGuide.includes("var(--sub)"),
    "field-guide.css does not use --sub, the site's secondary-text token",
  );
});
