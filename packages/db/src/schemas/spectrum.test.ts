import { describe, expect, it } from "vitest";
import { depthBundleSchema } from "./depth-bundle.js";
import {
  dishAccompanimentSchema,
  dishSensoryProfileSchema,
  dishServingProfileSchema,
  ingredientComponentSchema,
} from "./spectrum.js";

describe("dish spectrum Zod schemas", () => {
  it("accepts a valid sourced sensory profile", () => {
    const parsed = dishSensoryProfileSchema.parse({
      flavor_tags: ["savory", "umami", "smoky"],
      heat_level: "medium",
      texture_tags: ["crispy", "tender"],
      evidence_status: "documented",
      source: "s01-canrea2024",
      locator: "p. 115, paragraph 2",
      scope_note: "Describes Javanese street-cart preparation.",
    });
    expect(parsed.flavor_tags).toEqual(["savory", "umami", "smoky"]);
    expect(parsed.heat_level).toBe("medium");
  });

  it("refuses a documented sensory profile with no source", () => {
    const result = dishSensoryProfileSchema.safeParse({
      flavor_tags: ["savory"],
      evidence_status: "documented",
    });
    expect(result.success).toBe(false);
  });

  it("refuses an empty sensory profile", () => {
    const result = dishSensoryProfileSchema.safeParse({
      flavor_tags: [],
      texture_tags: [],
    });
    expect(result.success).toBe(false);
  });

  it("refuses an unknown flavor tag", () => {
    const result = dishSensoryProfileSchema.safeParse({
      flavor_tags: ["delicious"],
    });
    expect(result.success).toBe(false);
  });

  it("enforces ordered prep and cook time ranges on serving profiles", () => {
    const badPrep = dishServingProfileSchema.safeParse({
      serving_temp: "hot",
      prep_time_min: 30,
      prep_time_max: 15,
    });
    expect(badPrep.success).toBe(false);

    const good = dishServingProfileSchema.parse({
      serving_temp: "hot",
      serving_format: "plated_individual",
      meal_timings: ["breakfast", "street_food", "late_night"],
      seasonality: "year_round",
      prep_time_min: 10,
      prep_time_max: 20,
      cook_time_min: 5,
      cook_time_max: 15,
      evidence_status: "unverified",
    });
    expect(good.serving_temp).toBe("hot");
    expect(good.meal_timings).toContain("street_food");
  });

  it("validates dish accompaniments and rejects documented rows without source", () => {
    const ok = dishAccompanimentSchema.parse({
      key: "acc-sambal",
      label: "Sambal",
      label_local: "sambal",
      role: "condiment",
      frequency: "essential",
      paired_dish_slug: "sambal",
      evidence_status: "unverified",
    });
    expect(ok.role).toBe("condiment");

    const bad = dishAccompanimentSchema.safeParse({
      key: "acc-sambal",
      label: "Sambal",
      role: "condiment",
      evidence_status: "documented",
    });
    expect(bad.success).toBe(false);
  });

  it("rejects self-referential ingredient components", () => {
    const bad = ingredientComponentSchema.safeParse({
      parent_ingredient_slug: "bechamel",
      component_ingredient_slug: "bechamel",
    });
    expect(bad.success).toBe(false);
  });

  it("accepts optional spectrum blocks on depthBundleSchema without breaking format_version 1", () => {
    const bundle = depthBundleSchema.parse({
      format_version: 1,
      bundle_key: "nasi-goreng.spectrum-test",
      dish: { slug: "nasi-goreng", name: "Nasi goreng" },
      sensory_profile: {
        flavor_tags: ["savory", "smoky"],
        heat_level: "regional_spectrum",
        texture_tags: ["tender"],
        evidence_status: "unverified",
      },
      serving_profile: {
        serving_temp: "hot",
        serving_format: "plated_individual",
        meal_timings: ["everyday", "street_food"],
        evidence_status: "unverified",
      },
      accompaniments: [
        {
          key: "acc-krupuk",
          label: "Krupuk",
          role: "side",
          frequency: "typical",
          evidence_status: "unverified",
        },
      ],
    });
    expect(bundle.accompaniments).toHaveLength(1);
    expect(bundle.sensory_profile?.heat_level).toBe("regional_spectrum");
  });
});
