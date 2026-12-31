import { describe, expect, it } from "vitest";
import {
  difficultyFromInt,
  parseRecipeLayout,
} from "../src/lib/recipes/layout.js";

describe("parseRecipeLayout & difficultyFromInt (D4 recipe_layout)", () => {
  it("returns null when recipe_layout is null or empty", () => {
    expect(parseRecipeLayout(null)).toBeNull();
    expect(parseRecipeLayout(undefined)).toBeNull();
    expect(
      parseRecipeLayout({ kitchen_tested: { status: "not_cooked" } }),
    ).toBeNull();
  });

  it("maps difficulty integers 1/2/3 cleanly", () => {
    expect(difficultyFromInt(1)).toBe("simple");
    expect(difficultyFromInt(2)).toBe("moderate");
    expect(difficultyFromInt(3)).toBe("demanding");
    expect(difficultyFromInt(null)).toBeNull();
    expect(difficultyFromInt(99)).toBeNull();
  });

  it("parses paella-shaped D4 recipe_layout with timeline, equipment, steps, and decisions", () => {
    const parsed = parseRecipeLayout({
      total_min: 60,
      active_min: 27,
      timeline: [
        { key: "t-meat", minutes: 15, mode: "active" },
        { key: "t-broth", minutes: 15, mode: "waiting" },
      ],
      equipment: [{ key: "eq-pan", size: "42–55 cm" }],
      steps: [
        {
          key: "s2",
          section: "paella",
          key_moment: true,
          cue_missing: false,
          time_min: 15,
          time_max: 15,
          position: 2,
          cue: { en: "until they are evenly browned on all sides" },
        },
      ],
      method_decisions: [
        {
          key: "d-safe",
          topic: "safety",
          choice: "Chicken reaches 74 °C in the centre",
          basis: "safety_authority",
          reason: "Food safety agency threshold for poultry.",
        },
      ],
      labels: {
        en: {
          timeline: { "t-meat": "Brown meat", "t-broth": "Boil broth" },
          equipment: { "eq-pan": "paella pan" },
        },
      },
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.totalMin).toBe(60);
    expect(parsed?.activeMin).toBe(27);
    expect(parsed?.timeline).toEqual([
      { key: "t-meat", minutes: 15, mode: "active", label: "Brown meat" },
      { key: "t-broth", minutes: 15, mode: "waiting", label: "Boil broth" },
    ]);
    expect(parsed?.equipment).toEqual([
      { key: "eq-pan", label: "paella pan", size: "42–55 cm" },
    ]);
    expect(parsed?.steps[0]?.keyMoment).toBe(true);
    expect(parsed?.steps[0]?.cue.en).toBe(
      "until they are evenly browned on all sides",
    );
    expect(parsed?.methodDecisions).toHaveLength(1);
  });
});
