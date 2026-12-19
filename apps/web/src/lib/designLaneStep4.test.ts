import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");

function read(...parts: string[]): string {
  return readFileSync(join(web, ...parts), "utf8");
}

/*
   THE CODE WITHOUT ITS COMMENTS.

   A check that reads a source file has to ignore the comments, or it
   checks the SPECIFICATION rather than the code: the docstring quotes
   §4.6, and a rule about quotation marks would fail on the docstring
   even though the component renders no quotation marks at all.
*/
function codeOf(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .split("\n")
    .join("\n");
}

const history = read("components", "dish", "DishHistory.tsx");
const chapter = read("components", "dish", "Chapter.tsx");
const chapterList = read("components", "dish", "ChapterList.tsx");
const names = read("components", "dish", "NameTrail.tsx");
const stories = read("components", "dish", "Stories.tsx");
const gap = read("components", "dish", "HistoryGap.tsx");
const jmap = read("components", "dish", "JourneyMap.tsx");
const jcanvas = read("components", "dish", "JourneyMapCanvas.tsx");
const strings = read("lib", "dishStrings.ts");
const css = read("styles", "dish-page.css");
const page = read("pages", "dishes", "[slug].astro");
// The dish page's DATA lives in the shared model, so the assertions
// about the data read the model, not the page.
const model = read("lib", "dishPageModel.ts");

/**
 * THE JOURNEY'S OWN 1200 px RULES.
 *
 * The stylesheet has SEVERAL `@media (min-width: 1200px)` blocks -- one
 * per section -- so a test that sliced from the FIRST one would be
 * reading the anatomy's rules and not the journey's. This slices from
 * the journey's own block.
 */
function journeyBlock(): string {
  const start = css.indexOf(
    "@media (min-width: 1200px) {",
    css.indexOf(".dp-history__layout {"),
  );
  assert.ok(start > 0, "the history layout's 1200 px block must exist");
  return css.slice(start, start + 1200);
}

/*
   §4.6 "History" — the rules the section's SPEC fixes, each one
   checked against the source, because the spec is the contract and
   the source is the implementation.
*/

test("the lede is the spec's, word for word", () => {
  // §4.6: 'Lede: "Records of ‹Dish› across time and place, with dates
  // as precise as each source allows."'
  assert.match(
    strings,
    /Records of \$\{dishName\} across time and place, with dates as precise as each source allows\./,
  );
});

test("the second lede sentence is the section's rule, verbatim", () => {
  // §4.6: plus "The earliest surviving record is not the moment of
  // invention."
  assert.match(
    strings,
    /The earliest surviving record is not the moment of invention\./,
  );
  // And it is rendered, not only defined.
  assert.match(history, /dp-history__rule/);
});

test("the name trail's H3 appears only with two or more forms", () => {
  // §4.6: '"The name over time" (H3, only with ≥ 2 forms)'.
  assert.match(codeOf(names), /if \(forms\.length < 2\) return null;/);
  assert.match(strings, /nameOverTime: "The name over time"/);
});

test("the name forms are joined by rules, never by arrows", () => {
  // COMPONENTS.md's `NameTrail`: "Name forms joined by 60 px hairlines,
  // never arrows".
  //
  // THE RULE IS A `::before` ON EACH FORM EXCEPT THE FIRST -- so it is
  // a rule BETWEEN two forms, never a line pointing from one to the
  // next.
  const block = css.slice(
    css.indexOf(".dp-names__form + .dp-names__form::before {"),
    css.indexOf(".dp-names__form + .dp-names__form::before {") + 400,
  );
  assert.match(block, /background: var\(--line-strong\)/);
  assert.match(block, /block-size: 1px/);
  // And the name trail renders NO arrow at all.
  assert.doesNotMatch(codeOf(names), /→|➔|▶|›/);
});

test("the chapters are a list, and the number is a terracotta circle", () => {
  // §4.6: "Chapters `<ol>`: chapter number (terracotta circle) on a
  // vertical hairline".
  assert.match(chapterList, /<ol className="dp-chapters">/);
  // COMPONENTS.md's `ChapterNumber`: "28 px circle, `--influence`
  // fill, `--accent-ink` mono '01'".
  const block = css.slice(
    css.indexOf(".dp-chapter__number {"),
    css.indexOf(".dp-chapter__number {") + 500,
  );
  assert.match(block, /background: var\(--influence\)/);
  assert.match(block, /color: var\(--accent-ink\)/);
  assert.match(block, /font-family: var\(--mono\)/);
});

test("the chapters sit on a vertical hairline", () => {
  // The line is the LIST's own `::before`, so it runs continuously
  // through every chapter.
  const block = css.slice(
    css.indexOf(".dp-chapters::before {"),
    css.indexOf(".dp-chapters::before {") + 400,
  );
  assert.match(block, /inline-size: 1px/);
  assert.match(block, /background: var\(--line-strong\)/);
});

test("the date is the beat's own label, as precise as the source allows", () => {
  // NOT a year rounded by the page. The beat's own `dateLabel`, which
  // is what the source said.
  assert.match(chapter, /beat\.dateLabel/);
  const block = css.slice(
    css.indexOf(".dp-chapter__date {"),
    css.indexOf(".dp-chapter__date {") + 400,
  );
  assert.match(block, /font-family: var\(--mono\)/);
  assert.match(block, /text-transform: uppercase/);
});

test("the chapter's title is the display size", () => {
  // §4.6: "title (`--fs-display-3`)".
  const block = css.slice(
    css.indexOf(".dp-chapter__title {"),
    css.indexOf(".dp-chapter__title {") + 400,
  );
  assert.match(block, /font-family: var\(--display\)/);
  assert.match(block, /font-size: var\(--fs-display-3\)/);
  assert.match(block, /font-weight: 400/);
});

test("the meta row is the place, the role and the evidence kind", () => {
  // §4.6: "meta `‹place› · ‹role› · ‹evidence kind›`".
  assert.match(chapter, /beat\.placeName/);
  assert.match(chapter, /PLACE_ROLE_WORDS/);
  assert.match(chapter, /EVIDENCE_KIND_WORDS/);
  // And the role is in WORDS, never the code.
  assert.match(chapter, /attestation: "First written record"/);
  assert.match(chapter, /circulation: "Circulated here"/);
});

test("the label is cut at 45 words with a visible ellipsis", () => {
  // §4.6: "label ≤ 45 words".
  assert.match(chapter, /LABEL_WORD_LIMIT = 45/);
  const body = codeOf(chapter);
  const i = body.indexOf("export function limitLabel");
  const fn = body.slice(i, i + 500);
  assert.match(fn, /words\.slice\(0, limit\)\.join\(" "\)/);
  assert.match(fn, /…/);
});

test("the chapter carries the evidence label, the source and the locator", () => {
  // §4.6: "evidence label + `[n]` source, locator".
  assert.match(chapter, /EvidenceLabel/);
  assert.match(chapter, /beat\.locator/);
  assert.match(chapter, /#source-\$\{sourceNumber\}/);
  // The `[n]` is the site's mono source reference.
  assert.match(chapter, /\[\{sourceNumber\}\]/);
});

test("the chapter's scope note is a closed details", () => {
  // §4.6: `<details>` "What this record doesn't establish".
  assert.match(chapter, /<details className="dp-chapter__scope">/);
  assert.match(chapter, /What this record doesn't establish/);
  // And it is CLOSED by default -- the summary carries no `open`.
  assert.doesNotMatch(codeOf(chapter), /<details[^>]*\bopen\b/);
});

test("the 'Continues in' line appears only with a movement", () => {
  // §4.6: '"Continues in ‹…› →"'.
  //
  // A movement exists ONLY because a historical record supports it, so
  // the line is rendered only when there IS one.
  assert.match(chapter, /\{movement \?/);
  assert.match(chapter, /Continues in \{movement\.label\}/);
});

test("the stories appear only when there are stories", () => {
  // §4.6: '"Stories told about it" (only with stories)'.
  assert.match(codeOf(stories), /if \(stories\.length === 0\) return null;/);
  assert.match(strings, /storiesTold: "Stories told about it"/);
});

test("conflicting stories open with the spec's sentence", () => {
  // §4.6: 'conflicting ones open with "These accounts conflict. Each is
  // shown with its source; none is preferred."'
  assert.match(
    strings,
    /These accounts conflict\. Each is shown with its source; none is preferred\./,
  );
  // And the sentence OPENS the block -- it comes before the list.
  const body = codeOf(stories);
  assert.ok(
    body.indexOf("dp-stories__conflict") < body.indexOf("dp-stories__list"),
  );
});

test("the conflicting stories prefer none of the accounts", () => {
  // The site's rule: a dispute is SHOWN, with its source, and no
  // winner is picked.
  const body = codeOf(stories);
  const list = body.slice(body.indexOf("dp-stories__list"));
  assert.doesNotMatch(list, /winner|correct|the true|preferred one/i);
});

test("the gap box is dashed, and says where and when the search happened", () => {
  // §4.6: '"What the records don\'t show yet" (dashed box): the gap,
  // "Searched: ‹where› (‹when›).", "Add a source →".'
  const block = css.slice(
    css.indexOf(".dp-gap {"),
    css.indexOf(".dp-gap {") + 500,
  );
  assert.match(block, /border: 1px dashed var\(--line-strong\)/);
  assert.match(gap, /Searched: \{searchedWhere\} \(\{searchedWhen\}\)\./);
  assert.match(strings, /addSource: "Add a source \\u2192"/);
  assert.match(strings, /gapHeading: "What the records don't show yet"/);
});

test("the journey's columns are 7fr chapters and 5fr map", () => {
  // §4.6: "≥ 1200 px and ≥ 2 located chapters → chapters 7fr beside a
  // sticky map 5fr".
  const block = journeyBlock();
  assert.match(
    block,
    /grid-template-columns: minmax\(0, 7fr\) minmax\(0, 5fr\)/,
  );
  // And the map is STICKY -- the sticky rule lives with the map.
  assert.match(css, /\.dp-journey \{[\s\S]{0,400}?position: sticky/);
});

test("the map is above the chapters below 1200 px", () => {
  // §4.6: "900–1199 px: map above the chapters."
  //
  // THE MAP IS THE FIRST GRID ITEM, so at every width it comes first
  // in the reading order -- and there is no `order:` anywhere.
  //
  // THE CHECK IS SCOPED TO THE JOURNEY'S OWN RULES. A rule that
  // matches across the whole stylesheet would find an `order:`
  // belonging to some other section, and report a fault that is not
  // there -- and a test that cries wolf is a test nobody reads.
  const body =
    journeyBlock() +
    css.slice(css.indexOf(".dp-history__layout {"), 400) +
    css.slice(css.indexOf(".dp-journey {"), 900);
  assert.doesNotMatch(
    body,
    /\.dp-(journey|history__layout)[^{]*\{[^}]*\border:/,
  );
  // The chapters are in the SECOND column at 1200 px.
  const block = journeyBlock();
  assert.match(
    block,
    /\.dp-history__layout > :first-child \{[\s\S]*?grid-column: 2/,
  );
  assert.match(
    block,
    /\.dp-history__layout > :last-child \{[\s\S]*?grid-column: 1/,
  );
});

test("the map's inactive points are outlined circles, never opacity", () => {
  // §4.6: "the active chapter's point grows, the others show as
  // outlined circles (never by opacity: it fails contrast)".
  const body = codeOf(jcanvas);
  // The inactive layer is a `--bg` fill with a `--influence` ring.
  assert.match(body, /"chapter-inactive"/);
  assert.match(body, /"circle-color": MAP_BG/);
  assert.match(body, /"circle-stroke-color": MAP_TERRACOTTA/);
  // And the active layer GROWS.
  assert.match(body, /"chapter-active"/);
  assert.match(body, /"circle-radius": 17/);
  // The inactive layer's opacity is NOT used to fade it.
  const inactive = body.slice(
    body.indexOf('"chapter-inactive"'),
    body.indexOf('"chapter-active-halo"'),
  );
  assert.doesNotMatch(inactive, /circle-opacity/);
});

test("the map's lines are only for recorded movements", () => {
  // §4.6: "Lines only for recorded movements."
  //
  // A line says the dish travelled from one chapter to the next, and
  // it is drawn only where a movement row exists.
  // The lines are BUILT in the shared model, and the page passes them
  // to the map. Both halves are asserted: the model builds them from
  // the movement rows, and the page still hands them to the island.
  const modelBody = codeOf(model);
  assert.match(modelBody, /journeyMapLines/);
  assert.match(modelBody, /movement\.fromBeatId/);
  assert.match(modelBody, /movement\.toBeatId/);
  const pageBody = codeOf(page);
  assert.match(pageBody, /journeyMapLines/);
  // And the line layer exists in the canvas.
  assert.match(codeOf(jcanvas), /"movement-lines"/);
});

test("the phone gets a 96×64 static locator beside each date", () => {
  // §4.6: "< 900 px: a 96×64 static locator beside each date".
  const block = css.slice(
    css.indexOf(".dp-locator {"),
    css.indexOf(".dp-locator {") + 500,
  );
  assert.match(block, /inline-size: 6rem/);
  assert.match(block, /block-size: 4rem/);
  // And it is STATIC -- it says where, in the words the record uses.
  assert.match(chapter, /dp-locator/);
});

test("the phone shows the first three chapters and then a summary", () => {
  // §4.6: "the first 3 chapters, then 'Chapters 04–‹n›: ‹first place,
  // year› to ‹last place, year› →' and a full-width 'Show the journey
  // on a map'".
  // The cap AND the "Chapters 04…" summary line are DATA, so they
  // live in the shared model; the page renders the summary it is given.
  assert.match(model, /PHONE_CHAPTER_LIMIT = 3/);
  assert.match(model, /Chapters \$\{String\(PHONE_CHAPTER_LIMIT \+ 1\)/);
  assert.match(page, /journeySummary/);
  assert.match(strings, /showJourneyMap: "Show the journey on a map"/);
  // And the button is FULL WIDTH.
  const block = css.slice(
    css.indexOf(".dp-journey__showmap-link {"),
    css.indexOf(".dp-journey__showmap-link {") + 500,
  );
  assert.match(block, /display: block/);
});

test("the map is a sibling of the section, never a prop of it", () => {
  // An Astro/React boundary cannot carry a hydrating island as a prop
  // -- it fails the page's render with "Objects are not valid as a
  // React child". Step 2 and Step 3 both found this.
  // The islands are mounted by the shared BODY, so the boundary is
  // asserted there.
  const pageBody = read("components", "DishPageBody.astro");
  assert.match(pageBody, /<JourneyMap[\s\S]*?client:visible/);
  assert.match(pageBody, /<DishHistorySection/);
  // The section takes NO island prop.
  const body = codeOf(history);
  assert.doesNotMatch(body, /map\?: ReactNode/);
});

test("the section's id appears once and lives on the heading", () => {
  // The section-shell invariant: the heading owns the id, the wrapper
  // names it with aria-labelledby, and the id appears exactly once.
  assert.match(history, /id=\{headingId\}/);
  assert.match(history, /aria-labelledby=\{headingId\}/);
  // And the OLD section's id is not also rendered by the content
  // sections component.
  const content = read("components", "DishContentSections.tsx");
  assert.doesNotMatch(content, /<DishHistory/);
});
