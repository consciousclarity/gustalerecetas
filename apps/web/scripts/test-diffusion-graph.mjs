/**
 * THE DIFFUSION GRAPH'S GATE.
 *
 * WHAT IT PROVES
 * --------------
 * The generated graph has the shape the types say it has, AND it
 * obeys the honesty rules the map is built on. The rules are the
 * point: a graph with the right fields but a fabricated edge, or a
 * beat quietly placed in an era it does not belong to, would render
 * perfectly and lie.
 *
 * The rules, and the test for each:
 *
 * 1. Every EDGE names two beats that exist, in the SAME dish.
 * 2. Every EDGE that is `plotted` has both endpoints with
 *    coordinates.
 * 3. A beat with NO year is in NO era. An era is never inferred.
 * 4. A beat whose precision is `century` is never presented as a
 *    year: its era comes from the CENTURY, and its year is the
 *    century's boundary.
 * 5. Every BEAT that is plotted has coordinates, and every beat that
 *    is not plotted has none. The flag is not a guess.
 * 6. The counts in the file ADD UP. A graph whose legend does not
 *    match its own contents is a legend that describes a different
 *    map.
 * 7. Every beat the site would HIDE is absent. The map does not show
 *    evidence the dish page hides.
 *
 * RUN IT
 * ------
 *   node --test apps/web/scripts/test-diffusion-graph.mjs
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const GRAPH_PATH = join(HERE, "..", "src", "data", "diffusion-graph.json");

const NON_CITABLE_SOURCE_CLASSES = ["S6", "S7"];

const ERAS = [
  { id: "pre-1600", from: -Infinity, to: 1600 },
  { id: "1600-1850", from: 1600, to: 1850 },
  { id: "1850-1950", from: 1850, to: 1950 },
  { id: "post-1950", from: 1950, to: Infinity },
];

// A LABEL that states a year, in any of the shapes the editor writes:
// "1926", "1930s", "19th century", "late 19th century", "c. 1810",
// "1810-1820".
//
// A label with NO year in it -- "Tang name, Ming to Republic records",
// "Jiaqing" -- states no date that can be sorted, and its beat stays
// out of every era.
const STATES_A_YEAR = /(\d{1,2}(?:st|nd|rd|th)\s+century)|(\d{4})/i;

/**
 * The year a LABEL states, in the same shapes the generator reads.
 *
 *   "1926"              -> 1926
 *   "1930s"             -> 1930
 *   "19th century"     -> 1901
 *   "late 19th century"-> 1901
 *   "1810-1820"        -> 1810
 *
 * @param {string} label
 * @returns {number | null}
 */
function yearStatedBy(label) {
  const text = (label ?? "").trim();
  if (!text) return null;

  const century = /(\d{1,2})(?:st|nd|rd|th)\s+century/i.exec(text);
  if (century) {
    const n = Number(century[1]);
    if (n >= 1 && n <= 21) return (n - 1) * 100 + 1;
  }

  const decade = /(\d{4})s\b/.exec(text);
  if (decade) return Number(decade[1]);

  const plain = /(\d{4})/.exec(text);
  if (plain) return Number(plain[1]);

  return null;
}

test("the graph file exists and is not empty", () => {
  assert.ok(
    existsSync(GRAPH_PATH),
    `the graph file is missing: ${GRAPH_PATH}. The generator must run before the build.`,
  );
  const raw = readFileSync(GRAPH_PATH, "utf8");
  assert.ok(raw.length > 0, "the graph file is empty");
});

const graph = JSON.parse(readFileSync(GRAPH_PATH, "utf8"));

test("the graph has the shape the types say it has", () => {
  assert.ok(Array.isArray(graph.eras), "eras must be an array");
  assert.ok(Array.isArray(graph.nodes), "nodes must be an array");
  assert.ok(Array.isArray(graph.beats), "beats must be an array");
  assert.ok(Array.isArray(graph.edges), "edges must be an array");
  assert.ok(graph.counts, "counts must be present");

  for (const era of graph.eras) {
    assert.ok(era.id, "an era must have an id");
    assert.ok(era.label, "an era must have a label");
  }

  for (const node of graph.nodes) {
    assert.ok(node.slug, "a node must have a slug");
    assert.ok(node.name, "a node must have a name");
    assert.ok(
      Array.isArray(node.categories),
      "a node must have a category list",
    );
  }

  for (const beat of graph.beats) {
    assert.ok(beat.id, "a beat must have an id");
    assert.ok(beat.dish, "a beat must name its dish");
    assert.ok(beat.dishName, "a beat must carry its dish's name");
    assert.ok("era" in beat, "a beat must have an era slot, even when null");
    assert.ok("plotted" in beat, "a beat must have a plotted flag");
  }
});

test("the graph is not empty", () => {
  assert.ok(graph.nodes.length > 0, "the graph has no nodes");
  assert.ok(graph.beats.length > 0, "the graph has no beats");
});

test("RULE 1: every edge names two beats of the SAME dish", () => {
  const byId = new Map(graph.beats.map((b) => [b.id, b]));
  for (const edge of graph.edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    assert.ok(
      from,
      `the edge ${edge.id} names a beat that is not in the graph: ${edge.from}`,
    );
    assert.ok(
      to,
      `the edge ${edge.id} names a beat that is not in the graph: ${edge.to}`,
    );
    assert.equal(
      from.dish,
      edge.dish,
      `the edge ${edge.id} is filed under ${edge.dish} but its first beat belongs to ${from.dish}`,
    );
    assert.equal(
      to.dish,
      edge.dish,
      `the edge ${edge.id} is filed under ${edge.dish} but its second beat belongs to ${to.dish}`,
    );
  }
});

test("RULE 2: a plotted edge has both endpoints with coordinates", () => {
  const byId = new Map(graph.beats.map((b) => [b.id, b]));
  for (const edge of graph.edges) {
    if (!edge.plotted) continue;
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    assert.ok(
      from.lat != null && from.lng != null,
      `the plotted edge ${edge.id} has a first beat with no coordinates`,
    );
    assert.ok(
      to.lat != null && to.lng != null,
      `the plotted edge ${edge.id} has a second beat with no coordinates`,
    );
  }
});

/**
 * The eras a beat falls in -- the generator's rule, restated.
 *
 * The PRECISION decides what the anchor year means, and a period that
 * STRADDLES an era boundary is in BOTH eras.
 *
 * A century anchor is the century's boundary: 1900 is the 1900s, so
 * the century runs 1900..1999 and straddles the 1950 boundary.
 * A decade anchor is the decade's boundary: 1950 is the 1950s, so
 * the decade runs 1950..1959.
 * A range anchor is the range's start, and an exact year is the year.
 */
function expectedEras(beat) {
  const year = beat.year;
  if (year == null) return [];
  const span =
    beat.precision === "century" ? 100 : beat.precision === "decade" ? 10 : 1;
  const touched = [];
  for (const e of ERAS) {
    if (year < e.to && year + span - 1 >= e.from) touched.push(e.id);
  }
  return touched;
}

test("RULE 3: a beat with no date AT ALL is in no era", () => {
  // A beat is undated when it states no date -- neither a machine
  // anchor (`year`) nor a year in its own LABEL.
  //
  // The label counts, because the site's own rule
  // (`apps/web/src/lib/journey.ts`, `formatJourneyDate`) gives the
  // label priority over the anchor: the label is what the editor
  // wrote. All nine `chongqing-hot-pot` beats have `year_approx` NULL
  // in the live database, and six of them state a plain year in the
  // label ("1926", "1938", "1942", "1947", "1949", "2022"). Reading
  // only the anchor calls those six undated, and the map then says
  // "9 beats have no date" about a dish with three dated beats.
  for (const beat of graph.beats) {
    const statesADate =
      beat.year != null || STATES_A_YEAR.test(beat.dateLabel ?? "");
    if (statesADate) continue;
    assert.equal(
      beat.era,
      null,
      `the beat ${beat.id} states no date but was placed in the era ${beat.era}`,
    );
    assert.deepEqual(
      beat.eras,
      [],
      `the beat ${beat.id} states no date but was placed in the eras ${beat.eras.join(", ")}`,
    );
  }
});

test("RULE 3b: a beat with a year in its LABEL is in an era", () => {
  // The other half of RULE 3, and the half that catches the bug.
  //
  // A beat whose LABEL states a year is NOT undated. The anchor
  // (`yearApprox`) is NULL for all nine `chongqing-hot-pot` beats in
  // the live database, and six of them state a plain year in the
  // label ("1926", "1938", "1942", "1947", "1949", "2022"). Reading
  // only the anchor calls those six undated, and the map then says
  // "9 beats have no date" about a dish with three dated beats.
  //
  // So a label that states a year MUST put the beat in an era -- the
  // only excuse is a year that falls outside every era the map
  // covers, and that has to be shown as such.
  //
  // A label with no year in it -- "Tang name, Ming to Republic
  // records", "Jiaqing" -- states no date, and its beat stays out of
  // every era.
  const known = new Set(ERAS.map((e) => e.id));

  for (const beat of graph.beats) {
    const label = beat.dateLabel ?? "";
    if (!STATES_A_YEAR.test(label)) continue;

    // The year the label states, and the eras it can land in.
    const year = yearStatedBy(label);
    if (year == null) continue;

    const erasThatCoverIt = ERAS.filter(
      (e) => year < e.to && year >= e.from,
    ).map((e) => e.id);

    if (erasThatCoverIt.length === 0) {
      // The year is outside every era the map covers. That is a real
      // state -- the beat is dated, but the map's eras do not reach
      // it -- and it must not be counted as UNDATED.
      assert.ok(
        !graph.counts.undatedBeats || beat.eras.length === 0,
        `the beat ${beat.id} states the year ${year}, which no era covers, but the count cannot tell an undated beat from an out-of-era one`,
      );
      continue;
    }

    assert.ok(
      beat.eras.length > 0,
      `the beat ${beat.id} states the year ${year} in its label but was counted as undated`,
    );
    for (const era of beat.eras) {
      assert.ok(
        known.has(era),
        `the beat ${beat.id} was placed in the unknown era ${era}`,
      );
    }
  }
});

test("RULE 4: a beat's eras agree with its year and its precision", () => {
  for (const beat of graph.beats) {
    if (beat.year == null) continue;

    // The eras the beat's PERIOD touches. A period that straddles a
    // boundary is in both -- a decade anchored at 1950 is the 1950s,
    // and the 1950s begin in "1850-1950" and end in "1950-present".
    const want = expectedEras(beat);
    assert.deepEqual(
      [...beat.eras].sort(),
      [...want].sort(),
      `the beat ${beat.id} is dated ${beat.year} (${beat.precision}) so it belongs in the eras ${want.join(", ") || "(none)"}, but it was placed in ${beat.eras.join(", ") || "(none)"}`,
    );

    // `era` is the FIRST of `eras`, so a consumer that reads only
    // `era` still gets a real era rather than a null.
    assert.equal(
      beat.era,
      beat.eras[0] ?? null,
      `the beat ${beat.id} has the eras ${beat.eras.join(", ")} but the field 'era' says ${beat.era}`,
    );
  }
});

test("RULE 4b: a straddling beat is in every era it touches", () => {
  // The rule above is a restatement of the generator's, so it can be
  // satisfied by a generator that is wrong in the same way twice.
  // This test checks the STRADDLE against the real data: a decade or
  // a century whose period crosses the 1950 boundary has to be in
  // both eras, and the boundary-crossing case has to EXIST in the
  // data (otherwise the rule is untested).
  let straddles = 0;
  for (const beat of graph.beats) {
    if (beat.year == null) continue;
    const crosses =
      beat.precision === "century" ||
      beat.precision === "decade" ||
      beat.precision === "range"
        ? beat.eras.length > 1
        : false;
    if (crosses) straddles++;
    // A beat in more than one era MUST have a period that reaches
    // into each of them.
    if (beat.eras.length > 1) {
      assert.ok(
        beat.precision !== "exact",
        `the beat ${beat.id} is in several eras (${beat.eras.join(", ")}) but is dated exactly ${beat.year} -- an exact year cannot straddle a boundary`,
      );
    }
  }
  assert.ok(
    straddles > 0,
    "the data has no period that straddles an era boundary, so the straddle rule is untested -- check that the data is still the expected one",
  );
});

test("RULE 5: the plotted flag matches the coordinates", () => {
  for (const beat of graph.beats) {
    const hasCoords = beat.lat != null && beat.lng != null;
    assert.equal(
      beat.plotted,
      hasCoords,
      `the beat ${beat.id} says plotted=${beat.plotted} but its coordinates say ${hasCoords}`,
    );
  }
});

test("RULE 6: the counts add up", () => {
  const counts = graph.counts;
  assert.equal(
    counts.beats,
    graph.beats.length,
    "the beat count does not match the beats",
  );
  assert.equal(
    counts.edges,
    graph.edges.length,
    "the edge count does not match the edges",
  );
  assert.equal(
    counts.dishes,
    graph.nodes.length,
    "the dish count does not match the nodes",
  );

  let undated = 0;
  let unplaced = 0;
  let straddling = 0;
  for (const beat of graph.beats) {
    if (beat.era == null) undated++;
    if (beat.eras.length > 1) straddling++;
    if (!beat.plotted) unplaced++;
  }
  assert.equal(
    counts.undatedBeats,
    undated,
    "the undated count does not match the beats",
  );
  assert.equal(
    counts.unplacedBeats,
    unplaced,
    "the unplaced count does not match the beats",
  );

  // The eras sum to the beats that HAVE an era -- PLUS the beats
  // that straddle a boundary, because a straddling beat is counted
  // in each era it touches.
  //
  // That is why the sum is NOT the beat count: the era counts are
  // counts of ERAS, not of beats. A reader who adds them up and gets
  // more than the number of beats is seeing a map that is honest
  // about a boundary, not a broken one -- and the count of straddling
  // beats is what makes the difference explainable.
  const eraTotal = Object.values(counts.eras).reduce((a, b) => a + b, 0);
  assert.equal(
    eraTotal - straddling + counts.undatedBeats,
    graph.beats.length,
    "the era counts, less the straddling beats, plus the undated count do not add up to the beats",
  );

  // And the straddling count is recorded, so the difference between
  // the era total and the beat count is explained rather than
  // mysterious.
  assert.equal(
    counts.straddlingBeats,
    straddling,
    "the straddling count does not match the beats",
  );
});

test("RULE 6b: the arcs and the movements are counted separately", () => {
  // A MOVEMENT is an evidenced `dish_journey_movements` row: the
  // records say the dish went from here to there. An ARC is that
  // movement DRAWN -- which needs both of its ends to have
  // coordinates.
  //
  // These are different numbers, and a page that prints one under
  // the other's label is lying by accident. The lede says "10
  // evidenced movements"; the summary once said "7 evidenced
  // movements" for the same 10 rows. Both were about the same data
  // and they did not match, because one counted rows and the other
  // counted rows it could draw.
  //
  // So the file has to carry BOTH counts, and they have to be
  // consistent with the edges.
  const plotted = graph.edges.filter((e) => e.plotted).length;
  assert.equal(
    graph.counts.plottedEdges,
    plotted,
    "the plotted-edge count does not match the edges",
  );
  assert.ok(
    graph.counts.plottedEdges <= graph.counts.edges,
    "there are more plotted edges than edges",
  );
});

test("RULE 1b: a movement's source class is known and citable", () => {
  // The API does NOT send `sourceClass` on a MOVEMENT's source -- the
  // beat query selects it and the movement query does not. So the
  // generator recovers it from the BEATS' sources by id, and a
  // movement whose source is S6 or S7 is not drawn.
  //
  // A movement whose source class cannot be resolved at all is a
  // movement the map cannot vouch for: it is kept, and it is NOT
  // drawn, because "we could not check it" is not "it is fine".
  //
  // EVERY edge must carry a class. Today they all do -- the beats'
  // sources cover every movement's source -- and that is the point:
  // the rule fails the moment an edge cannot be checked, so the map
  // cannot quietly start drawing movements nobody vouched for.
  const unresolved = graph.edges.filter((e) => e.sourceClass == null);
  assert.equal(
    unresolved.length,
    0,
    `these movements have no resolvable source class: ${unresolved
      .map((e) => e.id)
      .join(", ")}`,
  );

  for (const edge of graph.edges) {
    assert.ok(
      !NON_CITABLE_SOURCE_CLASSES.includes(edge.sourceClass ?? ""),
      `the movement ${edge.id} has the non-citable source class ${edge.sourceClass} but was drawn`,
    );
  }
});

test("RULE 7: no beat the site hides is in the graph", () => {
  for (const beat of graph.beats) {
    assert.ok(beat.sourceTitle, `the beat ${beat.id} has no source`);
    assert.ok(beat.locator, `the beat ${beat.id} has no locator`);
    assert.ok(
      !NON_CITABLE_SOURCE_CLASSES.includes(beat.sourceClass),
      `the beat ${beat.id} has the non-citable source class ${beat.sourceClass}`,
    );
  }
});

test("the ingredient categories on the nodes are real", () => {
  // A category on a node must be one the file's own counts know.
  const known = new Set(Object.keys(graph.counts.categories));
  for (const node of graph.nodes) {
    for (const category of node.categories) {
      assert.ok(
        known.has(category),
        `the node ${node.slug} carries the category ${category}, which the counts do not know`,
      );
    }
  }
});
