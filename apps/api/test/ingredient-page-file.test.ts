import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  buildMigration,
  buildRollback,
} from "../scripts/ingredient-page-batch.js";
import {
  compareWithResearch,
  compilePage,
  countryPlaces,
  draftPage,
  type PageFile,
  pageFileSchema,
  placesSchema,
  type Research,
} from "../scripts/ingredient-page-file.js";

const REPO = join(import.meta.dirname, "../../..");
const CONTENT = join(REPO, "content/ingredients");
const read = (path: string) => readFileSync(path, "utf8");
const places = {
  ...countryPlaces(
    JSON.parse(read(join(REPO, "apps/web/public/data/countries.json")))
      .features,
  ),
  ...placesSchema.parse(parse(read(join(CONTENT, "places.yaml")))),
};

const research: Research = {
  slug: "testroot",
  name: "Testroot",
  category: "vegetable",
  scientific_name: { name: "Radix probata" },
  short: "A root.",
  about: "First.\n\nSecond.",
  names: [
    { name: "raíz", lang: "es", script: "Latn" },
    { name: "jidhr", lang: "ar", script: "Latn" },
  ],
  journey: [
    {
      kind: "home",
      date: "Before 1500",
      place: "Peru",
      text: "It grew here.",
      certainty: "likely",
      source: "a",
    },
    {
      kind: "carried",
      date: 1565,
      place: "Canary Islands",
      from: "Peru",
      text: "It was brought here.",
      certainty: "documented",
      source: "a",
    },
  ],
  sources: [{ key: "a", title: "A book", url: "https://example.org/a" }],
};
const checked = (): PageFile => {
  const file = draftPage(research, places);
  file.journey.lede = "From Peru to the islands.";
  return file;
};

describe("the page files in content/ingredients", () => {
  const slugs = readdirSync(CONTENT)
    .filter((f) => f.endsWith(".yaml") && f !== "places.yaml")
    .map((f) => f.slice(0, -5));
  it.each(slugs)("%s matches the page contract", (slug) => {
    const file = pageFileSchema.parse(
      parse(read(join(CONTENT, `${slug}.yaml`))),
    );
    expect(file.slug).toBe(slug);
    expect(compilePage(file, places).problems).toEqual([]);
  });
});

describe("a draft", () => {
  it("knows countries, roads and languages, and leaves out transcriptions", () => {
    const { page, problems } = compilePage(checked(), places);
    expect(problems).toEqual([]);
    expect(page?.names).toEqual([
      { name: "raíz", lang: "es", language: "Spanish" },
    ]);
    expect(page?.journey.steps[0]?.countries).toEqual(["PE"]);
    expect(page?.journey.steps[1]?.countries).toEqual([]);
    expect(page?.journey.steps[1]?.roads).toHaveLength(1);
  });

  it("is refused while something is left to decide", () => {
    expect(compilePage(draftPage(research, places), places).problems).toContain(
      "a TODO is left",
    );
    const lost = structuredClone(research);
    if (lost.journey?.[0]) lost.journey[0].place = "Atlantis";
    expect(draftPage(lost, places).journey.steps[0]?.points).toEqual([
      "TODO Atlantis",
    ]);
  });
});

describe("the page against its research", () => {
  it("may say less", () => {
    const file = checked();
    file.names = [];
    file.journey.steps[1] = {
      ...(file.journey.steps[1] as PageFile["journey"]["steps"][number]),
      kind: "recorded",
      certainty: "likely",
      roads: [],
    };
    expect(compareWithResearch(file, research)).toEqual([]);
  });

  it("may not say more", () => {
    const file = checked();
    const [first] = file.journey.steps;
    if (!first) throw new Error("no step");
    first.kind = "carried";
    first.certainty = "documented";
    file.names.push({ name: "root", lang: "en" });
    file.sources.push({ key: "b", title: "B", url: "https://example.org/b" });
    expect(compareWithResearch(file, research)).toHaveLength(4);
  });

  it("may not turn an arrow round, or draw it elsewhere", () => {
    const file = checked();
    const step = file.journey.steps[1];
    if (!step) throw new Error("no step");
    step.roads = [["Canary Islands", "Peru"]];
    expect(compareWithResearch(file, research)).toHaveLength(2);
    step.roads = [["Peru", "Rome"]];
    expect(compareWithResearch(file, research)).toEqual([
      "step 2: the research does not say it came to Rome",
    ]);
  });
});

describe("a batch", () => {
  const { page } = compilePage(checked(), places);
  if (!page) throw new Error("the test page is not good");
  const entry = {
    slug: "testroot",
    name: "Testroot",
    category: "vegetable",
    scientificName: null,
    checkedOn: "2026-12-31",
    page,
  };

  it("never writes the ledger, and carries the page as it was checked", () => {
    const sql = buildMigration("gus-999", [{ ...entry, state: "draft" }]);
    expect(sql).not.toContain("gus_migrations_applied");
    expect(sql).toContain(JSON.stringify(page));
  });

  it("takes back only what it did", () => {
    const down = (state: "published" | "draft" | "new") =>
      buildRollback("gus-999", [{ ...entry, state }]);
    expect(down("published")).not.toContain("UPDATE");
    expect(down("draft")).not.toContain("DELETE FROM public.ingredients i");
    expect(down("new")).toContain("DELETE FROM public.ingredients i");
  });
});
