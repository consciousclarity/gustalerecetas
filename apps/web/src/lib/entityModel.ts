/**
 * THE FOUR ENTITY PAGES' MODELS.
 *
 * Pure functions over the record. No fetching, no rendering, no
 * `import.meta.env` — so every rule here is testable without a server,
 * a database or a running mock (SABI.md and the lane's own rule: a
 * test that needs a running mock proves nothing in CI).
 *
 * WHAT IS HERE
 * ------------
 *
 *   * `searchResults`      — the search page's grouped results and the
 *                            match highlight.
 *   * `ingredientModel`    — the ingredient page's facts, its dishes and
 *                            its journey.
 *   * `familyModel`        — the family page's dishes and its related
 *                            families and threads.
 *   * `placeModel`         — the place page's dishes, its venues and its
 *                            threads, and the map's point.
 */

/* ════════════════════════════════════════════════════════════════════════
   THE SEARCH PAGE.
   ════════════════════════════════════════════════════════════════════════ */

export interface SearchHit {
  slug: string;
  name: string;
  shortDescription: string | null;
  href: string;
  score: number;
  matchedOn?: string;
}

export interface SearchGroup {
  type: string;
  total: number;
  results: SearchHit[];
}

export interface SearchResponse {
  query: string;
  took_ms: number;
  groups: SearchGroup[];
}

/**
 * THE HIGHLIGHTED MATCH.
 *
 * The spec: "grouped results with the match highlighted (--accent-soft)".
 *
 * The highlight is a `<mark>`, so it is a MARK in the markup and not
 * only a colour — a reader who cannot see the tint still hears the
 * matched word, because `mark` is announced as a highlight.
 *
 * THE MATCH IS THE WHOLE FIELD'S OCCURRENCE, so the reader sees WHERE
 * in the name the query matched. A match in the middle of a name ("Ma"
 * in "Manti") is highlighted in the middle.
 *
 * The comparison is CASE-INSENSITIVE and the ORIGINAL casing is kept:
 * the reader's own query casing is not imposed on the record's name.
 */
export interface HighlightedPart {
  text: string;
  matched: boolean;
}

/**
 * Split a name into its parts around the query's occurrences.
 *
 * An empty query returns the whole name as one unmatched part, so the
 * caller never has to special-case it.
 */
export function highlightMatch(name: string, query: string): HighlightedPart[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [{ text: name, matched: false }];

  const haystack = name.toLowerCase();
  const parts: HighlightedPart[] = [];
  let cursor = 0;

  for (;;) {
    const at = haystack.indexOf(needle, cursor);
    if (at < 0) break;
    if (at > cursor) {
      parts.push({ text: name.slice(cursor, at), matched: false });
    }
    parts.push({ text: name.slice(at, at + needle.length), matched: true });
    cursor = at + needle.length;
  }

  if (cursor < name.length) {
    parts.push({ text: name.slice(cursor), matched: false });
  }
  if (parts.length === 0) return [{ text: name, matched: false }];
  return parts;
}

/**
 * THE SEARCH PAGE'S GROUPS, IN THE SPEC'S ORDER.
 *
 * The spec names the chips: "All · Dishes · Ingredients · Places ·
 * Threads · Families". So the GROUPS appear in that order too, and the
 * API's own order (which is a different one) is not what the reader
 * sees.
 *
 * A group the API did not send is STILL a group — it comes back with
 * a total of 0 — because a chip with no count is a chip that lies
 * about what it holds.
 */
export function searchGroups(response: SearchResponse | null): SearchGroup[] {
  const byType = new Map<string, SearchGroup>();
  for (const group of response?.groups ?? []) {
    byType.set(group.type, group);
  }
  const order = ["dish", "ingredient", "place", "lineage", "family"];
  return order.map(
    (type) => byType.get(type) ?? { type, total: 0, results: [] },
  );
}

/**
 * THE TOTAL, ACROSS EVERY GROUP.
 *
 * The "All" chip's count is the number of RESULTS, not the number of
 * dishes — a dish can appear in two groups? No: the groups are
 * different TYPES, so a row is in exactly one group. So the sum is
 * the total number of rows the reader is being shown.
 */
export function searchTotal(groups: SearchGroup[]): number {
  return groups.reduce((sum, group) => sum + group.total, 0);
}

/**
 * WHETHER THE SEARCH FOUND ANYTHING AT ALL.
 */
export function searchFoundAnything(groups: SearchGroup[]): boolean {
  return groups.some((group) => group.total > 0);
}

/* ════════════════════════════════════════════════════════════════════════
   THE INGREDIENT PAGE.
   ════════════════════════════════════════════════════════════════════════ */

export type IngredientKind =
  "biological_taxon" | "prepared_component" | "mineral_or_additive";

export interface IngredientDetail {
  slug: string;
  canonicalName: string;
  scientificName: string | null;
  category: string | null;
  ingredientKind?: IngredientKind | null;
  allergens?: string[];
  functionalRoles?: string[];
  shortDescription: string | null;
  longDescription: string | null;
}

const PREPARED_COMPONENT_CATEGORIES = new Set([
  "sauce",
  "savoury-sauces",
  "savoury-sauce-dry-preparation",
  "seasoning-sauces-and-condiments",
  "fruit-sauce",
  "chocolate-sauce",
  "fudge-sauce",
  "alcoholic-sweet-sauce",
  "salad-dressing",
  "broth",
  "stock",
  "stock-cubes-or-granulate-bouillon-base",
  "dough",
  "raw-doughs-and-pre-mixes",
  "paste",
  "vegetable-puree-or-paste",
  "fermented",
  "fermented-milk-products",
  "fermented-or-pickled-vegetables",
  "pickle",
  "cheese",
  "fresh-uncured-cheese",
  "ripened-cheese",
  "brined-cheese-feta-type-and-similar",
  "processed-cheese-and-spreads",
  "cheese-powder",
  "bread",
  "leavened-bread-and-similar",
  "unleavened-or-flat-bread-and-similar",
  "crisp-bread",
  "additional-bread-products",
  "noodle",
  "pasta-and-similar-products",
  "vinegar",
  "wrapper",
  "aromatic-base",
  "relishes",
]);

const MINERAL_OR_ADDITIVE_CATEGORIES = new Set([
  "salt",
  "raising-agents",
  "emulsifier",
  "preservative",
  "antioxidant",
  "flavour-enhancer",
  "processing-aids",
  "other-regulated-additives",
]);

/**
 * Resolve an ingredient's ontology kind from the explicit column first,
 * falling back cleanly to recorded component breakdowns, scientific name,
 * or unambiguous FoodOn category classes so prepared sauces never render
 * "Scientific name: No evidence".
 */
export function resolveIngredientKind(
  detail: Pick<
    IngredientDetail,
    "ingredientKind" | "scientificName" | "category"
  >,
  componentCount = 0,
): IngredientKind | null {
  if (detail.ingredientKind) return detail.ingredientKind;
  if (detail.scientificName && detail.scientificName.trim().length > 0) {
    return "biological_taxon";
  }
  if (componentCount > 0) return "prepared_component";
  const cat = detail.category?.trim().toLowerCase() ?? "";
  if (PREPARED_COMPONENT_CATEGORIES.has(cat)) return "prepared_component";
  if (MINERAL_OR_ADDITIVE_CATEGORIES.has(cat)) return "mineral_or_additive";
  return null;
}

/** Whether the ingredient page should render a "Scientific name" fact row. */
export function ingredientShowsScientificName(
  detail: Pick<
    IngredientDetail,
    "ingredientKind" | "scientificName" | "category"
  >,
  componentCount = 0,
): boolean {
  if (detail.scientificName && detail.scientificName.trim().length > 0) {
    return true;
  }
  const kind = resolveIngredientKind(detail, componentCount);
  return kind !== "prepared_component" && kind !== "mineral_or_additive";
}

const INGREDIENT_KIND_LABELS: Record<IngredientKind, string> = {
  biological_taxon: "Biological taxon",
  prepared_component: "Prepared component",
  mineral_or_additive: "Mineral or additive",
};

export function ingredientKindLabel(
  kind: IngredientKind | null,
): string | null {
  return kind ? INGREDIENT_KIND_LABELS[kind] : null;
}

const ALLERGEN_LABELS: Record<string, string> = {
  gluten: "Gluten",
  crustaceans: "Crustaceans",
  eggs: "Eggs",
  fish: "Fish",
  peanuts: "Peanuts",
  soybeans: "Soybeans",
  milk: "Milk",
  tree_nuts: "Tree nuts",
  celery: "Celery",
  mustard: "Mustard",
  sesame: "Sesame",
  sulphites: "Sulphites",
  lupin: "Lupin",
  molluscs: "Molluscs",
};

export function formatAllergenLabel(code: string): string {
  return (
    ALLERGEN_LABELS[code] ??
    code
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
  );
}

const FUNCTIONAL_ROLE_LABELS: Record<string, string> = {
  emulsifier: "Emulsifier",
  thickener: "Thickener",
  acidulant: "Acidulant",
  leavening: "Leavening",
  fermented_base: "Fermented base",
  aromatic: "Aromatic",
  fat_medium: "Fat medium",
  sweetener: "Sweetener",
  umami_source: "Umami source",
  humectant: "Humectant",
  seasoning: "Seasoning",
  binder: "Binder",
  preservative: "Preservative",
};

export function formatFunctionalRoleLabel(code: string): string {
  return (
    FUNCTIONAL_ROLE_LABELS[code] ??
    code
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
  );
}

export interface IngredientDish {
  dishSlug: string;
  dishName: string;
  isOptional: boolean;
  position: number;
}

/**
 * A JOURNEY CHAPTER, as the ingredient page shows it.
 *
 * The chapters are the DISHES' chapters -- there is no ingredient
 * journey table -- so each one carries the dish it belongs to, and the
 * page says which dish's journey it is.
 */
export interface IngredientChapter {
  dishSlug: string;
  dishName: string;
  title: string;
  label: string;
  placeName: string;
  dateLabel: string | null;
  evidence: string;
  sourceNumber: number | null;
}

export interface IngredientModel {
  slug: string;
  name: string;
  scientificName: string | null;
  category: string | null;
  /** The category as a reader reads it: "solanacea" -> "solanacea". */
  categoryLabel: string | null;
  intro: string | null;
  dishes: IngredientDish[];
  chapters: IngredientChapter[];
  /** The families the ingredient's dishes belong to, by slug. */
  families: Array<{ slug: string; name: string; dishes: number }>;
}

/**
 * THE INGREDIENT'S INTRO.
 *
 * The record's own long description, and its short one when there is no
 * long one. When it has NEITHER, the page has no intro -- and it does
 * not write one.
 */
export function ingredientIntro(detail: IngredientDetail): string | null {
  return detail.longDescription ?? detail.shortDescription ?? null;
}

/**
 * THE INGREDIENT'S CATEGORY, AS A READER READS IT.
 *
 * The category is a slug from `ingredient_categories` — "solanacea",
 * "produce", "mammals-meat". A slug is a machine label, so it is
 * shown with its hyphens as spaces and nothing else: the record does
 * not carry a display name for it, and inventing one would be writing
 * the record's words.
 */
export function ingredientCategoryLabel(
  category: string | null,
): string | null {
  if (!category) return null;
  const label = category.replace(/-/g, " ").trim();
  return label.length > 0 ? label : null;
}

/**
 * THE INGREDIENT'S FAMILIES.
 *
 * A family is a set of the ingredient's DISHES, so the family counts
 * are counts of those dishes — and a family with no dish of this
 * ingredient is not a family of this ingredient.
 *
 * The families are ordered by their dish count, then by their name, so
 * the list is stable: the same ingredient always shows the same
 * families in the same order.
 */
export function ingredientFamilies(
  dishes: Array<{
    slug: string;
    familySlug?: string | null;
    familyName?: string | null;
  }>,
): Array<{ slug: string; name: string; dishes: number }> {
  const bySlug = new Map<
    string,
    { slug: string; name: string; dishes: number }
  >();
  for (const dish of dishes) {
    const slug = dish.familySlug;
    if (!slug) continue;
    const existing = bySlug.get(slug);
    if (existing) {
      existing.dishes += 1;
      continue;
    }
    bySlug.set(slug, {
      slug,
      name: dish.familyName ?? slug,
      dishes: 1,
    });
  }
  return [...bySlug.values()].sort(
    (a, b) =>
      b.dishes - a.dishes || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
}

/**
 * THE INGREDIENT'S JOURNEY CHAPTERS.
 *
 * The chapters are the DISHES' chapters, and they are ordered by the
 * dish's own order in the ingredient's dish list -- so the reader
 * walks the dishes in the order the ingredient listed them -- and then
 * by the chapter's own sequence.
 */
export function ingredientChapters(
  dishes: IngredientDish[],
  chaptersByDish: Map<string, IngredientChapter[]>,
): IngredientChapter[] {
  const out: IngredientChapter[] = [];
  for (const dish of dishes) {
    const chapters = chaptersByDish.get(dish.dishSlug);
    if (!chapters) continue;
    out.push(...chapters);
  }
  return out;
}

/* ════════════════════════════════════════════════════════════════════════
   THE FAMILY PAGE.
   ════════════════════════════════════════════════════════════════════════ */

export interface FamilyDish {
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  familySlug?: string | null;
  familyName?: string | null;
}

export interface FamilyModel {
  slug: string;
  name: string;
  definition: string | null;
  dishes: FamilyDish[];
  /** The families the family's own dishes also belong to. */
  relatedFamilies: Array<{ slug: string; name: string; dishes: number }>;
  /** The threads the family's dishes pass through. */
  threads: Array<{ slug: string; name: string; dishes: number }>;
}

/**
 * A FAMILY'S THREADS.
 *
 * A thread "passes through" a family when the thread's own record says
 * the family is one of the families it connects. That is
 * `lineages.relatedFamilies` -- the record's own vocabulary, and the
 * SAME list the Thread page already shows on its own "Related
 * families" row.
 *
 * WHY NOT THE DISHES' JOURNEYS.
 *
 * The first attempt read the threads from each dish's journey. The
 * journeys are the dish's OWN chapters, and a dish's journey names
 * the thread it belongs to -- so that source is not wrong in principle.
 * But the dishes' journeys are a per-dish read: a family of four
 * dishes is four requests at build time, and a family with no journey
 * chapter carries no thread even when the thread's own record names
 * the family.
 *
 * THE THREAD LIST IS ONE REQUEST, AND IT IS THE RECORD'S OWN CLAIM.
 * Live, the dumpling family's threads are `filled-dough` and
 * `stuffed-pasta`, and BOTH name `dumpling` in their related families.
 *
 * THE COUNT IS THE THREAD'S OWN DISH COUNT -- how many dishes the
 * thread carries. It says how big the thread is, which is what a
 * reader choosing a thread wants to know.
 */
export function familyThreads(
  familySlug: string,
  threads: Array<{
    slug: string;
    name: string;
    relatedFamilies: string[];
    dishCount: number;
  }>,
): Array<{ slug: string; name: string; dishes: number }> {
  return threads
    .filter((thread) => thread.relatedFamilies.includes(familySlug))
    .map((thread) => ({
      slug: thread.slug,
      name: thread.name,
      dishes: thread.dishCount,
    }))
    .sort(
      (a, b) =>
        b.dishes - a.dishes || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
}

/**
 * A FAMILY'S RELATED FAMILIES.
 *
 * THE SOURCE IS THE THREADS, NOT THE DISHES.
 *
 * The first attempt derived the related families from each dish's
 * OTHER taxonomy rows -- and that is EMPTY BY CONSTRUCTION: a dish
 * carries exactly one canonical family row, so the only family a
 * dumpling-family dish has IS the dumpling family, and after the
 * family excludes itself there was nothing left. The page rendered no
 * chips at all, on every family, and no test failed: an empty array is
 * a valid answer to "which families are related".
 *
 * The record's own vocabulary for this is `lineages.relatedFamilies` --
 * the families a THREAD says it connects. Live, the dumpling family's
 * two threads carry `["pasta", "dumpling"]` and
 * `["dumpling", "pasta", "pancake"]`, so the related families are
 * PASTA and PANCAKE. That is the record's claim, not a guess.
 *
 * THE FAMILY ITSELF IS EXCLUDED. A thread that lists the family says
 * the thread passes through the family -- and the page already says
 * that. Listing it again as "related" would have the family related to
 * itself.
 *
 * THE COUNT IS OF THE THREADS THAT NAME THE FAMILY -- not of the
 * dishes. A reader asking "which families is this near?" wants to
 * know how many threads connect the two.
 */
export function familyRelatedFamilies(
  familySlug: string,
  threads: Array<{ slug: string; relatedFamilies: string[] }>,
): Array<{ slug: string; name: string; dishes: number }> {
  /*
     ONLY THE THREADS THAT NAME THIS FAMILY COUNT.

     A thread that does not name the family is not a thread of this
     family, and the families it happens to relate to are not this
     family's neighbours -- they are another thread's neighbours.
  */
  const touching = threads.filter((thread) =>
    thread.relatedFamilies.includes(familySlug),
  );
  const bySlug = new Map<
    string,
    { slug: string; name: string; dishes: number }
  >();
  for (const thread of touching) {
    for (const slug of thread.relatedFamilies) {
      if (!slug || slug === familySlug) continue;
      const existing = bySlug.get(slug);
      if (existing) {
        existing.dishes += 1;
        continue;
      }
      bySlug.set(slug, { slug, name: slug, dishes: 1 });
    }
  }
  return [...bySlug.values()].sort(
    (a, b) =>
      b.dishes - a.dishes || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
  );
}

/* ════════════════════════════════════════════════════════════════════════
   THE PLACE PAGE.
   ════════════════════════════════════════════════════════════════════════ */

export interface PlaceAssociation {
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  evidence: {
    status: string;
    dispute: string | null;
    research: string | null;
  };
}

export interface PlaceGroup {
  relationship: string;
  label: string;
  dishes: PlaceAssociation[];
}

export interface PlaceVenue {
  name: string;
  place: string | null;
  years: string | null;
  role: string | null;
  dishSlug: string | null;
  dishName: string | null;
}

export interface PlaceThread {
  slug: string;
  name: string;
  dishes: number;
}

export interface PlaceModel {
  slug: string;
  name: string;
  localName: string | null;
  isoCode: string | null;
  entityType: string | null;
  subdivisionType: string | null;
  dissolved: string | null;
  lat: number | null;
  lng: number | null;
  groups: PlaceGroup[];
  venues: PlaceVenue[];
  threads: PlaceThread[];
  /** How many associations carry evidence. */
  evidenced: number;
  /** How many do not. */
  unevidenced: number;
  /** The DISTINCT dishes -- a dish in two groups counts once. */
  dishCount: number;
}

/**
 * THE PLACE'S DISHES, IN ONE LIST.
 *
 * The place's API groups by relationship, and a dish can appear in two
 * groups. The page's ROWS are the distinct dishes, each with the
 * evidence of its association -- and a dish that appears twice keeps
 * the STRONGEST evidence it has, because "Documented" beats
 * "Unverified" and a reader should see the better record.
 *
 * The order is the groups' order and then the group's own order, so
 * the rows read in the order the API groups them.
 */
export function placeRows(
  groups: PlaceGroup[],
): Array<PlaceAssociation & { relationship: string }> {
  const bySlug = new Map<string, PlaceAssociation & { relationship: string }>();
  const order: string[] = [];

  for (const group of groups) {
    for (const dish of group.dishes) {
      const existing = bySlug.get(dish.slug);
      if (!existing) {
        bySlug.set(dish.slug, { ...dish, relationship: group.relationship });
        order.push(dish.slug);
        continue;
      }
      /*
         THE STRONGEST EVIDENCE WINS.

         `evidenceRank` is a RANK: a LOWER number is a STRONGER label
         (documented = 0, unevidenced = 4). So the comparison is `<`,
         not `>` -- and getting it backwards keeps the WEAKER label,
         which is the opposite of what the page says.
      */
      if (
        evidenceRank(dish.evidence.status) <
        evidenceRank(existing.evidence.status)
      ) {
        bySlug.set(dish.slug, { ...dish, relationship: existing.relationship });
      }
    }
  }
  return order.map((slug) => bySlug.get(slug)!);
}

/**
 * THE EVIDENCE RANKS, STRONGEST FIRST.
 *
 * The record's own vocabulary is `evidenced` / `unevidenced`, and the
 * public labels are Documented / Likely / Disputed / Unverified. A
 * place's association carries the record's status, and the site's one
 * evidence vocabulary turns it into the label a reader sees.
 */
const EVIDENCE_ORDER = [
  "documented",
  "evidenced",
  "likely",
  "disputed",
  "unevidenced",
  "unverified",
];

export function evidenceRank(status: string): number {
  const at = EVIDENCE_ORDER.indexOf(status.toLowerCase());
  return at < 0 ? EVIDENCE_ORDER.length : at;
}

/**
 * WHETHER MOST OF A PLACE'S ASSOCIATIONS ARE UNVERIFIED.
 *
 * The spec: "a Sabi line when most associations are Unverified".
 *
 * "MOST" is more than half, and a place with NO associations is not
 * "mostly unverified" -- it is empty, and it says so.
 */
export function placeMostlyUnverified(model: {
  evidenced: number;
  unevidenced: number;
}): boolean {
  const total = model.evidenced + model.unevidenced;
  if (total === 0) return false;
  return model.unevidenced * 2 > total;
}

/**
 * THE PLACE'S COUNTS.
 *
 * The evidenced and unevidenced counts are of ASSOCIATIONS, and the
 * dish count is of DISTINCT dishes.
 */
export function placeCounts(groups: PlaceGroup[]): {
  evidenced: number;
  unevidenced: number;
  dishCount: number;
} {
  let evidenced = 0;
  let unevidenced = 0;
  const slugs = new Set<string>();
  for (const group of groups) {
    for (const dish of group.dishes) {
      slugs.add(dish.slug);
      if (evidenceRank(dish.evidence.status) <= 2) evidenced += 1;
      else unevidenced += 1;
    }
  }
  return { evidenced, unevidenced, dishCount: slugs.size };
}

/**
 * THE PLACE'S MAP POINT.
 *
 * THE PLACE'S OWN COORDINATES, or none.
 *
 * A dish's origin point is the dish's claim; a place's centroid is the
 * place's. The place page does not borrow a dish's origin to stand in
 * for the place's position -- that would draw a claim the place did
 * not make.
 */
export function placeMapPoint(place: {
  lat: number | null;
  lng: number | null;
}): { lat: number; lng: number } | null {
  if (
    typeof place.lat !== "number" ||
    typeof place.lng !== "number" ||
    !Number.isFinite(place.lat) ||
    !Number.isFinite(place.lng)
  ) {
    return null;
  }
  return { lat: place.lat, lng: place.lng };
}
