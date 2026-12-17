#!/usr/bin/env node
// The design lane's raw-value guard (WP-V2, docs/design/DESIGN.md "Tokens only").
//
// In the files built from the approved spec, every colour, font family and font
// size must be a var() from docs/design/tokens.json. This checks those files for
//   - a raw colour: #hex, rgb()/rgba()/hsl()/hsla(), or a named colour value;
//   - a font-size that is not a var();
//   - a font-family (or `font:` shorthand) that is not a var() or `inherit`;
//   - a `style=` attribute in a component (per-dish styling has no place there).
// It covers the new design files only (DESIGN_FILES). The older stylesheets are
// migrated section by section in WP-V3/V4, and join this list as they are.
//
// Usage: node scripts/design/check-design-css.mjs   (exit 1 on a violation)
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const web = join(repo, "apps", "web", "src");

export function designFiles() {
  const dish = join(web, "components", "dish");
  return [
    join(web, "styles", "dish-page.css"),
    ...readdirSync(dish)
      .filter((f) => f.endsWith(".astro"))
      .map((f) => join(dish, f)),
  ];
}

const NAMED =
  /\b(?:black|white|red|green|blue|gray|grey|orange|yellow|purple|pink|brown)\b/;

/** The CSS a file carries: a whole .css file, or the <style> blocks of a component. */
function cssOf(file, text) {
  if (file.endsWith(".css")) return text;
  return [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1])
    .join("\n");
}

export function violations(file, text = readFileSync(file, "utf8")) {
  const out = [];
  const css = cssOf(file, text).replace(/\/\*[\s\S]*?\*\//g, "");
  for (const decl of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)) {
    const [, prop, raw] = decl;
    if (prop.startsWith("--")) continue;
    const value = raw.trim();
    if (
      /#[0-9a-f]{3,8}\b/i.test(value) ||
      /\b(?:rgba?|hsla?)\(/.test(value) ||
      NAMED.test(value)
    ) {
      out.push(`raw colour in "${prop}: ${value}"`);
    }
    if (prop === "font-size" && !/^var\(--/.test(value))
      out.push(`font-size not a token: "${value}"`);
    if (
      (prop === "font-family" || prop === "font") &&
      !/^(?:var\(--|inherit$)/.test(value)
    ) {
      out.push(`${prop} not a token: "${value}"`);
    }
  }
  if (file.endsWith(".astro") && /\sstyle=/.test(text))
    out.push("inline style= attribute");
  return out.map((v) => `${relative(repo, file)}: ${v}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const all = designFiles().flatMap((f) => violations(f));
  if (all.length) {
    console.error(all.join("\n"));
    process.exit(1);
  }
  console.log(`design CSS guard: ${designFiles().length} files clean`);
}
