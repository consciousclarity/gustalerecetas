#!/usr/bin/env node
/**
 * NO CSS MAY USE A TOKEN THE SITE DOES NOT DEFINE.
 *
 * THE BUG THIS GUARDS
 * -------------------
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
 * It happened twice.
 *
 * The FIRST time, in `field-guide.css`: `--rule` for its borders and
 * `--ink-soft` for its secondary text. Neither was defined anywhere.
 *
 * The SECOND time, in `global.css`, across seven tokens -- `--link`,
 * `--feat`, `--cardcol`, `--accent-text`, `--font-sans`, `--border`
 * and `--text` -- and then seven more this gate found on the second
 * pass: `--surface`, `--surface-alt`, `--muted`, `--bg-2`, `--paper`,
 * `--paper-2` and `--radius-1`. The live damage was real:
 *
 *   - `.atlas-filters__reset` had NO colour, so the "reset" link was
 *     invisible;
 *   - `.auth-avatar-btn` had no text colour AND no border colour, so
 *     the account avatar had no visible initials;
 *   - `.auth-dropdown` had NO border, so the dropdown had no edge;
 *   - `.auth-dropdown-item` had no text colour, so its labels
 *     inherited whatever the page had.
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
 * THE SCOPE: EVERY STYLESHEET
 * ---------------------------
 * This gate used to cover `field-guide.css` strictly, and `global.css`
 * against a KNOWN list of seven tokens that were documented but not
 * fixed. The list was honest -- it could not rot, because a FIXED
 * token had to come off it in the same commit that fixed it -- but it
 * was still a list of known-broken CSS sitting in the repository, and
 * it covered only two of the eleven stylesheets.
 *
 * Now that all of them are fixed, the list is GONE. The gate scans
 * EVERY stylesheet under `apps/web/src/styles` and fails closed: one
 * undefined token, anywhere, fails the gate.
 *
 * USAGE
 * -----
 *     node --test apps/web/scripts/test-css-tokens.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const stylesDir = join(web, "src", "styles");

// The tokens that are SET AT RUNTIME by the components.
//
// `DishAnatomyExplorer.tsx` writes these onto the marker element:
//
//     style={{ "--marker-left": `${at.left * 100}%`, ... }}
//
// They are runtime VALUES, not CSS vocabulary. They are deliberately
// not defined in any stylesheet -- a stylesheet cannot know where a
// marker goes. The last test proves they really are set at runtime,
// so this exemption cannot quietly hide a real defect.
//
// This list is EXACTLY the three the component writes. An older
// version of this file also exempted `--marker-width` and
// `--marker-height`, which nothing sets -- they survive only in a
// comment in `field-guide.css`. A stale exemption is a hole in the
// gate, so the list is now proven against the component.
const runtimeTokens = new Set([
  "--marker-left",
  "--marker-top",
  "--marker-target",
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

function describe(broken) {
  return broken
    .map((b) => `${b.token} at line ${b.line} -- ${b.text}`)
    .join("\n  ");
}

test("NO stylesheet uses a token the site does not define", () => {
  // EVERY stylesheet, not just one. A new stylesheet is covered the
  // moment it is created, with no list to update and nothing to
  // remember.
  const broken = [];
  for (const file of readdirSync(stylesDir).filter((f) => f.endsWith(".css"))) {
    for (const use of undefinedUses(file)) {
      broken.push({ file, ...use });
    }
  }

  assert.deepEqual(
    broken.map((b) => `${b.file}:${b.line} ${b.token} -- ${b.text}`),
    [],
    `these declarations are silently dropped by the browser:\n  ${describe(broken)}`,
  );
});

test("the Field Guide's stylesheet uses no undefined token", () => {
  // The same rule, stated for the one stylesheet the FIRST bug was
  // in. It is the stylesheet this gate exists for.
  const broken = undefinedUses("field-guide.css");
  assert.deepEqual(
    broken,
    [],
    `these Field Guide declarations are silently dropped by the browser:\n  ${describe(broken)}`,
  );
});

test("the tokens that were fixed stay fixed", () => {
  // A spot-check on the ones that were wrong, so a fix cannot be
  // quietly reverted by a well-meaning rename elsewhere.
  //
  // The Field Guide's three, and then the fourteen in global.css and
  // admin.css that were undefined and are now real tokens.
  const global_ = readFileSync(join(stylesDir, "global.css"), "utf8");
  const admin = readFileSync(join(stylesDir, "admin.css"), "utf8");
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

  for (const gone of [
    "--link",
    "--feat",
    "--cardcol",
    "--accent-text",
    "--font-sans",
    "--border",
    "--text",
    "--surface",
    "--surface-alt",
    "--muted",
    "--bg-2",
    "--paper",
    "--paper-2",
    "--radius-1",
  ]) {
    assert.ok(
      !global_.includes(`var(${gone}`),
      `global.css uses ${gone}, which the site does not define`,
    );
  }
  for (const gone of ["--a-line", "--a-muted", "--a-bg", "--a-panel"]) {
    assert.ok(
      !admin.includes(`var(${gone}`),
      `admin.css uses ${gone}, which the site does not define`,
    );
  }

  // And the replacements are in place, so a rename cannot be
  // "fixed" by deleting the declaration altogether.
  for (const wanted of [
    "var(--accent)",
    "var(--accent-ink)",
    "var(--body)",
    "var(--line)",
    "var(--ink)",
    "var(--card)",
    "var(--sub)",
    "var(--bg)",
  ]) {
    assert.ok(
      global_.includes(wanted),
      `global.css does not use ${wanted}, which is one of the replacements`,
    );
  }
});

test("the removed /lineages page left no styles behind", () => {
  // The `.lx-*` block was 597 lines of CSS for a page that does not
  // exist. It was the only place `--feat`, `--cardcol` and `--gap`
  // were used, and those three were undefined, so every one of those
  // declarations was being dropped.
  //
  // The block is gone. This asserts it stays gone -- and, more
  // usefully, that nothing has been renamed INTO it. A future
  // `.lx-*` class would resurrect the dead-CSS problem.
  const global_ = readFileSync(join(stylesDir, "global.css"), "utf8");
  assert.ok(
    !/^\.lx-/m.test(global_),
    "global.css has a .lx- rule again -- the removed /lineages page is back",
  );
  for (const gone of ["--feat", "--cardcol"]) {
    assert.ok(
      !global_.includes(`var(${gone}`),
      `global.css uses ${gone} again`,
    );
  }
});

test("the runtime-set tokens really are set at runtime", () => {
  // The exemption above is only honest if the components really do
  // write those tokens. If the anatomy explorer stopped writing
  // `--marker-left`, the exemption would be hiding a real defect.
  const explorer = readFileSync(
    join(web, "src", "components", "DishAnatomyExplorer.tsx"),
    "utf8",
  );
  for (const token of runtimeTokens) {
    assert.ok(
      explorer.includes(token),
      `${token} is exempted as a runtime token, but DishAnatomyExplorer.tsx does not set it`,
    );
  }
});

// ── WP-V2: docs/design/tokens.json is the source of truth ─────────────
//
// The design spec (docs/design/DESIGN.md) says tokens.json and the CSS
// must never disagree. Two checks keep that true:
//
//   1. every "live" token in tokens.json is declared in global.css with
//      the SAME value (except scoped groups, e.g. the recipes theme);
//   2. tokens.css is exactly what scripts/design/build-tokens.mjs
//      generates from tokens.json, so a "planned" token cannot be edited
//      in one place and forgotten in the other.
const repo = join(web, "..", "..");
const tokensJson = JSON.parse(
  readFileSync(join(repo, "docs", "design", "tokens.json"), "utf8"),
);
const norm = (v) => v.replace(/\s+/g, " ").trim();

test("every live token in tokens.json matches its value in global.css", async () => {
  const { allTokens } = await import(
    join(repo, "scripts", "design", "build-tokens.mjs")
  );
  // Only the :root blocks: the :lang() rules re-point --body and
  // --display per locale, so they are not the token's own value.
  const source = readFileSync(join(stylesDir, "global.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const global_ = [...source.matchAll(/(?:^|\n):root \{([\s\S]*?)\n\s*\}/g)]
    .map((m) => m[1])
    .join("\n");
  const drift = [];
  for (const [group, name, entry] of allTokens(tokensJson)) {
    if (entry.status !== "live" || group === "recipesTheme") continue;
    const m = global_.match(
      new RegExp(`${name.replace(/[-]/g, "\\-")}\\s*:\\s*([^;]+);`),
    );
    if (!m) drift.push(`${name}: not declared in global.css`);
    else if (norm(m[1]) !== norm(entry.value)) {
      drift.push(
        `${name}: tokens.json "${entry.value}" vs global.css "${norm(m[1])}"`,
      );
    }
  }
  assert.deepEqual(
    drift,
    [],
    `tokens.json and global.css disagree:\n  ${drift.join("\n  ")}`,
  );
});

test("tokens.css is generated from tokens.json and up to date", async () => {
  const { renderTokensCss } = await import(
    join(repo, "scripts", "design", "build-tokens.mjs")
  );
  const current = readFileSync(join(stylesDir, "tokens.css"), "utf8");
  assert.equal(
    current,
    renderTokensCss(tokensJson),
    "tokens.css is stale: run `node scripts/design/build-tokens.mjs`",
  );
});

test("the brand faces are self-hosted, not loaded from Google Fonts", () => {
  for (const file of readdirSync(stylesDir).filter((f) => f.endsWith(".css"))) {
    const css = readFileSync(join(stylesDir, file), "utf8");
    assert.ok(
      !css.includes("fonts.googleapis.com"),
      `${file} loads Google Fonts`,
    );
  }
  const brand = readFileSync(join(stylesDir, "brand-fonts.css"), "utf8");
  for (const family of [
    "Instrument Serif",
    "Work Sans",
    "IBM Plex Mono",
    "Kalam",
  ]) {
    assert.ok(
      new RegExp(`font-family: ["']${family}["']`).test(brand),
      `brand-fonts.css has no ${family}`,
    );
  }
  for (const [, url] of brand.matchAll(/url\(["']([^"']+)["']\)/g)) {
    assert.ok(
      existsSync(join(web, "public", url)),
      `brand-fonts.css points at ${url}, which is not in public/`,
    );
  }
});

test("the design-lane files use tokens only (no raw colour, size or family)", async () => {
  const { designFiles, violations } = await import(
    join(repo, "scripts", "design", "check-design-css.mjs")
  );
  const files = designFiles();
  assert.ok(files.length >= 5, "the guard found no design files to check");
  assert.deepEqual(
    files.flatMap((f) => violations(f)),
    [],
  );
  // The guard must actually catch what it claims to.
  const bad = violations(
    "x.css",
    ".a { color: #fff; font-size: 14px; font-family: Arial; }",
  );
  assert.equal(bad.length, 3);
});
