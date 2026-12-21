import { describe, expect, it } from "vitest";
import {
  dishDivergenceTierSchema,
  dishEntityRoleSchema,
  dishModelingPatternSchema,
  dishSlugRedirectSchema,
  divergenceAxesSchema,
} from "./divergence.js";

describe("dish divergence taxonomy schemas", () => {
  it("accepts Tiers 1-4 and rejects out-of-range values", () => {
    for (const tier of [1, 2, 3, 4]) {
      expect(dishDivergenceTierSchema.parse(tier)).toBe(tier);
    }
    expect(() => dishDivergenceTierSchema.parse(0)).toThrow();
    expect(() => dishDivergenceTierSchema.parse(5)).toThrow();
  });

  it("validates entity roles and modeling patterns", () => {
    expect(dishEntityRoleSchema.parse("HOMONYM_HUB")).toBe("HOMONYM_HUB");
    expect(dishModelingPatternSchema.parse("DISAMBIGUATION_HUB")).toBe(
      "DISAMBIGUATION_HUB",
    );
    expect(() => dishEntityRoleSchema.parse("UNKNOWN")).toThrow();
  });

  it("validates structured divergence axes for Ayam Betutu / Pindang", () => {
    const parsed = divergenceAxesSchema.parse({
      geographic_granularity: "regency",
      cooking_method: "dry slow-roasted 8-12 h under smoldering rice husks",
      structure_assembly: "whole bird stuffed and wrapped in banana leaf",
      base_thickener: "dry aromatic paste (no broth)",
      fat_sweetener_acid: "coconut oil, shrimp paste",
      protein_grain_nut: "whole free-range chicken",
      orthographic_variants: ["Betutu Gianyar"],
    });
    expect(parsed.geographic_granularity).toBe("regency");
  });

  it("rejects self-redirects and malformed slugs in dishSlugRedirectSchema", () => {
    expect(
      dishSlugRedirectSchema.parse({
        fromSlug: "ramen-japanese",
        toSlug: "ramen",
        httpStatus: 301,
        reason: "Folded into canonical ramen hub",
      }).toSlug,
    ).toBe("ramen");

    expect(() =>
      dishSlugRedirectSchema.parse({
        fromSlug: "ramen",
        toSlug: "ramen",
        httpStatus: 301,
        reason: "self-loop",
      }),
    ).toThrow();

    expect(() =>
      dishSlugRedirectSchema.parse({
        fromSlug: "Ramen_Bad",
        toSlug: "ramen",
        httpStatus: 301,
        reason: "invalid slug",
      }),
    ).toThrow();
  });
});
