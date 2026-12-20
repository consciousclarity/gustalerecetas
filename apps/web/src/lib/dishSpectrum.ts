/**
 * Pure formatting and ordering helpers for the Dish Data Spectrum (0076).
 *
 * Kept DOM-free so unit tests verify every controlled-vocabulary label,
 * time-range string, accompaniment sort order, and link rule directly.
 */

import type {
  DishAccompaniment,
  DishSensoryProfile,
  DishServingProfile,
} from "../types/dish";

const HEAT_LABELS: Record<string, string> = {
  none: "Not spicy",
  mild: "Mild heat",
  medium: "Medium heat",
  hot: "Hot",
  very_hot: "Very hot",
  regional_spectrum: "Varies by region",
};

const TEMP_LABELS: Record<string, string> = {
  hot: "Served hot",
  warm: "Served warm",
  room_temp: "Room temperature",
  cold: "Served cold",
  varies: "Hot or cold",
};

const FORMAT_LABELS: Record<string, string> = {
  individual_bowl: "Individual bowl",
  plated_individual: "Individual plate",
  shared_platter: "Shared platter",
  communal_pot: "Communal pot",
  handheld: "Handheld",
  skewered: "Skewered",
  wrapped: "Wrapped",
  cup_or_glass: "Cup or glass",
  varies: "Varies by setting",
};

const TIMING_LABELS: Record<string, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
  street_food: "Street food",
  late_night: "Late night",
  everyday: "Everyday meal",
  festive: "Festive",
  ceremonial: "Ceremonial",
  anytime: "Anytime",
};

const SEASONALITY_LABELS: Record<string, string> = {
  year_round: "Year-round",
  winter: "Winter",
  summer: "Summer",
  spring: "Spring",
  autumn: "Autumn",
  monsoon: "Monsoon",
  harvest: "Harvest",
  festival_specific: "Festival-specific",
};

export const ACCOMPANIMENT_ROLE_ORDER = [
  "carrier",
  "side",
  "condiment",
  "garnish",
  "beverage",
] as const;

const ROLE_LABELS: Record<string, string> = {
  carrier: "Carrier",
  side: "Side",
  condiment: "Condiment",
  garnish: "Garnish",
  beverage: "Beverage",
};

const FREQUENCY_LABELS: Record<string, string> = {
  essential: "Essential",
  typical: "Typical",
  regional: "Regional",
  optional: "Optional",
};

function humanizeToken(raw: string): string {
  const clean = raw.replace(/[_-]+/g, " ").trim();
  if (!clean) return "";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function flavorTagLabel(tag: string): string {
  return humanizeToken(tag);
}

export function textureTagLabel(tag: string): string {
  return humanizeToken(tag);
}

export function heatLevelLabel(
  level: string | null | undefined,
): string | null {
  if (!level) return null;
  return HEAT_LABELS[level] ?? humanizeToken(level);
}

export function servingTempLabel(
  temp: string | null | undefined,
): string | null {
  if (!temp) return null;
  return TEMP_LABELS[temp] ?? humanizeToken(temp);
}

export function servingFormatLabel(
  format: string | null | undefined,
): string | null {
  if (!format) return null;
  return FORMAT_LABELS[format] ?? humanizeToken(format);
}

export function mealTimingLabel(timing: string): string {
  return TIMING_LABELS[timing] ?? humanizeToken(timing);
}

export function seasonalityLabel(
  season: string | null | undefined,
): string | null {
  if (!season) return null;
  return SEASONALITY_LABELS[season] ?? humanizeToken(season);
}

export function accompanimentRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? humanizeToken(role);
}

export function accompanimentFrequencyLabel(freq: string): string {
  return FREQUENCY_LABELS[freq] ?? humanizeToken(freq);
}

function formatMinutes(mins: number): string {
  if (mins >= 120 && mins % 60 === 0) {
    return `${mins / 60} h`;
  }
  return `${mins} min`;
}

export function formatTimeRange(
  min: number | null | undefined,
  max: number | null | undefined,
): string | null {
  if (min == null && max == null) return null;
  if (min === 0 && (max == null || max === 0)) return null;
  if (min != null && max != null && min !== max) {
    if (min >= 120 && max >= 120 && min % 60 === 0 && max % 60 === 0) {
      return `${min / 60}–${max / 60} h`;
    }
    return `${min}–${max} min`;
  }
  const single = min ?? max;
  return single != null ? formatMinutes(single) : null;
}

export function hasSensoryContent(
  profile: DishSensoryProfile | null | undefined,
): profile is DishSensoryProfile {
  if (!profile) return false;
  return (
    profile.flavorTags.length > 0 ||
    Boolean(profile.heatLevel) ||
    profile.textureTags.length > 0
  );
}

export function hasServingContent(
  profile: DishServingProfile | null | undefined,
): profile is DishServingProfile {
  if (!profile) return false;
  return (
    Boolean(profile.servingTemp) ||
    Boolean(profile.servingFormat) ||
    profile.mealTimings.length > 0 ||
    Boolean(profile.seasonality) ||
    formatTimeRange(profile.prepTimeMin, profile.prepTimeMax) !== null ||
    formatTimeRange(profile.cookTimeMin, profile.cookTimeMax) !== null
  );
}

export function sortAccompaniments(
  items: readonly DishAccompaniment[],
): DishAccompaniment[] {
  const rank = (role: string): number => {
    const idx = (ACCOMPANIMENT_ROLE_ORDER as readonly string[]).indexOf(role);
    return idx >= 0 ? idx : ACCOMPANIMENT_ROLE_ORDER.length;
  };
  return [...items].sort((a, b) => {
    const r = rank(a.role) - rank(b.role);
    if (r !== 0) return r;
    if (a.sequence !== b.sequence) return a.sequence - b.sequence;
    return a.label.localeCompare(b.label);
  });
}

/**
 * Resolve the relative internal href for an accompaniment when a published
 * Gustale dish or ingredient page exists (Rule 12: relative links only).
 */
export function accompanimentHref(item: DishAccompaniment): string | null {
  if (item.pairedDishSlug) {
    return `/dishes/${encodeURIComponent(item.pairedDishSlug)}/`;
  }
  if (item.pairedIngredientSlug) {
    return `/ingredients/${encodeURIComponent(item.pairedIngredientSlug)}/`;
  }
  return null;
}
