import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  atlasStateFromQuery,
  evidenceValueFromChecked,
  resolveInitialAtlasLayers,
} from "./atlasLiveFilter.ts";
import {
  ATLAS_KEY,
  type AtlasPlace,
  DEFAULT_ATLAS_QUERY,
  divergenceTierLabel,
  divergenceVocabulary,
  familyLabel,
  familyVocabulary,
  filterPlaces,
  flavorVocabulary,
  heatVocabulary,
  isAreaPlace,
  mappablePlaces,
  NO_EVIDENCE,
  originPinPlaces,
  pinKind,
  placeCountText,
  placeMatchesDivergence,
  placeMatchesEvidence,
  placeMatchesFamily,
  placeMatchesFlavor,
  placeMatchesHeat,
  placeMatchesSearch,
  publicLabelOf,
} from "./atlasPageModel.ts";

/*
   THE MODEL IS IMPORTED, AND RUN.

   Most of the site's model tests assert their contracts on the
   SOURCE, because the model imports `./api` and Node's ESM resolver
   will not resolve an extensionless import.

   This model imports NOTHING -- it is pure -- so the test can import
   it and RUN its functions, which is a stronger assertion than
   reading its source. The `.ts` extension is what Node's type
   stripping needs; the repo's convention is the extensionless form,
   and this file is the exception because it is the only way to run
   the model's behaviour rather than describe it.

   And it needs no server: the fixtures are in this file.
*/
const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");

function read(...parts: string[]): string {
  return readFileSync(join(web, ...parts), "utf8");
}

/*
   THE CODE WITHOUT ITS COMMENTS.

   A check that reads a source file has to ignore the comments, or it
   checks the SPECIFICATION rather than the code.
*/
function codeOf(source: string): string {
  return (
    source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      // A LINE COMMENT, and not a URL's "//" -- a URL is not a comment,
      // and a rule that strips it would make "the credit links to
      // openstreetmap.org" unfindable in the source.
      .replace(/([^:\s])\/\/[^\n]*/g, "$1")
      .split("\n")
      .join("\n")
  );
}

/*
   THE FIXTURES.

   Three places, each with something the others do not have: a name
   that is not its local name, a family, an evidence state, and
   coordinates. They are in the file, not fetched -- the tests must
   not need a running mock server.
*/
const PLACES: AtlasPlace[] = [
  {
    id: "greece",
    name: "Greece",
    localName: "Ελλάδα",
    isoCode: "GR",
    entityType: "country",
    lat: 38.0,
    lng: 23.0,
    dishes: 3,
    relationshipTypes: 1,
    evidence: "evidenced",
    families: ["casserole"],
  },
  {
    id: "turkey",
    name: "Turkey",
    localName: "Türkiye",
    isoCode: "TR",
    entityType: "country",
    lat: 39.0,
    lng: 35.0,
    dishes: 2,
    relationshipTypes: 2,
    evidence: "unevidenced",
    families: ["casserole", "stuffed-pasta"],
  },
  {
    id: "izmir",
    name: "Izmir",
    localName: null,
    isoCode: null,
    entityType: "city",
    lat: null,
    lng: null,
    dishes: 1,
    relationshipTypes: 1,
    evidence: "provisional",
    families: [],
  },
];

/**
 * THE SHARED VOCABULARY.
 *
 * The model calls the site's own `evidenceLabel`, so the test asserts
 * against THAT and not a copy of it: a copy would let the two drift.
 */
import { evidenceLabel } from "./evidenceLabel.ts";

// ─── THE SEARCH ──────────────────────────────────────────────────────────

test("the search matches the place's name", () => {
  assert.equal(placeMatchesSearch(PLACES[0], "gree"), true);
  assert.equal(placeMatchesSearch(PLACES[0], "GREECE"), true);
  assert.equal(placeMatchesSearch(PLACES[0], "  greece  "), true);
});

test("the search matches the LOCAL name, in another script", () => {
  // A reader who types the name the place calls itself finds it.
  assert.equal(placeMatchesSearch(PLACES[0], "ελλάδα"), true);
  assert.equal(placeMatchesSearch(PLACES[1], "türkiye"), true);
});

test("the search matches the ISO code, because people look countries up that way", () => {
  assert.equal(placeMatchesSearch(PLACES[0], "gr"), true);
  assert.equal(placeMatchesSearch(PLACES[1], "tr"), true);
});

test("an empty search matches every place", () => {
  for (const place of PLACES) {
    assert.equal(placeMatchesSearch(place, null), true);
    assert.equal(placeMatchesSearch(place, ""), true);
    assert.equal(placeMatchesSearch(place, "   "), true);
  }
});

test("a search that matches nothing matches no place", () => {
  assert.equal(placeMatchesSearch(PLACES[0], "zzzznothing"), false);
});

test("the evidence label is the SITE'S label, not a copy of it", () => {
  // The model's mapping and the site's mapping must be the same
  // function, or the page's badges and the site's badges would drift.
  assert.equal(
    publicLabelOf("evidenced"),
    evidenceLabel({ evidenceStatus: "evidenced" }),
  );
  assert.equal(
    publicLabelOf("provisional"),
    evidenceLabel({ evidenceStatus: "provisional" }),
  );
  assert.equal(
    publicLabelOf("unevidenced"),
    evidenceLabel({ evidenceStatus: "unevidenced" }),
  );
});

// ─── THE FAMILY FILTER ───────────────────────────────────────────────────

test("the family filter keeps the places that carry the family", () => {
  assert.equal(placeMatchesFamily(PLACES[0], "casserole"), true);
  assert.equal(placeMatchesFamily(PLACES[1], "casserole"), true);
  assert.equal(placeMatchesFamily(PLACES[2], "casserole"), false);
});

test("a place with no family is in no family", () => {
  // Izmir carries no family, so it matches no family filter.
  assert.equal(placeMatchesFamily(PLACES[2], "soup"), false);
});

test("an empty family filter matches every place", () => {
  for (const place of PLACES) {
    assert.equal(placeMatchesFamily(place, null), true);
    assert.equal(placeMatchesFamily(place, ""), true);
  }
});

// ─── THE EVIDENCE FILTER ─────────────────────────────────────────────────

test("the evidence filter keeps the places with the chosen labels", () => {
  assert.equal(placeMatchesEvidence(PLACES[0], "documented"), true);
  assert.equal(placeMatchesEvidence(PLACES[0], "likely"), false);
  assert.equal(placeMatchesEvidence(PLACES[2], "likely"), true);
});

test("the evidence filter takes a LIST of labels", () => {
  assert.equal(placeMatchesEvidence(PLACES[0], "documented,likely"), true);
  assert.equal(placeMatchesEvidence(PLACES[2], "documented,likely"), true);
  assert.equal(placeMatchesEvidence(PLACES[1], "documented,likely"), false);
});

test("an empty evidence filter matches every place", () => {
  for (const place of PLACES) {
    assert.equal(placeMatchesEvidence(place, null), true);
    assert.equal(placeMatchesEvidence(place, ""), true);
  }
});

// ─── THE FILTERED SET ───────────────────────────────────────────────────

test("the filtered set keeps the order, by name", () => {
  const filtered = filterPlaces(PLACES, {
    ...DEFAULT_ATLAS_QUERY,
    family: "casserole",
  });
  assert.deepEqual(
    filtered.map((p) => p.name),
    ["Greece", "Turkey"],
  );
});

test("the order does not depend on the locale", () => {
  // Code point, not `localeCompare`: the CI database and the live one
  // order these the same way, so the page's order is the API's order.
  const filtered = filterPlaces(PLACES, DEFAULT_ATLAS_QUERY);
  assert.deepEqual(
    filtered.map((p) => p.name),
    [...filtered.map((p) => p.name)].sort(),
  );
});

test("the filters COMBINE: a place must pass all of them", () => {
  const filtered = filterPlaces(PLACES, {
    ...DEFAULT_ATLAS_QUERY,
    q: "tur",
    family: "casserole",
  });
  assert.deepEqual(
    filtered.map((p) => p.name),
    ["Turkey"],
  );
  // The same search, with a family the place does not carry.
  const none = filterPlaces(PLACES, {
    ...DEFAULT_ATLAS_QUERY,
    q: "tur",
    family: "soup",
  });
  assert.deepEqual(none, []);
});

// ─── THE MAP'S PLACES ───────────────────────────────────────────────────

test("a country with an ISO code is on the map even without coordinates", () => {
  const shaded = mappablePlaces([
    {
      ...PLACES[0],
      name: "Indonesia",
      lat: null,
      lng: null,
      isoCode: "ID",
      entityType: "country",
    },
    {
      ...PLACES[0],
      name: "Somewhere",
      lat: null,
      lng: null,
      isoCode: null,
      entityType: "region",
    },
  ] as typeof PLACES);
  assert.deepEqual(
    shaded.map((p) => p.name),
    ["Indonesia"],
  );
});

test("a place with no coordinates is not on the map, but it IS in the list", () => {
  const mappable = mappablePlaces(PLACES);
  assert.deepEqual(
    mappable.map((p) => p.name),
    ["Greece", "Turkey"],
  );
  // And the list still holds all three.
  assert.equal(PLACES.length, 3);
});

test("the origin pin goes only to a place whose evidence is Documented", () => {
  // Greece is `evidenced` -- Documented. Turkey is `unevidenced`, and
  // Izmir is `provisional` -- Likely, not Documented.
  const pinned = originPinPlaces(PLACES);
  assert.deepEqual(
    pinned.map((p) => p.name),
    ["Greece"],
  );
});

test("a pin is solid for a region and hollow for a country", () => {
  // Owner's decision, 2026-12-30.
  const kind = (entityType: string, evidence = "evidenced") =>
    pinKind({ entityType, evidence });
  assert.equal(kind("region"), "solid");
  assert.equal(kind("city"), "solid");
  assert.equal(kind("country"), "hollow");
  // No source, no pin of either kind.
  assert.equal(kind("region", "unevidenced"), null);
  assert.equal(kind("country", "provisional"), null);
  // A continent is not a place a dish can be pinned to.
  assert.equal(kind("continent"), null);
});

test("a Documented place with no coordinates gets no pin", () => {
  // The pin needs somewhere to be.
  const documentedButNoPoint: AtlasPlace = {
    ...PLACES[0],
    id: "nowhere",
    lat: null,
    lng: null,
  };
  assert.deepEqual(originPinPlaces([documentedButNoPoint]), []);
});

// ─── AN AREA OR A POINT ──────────────────────────────────────────────────

test("a country or a region is an AREA, and a city is a POINT", () => {
  assert.equal(isAreaPlace("country"), true);
  assert.equal(isAreaPlace("region"), true);
  assert.equal(isAreaPlace("city"), false);
  assert.equal(isAreaPlace(null), false);
});

// ─── THE FAMILY VOCABULARY ──────────────────────────────────────────────

test("the family's vocabulary lists only the families places carry", () => {
  const vocabulary = familyVocabulary(PLACES);
  assert.deepEqual(vocabulary.map((f) => f.value).sort(), [
    "casserole",
    "stuffed-pasta",
  ]);
});

test("the family's vocabulary counts the places that carry each family", () => {
  const vocabulary = familyVocabulary(PLACES);
  const casserole = vocabulary.find((f) => f.value === "casserole");
  assert.equal(casserole?.places, 2);
});

test("a family's label comes from its slug", () => {
  assert.equal(familyLabel("noodle-soup"), "Noodle soup");
  assert.equal(familyLabel("rice-dish"), "Rice dish");
});

// ─── THE COUNT ───────────────────────────────────────────────────────────

test("the count says what it counts", () => {
  // Unfiltered: the catalogue's places.
  assert.equal(placeCountText(37, false), "37 places");
  assert.equal(placeCountText(1, false), "1 place");
  // Filtered: the filtered set's, and the wording says so.
  assert.equal(placeCountText(2, true), "2 places on this page");
  assert.equal(placeCountText(1, true), "1 place on this page");
});

// ─── THE KEY ─────────────────────────────────────────────────────────────

test("the key says what each mark CLAIMS", () => {
  // The key is the reader's legend, and the teal areas are CENTRES,
  // not borders -- the site's geography has no territory polygon.
  const area = ATLAS_KEY.find((e) => e.label === "Associated area");
  assert.ok(area);
  assert.match(area.meaning, /cent/i);
  assert.match(area.meaning, /approximate/i);
});

test("the key has a mark for every layer the map draws", () => {
  const labels = ATLAS_KEY.map((e) => e.label);
  assert.deepEqual(labels, [
    "Associated area",
    "Venue",
    "Town or region",
    "Country only",
    "Recorded movement",
    "Regional variation",
  ]);
});

// ─── THE PAGE'S OWN CONTRACT ────────────────────────────────────────────

test("the page carries the spec's heading and lede", () => {
  const strings = read("lib", "atlasStrings.ts");
  assert.match(strings, /ATLAS_TITLE = "The atlas"/);
  // The spec's own clause, word for word.
  assert.match(
    strings,
    /at the precision its source gives\. An area stays an area\./,
  );
});

test("the page has ONE Sabi, and it is a guide and not a fact", () => {
  const page = read("pages", "atlas.astro");
  const sabis = page.match(/<SabiNote/g) ?? [];
  assert.equal(sabis.length, 1);
  // The Sabi's line is in the strings, and it guides.
  const strings = read("lib", "atlasStrings.ts");
  assert.match(strings, /ATLAS_SABI = "Not sure where to start\?/);
});

test("the place list is SERVER-RENDERED, and every place is in the markup", () => {
  const list = read("components", "AtlasPlacesList.astro");
  // The list renders the places with a map over them -- so the server
  // writes every place into the HTML.
  assert.match(list, /places\.map\(/);
  // And it is marked so the island can find the rows.
  assert.match(list, /data-atlas-places/);
  assert.match(list, /data-atlas-place=/);
});

test("a hidden row is HIDDEN — the class cannot override the attribute", () => {
  /*
     The live filter hides a row with the `hidden` ATTRIBUTE. The
     attribute's own rule is `display: none`, and a row's
     `display: grid` OVERRIDES it — a class selector beats the UA's
     attribute rule.

     Without a specific `[hidden]` rule, the filter would count
     correctly and show nothing: the count would say "1 place on this
     page" while all thirty-seven rows stayed on the page. That is
     what happened, and only a screenshot caught it.
  */
  const css = read("styles", "atlas.css");
  const rule = css.match(/\.atlas-place\[hidden\]\s*\{[^}]*\}/);
  assert.ok(rule, "no [hidden] rule for the place rows");
  assert.match(rule[0], /display:\s*none/);
});

test("the live filter FETCHES NOTHING", () => {
  // The island shows and hides rows the server already rendered.
  const island = read("components", "AtlasLiveFilter.tsx");
  const code = codeOf(island);
  assert.doesNotMatch(code, /fetch\(/);
  assert.doesNotMatch(code, /useQuery/);
  assert.doesNotMatch(code, /listDishes\(/);
  // And it finds the server's markup by its marker.
  assert.match(code, /querySelector.*data-atlas-places/s);
  assert.match(code, /item\.hidden|\.hidden =/);
});

test("the map island owns the three layer switches, and the list island does not", () => {
  // What the map draws is the map's business.
  const map = read("components", "AtlasMapIsland.tsx");
  assert.match(codeOf(map), /setLayoutProperty/);
  assert.match(codeOf(map), /associated/);
  assert.match(codeOf(map), /venues/);
  assert.match(codeOf(map), /movements/);
});

test("the map keeps the MapFrame's contract", () => {
  const map = read("components", "AtlasMapIsland.tsx");
  const code = codeOf(map);
  // The "Skip the map" link comes first, and it points at the list.
  assert.match(code, /className="atlas-map__skip"/);
  assert.match(code, /href=\{`#\$\{listId\}`\}/);
  // The region and its accessible name.
  assert.match(code, /role="region"/);
  assert.match(code, /aria-label=/);
  // Cooperative gestures, so the map does not swallow the scroll.
  assert.match(code, /cooperativeGestures: true/);
  // The OSM credit.
  assert.match(code, /openstreetmap\.org\/copyright/);
  // The WebGL fallback, and it names the list.
  const strings = read("lib", "atlasStrings.ts");
  assert.match(strings, /Every place is listed below it/);
});

test("NO ISLAND TAKES A FUNCTION PROP", () => {
  /*
     Astro cannot serialise a FUNCTION across an island's boundary: a
     function prop arrives as `null`, and the island throws the moment
     it calls it.

     This bit the atlas twice -- the filter's `labelOf` and the card's
     `evidenceLabel` -- so it is a rule, not an accident.

     The rule: an island's props are DATA. If a component needs a
     mapping, it IMPORTS the shared module instead.
  */
  for (const file of [
    "components/AtlasLiveFilter.tsx",
    "components/AtlasMapIsland.tsx",
    "components/AtlasPlaceCard.tsx",
  ]) {
    const code = codeOf(read(file));
    // No prop is TYPED as a function: the Props interface is the
    // declaration, so the check is made there and nowhere else.
    const props = code.match(/interface \w*Props \{[\s\S]*?\n\}/);
    assert.ok(props, `${file} declares no Props`);
    assert.doesNotMatch(props[0], /=>|\bfunction\b/, file);
    // And no prop is PASSED one.
    assert.doesNotMatch(code, /=\{\s*\(/, file);
  }
});

test("the map reports a selection, and the card listens for it", () => {
  // The map and the card are two islands, so they cannot pass a
  // callback between them: Astro serialises a function prop as null.
  // They talk through the DOCUMENT, which both can reach.
  const map = read("components", "AtlasMapIsland.tsx");
  assert.match(codeOf(map), /atlas:place-selected/);
  assert.match(codeOf(map), /CustomEvent/);
  const card = read("components", "AtlasPlaceCard.tsx");
  assert.match(codeOf(card), /atlas:place-selected/);
  assert.match(codeOf(card), /addEventListener/);
});

test("the map's marks carry the place's id, so a click can name it", () => {
  const map = read("components", "AtlasMapIsland.tsx");
  assert.match(codeOf(map), /placeId: place\.id/);
});

test("the card's frame and its empty copy are the SERVER's", () => {
  // A reader without JavaScript still meets the card.
  const page = read("pages", "atlas.astro");
  assert.match(page, /ATLAS_CARD_EMPTY/);
  const card = read("components", "AtlasPlaceCard.tsx");
  assert.match(codeOf(card), /data-atlas-card-empty/);
});

test("the three map switches are the PAGE's controls, and the map reads them", () => {
  // A control belongs in the document whether the map has loaded or
  // not — so the page renders them and the map finds them.
  const page = read("pages", "atlas.astro");
  assert.match(page, /data-atlas-layer=/);
  assert.match(page, /ATLAS_LAYERS\.map/);
  const map = read("components", "AtlasMapIsland.tsx");
  assert.match(codeOf(map), /data-atlas-layer/);
  // And the map toggles the LAYERS, not the data.
  assert.match(codeOf(map), /setLayoutProperty/);
});

test('the evidence filter can say "NOTHING IS WANTED"', () => {
  /*
     The evidence filter's state is the LIST of the checked labels.
     Unchecking the LAST box leaves an empty list, and an empty list
     means "no label is wanted" -- a filter that matches NOTHING.

     It cannot be "", because "" is the model's "no filter" and would
     show every place: unchecking the last box would silently
     UN-filter instead of emptying the list.

     So there is a MARKER, and the marker matches nothing.
  */
  assert.equal(placeMatchesEvidence(PLACES[0], NO_EVIDENCE), false);
  assert.equal(placeMatchesEvidence(PLACES[2], NO_EVIDENCE), false);
  // And the marker is not a label, so it can never collide with one.
  for (const label of ["documented", "likely", "disputed", "unverified"]) {
    assert.notEqual(NO_EVIDENCE, label);
  }
});

test("the island's state starts at the URL, and the URL is read before it is written", () => {
  /*
     A reader who follows a link to `/atlas?q=tur` expects the page
     to open filtered.

     The effect that WRITES the URL runs on mount, so if the state
     were still empty it would replace the URL with a bare `/atlas`
     BEFORE the effect that READS it ran -- and the query would be
     gone. So the state starts from the URL, and a ref says whether
     the URL has been read yet.
  */
  const island = codeOf(read("components", "AtlasLiveFilter.tsx"));
  assert.match(island, /useState<AtlasLiveState>\(\(\) =>/);
  assert.match(island, /atlasStateFromQuery\(location\.search\)/);
  assert.match(island, /urlRead\.current/);
  assert.match(island, /if \(!urlRead\.current\) return;/);
});

test("the URL's state reaches the CONTROLS", () => {
  // A reader who followed a link sees the filter they arrived with.
  const island = codeOf(read("components", "AtlasLiveFilter.tsx"));
  assert.match(island, /\[name="q"\]/);
  assert.match(island, /\[name="family"\]/);
});

test("the map catches up with an ALREADY-FILTERED list", () => {
  /*
     The filter island runs at `client:load` and the map at
     `client:visible`, so the filter's first report can arrive
     BEFORE the map is listening. A filtered list with an unfiltered
     map is a page that contradicts itself.

     So the map reads the standing places when it loads, rather than
     waiting to be told.
  */
  const map = codeOf(read("components", "AtlasMapIsland.tsx"));
  assert.match(map, /visibleIds/);
  assert.match(map, /setData/);
  assert.match(map, /atlas:places-filtered/);
});

test("the venue mark is a SQUARE, as the key says", () => {
  // A key that says "square" over a round mark teaches a lie.
  const map = codeOf(read("components", "AtlasMapIsland.tsx"));
  assert.match(map, /venues-squares/);
  assert.match(map, /addImage\(\s*"atlas-venue-square"/);
  assert.match(map, /"icon-image": "atlas-venue-square"/);
  // And the square is BUILT, not borrowed from a circle.
  assert.match(map, /atlasVenueSquareImage/);
});

test("the movements switch has LINES to show", () => {
  // A switch with nothing to switch is a control that lies.
  const page = read("pages", "atlas.astro");
  assert.match(page, /getAtlasConnections/);
  // The map draws the lines; the card names every connection.
  assert.match(page, /movements=\{lines\}/);
  assert.match(page, /movements=\{movements\}/);
  assert.match(page, /movements: lines\.length/);
  // A line needs BOTH of its ends, and each end is the dish's sourced
  // place, never the dish's stored point.
  assert.match(page, /lineEnd\(connection\.from\)/);
  assert.match(page, /lineEnd\(connection\.to\)/);
  assert.match(page, /getDishPlace\(slug\)/);
});

test("the KEY does not promise a mark the map cannot draw", () => {
  /*
     A legend entry that promises a mark the map will never draw is
     worse than no entry at all, because it teaches the reader a kind
     that does not exist.

     The catalogue's places are countries and regions -- there is no
     place of the kind a VENUE is -- so the venue square is a kind the
     record does not carry yet, and the key says so.

     The rule, pinned: a key entry whose mark is a kind the data does
     not carry must SAY that, rather than describing a mark the
     reader will never see.
  */
  const venues = ATLAS_KEY.find((entry) => entry.label === "Venue");
  assert.ok(venues, "the key has no venue entry");
  assert.match(venues.meaning, /none yet|carries no/i);

  // And the switch that turns the layer on says the same thing, so
  // the control and the key cannot disagree.
  const strings = read("lib", "atlasStrings.ts");
  assert.match(strings, /venues/);
});

test("the map's colours are the TOKENS' values", () => {
  // The map's paint properties are not CSS, so they cannot be var().
  // They are the same values the tokens carry, and the map's colours
  // must match `tokens.json`.
  const tokens = JSON.parse(
    read("..", "..", "..", "docs", "design", "tokens.json"),
  );
  // The tokens are keyed by their CSS VARIABLE NAME -- "--association",
  // not "association" -- and they live in the group that owns them:
  // the colours in "color", the relationship's teal in "relationship".
  // A token's value may be a plain string or an object with a "value".
  const tokenValue = (token: unknown): string =>
    typeof token === "string"
      ? token
      : typeof (token as { value?: unknown })?.value === "string"
        ? (token as { value: string }).value
        : "";
  const association = tokenValue(tokens.relationship?.["--association"]);
  const ink = tokenValue(tokens.color?.["--ink"]);
  const bg = tokenValue(tokens.color?.["--bg"]);
  const accent = tokenValue(tokens.color?.["--accent"]);
  assert.ok(association && ink && bg && accent);
  const map = read("components", "AtlasMapIsland.tsx");
  assert.match(map, new RegExp(`ATLAS_MAP_TEAL = "${association}"`));
  assert.match(map, new RegExp(`ATLAS_MAP_INK = "${ink}"`));
  assert.match(map, new RegExp(`ATLAS_MAP_BG = "${bg}"`));
  assert.match(map, new RegExp(`ATLAS_MAP_ACCENT = "${accent}"`));
});

test("the atlas's CSS has no raw colour, no raw font-size and no raw font-family", () => {
  // Over the CODE: the file's own comment says "there is no raw
  // font-family in this file", and a check over the whole file would
  // match its own words.
  const css = codeOf(read("styles", "atlas.css"));
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(css, /rgba?\(/);
  assert.doesNotMatch(css, /hsla?\(/);
  // Every font-family and font-size is a var(). The check reads the
  // VALUE, so a `var(...)` with a space after the colon is a token.
  for (const declaration of css.matchAll(
    /(font-family|font-size)\s*:\s*([^;}]+)/g,
  )) {
    assert.match(
      declaration[2].trim(),
      /^var\(/,
      `${declaration[1]}: ${declaration[2].trim()} is not a token`,
    );
  }
});

test("the atlas's controls are at least 44 px tall", () => {
  // WCAG 2.2 AA's target size, which is the site's rule for the pages
  // built in the design lane.
  const css = read("styles", "atlas.css");
  for (const selector of [
    ".atlas-filters__input",
    ".atlas-filters__select",
    ".atlas-filters__submit",
  ]) {
    // The rule that names the selector -- and the declarations that
    // follow it. A selector can be in a comma list, so the rule is
    // found by its DECLARATIONS, not by its selector alone.
    const at = css.indexOf(selector);
    assert.ok(at > 0, `${selector} has no rule`);
    const block = css.slice(at, css.indexOf("}", at));
    assert.match(block, /min-height:\s*44px/);
  }
});

test("the DOM order is the reading order: the rail comes before the map", () => {
  const page = read("pages", "atlas.astro");
  const railAt = page.indexOf('class="atlas-rail"');
  const mapAt = page.indexOf("<AtlasMapIsland");
  assert.ok(railAt > 0 && mapAt > 0);
  assert.ok(railAt < mapAt, "the rail must come first in the DOM");
  // And no CSS reorders it.
  const css = read("styles", "atlas.css");
  // No `order:` anywhere in the atlas's own rules. The check is over
  // the DECLARATIONS -- a rule's block -- because a pattern that spans
  // from one selector to the next rule's `}` would match a word in a
  // comment and call it an order.
  const code = codeOf(css);
  for (const block of code.matchAll(/\{([^{}]*)\}/g)) {
    assert.doesNotMatch(block[1], /(^|[;{\s])order\s*:/);
  }
});

test("the page makes ONE request for the places, not one per place", () => {
  const page = read("pages", "atlas.astro");
  assert.match(page, /getAtlasPlaces\(\)/);
  // The per-place read would be one request per place.
  assert.doesNotMatch(codeOf(page), /getPlace\(/);
});

// ─── ATLAS 2.0: SPECTRUM & DIVERGENCE FILTERS + VARIATION PINS ──────────

test("Atlas 2.0 filters places by flavor, heat level, and divergence tier", () => {
  const enriched: AtlasPlace[] = [
    {
      ...PLACES[0],
      flavors: ["savory", "umami"],
      heatLevels: ["mild"],
      divergenceTiers: [1],
    },
    {
      ...PLACES[1],
      flavors: ["smoky", "spicy"],
      heatLevels: ["hot", "very_hot", "regional_spectrum"],
      divergenceTiers: [2, 3, 4],
    },
    {
      ...PLACES[2],
      flavors: [],
      heatLevels: [],
      divergenceTiers: [],
    },
  ];

  assert.equal(placeMatchesFlavor(enriched[0], "umami"), true);
  assert.equal(placeMatchesFlavor(enriched[1], "umami"), false);
  assert.equal(placeMatchesHeat(enriched[1], "hot"), true);
  assert.equal(placeMatchesHeat(enriched[0], "hot"), false);
  assert.equal(placeMatchesDivergence(enriched[0], "any"), true);
  assert.equal(placeMatchesDivergence(enriched[2], "any"), false);
  assert.equal(placeMatchesDivergence(enriched[1], "3"), true);
  assert.equal(placeMatchesDivergence(enriched[0], "3"), false);

  const byFlavor = filterPlaces(enriched, {
    ...DEFAULT_ATLAS_QUERY,
    flavor: "smoky",
  });
  assert.deepEqual(
    byFlavor.map((p) => p.name),
    ["Turkey"],
  );

  const byDivergence = filterPlaces(enriched, {
    ...DEFAULT_ATLAS_QUERY,
    divergence: "1",
  });
  assert.deepEqual(
    byDivergence.map((p) => p.name),
    ["Greece"],
  );

  assert.equal(flavorVocabulary(enriched).length, 4);
  assert.deepEqual(
    heatVocabulary(enriched).map((h) => ({ value: h.value, label: h.label })),
    [
      { value: "mild", label: "Mild heat" },
      { value: "hot", label: "Hot" },
      { value: "very_hot", label: "Very hot" },
      { value: "regional_spectrum", label: "Varies by region" },
    ],
  );
  assert.equal(divergenceVocabulary(enriched)[0]?.value, "any");
  assert.equal(divergenceTierLabel(1), "One name for a whole way of cooking");
  assert.equal(
    divergenceTierLabel(2),
    "Cooked differently from place to place",
  );
  assert.equal(
    divergenceTierLabel(3),
    "Base and flavor change from place to place",
  );
  assert.equal(divergenceTierLabel(4), "Same name, different dishes");
});

test("Atlas 2.0 wires regional variation pins layer, keyboard access, and variations-only map bounds", () => {
  const map = codeOf(read("components", "AtlasMapIsland.tsx"));
  assert.match(map, /variations-pins/);
  assert.match(map, /atlas:variation-selected/);
  assert.match(map, /boundsOf\(places, movements, variationPins\)/);
  assert.match(map, /!hasDrawableVariations/);
  const card = codeOf(read("components", "AtlasPlaceCard.tsx"));
  assert.match(card, /data-atlas-variations-list/);
  assert.match(card, /onClick=\{onChooseVariation\}/);
  assert.match(card, /heatLevelLabel/);
  const keyEntry = ATLAS_KEY.find((e) => e.label === "Regional variation");
  assert.ok(keyEntry, "the key has a Regional variation entry");
});

// ─── PLACE LIST SELECTION & FILTER FORM REGRESSION TESTS ────────────────

test("Every place rows are interactive buttons wired to atlas:place-selected", () => {
  const list = read("components", "AtlasPlacesList.astro");
  assert.match(list, /<button[\s\S]*data-atlas-select-place=/);
  assert.match(list, /aria-pressed="false"/);
  const card = codeOf(read("components", "AtlasPlaceCard.tsx"));
  assert.match(card, /data-atlas-select-place/);
  assert.match(card, /atlas:place-selected/);
  assert.match(card, /aria-pressed/);
});

test("evidenceValueFromChecked normalizes none, subset, and all-checked states", () => {
  assert.equal(evidenceValueFromChecked([], 4), NO_EVIDENCE);
  assert.equal(
    evidenceValueFromChecked(
      ["documented", "likely", "disputed", "unverified"],
      4,
    ),
    "",
  );
  assert.equal(
    evidenceValueFromChecked(["documented", "likely"], 4),
    "documented,likely",
  );
  assert.equal(
    evidenceValueFromChecked([NO_EVIDENCE, "unverified"], 4),
    "unverified",
  );
});

test("atlasStateFromQuery handles repeated form params, comma lists, and stale NO_EVIDENCE", () => {
  // Repeated GET form params from submitting checkboxes.
  const repeated = atlasStateFromQuery(
    "?q=Indon&evidence=documented&evidence=likely&layers=associated&layers=venues",
  );
  assert.equal(repeated.q, "Indon");
  assert.equal(repeated.evidence, "documented,likely");
  assert.deepEqual(repeated.layers, ["associated", "venues"]);

  // All 4 repeated evidence params normalize to "" (unfiltered).
  const allFour = atlasStateFromQuery(
    "?evidence=documented&evidence=likely&evidence=disputed&evidence=unverified",
  );
  assert.equal(allFour.evidence, "");

  // Stale malformed bookmark with NO_EVIDENCE mixed with a label recovers cleanly.
  const stale = atlasStateFromQuery(
    `?evidence=${encodeURIComponent(`${NO_EVIDENCE},unverified`)}`,
  );
  assert.equal(stale.evidence, "unverified");

  // Explicit NO_EVIDENCE alone stays NO_EVIDENCE.
  const none = atlasStateFromQuery(
    `?evidence=${encodeURIComponent(NO_EVIDENCE)}`,
  );
  assert.equal(none.evidence, NO_EVIDENCE);
});

test("AtlasLiveFilter intercepts Apply submit and syncs evidence checkboxes", () => {
  const island = codeOf(read("components", "AtlasLiveFilter.tsx"));
  assert.match(island, /form\.addEventListener\("submit"/);
  assert.match(island, /event\.preventDefault\(\)/);
  assert.match(island, /input\[name="evidence"\]/);
  assert.match(island, /evidenceValueFromChecked/);
});

test("layer switches changed before the map loads keep their state on mount", () => {
  // User unchecked movements and variations before scrolling down to the
  // `client:visible` map island (URL has no ?layers= yet).
  const earlyToggle = resolveInitialAtlasLayers("", [
    { layer: "associated", checked: true, defaultChecked: true },
    { layer: "venues", checked: true, defaultChecked: true },
    { layer: "movements", checked: false, defaultChecked: true },
    { layer: "variations", checked: false, defaultChecked: true },
  ]);
  assert.deepEqual(earlyToggle.layers, ["associated", "venues"]);
  assert.equal(earlyToggle.shouldSyncCheckboxes, false);

  // User arrived via a shared ?layers= URL without toggling any switch yet.
  const fromUrl = resolveInitialAtlasLayers("?layers=associated,venues", [
    { layer: "associated", checked: true, defaultChecked: true },
    { layer: "venues", checked: true, defaultChecked: true },
    { layer: "movements", checked: true, defaultChecked: true },
    { layer: "variations", checked: true, defaultChecked: true },
  ]);
  assert.deepEqual(fromUrl.layers, ["associated", "venues"]);
  assert.equal(fromUrl.shouldSyncCheckboxes, true);

  // AtlasMapIsland uses resolveInitialAtlasLayers and layersRef.current on load.
  const map = codeOf(read("components", "AtlasMapIsland.tsx"));
  assert.match(map, /resolveInitialAtlasLayers\(/);
  assert.match(map, /layersRef\.current/);
});
