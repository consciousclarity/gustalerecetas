import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type IngredientPage,
  ingredientPageSchema,
} from "../src/lib/ingredient-page-schema.js";

const { pages } = JSON.parse(
  readFileSync(
    new URL("../../web/scripts/mock-ingredient-pages.json", import.meta.url),
    "utf-8",
  ),
) as { pages: Record<string, IngredientPage> };

const sample = (): IngredientPage => structuredClone(pages.potato!);
const refused = (page: unknown) =>
  !ingredientPageSchema.safeParse(page).success;

describe("the ingredient page contract", () => {
  it("accepts the samples the web build uses", () => {
    for (const [slug, page] of Object.entries(pages)) {
      expect(ingredientPageSchema.safeParse(page).error, slug).toBeUndefined();
    }
  });

  it("refuses an arrow where no source names the way", () => {
    const page = sample();
    const step = page.journey.steps.find((s) => s.kind === "recorded")!;
    step.roads = [{ from: [0, 0], to: [10, 10] }];
    expect(refused(page)).toBe(true);
  });

  it("refuses a carried step without its way", () => {
    const page = sample();
    page.journey.steps.find((s) => s.kind === "carried")!.roads = [];
    expect(refused(page)).toBe(true);
  });

  it("refuses a step whose source is not in the list", () => {
    const page = sample();
    page.journey.steps[0]!.source = page.sources.length;
    expect(refused(page)).toBe(true);
  });

  it("refuses more than seven steps, and a source that is not a web page", () => {
    const long = sample();
    long.journey.steps = Array(8).fill(long.journey.steps[0]);
    expect(refused(long)).toBe(true);
    const script = sample();
    script.sources[0]!.url = "javascript:alert(1)";
    expect(refused(script)).toBe(true);
  });
});
