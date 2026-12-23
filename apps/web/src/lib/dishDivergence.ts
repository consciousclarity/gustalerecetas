import type { DishDivergenceAxes, DishDivergencePayload } from "../types/dish";

export const DIVERGENCE_TIER_LABELS: Record<1 | 2 | 3 | 4, string> = {
  // Reader language. The tier NUMBER is the research pipeline's scale
  // and means nothing on a public page; the words say what a reader
  // needs to know about the name.
  1: "One name for a whole way of cooking",
  2: "Cooked differently from place to place",
  3: "Base and flavor change from place to place",
  4: "Same name, different dishes",
};

export const DIVERGENCE_AXIS_LABELS: ReadonlyArray<{
  key: keyof Omit<DishDivergenceAxes, "orthographic_variants">;
  label: string;
}> = [
  { key: "cooking_method", label: "Method" },
  { key: "structure_assembly", label: "Structure" },
  { key: "base_thickener", label: "Base & thickener" },
  { key: "fat_sweetener_acid", label: "Fat, acid & sweet" },
  { key: "protein_grain_nut", label: "Protein / grain" },
];

export function divergenceTierLabel(
  tier: 1 | 2 | 3 | 4 | null | undefined,
): string | null {
  if (!tier) return null;
  return DIVERGENCE_TIER_LABELS[tier] ?? null;
}

export function formatGranularity(raw?: string | null): string | null {
  if (!raw) return null;
  return raw.replace(/_/g, " ");
}

export function axisEntries(
  axes?: DishDivergenceAxes | null,
): Array<{ label: string; value: string }> {
  if (!axes) return [];
  const rows: Array<{ label: string; value: string }> = [];
  for (const { key, label } of DIVERGENCE_AXIS_LABELS) {
    const val = axes[key];
    if (typeof val === "string" && val.trim().length > 0) {
      rows.push({ label, value: val.trim() });
    }
  }
  return rows;
}

export function hasDivergenceBanner(
  divergence?: DishDivergencePayload | null,
): divergence is DishDivergencePayload {
  if (!divergence) return false;
  return Boolean(
    divergence.disambiguationSummary ||
      divergence.parentHub ||
      divergence.entityRole === "HOMONYM_HUB",
  );
}

export function hasDivergenceCards(
  divergence?: DishDivergencePayload | null,
): divergence is DishDivergencePayload {
  if (!divergence) return false;
  return (
    divergence.variants.length > 0 ||
    divergence.homonyms.length > 0 ||
    divergence.variationPins.length > 0
  );
}
