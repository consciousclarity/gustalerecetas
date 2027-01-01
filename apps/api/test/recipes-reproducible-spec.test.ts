import { describe, expect, it } from "vitest";
import { readReproducibleSpec } from "../src/lib/recipes/reproducibleSpec.js";

describe("readReproducibleSpec", () => {
  it("extracts tested yield, vessel geometry, and thermal/physical endpoints", () => {
    const spec = readReproducibleSpec({
      total_min: 200,
      yield_pieces: 24,
      pieces_approx: true,
      yield_weight_g: 1250,
      equipment: [
        {
          key: "kuali-basi",
          size: "32 cm",
          material: "cast_iron",
          shape: "wide shallow",
        },
      ],
      steps: [
        {
          key: "reduce-coconut",
          time_min: 180,
          time_max: 240,
          target_temp_c: 95,
          internal_temp_c: 88,
          physical_endpoint: "oil separates and dedak crumbs darken",
        },
        {
          key: "empty-step",
        },
      ],
    });

    expect(spec).toEqual({
      totalMinutes: 200,
      yieldPieces: 24,
      piecesApprox: true,
      yieldWeightG: 1250,
      equipment: [
        {
          key: "kuali-basi",
          label: null,
          size: "32 cm",
          material: "cast_iron",
          shape: "wide shallow",
        },
      ],
      stepSpecs: [
        {
          key: "reduce-coconut",
          timeMin: 180,
          timeMax: 240,
          targetTempC: 95,
          internalTempC: 88,
          physicalEndpoint: "oil separates and dedak crumbs darken",
        },
      ],
    });
  });

  it("takes the reader's name for equipment from the English labels", () => {
    const spec = readReproducibleSpec({
      equipment: [{ key: "eq-pan", size: "42–55 cm" }],
      labels: { en: { equipment: { "eq-pan": "paella pan" } } },
    });
    expect(spec.equipment[0]?.label).toBe("paella pan");
  });

  it("degrades cleanly to nulls and empty arrays when recipe_layout is missing or malformed", () => {
    for (const value of [null, undefined, "bad", {}, { total_min: -5 }]) {
      expect(readReproducibleSpec(value)).toEqual({
        totalMinutes: null,
        yieldPieces: null,
        piecesApprox: false,
        yieldWeightG: null,
        equipment: [],
        stepSpecs: [],
      });
    }
  });
});
