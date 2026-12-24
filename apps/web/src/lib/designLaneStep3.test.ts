import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { groupForRelationship } from "./dishWhereGroups.ts";
import { placeSlug } from "./slug.ts";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");

function read(...parts: string[]): string {
  return readFileSync(join(web, ...parts), "utf8");
}

/*
   THE CODE WITHOUT ITS COMMENTS.

   A check that reads a source file has to ignore the comments, or it
   checks the SPECIFICATION rather than the code: the docstring quotes
   §4.5, and a rule about quotation marks would fail on the docstring
   even though the component renders no quotation marks at all.
*/
function codeOf(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .split("\n")
    .join("\n");
}

const where = read("components", "dish", "DishWhere.tsx");
const venues = read("components", "dish", "HistoricVenues.tsx");
const map = read("components", "dish", "DishMap.tsx");
const canvas = read("components", "dish", "DishMapCanvas.tsx");
const groups = read("lib", "dishWhereGroups.ts");
const strings = read("lib", "dishStrings.ts");
const css = read("styles", "dish-page.css");

/*
   §4.5 "Where it belongs" — the rules the section's SPEC fixes, each
   one checked against the source, because the spec is the contract and
   the source is the implementation.
*/

test("the section's lede is the spec's, word for word", () => {
  // §4.5: 'Lede: "The places this dish is associated with, and what
  // each association rests on."'
  assert.match(
    strings,
    /The places this dish is associated with, and what each association rests on\./,
  );
});

test("the list is 5fr and the map is 7fr", () => {
  // §4.5: "List (5fr) beside the map (7fr, sticky within the
  // section)".
  assert.match(
    css,
    /\.dp-where \{[\s\S]*?grid-template-columns: minmax\(0, 5fr\) minmax\(0, 7fr\)/,
  );
  // And the map STICKS within the section.
  assert.match(css, /\.dp-where__map-col \{[\s\S]*?position: sticky/);
});

test("below 900 px the list comes first and the map is 4:3", () => {
  // §4.5: "below 900 px list first, then map at 4:3".
  //
  // THE LIST IS FIRST IN THE DOM, not only in the layout: the reader
  // meets the claims before the picture, and there is no `order:`
  // anywhere in the section.
  const listAt = where.indexOf("dp-where__list-wrap");
  const mapAt = map.indexOf("dp-map__frame");
  assert.ok(listAt > 0 && mapAt > 0);
  // The list and the map are in the shared BODY -- the one template
  // both dish routes render -- so the DOM order is asserted there.
  const page = read("components", "DishPageBody.astro");
  const listInPage = page.indexOf("<DishWhere");
  const mapInPage = page.indexOf("<DishMapFrame");
  assert.ok(listInPage > 0 && mapInPage > 0);
  assert.ok(listInPage < mapInPage, "the list must come first in the DOM");
  assert.doesNotMatch(codeOf(css), /\.dp-where[^{]*\{[^}]*order:/);

  // And the map keeps its 4:3 on a phone.
  assert.match(css, /\.dp-map__canvas \{[\s\S]*?aspect-ratio: 4 \/ 3/);
});

test("the relationship kind is teal mono caps", () => {
  // §4.5: "relationship kind in teal mono caps + evidence label".
  const block = css.slice(
    css.indexOf(".dp-where__kind-text {"),
    css.indexOf(".dp-where__kind-text {") + 400,
  );
  assert.match(block, /font-family: var\(--mono\)/);
  assert.match(block, /text-transform: uppercase/);
  // THE TEAL is `--association` (#1f5c5a) -- the same teal the map
  // draws the associated places in.
  assert.match(block, /color: var\(--association\)/);
});

test("the place entry carries the name, the evidence label and the explanation", () => {
  // §4.5: "name (link, 18 px 600, dates for historical places) ·
  // relationship kind in teal mono caps + evidence label · explanation
  // ≤ 25 words".
  assert.match(where, /EvidenceLabel/);
  assert.match(where, /\{place\.yearsLabel\}/);
  assert.match(where, /EXPLANATION_WORD_LIMIT = 25/);
});

test("the explanation is cut at 25 words and the cut is visible", () => {
  // A truncated sentence that ends with a full stop reads as a whole
  // thought. So the cut carries an ellipsis.
  const body = codeOf(where);
  const i = body.indexOf("export function limitExplanation");
  const fn = body.slice(i, i + 900);
  assert.match(fn, /words\.slice\(0, EXPLANATION_WORD_LIMIT\)\.join\(" "\)/);
  assert.match(fn, /…/);
});

test("a place the dish belongs to is never filed under another dish", () => {
  // Rendang's West Sumatra stood under "Places of related dishes".
  assert.equal(groupForRelationship("established_tradition"), "own");
  assert.equal(groupForRelationship("historical_emergence"), "own");
  assert.equal(groupForRelationship("regional_adaptation"), "related");
  assert.equal(groupForRelationship("later_introduction"), "related");
  assert.equal(groupForRelationship("legacy_unreviewed"), "legacy");
  assert.equal(groupForRelationship("a kind nobody knows"), "own");
  assert.doesNotMatch(codeOf(where), /related dishes/i);
});

test("a place links to its page by name, and carries its sources", () => {
  // `/places/id` is a 404. The page is `/places/indonesia`.
  const model = read("lib", "dishPageModel.ts");
  assert.match(model, /`\/places\/\$\{placeSlug\(a\.name as string\)\}`/);
  assert.equal(placeSlug("Indonesia"), "indonesia");
  assert.equal(placeSlug("West Sumatra"), "west-sumatra");
  assert.equal(placeSlug("Côte d’Ivoire"), "cote-divoire");
  assert.match(codeOf(where), /<CiteMark numbers=\{place\.numbers/);
});

test("the three groups are at home, travelled, and the legacy", () => {
  // §4.5: 'Groups: "Where the dish is at home" → "Where it travelled"
  // (dashed mark) → unverified legacy.'
  const body = codeOf(groups);
  assert.match(body, /groupForRelationship/);
  // The order is fixed in the component.
  assert.match(
    codeOf(where),
    /WHERE_GROUP_ORDER: WhereGroup\[\] = \["own", "related", "legacy"\]/,
  );
  // The legacy kind goes to the legacy group.
  assert.match(body, /legacy_unreviewed"\) return "legacy"/);
});

test("the group of places it travelled to carries the dashed mark", () => {
  // §4.5: '"Where it travelled" (dashed mark)'.
  //
  // A DRAWN dashed rule, not a colour: a reader who cannot see the
  // teal must still be able to tell these places are one step removed.
  const block = css.slice(
    css.indexOf(".dp-where__group--dashed {"),
    css.indexOf(".dp-where__group--dashed {") + 300,
  );
  assert.match(block, /border-inline-start: 2px dashed var\(--sub\)/);
});

test("the historic venues' H3 appears only when there is at least one", () => {
  // §4.5: "Historic venues (H3, only when ≥ 1)".
  assert.match(codeOf(venues), /if \(venues\.length === 0\) return null;/);
});

test("the venue's role is shown in words, never as a code", () => {
  // §4.5: "role in words (Credited with the dish · Earliest record
  // found · Long association)".
  assert.match(venues, /credited_with: "Credited with the dish"/);
  assert.match(venues, /early_recorded: "Earliest record found"/);
  assert.match(venues, /long_standing: "Long association"/);
});

test("two credited_with venues become competing claims with a Disputed label", () => {
  // §4.5: "Two or more `credited_with` → grouped under 'Competing
  // claims' with a Disputed label; no winner."
  assert.match(codeOf(venues), /credited\.length < 2/);
  assert.match(venues, /competingHeading/);
  assert.match(venues, /badge=\{disputed \? "Disputed"/);
});

test("the competing claims name no winner", () => {
  // "no winner" -- so nothing in the competing group ranks, picks, or
  // says which is right.
  const body = codeOf(venues);
  const group = body.slice(
    body.indexOf("dp-venue__group--competing"),
    body.indexOf("dp-venue__group--competing") + 700,
  );
  assert.doesNotMatch(group, /winner|correct|right one|the true/i);
});

test("a status checked more than 12 months ago reads 'Status not checked'", () => {
  // §4.5: 'status ("Status not checked" unless checked within 12
  // months)'.
  assert.match(venues, /STATUS_FRESH_MONTHS = 12/);
  const body = codeOf(venues);
  const fn = body.slice(
    body.indexOf("export function statusLine"),
    body.indexOf("export function statusLine") + 900,
  );
  assert.match(
    fn,
    /months > STATUS_FRESH_MONTHS\) return "Status not checked"/,
  );
});

test("the map's marks are teal for the places and ink squares for the venues", () => {
  // §4.5: "associated places teal (an area at the source's precision),
  // venues small ink squares".
  assert.match(canvas, /export const MAP_TEAL = "#1f5c5a"/);
  assert.match(canvas, /export const MAP_INK = "#211c16"/);
  // The venue layer is a SQUARE: a circle is the origin's mark.
  assert.match(canvas, /"venues-squares"/);
  assert.match(canvas, /"circle-color": MAP_INK/);
});

test("the map's colours are the tokens' values", () => {
  // The map's paint properties cannot be `var()`, so they are the same
  // values the tokens carry -- and a test asserts they match.
  // The tokens live at the REPO's docs/design. `web` is apps/web/src,
  // so the repo root is three levels up from it.
  const repoRoot = join(web, "..", "..", "..");
  const tokens = JSON.parse(
    readFileSync(join(repoRoot, "docs", "design", "tokens.json"), "utf8"),
  );
  // The teal is `--association`, and it lives under the RELATIONSHIP
  // group in tokens.json -- the same teal the map and the kind label
  // both use, so all three move together.
  assert.equal(tokens.relationship["--association"].value, "#1f5c5a");
  assert.equal(tokens.color["--ink"].value, "#211c16");
  // And `--archival-teal` is the same value, so the archival plates
  // and the map agree about the teal.
  assert.equal(tokens.archival["--archival-teal"].value, "#1f5c5a");
});

test("the map has cooperative gestures and a Skip the map link", () => {
  // §4.5: "`cooperativeGestures`, 'Skip the map' link, OSM credit".
  assert.match(canvas, /cooperativeGestures: true/);
  assert.match(map, /Skip the map/);
  // And the link points at the LIST -- the list is where every place
  // is named.
  assert.match(map, /href=\{`#\$\{listId\}`\}/);
  assert.match(strings, /osmCredit/);
});

test("the map's WebGL failure copy is the spec's, word for word", () => {
  // §4.5: 'on WebGL failure the text "The map couldn\'t load. Every
  // place is listed beside it."'
  assert.match(
    strings,
    /The map couldn't load\. Every place is listed beside it\./,
  );
});

test("the origin pin appears only when the record documents the origin", () => {
  // §4.5: "one origin pin only when the origin is Documented".
  //
  // The pin is DECIDED in the shared model -- the page only passes the
  // result to the map -- so the rule is asserted there.
  const model = read("lib", "dishPageModel.ts");
  const body = codeOf(model);
  assert.match(body, /evidence\?\.status === "documented"/);
  // And there is exactly ONE pin.
  assert.match(canvas, /"origin-pin"/);
});

test("the nearby block is on the ink ground with --bg text", () => {
  // §4.5: "'Find it near you' (last block, on the ink ground, `--bg`
  // text)".
  assert.match(css, /\.dp-band \{[\s\S]*?background: var\(--ink\)/);
  assert.match(css, /\.dp-band \{[\s\S]*?color: var\(--bg\)/);
});

test("the nearby block never carries ratings, prices, booking links or Google data", () => {
  // §4.5: "Never ratings, prices, booking links or Google data."
  const nearby = codeOf(read("components", "DishNearby.tsx"));
  for (const word of ["rating", "price", "booking", "Google"]) {
    assert.doesNotMatch(
      nearby,
      new RegExp(word, "i"),
      `the nearby block must not carry ${word}`,
    );
  }
});

test("the nearby block says it is a search and not a recommendation", () => {
  // §4.5: 'Copy: "A live search of OpenStreetMap kitchens … Not a
  // recommendation."'
  const nearby = codeOf(read("components", "DishNearby.tsx"));
  assert.match(nearby, /OpenStreetMap/);
  assert.match(nearby, /not a recommendation/);
});

test("the nearby block has a city field, a search and 'Use my location'", () => {
  const nearby = read("components", "DishNearby.tsx");
  assert.match(nearby, /nearby__input/);
  assert.match(nearby, /nearby__submit/);
  assert.match(nearby, /Use my location/);
});

test("the nearby block asks no question it cannot answer", () => {
  // The recorded questions are in chapter 4, each with its sourced answer.
  const nearby = read("components", "DishNearby.tsx");
  assert.doesNotMatch(nearby, /Before you order|tableQuestions/);
});
