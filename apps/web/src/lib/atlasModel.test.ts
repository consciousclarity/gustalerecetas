import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  type AtlasInput,
  buildAtlasModel,
  firstSentence,
} from "./atlasModel.ts";
import { project } from "./atlasView.ts";
import type { CountryShapeCollection } from "./countryShapes.ts";
import type { DiffusionBeat, DiffusionGraph } from "./diffusion-graph.ts";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf-8");
const shapes = JSON.parse(
  read("../../public/data/countries.json"),
) as CountryShapeCollection;

const place = (
  id: string,
  name: string,
  isoCode: string,
  entityType = "country",
  evidence = "evidenced",
) => ({
  id,
  name,
  localName: null,
  isoCode,
  entityType,
  lat: null,
  lng: null,
  dishes: 1,
  relationshipTypes: 1,
  evidence,
  families: [],
});
const group = (
  dishes: [slug: string, name: string, status?: string][],
  relationship = "established_tradition",
) => ({
  relationship,
  label: relationship,
  dishes: dishes.map(([slug, canonicalName, status = "evidenced"]) => ({
    slug,
    canonicalName,
    shortDescription: `${canonicalName} is a dish. It has a second sentence.`,
    viewCount: 0,
    evidence: { status, dispute: null, research: null },
  })),
});
const beat = (over: Partial<DiffusionBeat>) =>
  ({
    id: "b",
    dish: "ramen",
    seq: 1,
    place: "Kurume",
    lat: 33.3,
    lng: 130.5,
    year: 1937,
    dateLabel: "1937",
    confidence: "documented",
    title: "A stall",
    label: "It opens.",
    sourceTitle: "A book",
    sourceUrl: "https://example.org",
    plotted: true,
    ...over,
  }) as DiffusionBeat;

const input = (over: Partial<AtlasInput> = {}): AtlasInput => ({
  places: [
    place("fukuoka", "Fukuoka", "JP-40", "region"),
    place("japan", "Japan", "JP"),
    place("france", "France", "FR"),
  ],
  placeDishes: new Map([
    ["japan", [group([["sushi", "Sushi"]]), group([["sushi", "Sushi"]], "x")]],
    ["fukuoka", [group([["kurume-ramen", "Kurume ramen"]])]],
    ["france", [group([["bouillabaisse", "bouillabaisse", "unevidenced"]])]],
  ]),
  dishes: [
    { slug: "sushi", familySlug: "rice-dish", familyName: "Rice dish" },
    { slug: "kurume-ramen", familySlug: "noodle", familyName: "Noodle soup" },
  ],
  variations: [],
  graph: { nodes: [], beats: [] } as unknown as DiffusionGraph,
  shapes,
  ...over,
});

test("a country shows the dishes of its regions, and says where they are from", () => {
  const japan = buildAtlasModel(input()).countries.find((c) => c.iso === "JP");
  assert.deepEqual(
    japan?.dishes.map((d) => [d.slug, d.regions.map((r) => r.href)]),
    [
      ["kurume-ramen", ["/places/fukuoka"]],
      ["sushi", []],
    ],
  );
  assert.equal(japan?.href, "/places/japan");
});

test("a region whose country has no page of its own still shows on the map", () => {
  const model = buildAtlasModel(
    input({ places: [place("fukuoka", "Fukuoka", "JP-40", "region")] }),
  );
  assert.deepEqual(
    model.countries.map((c) => [c.name, c.href, c.dishes.length]),
    [["Japan", "/places/fukuoka", 1]],
  );
});

test("only an association that is not Documented carries a label", () => {
  const model = buildAtlasModel(input());
  const label = (iso: string) =>
    model.countries.find((c) => c.iso === iso)?.dishes.at(-1)?.label;
  assert.equal(label("JP"), null);
  assert.equal(label("FR"), "Unverified");
});

test("a region gets a pin only when a source names it", () => {
  const pins = (evidence: string) =>
    buildAtlasModel(
      input({
        places: [place("fukuoka", "Fukuoka", "JP-40", "region", evidence)],
      }),
    ).pins.map((p) => p.name);
  assert.deepEqual(pins("evidenced"), ["Fukuoka"]);
  assert.deepEqual(pins("unevidenced"), []);
});

test("opening France shows France, not the Atlantic", () => {
  const france = buildAtlasModel(input()).countries.find((c) => c.iso === "FR");
  assert.ok(france);
  const [guiana] = project(-53, 4);
  assert.ok(france.box[0] > guiana + 50, String(france.box));
  assert.ok(france.box[2] - france.box[0] < 60);
});

test("no outline crosses the whole map at the date line", () => {
  const { land } = buildAtlasModel(input());
  for (const outline of land) {
    for (const ring of outline.split("Z")) {
      const xs = ring
        .replace("M", "")
        .split("L")
        .map((p) => Number(p.split(" ")[0]));
      for (let i = 1; i < xs.length; i++) {
        assert.ok(Math.abs((xs[i] ?? 0) - (xs[i - 1] ?? 0)) < 300);
      }
    }
  }
});

test("the type of dish lists only types the map holds, with their counts", () => {
  assert.deepEqual(buildAtlasModel(input()).families, [
    { value: "noodle", label: "Noodle soup", count: 1 },
    { value: "rice-dish", label: "Rice dish", count: 1 },
  ]);
});

test("a dish without a located record cannot be chosen", () => {
  const graph = {
    nodes: [
      { slug: "ramen", name: "Ramen" },
      { slug: "nasi-goreng", name: "Nasi Goreng" },
    ],
    beats: [
      beat({ seq: 2, title: "Later" }),
      beat({}),
      beat({ dish: "nasi-goreng", lat: null, lng: null, plotted: false }),
    ],
  } as unknown as DiffusionGraph;
  const { journeys } = buildAtlasModel(input({ graph }));
  assert.deepEqual(
    journeys.map((j) => [j.slug, j.records.map((r) => r.title)]),
    [["ramen", ["A stall", "Later"]]],
  );
});

test("the records follow the years, and one without a year comes last", () => {
  const graph = {
    nodes: [{ slug: "ramen", name: "Ramen" }],
    beats: [
      beat({ seq: 1, year: null, title: "Undated" }),
      beat({ seq: 2, year: 1785, title: "1785" }),
      beat({ seq: 3, year: 1768, title: "1768" }),
      beat({ seq: 5, year: 1785, title: "1785, later in the record" }),
    ],
  } as unknown as DiffusionGraph;
  assert.deepEqual(
    buildAtlasModel(input({ graph })).journeys[0]?.records.map((r) => r.title),
    ["1768", "1785", "1785, later in the record", "Undated"],
  );
});

test("a record keeps its source, and says when it is not Documented", () => {
  const graph = {
    nodes: [{ slug: "ramen", name: "Ramen" }],
    beats: [beat({ confidence: "possible" })],
  } as unknown as DiffusionGraph;
  const [record] = buildAtlasModel(input({ graph })).journeys[0]?.records ?? [];
  assert.equal(record?.label, "Unverified");
  assert.deepEqual(record?.source, {
    title: "A book",
    url: "https://example.org",
  });
});

test("the first sentence is enough, and an abbreviation does not end it", () => {
  assert.equal(
    firstSentence("Rice in a wok. Often with egg."),
    "Rice in a wok.",
  );
  assert.equal(
    firstSentence("Made with approx. ten spices."),
    "Made with approx. ten spices.",
  );
  assert.equal(firstSentence(null), "");
});
