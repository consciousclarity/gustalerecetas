import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as strings from "./atlasStrings.ts";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf-8");
const page = read("../pages/atlas.astro");
const script = read("../scripts/atlasExplorer.ts");
const css = read("../styles/atlas.css");

test("every country is a link in the HTML, so the map works without a script", () => {
  assert.match(
    page,
    /<a\s+class="atlas-map__country"\s+href=\{country\.href\}/,
  );
  assert.match(page, /aria-label=\{`\$\{country\.name\}, /);
});

test("the page has no list of every country (owner's decision, 2026-12-31)", () => {
  assert.doesNotMatch(page, /AtlasPlacesList|data-atlas-place=/);
  assert.match(page, /href="\/places"/);
});

test("the page opens with one instruction", () => {
  assert.equal(strings.ATLAS_LEDE, "Choose a country to see its dishes.");
});

test("the script fetches nothing and never writes markup", () => {
  assert.doesNotMatch(script, /\bfetch\(|innerHTML|insertAdjacentHTML/);
});

test("the map never traps the page's scroll", () => {
  assert.match(css, /touch-action: pan-y/);
  assert.match(script, /if \(!event\.ctrlKey\) return;/);
});

test("the page's data cannot close its own script tag", () => {
  assert.match(page, /replaceAll\("<", "\\\\u003c"\)/);
});

test("Sabi guides: one line, no fact, no digit", () => {
  assert.equal(page.match(/<SabiNote/g)?.length, 1);
  assert.doesNotMatch(strings.ATLAS_SABI, /\d|!/);
});
