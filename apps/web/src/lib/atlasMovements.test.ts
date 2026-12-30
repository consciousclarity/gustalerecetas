import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  arcMidpointAndBearing,
  beatMatchesEra,
  buildAtlasEraOptions,
  buildDishJourneyView,
  compareBeatsChronologically,
  connectionsTouchingPlace,
  curvedArcCoordinates,
  ERA_ALL,
  ERA_UNDATED,
  edgeMatchesEra,
  filterDiffusionForMap,
  formatBeatDate,
  isSamePlaceEdge,
  journeyPickerOptions,
  journeysForPlace,
  readAtlasTimeFromQuery,
  spreadOverlappingBeatPositions,
  spreadOverlappingBeatPositionsByPixels,
} from "./atlasMovements.ts";
import type { AtlasPlace } from "./atlasPageModel.ts";
import type { DiffusionGraph } from "./diffusion-graph.ts";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");

function read(...parts: string[]): string {
  return readFileSync(join(web, ...parts), "utf8");
}

const SAMPLE_GRAPH: DiffusionGraph = {
  generatedBy: "test",
  source: "fixture",
  eras: [
    { id: "pre-1600", label: "Before 1600" },
    { id: "1600-1850", label: "1600–1850" },
    { id: "1850-1950", label: "1850–1950" },
    { id: "post-1950", label: "1950–present" },
  ],
  nodes: [
    {
      slug: "laksa",
      name: "Laksa",
      cover: null,
      categories: ["coconut"],
      beats: 3,
      plottedBeats: 2,
      flagged: false,
      lat: 1.35,
      lng: 103.82,
    },
    {
      slug: "pho-vietnamese",
      name: "Phở",
      cover: null,
      categories: ["herbs"],
      beats: 1,
      plottedBeats: 1,
      flagged: false,
      lat: 21.03,
      lng: 105.85,
    },
  ],
  beats: [
    {
      id: "b1",
      dish: "laksa",
      dishName: "Laksa",
      seq: 1,
      place: "Penang, Malaysia",
      lat: 5.41,
      lng: 100.33,
      year: 1890,
      era: "1850-1950",
      eras: ["1850-1950"],
      precision: "decade",
      dateLabel: null,
      evidence: "archival_record",
      confidence: "documented",
      role: "attestation",
      label: null,
      title: "Early Penang mention",
      locator: null,
      sourceTitle: "Straits Cookbook",
      sourceUrl: "https://example.org/straits",
      sourceClass: "S2",
      plotted: true,
    },
    {
      id: "b2",
      dish: "laksa",
      dishName: "Laksa",
      seq: 2,
      place: "Singapore",
      lat: 1.35,
      lng: 103.82,
      year: 1950,
      era: "1850-1950",
      // Boundary-straddling decade: belongs to both eras honestly.
      eras: ["1850-1950", "post-1950"],
      precision: "decade",
      dateLabel: null,
      evidence: "archival_record",
      confidence: "documented",
      role: "circulation",
      label: null,
      title: "Katong stalls",
      locator: null,
      sourceTitle: "Singapore Food Archive",
      sourceUrl: null,
      sourceClass: "S3",
      plotted: true,
    },
    {
      id: "b3",
      dish: "laksa",
      dishName: "Laksa",
      seq: 3,
      place: "Unplaced oral mention",
      lat: null,
      lng: null,
      year: null,
      era: null,
      eras: [],
      precision: null,
      dateLabel: null,
      evidence: null,
      confidence: "possible",
      role: "attestation",
      label: null,
      title: null,
      locator: null,
      sourceTitle: null,
      sourceUrl: null,
      sourceClass: null,
      plotted: false,
    },
    {
      id: "b4",
      dish: "pho-vietnamese",
      dishName: "Phở",
      seq: 1,
      place: "Hanoi, Vietnam",
      lat: 21.03,
      lng: 105.85,
      year: 1907,
      era: "1850-1950",
      eras: ["1850-1950"],
      precision: "exact",
      dateLabel: "1907",
      evidence: "primary_record",
      confidence: "documented",
      role: "attestation",
      label: null,
      title: null,
      locator: null,
      sourceTitle: "Hanoi Gazette",
      sourceUrl: null,
      sourceClass: "S1",
      plotted: true,
    },
  ],
  edges: [
    {
      id: "e1",
      dish: "laksa",
      from: "b1",
      to: "b2",
      label: "Penang to Singapore circulation",
      confidence: "documented",
      sourceTitle: "Maritime Noodle Routes",
      sourceUrl: "https://example.org/maritime",
      sourceClass: "S2",
      plotted: true,
    },
  ],
  counts: {
    dishes: 2,
    beats: 4,
    edges: 1,
    plottedEdges: 1,
    undatedBeats: 1,
    unplacedBeats: 1,
    straddlingBeats: 1,
    hiddenBeats: 0,
    eras: { "1850-1950": 3, "post-1950": 1 },
    categories: { coconut: 1, herbs: 1 },
    evidence: {},
    precision: {},
    confidence: {},
  },
};

test("curvedArcCoordinates produces a smooth multi-point curve clamped to Mercator bounds", () => {
  const coords = curvedArcCoordinates([100.33, 5.41], [103.82, 1.35], 20);
  assert.equal(coords.length, 21);
  assert.deepEqual(coords[0], [100.33, 5.41]);
  assert.deepEqual(coords[20], [103.82, 1.35]);
  // Midpoint is deflected off the straight chord.
  const straightMidLng = (100.33 + 103.82) / 2;
  const straightMidLat = (5.41 + 1.35) / 2;
  const mid = coords[10];
  assert.ok(
    Math.hypot(mid[0] - straightMidLng, mid[1] - straightMidLat) > 0.5,
    "arc midpoint should curve away from the straight chord",
  );
  // Bearing at midpoint is a valid compass angle in [0, 360).
  const mb = arcMidpointAndBearing(coords);
  assert.ok(mb !== null);
  assert.ok(mb.bearing >= 0 && mb.bearing < 360);
});

test("era options preserve boundary-straddling beats and count undated beats honestly", () => {
  const options = buildAtlasEraOptions(SAMPLE_GRAPH);
  assert.equal(options[0].id, ERA_ALL);
  assert.equal(options[0].beatCount, 4);
  assert.equal(options[0].edgeCount, 1);

  const era1850 = options.find((o) => o.id === "1850-1950");
  const eraPost1950 = options.find((o) => o.id === "post-1950");
  const undated = options.find((o) => o.id === ERA_UNDATED);
  assert.equal(era1850?.beatCount, 3);
  assert.equal(eraPost1950?.beatCount, 1);
  assert.equal(eraPost1950?.edgeCount, 1);
  assert.equal(undated?.beatCount, 1);

  assert.equal(beatMatchesEra(SAMPLE_GRAPH.beats[1], "1850-1950"), true);
  assert.equal(beatMatchesEra(SAMPLE_GRAPH.beats[1], "post-1950"), true);
  assert.equal(beatMatchesEra(SAMPLE_GRAPH.beats[2], ERA_UNDATED), true);

  const beatsById = new Map(SAMPLE_GRAPH.beats.map((b) => [b.id, b]));
  assert.equal(
    edgeMatchesEra(SAMPLE_GRAPH.edges[0], beatsById, "post-1950"),
    true,
  );
  assert.equal(
    edgeMatchesEra(SAMPLE_GRAPH.edges[0], beatsById, "pre-1600"),
    false,
  );
});

test("filterDiffusionForMap isolates a dish journey and era cleanly", () => {
  const all = filterDiffusionForMap(SAMPLE_GRAPH, ERA_ALL, null);
  assert.equal(all.beats.length, 3);
  assert.equal(all.edges.length, 1);

  const laksaOnly = filterDiffusionForMap(SAMPLE_GRAPH, "post-1950", "laksa");
  assert.equal(laksaOnly.beats.length, 1);
  assert.equal(laksaOnly.beats[0].id, "b2");
  assert.equal(laksaOnly.edges.length, 1);
});

test("journeysForPlace and connectionsTouchingPlace match places reliably", () => {
  const singapore: AtlasPlace = {
    id: "singapore",
    name: "Singapore",
    localName: null,
    isoCode: "SG",
    entityType: "country",
    lat: 1.35,
    lng: 103.82,
    dishes: 4,
    relationshipTypes: 1,
    evidence: "evidenced",
    families: ["noodle-soup"],
  };
  const journeys = journeysForPlace(singapore, SAMPLE_GRAPH);
  assert.equal(journeys.length, 1);
  assert.equal(journeys[0].slug, "laksa");
  assert.equal(journeys[0].totalBeats, 3);

  const touching = connectionsTouchingPlace(singapore, [
    {
      id: "c1",
      relationshipName: "Influenced",
      from: {
        slug: "laksa",
        name: "Laksa",
        lat: 1.35,
        lng: 103.82,
        countryIso: "SG",
      },
      to: { slug: "tom-yum", name: "Tom Yum", lat: 13.75, lng: 100.5 },
    },
    {
      id: "c2",
      relationshipName: "Influenced",
      from: { slug: "paella", name: "Paella", lat: 39.47, lng: -0.37 },
      to: { slug: "jollof", name: "Jollof", lat: 6.52, lng: 3.37 },
    },
  ]);
  assert.deepEqual(
    touching.map((c) => c.id),
    ["c1"],
  );

  // NEAR IS NOT INSIDE. Indonesia's mark stands in Sumatra, three
  // degrees from Singapore, and must not take Singapore's records.
  const indonesia: AtlasPlace = {
    ...singapore,
    id: "indonesia",
    name: "Indonesia",
    isoCode: "ID",
    lat: -0.95,
    lng: 101.89,
  };
  assert.deepEqual(journeysForPlace(indonesia, SAMPLE_GRAPH), []);
});

test("buildDishJourneyView keeps unplotted/undated beats in chronological order with precision wording", () => {
  const view = buildDishJourneyView("laksa", SAMPLE_GRAPH, "post-1950");
  assert.ok(view !== null);
  assert.equal(view.totalBeats, 3);
  assert.equal(view.plottedBeats, 2);
  assert.deepEqual(
    view.beats.map((b) => b.stepNumber),
    [1, 2, 3],
  );
  assert.equal(view.beats[0].dateText, "the 1890s");
  assert.equal(view.beats[0].inActiveEra, false);
  assert.equal(view.beats[1].inActiveEra, true);
  assert.equal(view.beats[2].dateText, "Undated");
  assert.equal(view.beats[2].plotted, false);
  assert.equal(formatBeatDate(SAMPLE_GRAPH.beats[3]), "1907");
  assert.equal(journeyPickerOptions(SAMPLE_GRAPH)[0]?.slug, "laksa");
});

test("Atlas wires Era Ribbon, curved arcs, chevrons, and Dish Journey strip", () => {
  const page = read("pages", "atlas.astro");
  assert.match(page, /AtlasEraRibbon/);
  assert.match(page, /diffusion-graph\.json/);
  const map = read("components", "AtlasMapIsland.tsx");
  assert.match(map, /curvedArcCoordinates/);
  assert.match(map, /atlas-arc-chevron/);
  assert.match(map, /journey-arcs-documented/);
  assert.match(map, /journey-beats-numbers/);
  assert.match(map, /spreadOverlappingBeatPositionsByPixels/);
  assert.match(map, /readAtlasTimeFromQuery/);
  assert.match(map, /"journey-chevrons"/);
  const card = read("components", "AtlasPlaceCard.tsx");
  assert.match(card, /data-atlas-journey-strip/);
  assert.match(card, /Journeys passing through here/);
  assert.match(card, /Recorded movements \(/);
  assert.match(card, /readAtlasTimeFromQuery/);
  const ribbon = read("components", "AtlasEraRibbon.tsx");
  assert.match(ribbon, /atlas:journey-beat-selected/);
  assert.match(ribbon, /atlas:place-selected/);
  assert.match(ribbon, /location\.hash/);
  const filter = read("components", "AtlasLiveFilter.tsx");
  assert.match(filter, /currentSp\.get\("era"\)/);
  assert.match(filter, /currentSp\.get\("journey"\)/);
  assert.match(filter, /location\.hash/);
});

test("chronological ordering puts earlier years first on real bouillabaisse and laksa data", () => {
  const realGraph = JSON.parse(
    read("data", "diffusion-graph.json"),
  ) as DiffusionGraph;

  for (const slug of ["bouillabaisse", "laksa"]) {
    const view = buildDishJourneyView(slug, realGraph, ERA_ALL);
    assert.ok(view, `${slug} should exist in diffusion-graph.json`);
    const datedYears = view.beats
      .map((b) => realGraph.beats.find((raw) => raw.id === b.id)?.year ?? null)
      .filter((y): y is number => typeof y === "number");
    for (let i = 1; i < datedYears.length; i += 1) {
      assert.ok(
        datedYears[i - 1] <= datedYears[i],
        `${slug}: expected ${datedYears[i - 1]} <= ${datedYears[i]}`,
      );
    }
  }

  // Undated beats always sort after dated beats.
  assert.ok(
    compareBeatsChronologically(SAMPLE_GRAPH.beats[0], SAMPLE_GRAPH.beats[2]) <
      0,
  );
  assert.ok(
    compareBeatsChronologically(SAMPLE_GRAPH.beats[2], SAMPLE_GRAPH.beats[0]) >
      0,
  );
});

test("spreadOverlappingBeatPositions separates co-located beats into distinct coordinates", () => {
  const coLocated = [
    { id: "m1", lat: 43.2965, lng: 5.3698 },
    { id: "m2", lat: 43.2965, lng: 5.3698 },
    { id: "m3", lat: 43.2965, lng: 5.3698 },
    { id: "solo", lat: 1.35, lng: 103.82 },
  ];
  const spread = spreadOverlappingBeatPositions(coLocated);
  assert.equal(spread.size, 4);
  // Solo beat keeps its exact coordinate.
  assert.deepEqual(spread.get("solo"), [103.82, 1.35]);
  // All three co-located beats get distinct positions.
  const keys = new Set(
    ["m1", "m2", "m3"].map((id) =>
      spread
        .get(id)
        ?.map((n) => n.toFixed(4))
        .join(","),
    ),
  );
  assert.equal(keys.size, 3);
});

test("same-place movements return null bearing and are flagged as samePlace", () => {
  const zeroCoords = curvedArcCoordinates([5.37, 43.3], [5.37, 43.3]);
  assert.equal(arcMidpointAndBearing(zeroCoords), null);
  assert.equal(
    isSamePlaceEdge(SAMPLE_GRAPH.beats[0], SAMPLE_GRAPH.beats[0]),
    true,
  );
  assert.equal(
    isSamePlaceEdge(SAMPLE_GRAPH.beats[0], SAMPLE_GRAPH.beats[1]),
    false,
  );
});

test("spreadOverlappingBeatPositionsByPixels separates Laksa beats in Singapore by >= 28px at zoom 5", () => {
  const realGraph = JSON.parse(
    read("data", "diffusion-graph.json"),
  ) as DiffusionGraph;
  const laksa = buildDishJourneyView("laksa", realGraph, ERA_ALL);
  assert.ok(laksa);
  const plotted = laksa.beats.filter(
    (b) => b.plotted && b.lat !== null && b.lng !== null,
  );
  // Simple Web-Mercator-like linear projection at zoom 5 (~14.2 px/deg).
  const pxPerDeg = (256 * 2 ** 5) / 360;
  const project = ([lng, lat]: [number, number]): [number, number] => [
    lng * pxPerDeg,
    -lat * pxPerDeg,
  ];
  const unproject = ([x, y]: [number, number]): [number, number] => [
    x / pxPerDeg,
    -y / pxPerDeg,
  ];

  const spread = spreadOverlappingBeatPositionsByPixels(
    plotted,
    project,
    unproject,
    28,
  );
  const screenPoints = plotted.map((b) => {
    const ll = spread.get(b.id);
    assert.ok(ll);
    return project(ll);
  });

  // Every pair of numbered dots must be separated by at least 27 px on screen.
  for (let i = 0; i < screenPoints.length; i += 1) {
    for (let j = i + 1; j < screenPoints.length; j += 1) {
      const dist = Math.hypot(
        screenPoints[i][0] - screenPoints[j][0],
        screenPoints[i][1] - screenPoints[j][1],
      );
      assert.ok(
        dist >= 27,
        `expected markers ${i + 1} and ${j + 1} to be >= 27px apart, got ${dist.toFixed(1)}px`,
      );
    }
  }
});

test("AtlasEraRibbon never calls replaceState from a mount useEffect", () => {
  const ribbon = read("components", "AtlasEraRibbon.tsx");
  assert.match(ribbon, /const writeTimeToUrl =/);
  assert.doesNotMatch(ribbon, /urlReady/);
});

test("readAtlasTimeFromQuery validates era and journey params from shared URLs", () => {
  const valid = readAtlasTimeFromQuery(
    "?era=1850-1950&journey=laksa",
    SAMPLE_GRAPH,
  );
  assert.deepEqual(valid, { eraId: "1850-1950", dishSlug: "laksa" });

  const invalid = readAtlasTimeFromQuery(
    "?era=bogus&journey=unknown-dish",
    SAMPLE_GRAPH,
  );
  assert.deepEqual(invalid, { eraId: ERA_ALL, dishSlug: null });
});
