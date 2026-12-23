/**
 * "MADE WITH": THE CORE OF THE DISH, BY STRUCTURAL ROLE.
 *
 * WHY THE PILLS WERE SPARSE. The strip took the raw rows of
 * `dish_ingredients` and dropped every prepared component. For laksa that
 * dropped the coconut milk and left tamarind, which only the northern and
 * Sarawak forms use. The parts on the anatomy plate, the noodles, the prawns
 * and the laksa leaf, were never read.
 *
 * So the strip reads both records, gives each ingredient a role in the dish,
 * and leaves out what belongs to one regional form.
 *
 * It adds nothing. A dish with no recorded ingredients gets no pills, and
 * the audit lists it as a research gap.
 */
import type { DepthAnatomyPart } from "../dishDepth.ts";
import { scopedToOneForm, type VariantInput } from "./variantMatrix.ts";

export type StructuralRole =
  "base" | "protein_starch" | "aromatics" | "acid_seasoning" | "variant";

export const MADE_WITH_MAX = 8;
/** Below this, a compound dish's strip does not describe the dish. */
export const MADE_WITH_MIN = 4;

/** Forms that are always several things at once. */
export const COMPOUND_FAMILIES: ReadonlySet<string> = new Set([
  "soup",
  "noodle-soup",
  "fish-soup",
  "curry",
  "stew",
  "pasta",
  "noodle-dish",
  "stir-fried-noodles",
  "chinese-hot-pot",
  "hot-pot",
  "casserole",
  "rice-dish",
  "fried-rice",
]);

const ROLE_BY_WORD: ReadonlyArray<{ role: StructuralRole; re: RegExp }> = [
  {
    role: "acid_seasoning",
    re: /\b(lime(?! lea)|lemon(?!grass)|tamarind|vinegar|fish sauce|soy sauce|shrimp paste|salt|sugar|calamansi)/,
  },
  {
    role: "aromatics",
    re: /\b(lemongrass|galangal|ginger|garlic|onion|shallot|scallion|chil[il]|sambal|pepper|lea(?:f|ves)|herb|coriander|cilantro|parsley|mint|basil|fennel|saffron|cinnamon|turmeric|cumin|spice|rouille)/,
  },
  {
    role: "base",
    re: /\b(broth|stock|coconut milk|cream|bouillon|dashi|tomato|oil|b[eé]chamel|yogh?urt)/,
  },
  {
    role: "protein_starch",
    re: /\b(noodle|rice|bread|potato|pasta|dough|tofu|bean|lentil|egg|cheese|beef|brisket|pork|chicken|lamb|mutton|fish|rockfish|prawn|shrimp|mussel|langoustine|crab|cockle|mushroom|tripe|sprout|aubergine|eggplant|cabbage|vegetable)/,
  },
];

/** Vessels and furniture on a plate that shows how a dish is served. */
const NOT_FOOD =
  /\b(dish|plates?|pot|grid|cells?|holes?|stove|table|bowl|tray|opening)\b/i;

const ROLE_BY_CATEGORY: Record<string, StructuralRole> = {
  "cream-and-cream-products": "base",
  "savoury-sauces": "acid_seasoning",
  seasonings: "acid_seasoning",
  "vegetable-fats-and-oils-edible": "base",
  "aromatic-herbs": "aromatics",
  "dried-herbs": "aromatics",
  "garlic-and-similar": "aromatics",
  "onions-and-similar": "aromatics",
  "aril-spices": "aromatics",
  "bark-spices": "aromatics",
};

export function structuralRole(
  name: string,
  category?: string | null,
): StructuralRole {
  const lower = name.toLowerCase();
  const byWord = ROLE_BY_WORD.find(({ re }) => re.test(lower));
  return byWord?.role ?? ROLE_BY_CATEGORY[category ?? ""] ?? "protein_starch";
}

export interface MadeWithIngredient {
  name: string;
  slug: string;
  category?: string | null;
  isOptional?: boolean;
  role?: string | null;
  regionalScope?: string | null;
  preparationNote?: string | null;
}

export interface MadeWithPill {
  name: string;
  slug: string;
  role: StructuralRole;
}

/** "Prawns" and "prawn", "Chili Peppers" and "chilli" are one ingredient. */
function sameIngredient(
  a: { name: string; slug: string },
  b: { name: string; slug: string },
) {
  if (a.slug === b.slug) return true;
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/chill?i(?:es)?( peppers?)?/, "chili")
      .replace(/leaves/g, "leaf")
      .replace(/kaffir/, "makrut")
      .replace(/[^\p{L} ]/gu, "")
      .replace(/(?<=\p{L}{3})s\b/gu, "")
      .trim();
  const [x, y] = [norm(a.name), norm(b.name)];
  return x === y || `${x} `.startsWith(`${y} `) || `${y} `.startsWith(`${x} `);
}

/** How many of each role the strip has room for. */
const QUOTA: ReadonlyArray<[StructuralRole, number]> = [
  ["base", 2],
  ["protein_starch", 3],
  ["aromatics", 4],
  ["acid_seasoning", 2],
];

export function buildMadeWith(input: {
  dishName: string;
  ingredients: readonly MadeWithIngredient[];
  parts: readonly Pick<DepthAnatomyPart, "label" | "componentRef">[];
  variants?: readonly VariantInput[];
}): { pills: MadeWithPill[]; variantOnly: MadeWithPill[] } {
  const variants = input.variants ?? [];
  const fromPlate = input.parts
    .filter((p) => p.label?.trim() && p.componentRef)
    // A plate of vessels (the hot-pot grid, its stove) has parts that are
    // not food. Only a part we can place in the dish's structure counts.
    .filter((p) => !NOT_FOOD.test(p.label))
    .filter((p) =>
      ROLE_BY_WORD.some(({ re }) => re.test(p.label.toLowerCase())),
    )
    .map((p) => ({ name: p.label.trim(), slug: p.componentRef }));

  const core: MadeWithPill[] = [];
  const variantOnly: MadeWithPill[] = [];
  const add = (
    list: MadeWithPill[],
    item: { name: string; slug: string },
    role: StructuralRole,
  ) => {
    if (!list.some((p) => sameIngredient(p, item)))
      list.push({ ...item, role });
  };

  for (const ing of input.ingredients) {
    if (ing.isOptional || ing.role === "optional") continue;
    const onPlate = fromPlate.some((p) => sameIngredient(p, ing));
    const scoped =
      ing.role === "regional_variation" ||
      Boolean(ing.regionalScope) ||
      (!onPlate && isRegional(ing.preparationNote, variants, input.dishName));
    const item = { name: ing.name, slug: ing.slug };
    if (scoped) add(variantOnly, item, "variant");
    else add(core, item, structuralRole(ing.name, ing.category));
  }
  for (const part of fromPlate) {
    // "Coconut milk broth" on the plate is the coconut milk already listed.
    add(core, part, structuralRole(part.name));
  }

  // Fill by role, so eight aromatics cannot push out the prawns. The plate
  // comes first within a role: it is what the dish is recognised by.
  const rank = (p: MadeWithPill) =>
    fromPlate.some((x) => sameIngredient(x, p)) ? 0 : 1;
  const pills: MadeWithPill[] = [];
  const rest: MadeWithPill[] = [];
  for (const [role, quota] of QUOTA) {
    const group = core
      .filter((p) => p.role === role)
      .sort((a, b) => rank(a) - rank(b));
    pills.push(...group.slice(0, quota));
    rest.push(...group.slice(quota));
  }
  for (const pill of rest) if (pills.length < MADE_WITH_MAX) pills.push(pill);
  const order = QUOTA.map(([role]) => role);
  pills.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  return { pills: pills.slice(0, MADE_WITH_MAX), variantOnly };
}

/** The preparation note ties the ingredient to one form of the dish. */
function isRegional(
  note: string | null | undefined,
  variants: readonly VariantInput[],
  dishName: string,
) {
  return scopedToOneForm(note, variants, dishName) !== null;
}

export function isCompoundDish(family: string | null): boolean {
  return family !== null && COMPOUND_FAMILIES.has(family);
}
