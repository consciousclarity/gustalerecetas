import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  DishAccompaniment,
  DishSensoryProfile,
  DishServingProfile,
} from "../types/dish.ts";
import { buildDishFacts } from "./dishFacts.ts";
import {
  accompanimentFrequencyLabel,
  accompanimentHref,
  accompanimentRoleLabel,
  flavorTagLabel,
  formatTimeRange,
  hasSensoryContent,
  hasServingContent,
  heatLevelLabel,
  mealTimingLabel,
  seasonalityLabel,
  servingFormatLabel,
  servingTempLabel,
  sortAccompaniments,
  textureTagLabel,
} from "./dishSpectrum.ts";

const SAMPLE_SENSORY: DishSensoryProfile = {
  flavorTags: ["savory", "umami", "smoky"],
  heatLevel: "medium",
  textureTags: ["crispy", "tender"],
  evidence: "documented",
  scopeNote: "Javanese street-cart preparation.",
  citation: {
    sourceId: "src-1",
    label: "Canrea Journal",
    href: "https://example.org/canrea",
    title: "Promoting nasi goreng",
    publisher: "Canrea Journal",
    year: 2024,
    sourceClass: "S2",
  },
};

const SAMPLE_SERVING: DishServingProfile = {
  servingTemp: "hot",
  servingFormat: "plated_individual",
  mealTimings: ["breakfast", "street_food"],
  seasonality: "year_round",
  prepTimeMin: 15,
  prepTimeMax: 25,
  cookTimeMin: 10,
  cookTimeMax: 15,
  evidence: "unverified",
  scopeNote: "Editorial seed baseline.",
  citation: null,
};

const ACC_SAMBAL: DishAccompaniment = {
  id: "acc-1",
  label: "Sambal",
  labelLocal: "sambal",
  role: "condiment",
  frequency: "essential",
  regionNote: "Indonesia",
  explanation: "Chili relish served on the side.",
  sequence: 1,
  pairedDishSlug: "sambal",
  pairedDishName: "Sambal",
  pairedIngredientSlug: null,
  pairedIngredientName: null,
  evidence: "documented",
  scopeNote: null,
  citation: SAMPLE_SENSORY.citation,
};

const ACC_RICE: DishAccompaniment = {
  id: "acc-2",
  label: "Steamed rice",
  labelLocal: "nasi putih",
  role: "carrier",
  frequency: "essential",
  regionNote: null,
  explanation: null,
  sequence: 1,
  pairedDishSlug: null,
  pairedDishName: null,
  pairedIngredientSlug: "rice",
  pairedIngredientName: "Rice",
  evidence: "likely",
  scopeNote: null,
  citation: null,
};

const ACC_KRUPUK: DishAccompaniment = {
  id: "acc-3",
  label: "Krupuk",
  labelLocal: "kerupuk",
  role: "side",
  frequency: "typical",
  regionNote: null,
  explanation: null,
  sequence: 1,
  pairedDishSlug: null,
  pairedDishName: null,
  pairedIngredientSlug: null,
  pairedIngredientName: null,
  evidence: "unverified",
  scopeNote: null,
  citation: null,
};

describe("dishSpectrum helpers", () => {
  it("formats time ranges cleanly in minutes and whole hours", () => {
    assert.equal(formatTimeRange(15, 25), "15–25 min");
    assert.equal(formatTimeRange(20, 20), "20 min");
    assert.equal(formatTimeRange(240, 480), "4–8 h");
    assert.equal(formatTimeRange(0, 0), null);
    assert.equal(formatTimeRange(null, null), null);
  });

  it("humanizes sensory, serving, and accompaniment vocabularies", () => {
    assert.equal(flavorTagLabel("umami"), "Umami");
    assert.equal(textureTagLabel("crispy"), "Crispy");
    assert.equal(heatLevelLabel("regional_spectrum"), "Varies by region");
    assert.equal(servingTempLabel("room_temp"), "Room temperature");
    assert.equal(servingFormatLabel("communal_pot"), "Communal pot");
    assert.equal(mealTimingLabel("street_food"), "Street food");
    assert.equal(seasonalityLabel("festival_specific"), "Festival-specific");
    assert.equal(accompanimentRoleLabel("condiment"), "Condiment");
    assert.equal(accompanimentFrequencyLabel("essential"), "Essential");
  });

  it("detects presence of sensory and serving content accurately", () => {
    assert.equal(hasSensoryContent(null), false);
    assert.equal(hasSensoryContent(SAMPLE_SENSORY), true);
    assert.equal(hasServingContent(null), false);
    assert.equal(hasServingContent(SAMPLE_SERVING), true);
    assert.equal(
      hasSensoryContent({
        flavorTags: [],
        heatLevel: null,
        textureTags: [],
        evidence: "unverified",
        scopeNote: null,
        citation: null,
      }),
      false,
    );
  });

  it("orders accompaniments by role (carrier, side, condiment, garnish, beverage) and resolves relative links", () => {
    const sorted = sortAccompaniments([ACC_SAMBAL, ACC_RICE, ACC_KRUPUK]);
    assert.deepEqual(
      sorted.map((a) => a.role),
      ["carrier", "side", "condiment"],
    );
    assert.equal(accompanimentHref(ACC_SAMBAL), "/dishes/sambal/");
    assert.equal(accompanimentHref(ACC_RICE), "/ingredients/rice/");
    assert.equal(accompanimentHref(ACC_KRUPUK), null);
  });

  it("resolves course and context dimensions in buildDishFacts Served as row", () => {
    const facts = buildDishFacts({
      canonicalName: "Nasi goreng",
      dimensions: [
        {
          vocabulary: "course",
          valueId: "c1",
          slug: "main-course",
          name: "Main Course",
          isPrimary: true,
        },
      ],
      names: [],
      places: [],
    });
    const servedAs = facts.find((f) => f.key === "servedAs");
    assert.equal(servedAs?.value, "Main Course");

    const ctxFacts = buildDishFacts({
      canonicalName: "Tacos al pastor",
      dimensions: [
        {
          vocabulary: "context",
          valueId: "ctx1",
          slug: "street-food",
          name: "Street Food",
          isPrimary: true,
        },
      ],
      names: [],
      places: [],
    });
    const ctxServedAs = ctxFacts.find((f) => f.key === "servedAs");
    assert.equal(ctxServedAs?.value, "Street Food");
  });
});
