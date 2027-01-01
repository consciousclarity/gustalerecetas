import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildCoverSrcSet,
  extractWaitTimer,
  filterHubRecipes,
  formatDuration,
  formatEquipmentSpec,
  formatIngredientMeasure,
  formatShoppingList,
  formatTemperaturePair,
  formatTimerClock,
  formatYieldWeight,
  type HubRecipeItem,
  hasSourcingData,
  highlightKeyQuantities,
  highlightStepText,
  isoDuration,
  normaliseSourcingRating,
  pickRecipeLines,
  scaleQuantity,
  totalRecipeMinutes,
} from "./recipesModel.ts";
import {
  builtFromSourcesLine,
  RECIPES_HUB_SABI,
  RECIPES_HUB_TITLE,
  RECIPES_REVIEW_BADGE_UNCOOKED,
  SOURCING_LABELS,
} from "./recipesStrings.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_SRC = join(HERE, "..");

describe("recipesModel — pure cooking helpers (WP-V4 Step 6)", () => {
  it("computes total recipe minutes when prep and/or cook exist", () => {
    assert.equal(totalRecipeMinutes(15, 30), 45);
    assert.equal(totalRecipeMinutes(20, null), 20);
    assert.equal(totalRecipeMinutes(null, 40), 40);
    assert.equal(totalRecipeMinutes(null, null), null);
    assert.equal(totalRecipeMinutes(0, 0), null);
  });

  it("scales numeric, fractional, mixed, and range quantities cleanly", () => {
    assert.equal(scaleQuantity("200", 2, 4), "400");
    assert.equal(scaleQuantity("1/2", 2, 4), "1");
    assert.equal(scaleQuantity("1/2", 4, 2), "¼");
    assert.equal(scaleQuantity("1 1/2", 2, 4), "3");
    assert.equal(scaleQuantity("2-3", 2, 4), "4-6");
    assert.equal(scaleQuantity("2–3", 2, 3), "3–4 ½");
    assert.equal(scaleQuantity("a pinch", 2, 6), "a pinch");
    assert.equal(scaleQuantity("200", 4, 4), "200");
    assert.equal(scaleQuantity(null, 2, 4), "");
  });

  it("extracts wait timers from method steps and formats clocks", () => {
    assert.deepEqual(extractWaitTimer("Simmer gently for 20 minutes."), {
      seconds: 1200,
      label: "20 min",
    });
    assert.deepEqual(extractWaitTimer("Rest the dough for 1.5 hours."), {
      seconds: 5400,
      label: "1.5 hr",
    });
    assert.deepEqual(extractWaitTimer("Toast spices for 45 seconds."), {
      seconds: 45,
      label: "45 s",
    });
    assert.equal(extractWaitTimer("Chop the shallots finely."), null);

    assert.equal(formatTimerClock(0), "00:00");
    assert.equal(formatTimerClock(75), "01:15");
    assert.equal(formatTimerClock(3665), "1:01:05");
  });

  it("highlights key quantities, temperatures, and durations in active step", () => {
    const segs = highlightKeyQuantities(
      "Add 250 g rice and simmer 15 min at 180 °C.",
    );
    const bolds = segs.filter((s) => s.bold).map((s) => s.text);
    assert.deepEqual(bolds, ["250 g", "15 min", "180 °C"]);
    assert.equal(
      segs.map((s) => s.text).join(""),
      "Add 250 g rice and simmer 15 min at 180 °C.",
    );
  });

  it("normalises sourcing ratings to the 4 public labels", () => {
    assert.equal(normaliseSourcingRating("ubiquitous"), "easy");
    assert.equal(normaliseSourcingRating("Easy"), "easy");
    assert.equal(normaliseSourcingRating("moderate"), "moderate");
    assert.equal(normaliseSourcingRating("specialist"), "hard");
    assert.equal(normaliseSourcingRating("scarce"), "hard");
    assert.equal(normaliseSourcingRating(null), "unknown");
    assert.equal(normaliseSourcingRating("something-else"), "unknown");
    assert.deepEqual(Object.keys(SOURCING_LABELS), [
      "easy",
      "moderate",
      "hard",
      "unknown",
    ]);
  });

  it("filters hub recipes by family, max minutes, and easy-to-source", () => {
    const items: HubRecipeItem[] = [
      {
        id: "1",
        slug: "quick-soup",
        title: "Quick Soup",
        dish: { slug: "soup", name: "Soup", familySlug: "broth" },
        contentType: "recipe",
        servings: 2,
        prepMinutes: 10,
        cookMinutes: 15,
        confidence: "high",
        sourcingEasy: true,
      },
      {
        id: "2",
        slug: "long-stew",
        title: "Long Stew",
        dish: { slug: "stew", name: "Stew", familySlug: "stew" },
        contentType: "recipe",
        servings: 4,
        prepMinutes: 20,
        cookMinutes: 120,
        confidence: "medium",
        sourcingEasy: false,
      },
    ];

    assert.equal(
      filterHubRecipes(items, {
        family: "broth",
        maxMinutes: null,
        easyOnly: false,
      }).length,
      1,
    );
    assert.equal(
      filterHubRecipes(items, { family: "", maxMinutes: 30, easyOnly: false })
        .length,
      1,
    );
    assert.equal(
      filterHubRecipes(items, { family: "", maxMinutes: null, easyOnly: true })
        .length,
      1,
    );
  });

  it("offers the sourcing filter only when a recipe carries a rating", () => {
    const plain = {
      id: "1",
      slug: "paella-valenciana",
      title: "Paella valenciana",
      dish: { slug: "paella-valenciana", name: "Paella valenciana" },
      contentType: "recipe",
      servings: 4,
      prepMinutes: null,
      cookMinutes: 60,
      confidence: "medium",
    };
    assert.equal(hasSourcingData([]), false);
    assert.equal(hasSourcingData([plain]), false);
    assert.equal(
      hasSourcingData([plain, { ...plain, sourcingEasy: false }]),
      true,
    );
  });

  it("enforces SABI.md and PAGES.md copy contracts", () => {
    assert.equal(RECIPES_HUB_TITLE, "Cook it");
    assert.ok(!RECIPES_HUB_SABI.includes("!"));
    assert.ok(RECIPES_HUB_SABI.split(/\s+/).length <= 25);
    assert.equal(
      RECIPES_REVIEW_BADGE_UNCOOKED,
      "Not yet cooked by Gustale · needs review",
    );
    assert.equal(builtFromSourcesLine(3), "Built from 3 sources");
    assert.equal(builtFromSourcesLine(1), "Built from 1 source");
    assert.equal(builtFromSourcesLine(0), "No sources linked yet");
  });

  it("keeps browser sourcing fetches same-origin in RecipeCookIsland", () => {
    const islandSrc = readFileSync(
      join(WEB_SRC, "components", "RecipeCookIsland.tsx"),
      "utf8",
    );
    assert.ok(!islandSrc.includes("PUBLIC_API_BASE"));
    assert.ok(islandSrc.includes("/api/ingredients/"));
  });

  it("formats reproducible spec temperatures, yield weights, and vessel geometry", () => {
    assert.equal(formatTemperaturePair(220), "220 °C (430 °F)");
    assert.equal(formatTemperaturePair(71), "71 °C (160 °F)");
    assert.equal(formatYieldWeight(650), "650 g");
    assert.equal(formatYieldWeight(1250), "1.25 kg");
    assert.equal(
      formatEquipmentSpec({
        key: "kuali-basi",
        label: null,
        size: "32 cm",
        material: "cast_iron",
        shape: "wide shallow",
      }),
      "kuali basi (32 cm, wide shallow, cast iron)",
    );
    assert.equal(
      formatEquipmentSpec({
        key: "eq-pan",
        label: "paella pan",
        size: "42–55 cm",
        material: null,
        shape: null,
      }),
      "paella pan (42–55 cm)",
    );
  });
});

describe("pickRecipeLines — one line per place, in the reader's language", () => {
  const s = (
    field: string,
    position: number,
    locale: string,
    text: string,
    isOriginal = false,
  ) => ({ field, position, locale, text, isOriginal });

  it("prefers the reader's language and keeps the order of the steps", () => {
    const { lines, otherLocales } = pickRecipeLines(
      [
        s("step", 2, "es", "dos", true),
        s("step", 1, "es", "uno", true),
        s("step", 1, "en", "one"),
        s("step", 2, "en", "two"),
        s("variation", 1, "en", "another way"),
      ],
      "en",
    );
    assert.deepEqual(
      lines("step").map((l) => l.text),
      ["one", "two"],
    );
    assert.equal(lines("variation").length, 1);
    assert.deepEqual(lines("failure"), []);
    assert.deepEqual(otherLocales, []);
  });

  it("shows an untranslated line in its original language and names it", () => {
    const { lines, otherLocales } = pickRecipeLines(
      [
        s("step", 1, "es", "uno", true),
        s("step", 1, "en", "one"),
        s("step", 2, "de", "zwei"),
        s("step", 2, "es", "dos", true),
      ],
      "en",
    );
    assert.deepEqual(
      lines("step").map((l) => l.text),
      ["one", "dos"],
    );
    assert.deepEqual(otherLocales, ["es"]);
  });
});

describe("Working Record v3 helpers — units, cues, shopping list, filters", () => {
  it("formats durations for readers and ISO 8601 JSON-LD", () => {
    assert.equal(formatDuration(45), "45 min");
    assert.equal(formatDuration(60), "1 h");
    assert.equal(formatDuration(100), "1 h 40");
    assert.equal(formatDuration(null), "");
    assert.equal(isoDuration(45), "PT45M");
    assert.equal(isoDuration(100), "PT1H40M");
    assert.equal(isoDuration(120), "PT2H");
    assert.equal(isoDuration(0), null);
  });

  it("converts metric weights and liquids to US while keeping text quantities untouched", () => {
    assert.equal(formatIngredientMeasure("300", "g", 4, 4, "metric"), "300 g");
    assert.equal(formatIngredientMeasure("300", "g", 4, 4, "us"), "11 oz");
    assert.equal(formatIngredientMeasure("500", "g", 4, 8, "us"), "2.2 lb");
    assert.equal(formatIngredientMeasure("120", "ml", 4, 4, "us"), "4.1 fl oz");
    assert.equal(formatIngredientMeasure("480", "ml", 4, 4, "us"), "2 cups");
    assert.equal(
      formatIngredientMeasure("a pinch", null, 4, 8, "us"),
      "a pinch",
    );
    assert.equal(
      formatIngredientMeasure("32", "threads", 4, 4, "us"),
      "32 threads",
    );
  });

  it("never shows a small amount as zero: it stays metric", () => {
    for (const [quantity, unit, shown] of [
      ["1", "g", "1 g"],
      ["0.5", "g", "0.5 g"],
      ["5", "g", "5 g"],
      ["6", "g", "0.2 oz"],
      ["1", "ml", "1 ml"],
      ["5", "ml", "5 ml"],
      ["15", "ml", "0.5 fl oz"],
      ["240", "ml", "1 cup"],
    ] as const) {
      assert.equal(formatIngredientMeasure(quantity, unit, 4, 4, "us"), shown);
    }
    // Scaling down must not bring the zero back.
    assert.equal(formatIngredientMeasure("8", "g", 4, 1, "us"), "2 g");
    const list = formatShoppingList(
      "Paella valenciana",
      4,
      [
        {
          id: "saffron",
          quantity: "1",
          unit: "g",
          preparationNote: null,
          ingredient: { name: "Saffron" },
        },
      ],
      {},
      4,
      "us",
    );
    assert.match(list, /- 1 g Saffron/);
  });

  it("highlights sensory cue phrases when present and falls back to quantities on Now", () => {
    const withCue = highlightStepText(
      "Reduce until a line drawn through the jam stays open.",
      "until a line drawn through the jam stays open",
      false,
    );
    assert.deepEqual(
      withCue.filter((s) => s.bold).map((s) => s.text),
      ["until a line drawn through the jam stays open"],
    );

    const fallbackNow = highlightStepText(
      "Bake for 12 min at 220 °C.",
      null,
      true,
    );
    assert.deepEqual(
      fallbackNow.filter((s) => s.bold).map((s) => s.text),
      ["12 min", "220 °C"],
    );
  });

  it("builds a clean shopping list containing only unchecked ingredients", () => {
    const text = formatShoppingList(
      "Paella valenciana",
      4,
      [
        {
          id: "1",
          quantity: "400",
          unit: "g",
          preparationNote: "round-grain",
          ingredient: { name: "Rice" },
        },
        {
          id: "2",
          quantity: "120",
          unit: "ml",
          preparationNote: null,
          ingredient: { name: "Olive oil" },
        },
      ],
      { "1": true },
      4,
      "metric",
    );
    assert.equal(text, "Paella valenciana (4 servings)\n- 120 ml Olive oil");
  });

  it("filters by search query and difficulty and builds responsive srcset", () => {
    const items: HubRecipeItem[] = [
      {
        id: "1",
        slug: "paella",
        title: "Paella valenciana",
        dish: {
          slug: "paella",
          name: "Paella",
          familySlug: "rice",
          familyName: "Rice",
        },
        contentType: "recipe",
        servings: 4,
        prepMinutes: null,
        cookMinutes: 60,
        totalMinutes: 60,
        difficulty: "moderate",
        confidence: "medium",
      },
      {
        id: "2",
        slug: "toast",
        title: "Quick Toast",
        dish: {
          slug: "toast",
          name: "Toast",
          familySlug: "bread",
          familyName: "Bread",
        },
        contentType: "recipe",
        servings: 1,
        prepMinutes: 5,
        cookMinutes: 5,
        totalMinutes: 10,
        difficulty: "simple",
        confidence: "high",
      },
    ];
    assert.equal(
      filterHubRecipes(items, {
        family: "",
        maxMinutes: null,
        easyOnly: false,
        query: "valenciana",
      }).length,
      1,
    );
    assert.equal(
      filterHubRecipes(items, {
        family: "",
        maxMinutes: null,
        easyOnly: false,
        difficulty: "simple",
      }).length,
      1,
    );
    assert.equal(
      buildCoverSrcSet({ "800": "/media/a.webp", "1536": "/media/b.webp" }),
      "/media/a.webp 800w, /media/b.webp 1536w",
    );
  });
});
