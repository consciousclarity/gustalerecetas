/**
 * PURE HELPERS FOR THE RECIPES HUB AND RECIPE PAGE (WP-V4 Step 6).
 *
 * Zero DOM or network imports so Node's `--experimental-strip-types` runner
 * tests every function directly without a server.
 */

import type { SourcingRating } from "./recipesStrings.ts";

export interface HighlightSegment {
  text: string;
  bold: boolean;
}

export interface WaitTimerSpec {
  seconds: number;
  label: string;
}

export type UnitSystem = "metric" | "us";

/** The smallest amount shown in oz or fl oz. Less than this stays metric. */
const SMALLEST_US_AMOUNT = 0.2;

export interface HubRecipeItem {
  id: string;
  slug: string;
  title: string;
  dish: {
    slug: string;
    name: string;
    familySlug?: string | null;
    familyName?: string | null;
  };
  contentType: string;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes?: number | null;
  difficulty?: "simple" | "moderate" | "demanding" | null;
  kitchenTested?: { status: "cooked" | "not_cooked"; cookedOn: string | null };
  cover?: {
    publicUrl: string;
    variantsUrls: Record<string, string>;
    width: number | null;
    height: number | null;
    altText: string | null;
  } | null;
  confidence: string | null;
  sourcingEasy?: boolean;
}

export interface HubFilterState {
  family: string;
  maxMinutes: number | null;
  easyOnly: boolean;
  query?: string;
  difficulty?: string;
}

/** Total minutes when prep and/or cook times are present. */
export function totalRecipeMinutes(
  prepMinutes: number | null,
  cookMinutes: number | null,
  layoutTotalMinutes?: number | null,
): number | null {
  if (layoutTotalMinutes && layoutTotalMinutes > 0) return layoutTotalMinutes;
  const total = (prepMinutes ?? 0) + (cookMinutes ?? 0);
  return total > 0 ? total : null;
}

/** Human-friendly duration label ("45 min", "1 h 40", "2 h"). */
export function formatDuration(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m}`;
}

/** ISO 8601 duration for Schema.org Recipe JSON-LD ("PT45M", "PT1H40M"). */
export function isoDuration(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `PT${h}H${m}M`;
  if (h > 0) return `PT${h}H`;
  return `PT${m}M`;
}

/** Build a responsive `srcset` string from a cover's variants map. */
export function buildCoverSrcSet(
  variantsUrls?: Record<string, string> | null,
): string | undefined {
  if (!variantsUrls) return undefined;
  const entries = Object.entries(variantsUrls)
    .filter(([, url]) => typeof url === "string" && url.length > 0)
    .map(([width, url]) => `${url} ${width}w`);
  return entries.length > 0 ? entries.join(", ") : undefined;
}

/** Parse a leading decimal or simple fraction ("1/2", "1 1/2", "2.5"). */
function parseNumberToken(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const mixed = trimmed.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const denom = Number(mixed[3]);
    if (denom === 0) return null;
    return Number(mixed[1]) + Number(mixed[2]) / denom;
  }
  const frac = trimmed.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const denom = Number(frac[2]);
    if (denom === 0) return null;
    return Number(frac[1]) / denom;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/** Format a scaled quantity cleanly without noisy floating-point tails. */
function formatScaledNumber(value: number): string {
  const rounded = Math.round(value * 4) / 4;
  if (rounded <= 0) return String(Math.round(value * 100) / 100);
  const whole = Math.floor(rounded);
  const rem = Math.round((rounded - whole) * 4);
  if (rem === 0) return String(whole);
  const fracMap: Record<number, string> = { 1: "¼", 2: "½", 3: "¾" };
  const frac = fracMap[rem];
  if (!frac) return String(Number(value.toFixed(1)));
  return whole === 0 ? frac : `${whole} ${frac}`;
}

/**
 * Scale an ingredient quantity string from `baseServings` to `targetServings`.
 * Supports plain numbers ("200"), fractions ("1/2", "1 1/2"), and ranges ("2-3", "2–3").
 * Non-numeric strings ("a pinch", "to taste") pass through untouched.
 */
export function scaleQuantity(
  quantity: string | null,
  baseServings: number | null,
  targetServings: number,
): string {
  if (!quantity) return "";
  const trimmed = quantity.trim();
  if (
    !trimmed ||
    !baseServings ||
    baseServings <= 0 ||
    targetServings <= 0 ||
    baseServings === targetServings
  ) {
    return trimmed;
  }
  const factor = targetServings / baseServings;
  const rangeMatch = trimmed.match(/^([\d.\s/]+)\s*([–-])\s*([\d.\s/]+)$/);
  if (rangeMatch) {
    const low = parseNumberToken(rangeMatch[1]);
    const high = parseNumberToken(rangeMatch[3]);
    if (low !== null && high !== null) {
      return `${formatScaledNumber(low * factor)}${rangeMatch[2]}${formatScaledNumber(high * factor)}`;
    }
  }
  const single = parseNumberToken(trimmed);
  if (single !== null) {
    return formatScaledNumber(single * factor);
  }
  return trimmed;
}

/**
 * Convert a scaled metric measure (`g`, `kg`, `ml`, `l`) to US customary
 * (`oz`/`lb` for weight, `fl oz`/`cups` for liquid) without ever inventing a
 * density conversion. Non-metric units and text quantities stay untouched.
 *
 * So does an amount too small for the US unit: 1 g of saffron would read
 * "0 oz". Below 0.2 oz or 0.2 fl oz the metric amount is the honest one.
 */
export function formatIngredientMeasure(
  quantity: string | null,
  unit: string | null,
  baseServings: number | null,
  targetServings: number,
  unitSystem: UnitSystem,
): string {
  const scaled = scaleQuantity(quantity, baseServings, targetServings);
  const unitTrim = unit?.trim() ?? "";
  if (!scaled && !unitTrim) return "";
  if (unitSystem !== "us" || !scaled || !unitTrim) {
    return `${scaled}${unitTrim ? ` ${unitTrim}` : ""}`.trim();
  }

  // Only convert plain single numeric quantities; ranges/text stay as-is.
  const rawNum = parseNumberToken(
    scaled
      .replace(/¼/g, ".25")
      .replace(/½/g, ".5")
      .replace(/¾/g, ".75")
      .replace(/\s+\./g, "."),
  );
  if (rawNum === null) {
    return `${scaled} ${unitTrim}`.trim();
  }

  const u = unitTrim.toLowerCase();
  if (u === "g" || u === "kg") {
    const grams = u === "kg" ? rawNum * 1000 : rawNum;
    const oz = grams / 28.3495;
    if (oz < SMALLEST_US_AMOUNT) return `${scaled} ${unitTrim}`;
    if (oz >= 16) {
      const lb = Number((oz / 16).toFixed(2));
      return `${lb} lb`;
    }
    const ozDisplay = oz >= 10 ? Math.round(oz) : Number(oz.toFixed(1));
    return `${ozDisplay} oz`;
  }
  if (u === "ml" || u === "l") {
    const ml = u === "l" ? rawNum * 1000 : rawNum;
    if (ml >= 240) {
      const cups = formatScaledNumber(ml / 236.588);
      return `${cups} ${cups === "1" ? "cup" : "cups"}`;
    }
    const flOz = ml / 29.5735;
    if (flOz < SMALLEST_US_AMOUNT) return `${scaled} ${unitTrim}`;
    return `${Number(flOz.toFixed(1))} fl oz`;
  }
  return `${scaled} ${unitTrim}`.trim();
}

/**
 * Format unchecked ingredients as a clean plain-text list for clipboard copy.
 */
export function formatShoppingList(
  title: string,
  servings: number | null,
  ingredients: ReadonlyArray<{
    id: string;
    quantity: string | null;
    unit: string | null;
    preparationNote: string | null;
    ingredient: { name: string };
  }>,
  checkedIds: Readonly<Record<string, boolean>>,
  baseServings: number | null,
  unitSystem: UnitSystem,
): string {
  const header =
    servings != null && servings > 0
      ? `${title} (${servings} servings)`
      : title;
  const lines = ingredients
    .filter((ing) => !checkedIds[ing.id])
    .map((ing) => {
      const measure = formatIngredientMeasure(
        ing.quantity,
        ing.unit,
        baseServings,
        servings ?? baseServings ?? 1,
        unitSystem,
      );
      const note = ing.preparationNote ? ` (${ing.preparationNote})` : "";
      return `- ${measure ? `${measure} ` : ""}${ing.ingredient.name}${note}`;
    });
  return [header, ...lines].join("\n");
}

/**
 * Detect a waiting / simmering / baking / resting duration in a method step
 * so the cooking UI can offer a built-in countdown timer button.
 */
export function extractWaitTimer(stepText: string): WaitTimerSpec | null {
  const match = stepText.match(
    /\b(\d+(?:\.\d+)?)\s*(?:[–-]\s*(\d+(?:\.\d+)?)\s*)?(hours?|hrs?|hr|minutes?|mins?|min|seconds?|secs?|sec)\b/i,
  );
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unitRaw = match[3].toLowerCase();
  if (unitRaw.startsWith("h")) {
    const seconds = Math.round(value * 3600);
    return { seconds, label: `${match[1]} hr` };
  }
  if (unitRaw.startsWith("m")) {
    const seconds = Math.round(value * 60);
    return { seconds, label: `${match[1]} min` };
  }
  const seconds = Math.round(value);
  return { seconds, label: `${match[1]} s` };
}

/** Format remaining countdown seconds as `HH:MM:SS` or `MM:SS`. */
export function formatTimerClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Split a method step into plain and bold segments so the active "Now" step
 * highlights its key quantities, temperatures, and durations cleanly without
 * raw HTML injection.
 */
export function highlightKeyQuantities(stepText: string): HighlightSegment[] {
  const pattern =
    /\b\d+(?:[./]\d+)?(?:\s*[–-]\s*\d+(?:[./]\d+)?)?\s*(?:kg|g|mg|ml|l|tbsp|tsp|cups?|oz|lb|cm|mm|°\s*[CF]|hours?|hrs?|hr|minutes?|mins?|min|seconds?|secs?)\b/gi;
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const match of stepText.matchAll(pattern)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      segments.push({ text: stepText.slice(cursor, idx), bold: false });
    }
    segments.push({ text: match[0], bold: true });
    cursor = idx + match[0].length;
  }
  if (cursor < stepText.length) {
    segments.push({ text: stepText.slice(cursor), bold: false });
  }
  return segments.length > 0 ? segments : [{ text: stepText, bold: false }];
}

/**
 * Highlight the sensory cue phrase (`RECIPE-STYLE.md` §1) when present in
 * `stepText`; otherwise highlight key quantities on the active "Now" step.
 */
export function highlightStepText(
  stepText: string,
  cue: string | null | undefined,
  isNow: boolean,
): HighlightSegment[] {
  if (cue) {
    const idx = stepText.indexOf(cue);
    if (idx !== -1) {
      const out: HighlightSegment[] = [];
      if (idx > 0) out.push({ text: stepText.slice(0, idx), bold: false });
      out.push({ text: cue, bold: true });
      if (idx + cue.length < stepText.length) {
        out.push({ text: stepText.slice(idx + cue.length), bold: false });
      }
      return out;
    }
  }
  return isNow
    ? highlightKeyQuantities(stepText)
    : [{ text: stepText, bold: false }];
}

/** The parts of a recipe that are plain text under the method. */
export type RecipeTextField =
  | "intro"
  | "precondition"
  | "step"
  | "key_moment"
  | "failure"
  | "variation"
  | "note"
  | "keeping"
  | "evidence";

export interface RecipeLine {
  text: string;
  locale: string;
  isOriginal: boolean;
}

/**
 * One line per field and position, in the reader's language.
 *
 * A line that has no translation yet is shown in its original language, and
 * its language is named, so nothing is left out in silence.
 */
export function pickRecipeLines(
  all: ReadonlyArray<RecipeLine & { field: string; position: number }>,
  locale: string,
): { lines: (field: RecipeTextField) => RecipeLine[]; otherLocales: string[] } {
  const byField = new Map<string, Map<number, RecipeLine>>();
  const rank = (s: RecipeLine) =>
    s.locale === locale ? 2 : s.isOriginal ? 1 : 0;
  for (const s of all) {
    const field = byField.get(s.field) ?? new Map<number, RecipeLine>();
    const have = field.get(s.position);
    if (!have || rank(s) > rank(have)) {
      field.set(s.position, {
        text: s.text,
        locale: s.locale,
        isOriginal: s.isOriginal,
      });
    }
    byField.set(s.field, field);
  }
  const lines = (field: RecipeTextField) =>
    [...(byField.get(field) ?? new Map<number, RecipeLine>()).entries()]
      .sort(([a], [b]) => a - b)
      .map(([, line]) => line);
  const otherLocales = new Set<string>();
  for (const field of byField.values()) {
    for (const line of field.values()) {
      if (line.locale !== locale) otherLocales.add(line.locale);
    }
  }
  return { lines, otherLocales: [...otherLocales].sort() };
}

/** Normalise any API sourcing tier string into the 4 public ratings. */
export function normaliseSourcingRating(raw?: string | null): SourcingRating {
  if (!raw) return "unknown";
  const lower = raw.trim().toLowerCase();
  if (lower === "easy" || lower === "ubiquitous") return "easy";
  if (lower === "moderate") return "moderate";
  if (lower === "hard" || lower === "scarce" || lower === "specialist") {
    return "hard";
  }
  return "unknown";
}

/** Whether any recipe says if it is easy to source, yes or no. */
export function hasSourcingData(recipes: readonly HubRecipeItem[]): boolean {
  return recipes.some((r) => typeof r.sourcingEasy === "boolean");
}

/** Filter recipes on the Recipes hub without making extra network calls. */
export function filterHubRecipes<T extends HubRecipeItem>(
  recipes: readonly T[],
  filter: HubFilterState,
): T[] {
  const query = (filter.query ?? "").trim().toLowerCase();
  return recipes.filter((r) => {
    if (query) {
      const hay =
        `${r.title} ${r.dish.name} ${r.dish.familyName ?? ""}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    if (filter.family && (r.dish.familySlug ?? "") !== filter.family) {
      return false;
    }
    if (filter.difficulty && (r.difficulty ?? "") !== filter.difficulty) {
      return false;
    }
    if (filter.maxMinutes !== null) {
      const total = totalRecipeMinutes(
        r.prepMinutes,
        r.cookMinutes,
        r.totalMinutes,
      );
      if (total === null || total > filter.maxMinutes) return false;
    }
    if (filter.easyOnly && r.sourcingEasy !== true) {
      return false;
    }
    return true;
  });
}

/**
 * Format a Celsius temperature in Gustale's dual-unit house style:
 * `220 °C (425 °F)` (rounded to the nearest 5 °F for oven/pan targets >= 100 °C,
 * or nearest 1 °F for lower internal/fermentation temperatures).
 */
export function formatTemperaturePair(celsius: number): string {
  const rawF = (celsius * 9) / 5 + 32;
  const roundedF = celsius >= 100 ? Math.round(rawF / 5) * 5 : Math.round(rawF);
  return `${Math.round(celsius)} °C (${roundedF} °F)`;
}

/** Format a tested yield weight in metric units (`650 g` or `1.2 kg`). */
export function formatYieldWeight(weightG: number): string {
  if (weightG >= 1000) {
    const kg = Math.round((weightG / 1000) * 100) / 100;
    return `${kg} kg`;
  }
  return `${Math.round(weightG)} g`;
}

/** Format a vessel/equipment spec entry into a readable label. */
export function formatEquipmentSpec(item: {
  key: string;
  label: string | null;
  size: string | null;
  material: string | null;
  shape: string | null;
}): string {
  const name = item.label ?? item.key.replace(/-/g, " ");
  const details = [
    item.size,
    item.shape,
    item.material ? item.material.replace(/_/g, " ") : null,
  ].filter(Boolean);
  return details.length > 0 ? `${name} (${details.join(", ")})` : name;
}
