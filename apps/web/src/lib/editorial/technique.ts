/**
 * THE TECHNIQUE, FROM A CLOSED LIST.
 *
 * WHERE THE WRONG VALUES CAME FROM. The technique dimension was backfilled
 * from the preparation-method BUCKET: every dish filed under "Stew & braise"
 * became Braising, every "Dessert" became Baking. So a clear prawn soup was
 * braised and a bowl of shaved ice was baked.
 *
 * A technique is shown only when it is on the list and does not contradict
 * the dish's own form.
 */

export const TECHNIQUES: Record<string, string> = {
  baking: "Baking",
  blanching: "Blanching",
  boiling: "Boiling",
  braising: "Braising",
  curing: "Curing",
  "deep-frying": "Deep-frying",
  fermenting: "Fermenting",
  frying: "Frying",
  grilling: "Grilling",
  kneading: "Kneading",
  marinating: "Marinating",
  pickling: "Pickling",
  poaching: "Poaching",
  "quick-simmering": "Quick-simmered",
  roasting: "Roasting",
  sauteing: "Sautéing",
  simmering: "Simmering",
  skewering: "Skewering",
  smoking: "Smoking",
  "spit-roasting": "Spit-roasting",
  steaming: "Steaming",
  stewing: "Stewing",
  "stir-frying": "Stir-frying",
};

/**
 * Preparation buckets that name a KIND OF FOOD, not a way of cooking
 * ("Small plates & preserves", "Bread & dough"). They never stand in the
 * Technique row: falafel is fried, and "Small plates & preserves" says how it
 * is served. Slugs from packages/db/src/seed-data/lineages.ts.
 */
export const BUCKETS_THAT_ARE_NOT_A_METHOD: ReadonlySet<string> = new Set([
  "salad",
  "bread",
  "dessert",
  "pancake",
  "fried-rice",
  "pasta",
  "dumpling",
  "curry",
  "noodle-soup",
]);

export const SOUP_FAMILIES: ReadonlySet<string> = new Set([
  "soup",
  "noodle-soup",
  "fish-soup",
  "broth",
  "chinese-hot-pot",
  "hot-pot",
]);

const DRY_HEAT = ["baking", "roasting", "grilling", "spit-roasting"];

interface Rule {
  why: string;
  families: ReadonlySet<string>;
  reject: readonly string[];
}

/** What a dish of this form cannot be. */
export const TECHNIQUE_RULES: readonly Rule[] = [
  {
    why: "a soup is not braised, stewed dry, baked or roasted",
    families: SOUP_FAMILIES,
    reject: ["braising", "stewing", ...DRY_HEAT, "steaming", "kneading"],
  },
  {
    why: "baking and kneading describe the bread, not the filled sandwich",
    families: new Set(["sandwich"]),
    reject: ["baking", "kneading"],
  },
  {
    why: "a pancake is cooked on a griddle, not in an oven",
    families: new Set(["pancake"]),
    reject: ["baking"],
  },
];

/**
 * "Dessert" says when a dish is eaten, not how it is cooked, so the backfill
 * baked the shaved ice too. It was right about tarte Tatin, so the bucket
 * alone rejects nothing: the dish's own description has to say it is cold.
 */
const COLD_DESSERT = /\b(shaved[- ]ice|ice[- ]cream|frozen|chilled)\b/i;

/** What a soup is, when everything recorded about it was rejected. */
const FAMILY_DEFAULT: Record<string, string> = {
  soup: "simmering",
  "noodle-soup": "simmering",
  "fish-soup": "simmering",
};

export interface TechniqueInput {
  family: string | null;
  techniques: readonly { slug: string; isPrimary?: boolean }[];
  /** The preparation-method bucket slugs. */
  methods?: readonly string[];
  description?: string | null;
}

/** Why this technique may not be shown for this dish, or null. */
export function techniqueConflict(
  slug: string,
  family: string | null,
  methods: readonly string[] = [],
  description: string | null = null,
): string | null {
  if (!(slug in TECHNIQUES)) return "not in the technique list";
  if (family) {
    const rule = TECHNIQUE_RULES.find(
      (r) => r.families.has(family) && r.reject.includes(slug),
    );
    if (rule) return rule.why;
  }
  const cold =
    methods.includes("dessert") && COLD_DESSERT.test(description ?? "");
  return cold && slug === "baking" ? "a cold dessert is not baked" : null;
}

export interface TechniqueResult {
  slug: string | null;
  label: string | null;
  rejected: { slug: string; why: string }[];
}

/** The one technique the header shows. */
export function displayTechnique(input: TechniqueInput): TechniqueResult {
  const rejected: { slug: string; why: string }[] = [];
  const valid: string[] = [];
  const ordered = [...input.techniques].sort(
    (a, b) => Number(b.isPrimary ?? false) - Number(a.isPrimary ?? false),
  );
  for (const { slug } of ordered) {
    const why = techniqueConflict(
      slug,
      input.family,
      input.methods,
      input.description,
    );
    if (why) rejected.push({ slug, why });
    else valid.push(slug);
  }
  // For a soup, simmering says more than boiling when both are recorded.
  const soup = input.family !== null && SOUP_FAMILIES.has(input.family);
  const pick =
    (soup && valid.find((s) => s.endsWith("simmering"))) ||
    valid[0] ||
    // Only repair a value that was wrong. A dish with no technique recorded
    // keeps its honest gap.
    (rejected.length > 0 && input.family
      ? (FAMILY_DEFAULT[input.family] ?? null)
      : null);
  return {
    slug: pick,
    label: pick ? (TECHNIQUES[pick] ?? null) : null,
    rejected,
  };
}
