import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  dishAccompanimentSchema,
  dishSensoryProfileSchema,
  dishServingProfileSchema,
  ingredientComponentSchema,
} from "../schemas/spectrum.js";
import {
  SEED_INGREDIENT_COMPONENTS,
  VANGUARD_100_SPECTRUM,
} from "./spectrum.js";

const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);

function vanguardSlugsFromMigration(): string[] {
  const sql = readFileSync(
    resolve(REPO_ROOT, "db/migrations/gus-257-vanguard-100-catalogue.sql"),
    "utf8",
  );
  const match = sql.match(
    /c_vanguard constant text\[\] := ARRAY\[([\s\S]*?)\];/,
  );
  if (!match?.[1]) {
    throw new Error("Could not extract c_vanguard array from gus-257");
  }
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
}

describe("Vanguard 100 spectrum dataset", () => {
  it("covers all 100 Vanguard slugs from gus-257 with zero duplicates or drift", () => {
    const expected = vanguardSlugsFromMigration();
    const actual = VANGUARD_100_SPECTRUM.map((e) => e.slug);
    expect(expected).toHaveLength(100);
    expect(actual).toHaveLength(100);
    expect(new Set(actual).size).toBe(100);
    expect([...actual].sort()).toEqual([...expected].sort());
  });

  it("validates every sensory profile, serving profile, and accompaniment against Zod schemas", () => {
    for (const entry of VANGUARD_100_SPECTRUM) {
      const sensory = dishSensoryProfileSchema.safeParse({
        flavor_tags: entry.sensoryProfile.flavorTags,
        heat_level: entry.sensoryProfile.heatLevel,
        texture_tags: entry.sensoryProfile.textureTags,
        evidence_status: entry.sensoryProfile.evidenceStatus,
        source: entry.sensoryProfile.source?.key ?? null,
        locator: entry.sensoryProfile.source?.locator ?? null,
        scope_note: entry.sensoryProfile.scopeNote,
      });
      expect(
        sensory.success,
        `sensoryProfile failed for ${entry.slug}: ${JSON.stringify(sensory.error?.issues)}`,
      ).toBe(true);

      const serving = dishServingProfileSchema.safeParse({
        serving_temp: entry.servingProfile.servingTemp,
        serving_format: entry.servingProfile.servingFormat,
        meal_timings: entry.servingProfile.mealTimings,
        seasonality: entry.servingProfile.seasonality,
        prep_time_min: entry.servingProfile.prepTimeMin,
        prep_time_max: entry.servingProfile.prepTimeMax,
        cook_time_min: entry.servingProfile.cookTimeMin,
        cook_time_max: entry.servingProfile.cookTimeMax,
        evidence_status: entry.servingProfile.evidenceStatus,
        source: entry.servingProfile.source?.key ?? null,
        locator: entry.servingProfile.source?.locator ?? null,
        scope_note: entry.servingProfile.scopeNote,
      });
      expect(
        serving.success,
        `servingProfile failed for ${entry.slug}: ${JSON.stringify(serving.error?.issues)}`,
      ).toBe(true);

      for (const acc of entry.accompaniments) {
        const parsed = dishAccompanimentSchema.safeParse({
          key: acc.key,
          label: acc.label,
          label_local: acc.labelLocal ?? null,
          role: acc.role,
          frequency: acc.frequency,
          paired_dish_slug: acc.pairedDishSlug ?? null,
          paired_ingredient_slug: acc.pairedIngredientSlug ?? null,
          region_note: acc.regionNote ?? null,
          sequence: acc.sequence,
          evidence_status: acc.evidenceStatus,
          source: acc.source?.key ?? null,
          locator: acc.source?.locator ?? null,
          scope_note: acc.scopeNote,
        });
        expect(
          parsed.success,
          `accompaniment ${acc.key} failed for ${entry.slug}: ${JSON.stringify(parsed.error?.issues)}`,
        ).toBe(true);
      }
    }
  });

  it("enforces strict evidence honesty: Documented only on S1/S2, Likely only on S3-S5, never unsourced", () => {
    let documentedSensory = 0;
    let likelySensory = 0;
    let unverifiedSensory = 0;

    for (const entry of VANGUARD_100_SPECTRUM) {
      const s = entry.sensoryProfile;
      if (s.evidenceStatus === "documented") {
        expect(s.source).not.toBeNull();
        expect(["S1", "S2"]).toContain(s.source?.sourceClass);
        expect(s.source?.locator.trim().length).toBeGreaterThan(0);
        documentedSensory++;
      } else if (s.evidenceStatus === "likely") {
        expect(s.source).not.toBeNull();
        expect(["S3", "S4", "S5"]).toContain(s.source?.sourceClass);
        expect(s.source?.locator.trim().length).toBeGreaterThan(0);
        likelySensory++;
      } else {
        expect(s.evidenceStatus).toBe("unverified");
        expect(s.source).toBeNull();
        unverifiedSensory++;
      }

      // Serving profile time ranges are unverified until explicitly sourced
      expect(entry.servingProfile.evidenceStatus).toBe("unverified");
      expect(entry.servingProfile.source).toBeNull();

      for (const acc of entry.accompaniments) {
        if (acc.evidenceStatus === "documented") {
          expect(acc.source).not.toBeNull();
          expect(["S1", "S2"]).toContain(acc.source?.sourceClass);
        } else if (acc.evidenceStatus === "likely") {
          expect(acc.source).not.toBeNull();
          expect(["S3", "S4", "S5"]).toContain(acc.source?.sourceClass);
        } else {
          expect(acc.evidenceStatus).toBe("unverified");
          expect(acc.source).toBeNull();
        }
      }
    }

    // Fewer than before gus-272: 25 profiles named a source that does not
    // describe the taste.
    expect(documentedSensory).toBeGreaterThan(0);
    expect(likelySensory).toBeGreaterThan(0);
    expect(documentedSensory + likelySensory + unverifiedSensory).toBe(100);
  });

  it("validates every compound ingredient component entry", () => {
    for (const comp of SEED_INGREDIENT_COMPONENTS) {
      const parsed = ingredientComponentSchema.safeParse({
        parent_ingredient_slug: comp.parentIngredientSlug,
        component_ingredient_slug: comp.componentIngredientSlug,
        is_optional: comp.isOptional ?? false,
        position: comp.position,
        note: comp.note ?? null,
        evidence_status: comp.evidenceStatus,
        scope_note: comp.scopeNote,
      });
      expect(parsed.success).toBe(true);
    }
  });
});
