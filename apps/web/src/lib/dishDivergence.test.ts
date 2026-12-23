import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DishDivergencePayload } from "../types/dish.ts";
import {
  axisEntries,
  divergenceTierLabel,
  formatGranularity,
  hasDivergenceBanner,
  hasDivergenceCards,
} from "./dishDivergence.ts";

describe("dishDivergence helpers", () => {
  it("maps Tiers 1-4 to human labels", () => {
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
    assert.equal(divergenceTierLabel(null), null);
  });

  it("extracts ordered non-empty axis rows and formats granularity", () => {
    assert.equal(formatGranularity("sub_district"), "sub district");
    const rows = axisEntries({
      cooking_method: "dry slow-roasted under rice husks",
      base_thickener: "dry aromatic paste",
      protein_grain_nut: "  ",
    });
    assert.deepEqual(rows, [
      { label: "Method", value: "dry slow-roasted under rice husks" },
      { label: "Base & thickener", value: "dry aromatic paste" },
    ]);
  });

  it("identifies when banner and cards should render", () => {
    const empty: DishDivergencePayload = {
      tier: null,
      entityRole: "CANONICAL",
      modelingPattern: null,
      disambiguationSummary: null,
      evidence: "unverified",
      parentHub: null,
      variants: [],
      homonyms: [],
      variationPins: [],
    };
    assert.equal(hasDivergenceBanner(null), false);
    assert.equal(hasDivergenceBanner(empty), false);
    assert.equal(hasDivergenceCards(empty), false);

    const homonymHub: DishDivergencePayload = {
      ...empty,
      tier: 4,
      entityRole: "HOMONYM_HUB",
      modelingPattern: "DISAMBIGUATION_HUB",
      disambiguationSummary: "False friend across Indonesia.",
      homonyms: [
        {
          slug: "pindang-patin",
          name: "Pindang Patin",
          shortDescription: "Palembang catfish soup.",
          sharedLabel: "Pindang",
          explanation: "Bright pineapple-tamarind broth.",
          evidence: "unverified",
        },
      ],
    };
    assert.equal(hasDivergenceBanner(homonymHub), true);
    assert.equal(hasDivergenceCards(homonymHub), true);
  });
});
