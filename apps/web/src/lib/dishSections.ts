/**
 * The dish page's section registry — WP-C2.
 *
 * WHY THIS FILE EXISTS
 *
 * The dish page must read in ONE fixed order, the order the blueprint's
 * mockup sets out:
 *
 *     Overview | Where | History | Connections | Variants | Ingredients | Recipes | Sources
 *
 * But the PRESENCE of each section is data. A dish with no sources has no
 * Sources section; a dish with no variants has no Variants section. And
 * the standing rule from the brief is absolute:
 *
 *     "Every link must reach real content."
 *
 * A nav link pointing at an anchor that is not on the page is a dead end
 * for the reader and for the keyboard. So the nav cannot be a hard-coded
 * list — it has to be BUILT from what the page actually renders.
 *
 * So the order lives here, as data, and the presence flags decide what
 * survives. The result is a pure function with no DOM dependency, which
 * means the whole thing is unit-testable — and the tests are what prove
 * the nav can never point at a missing anchor.
 *
 * WHY NOT JUST A CONSTANT ARRAY
 *
 * Because the order is only half the contract. The other half is the
 * RULE for which sections appear, and that rule is where the bugs live:
 * a section that renders an empty state still counts as present (the
 * reader needs to see "no variants yet" rather than have the section
 * silently vanish), while a section that is not rendered at all must
 * not get a link.
 */

import { DISH_CHAPTERS } from "./dishStrings.ts";

/** The anchor id on the page for each section. */
export interface DishSectionLink {
  /**
   * The anchor id.
   *
   * Typed as the union of the known ids rather than `string`, so a
   * typo in an id is a COMPILE error instead of a nav link that quietly
   * points at nothing.
   */
  id: DishSectionId;
  label: string;
}

/**
 * The anchor ids used on the dish page.
 *
 * These MUST match the ids on the rendered sections. A test asserts the
 * two stay in step, so an id can be renamed on one side without the
 * other and nothing silently breaks.
 */
export const DISH_SECTION_IDS = {
  /*
   * THE FOUR CHAPTERS. These are the page's H2s and the rail's links. The
   * ids below them are the parts inside a chapter, kept so that links
   * shared before the chapters existed still land.
   */
  essence: "essence-heading",
  craft: "craft-heading",
  chronicle: "chronicle-heading",
  table: "table-heading",
  /** The overview — the facts table. Always rendered. */
  overview: "dish-overview",
  /** The overview's HEADING. The overview block itself is the nav
   *  anchor; its heading needs its own id so `aria-labelledby` points
   *  at a heading and not at the block that contains it. */
  overviewTitle: "dish-overview-title",
  /** "Where it belongs" — the map of the associated places. */
  where: "where-heading",
  /** "History" — the journey beats, rendered as claim rows. */
  history: "history-heading",
  /** "Connections" — the three columns by relationship kind. */
  connections: "connections-heading",
  /** "Variants" — the named forms of this same dish. */
  variants: "variants-heading",
  /** "Ingredients" — the dish's composition. */
  ingredients: "ingredients-heading",
  /** "Recipes" — the published recipes of this dish. */
  recipes: "recipes-heading",
  /** "Sources" — the numbered source list. */
  sources: "sources-heading",
  /*
   * THE DEPTH SECTIONS.
   *
   * Five sections that hang off the depth tables. They are a separate
   * group from the mockup's eight: the mockup's order is the dish's
   * ATLAS shape (what it is, where it belongs, how it travelled), and
   * the depth sections are the researched detail of the same dish.
   *
   * They do NOT come after the mockup's eight. The owner set the order
   * of the page: Overview, Anatomy, Culture, Where to eat it, History,
   * Connections, Variants, Recipes, Sources -- so the Anatomy, the
   * Culture and the venues are interleaved with the ordinary
   * sections, not parked at the end.
   *
   * `whereToEat` is ONE anchor for the section, and the section itself
   * has two parts inside it -- "Eat it today" and "In its history" --
   * because they are two halves of one question and the owner asked
   * for them as one: "Where to eat it: two parts."
   */
  /** "Culture" — how the dish is eaten and served. */
  culture: "culture-heading",
  /** "Where to eat it" — the venues, in two parts. */
  whereToEat: "where-to-eat-heading",
  /** "Name trail" — what the dish has been called, and when. */
  nameTrail: "name-trail-heading",
  /** "Stories" — the accounts of how it came to be. */
  stories: "stories-heading",
  /** "Anatomy" — the parts of the dish, drawn. */
  anatomy: "anatomy-heading",
  /*
   * There is deliberately NO "places" anchor any more.

   * The map and the association list are ONE section -- "Where it
   * belongs" -- under one heading, so the old `atlas-places-heading`
   * id had no element to sit on. A deep link to it would have
   * scrolled nowhere, which is worse than the link not existing.
   */
} as const;

/** The union of the known section anchor ids. */
export type DishSectionId =
  (typeof DISH_SECTION_IDS)[keyof typeof DISH_SECTION_IDS];

/**
 * The rail: the overview, the four chapters and the sources.
 *
 * It used to list one link per database section, up to eleven. The chapters
 * always render, with an honest empty line when a record is missing, so the
 * rail is the same on every dish and every link reaches real content.
 */
export const DISH_SECTION_ORDER: ReadonlyArray<{
  id: DishSectionId;
  label: string;
}> = [
  { id: DISH_SECTION_IDS.overview, label: "Overview" },
  { id: DISH_SECTION_IDS.essence, label: DISH_CHAPTERS.essence.title },
  { id: DISH_SECTION_IDS.craft, label: DISH_CHAPTERS.craft.title },
  { id: DISH_SECTION_IDS.chronicle, label: DISH_CHAPTERS.chronicle.title },
  { id: DISH_SECTION_IDS.table, label: DISH_CHAPTERS.table.title },
  { id: DISH_SECTION_IDS.sources, label: DISH_CHAPTERS.sources.title },
] as const;

export function buildSectionLinks(): DishSectionLink[] {
  return DISH_SECTION_ORDER.map(({ id, label }) => ({ id, label }));
}

// ── The facts table ───────────────────────────────────────────────────────
//
// The mockup's facts table sits directly under the introduction, with no
// heading of its own. It is two columns: a label and a value.
//
// The labels come from the blueprint's mockup, and each maps onto data the
// API already returns. A dimension the dish has NOT got is not dropped —
// it shows "no evidence", because a missing fact and a fact that was
// checked and found unset are different things to a reader.

/** The rows of the facts table, in the mockup's order. */
export const DISH_FACT_KEYS = [
  "associatedWith",
  "family",
  "servedAs",
  "technique",
  "alsoCalled",
] as const;

export type DishFactKey = (typeof DISH_FACT_KEYS)[number];

/** The label each fact row carries in the mockup. */
export const DISH_FACT_LABELS: Record<DishFactKey, string> = {
  associatedWith: "Associated with",
  family: "Family",
  servedAs: "Served as",
  technique: "Technique",
  alsoCalled: "Also called",
};

/**
 * One row of the facts table.
 *
 * `value` is the rendered text. `links` are the values that are real
 * pages — "Greece" links to the place, "Casserole" links to the family.
 * `evidence` is the chip that says how well the row is supported.
 */
export interface DishFactRow {
  key: DishFactKey;
  label: string;
  value: string;
  /** The slug to link to, when the value has a page of its own. */
  href?: string;
  /** The evidence status chip, when the row carries one. */
  evidence?: string;
  /** True when the value is a note rather than a claim. */
  note?: boolean;
}

/**
 * The text shown for a fact that the dish does not have.
 *
 * A1's rule: a dimension that is unset says so. "No evidence" is the
 * honest rendering — the dish was checked and the value was not found,
 * which is not the same as the row being absent.
 */
export const DISH_FACT_MISSING = "No evidence";

/**
 * The text shown for a dish's FAMILY when it has no published family.
 *
 * "No evidence" would be the WRONG answer here. That string means the
 * dish was checked for a value and none was found -- a statement about
 * SOURING. A dish with no family is not unevidenced; it is simply
 * UNCLASSIFIED, which is a statement about EDITORIAL WORK that has not
 * happened yet.
 *
 * D21-6 says so in as many words: a dish with no FORM family shows
 * "Not yet classified" in its facts row.
 *
 * The two are kept apart deliberately. "No evidence" on the "Evidence"
 * row is honest and correct; "Not yet classified" on the "Family" row
 * tells the reader that the shape is a to-do, not a gap in the record.
 *
 * MEASURED ON LIVE, 2026-11-22: 849 of the 1,474 published dishes have
 * no listed FORM family -- 820 carry only an unlisted one and 29 carry
 * no family row at all.
 */
export const DISH_FACT_UNCLASSIFIED = "Not yet classified";

/**
 * The three connection columns, in the mockup's order.
 *
 * These are three DIFFERENT axes and must not be collapsed into one:
 *
 *   - "Resembles" is a likeness with no implied history. It needs a
 *     stated reason.
 *   - "Influenced by" is directional: this dish came out of that one.
 *   - "Same family" is TAXONOMIC — a classification, not an ancestry.
 *
 * The mark is the marker the blueprint gives each kind: a dashed grey
 * line for a likeness, a solid terracotta line with an arrowhead for
 * influence.
 */
export const DISH_CONNECTION_COLUMNS = [
  {
    key: "resembles",
    label: "Resembles",
    mark: "dashed" as const,
    /** The relation types that are a likeness. */
    relationTypes: ["similar_form"] as const,
  },
  {
    key: "influencedBy",
    label: "Influenced by",
    mark: "arrow" as const,
    /**
     * `ancestor` is the directional type: the OTHER dish is the one this
     * dish came out of. `descendant` is its inverse and belongs in the
     * "Influenced" direction, never here.
     */
    relationTypes: ["ancestor"] as const,
  },
  {
    key: "sameFamily",
    label: "Same family",
    /**
     * NO MARK. And that is not an omission — it is the point.
     *
     * A2 retired "same family" as a RELATIONSHIP kind: "a family is
     * CLASSIFICATION and not a relationship between two dishes". The
     * two other columns carry a mark because they assert something
     * between two dishes — a likeness (dashed) or a descent (arrow).
     *
     * This column asserts neither. It says the dish belongs to a
     * category. So it gets no line, no arrow and no colour: there is
     * no relationship to draw. The mockup shows the heading in small
     * capitals for exactly this reason — it reads as a label rather
     * than as a kind, and it is the only one of the three that does.
     */
    mark: "none" as const,
    /** `family` is the taxonomic type. It carries no direction. */
    relationTypes: ["family"] as const,
  },
] as const;

export type DishConnectionColumnKey =
  (typeof DISH_CONNECTION_COLUMNS)[number]["key"];

/**
 * How a column heading is written.
 *
 * The mockup writes the two RELATIONSHIP columns in title case and the
 * classification column in small capitals. The difference is not
 * decoration: the capitals are what makes the third column read as a
 * label rather than as a third kind of relationship.
 */
export const DISH_CONNECTION_COLUMN_STYLE: Record<
  DishConnectionColumnKey,
  "title" | "caps"
> = {
  resembles: "title",
  influencedBy: "title",
  sameFamily: "caps",
};

/**
 * One card in a connections column.
 */
export interface DishConnectionEntry {
  slug: string;
  name: string;
  /** The one-line reason. The blueprint requires one for a likeness. */
  reason?: string;
  /** The related dish's place, when it has one. */
  placeName?: string;
  /** The related dish's place code, when it has one. */
  placeIso?: string;
  /** The related dish's short description. */
  description?: string;
  /** The evidence status chip. */
  evidence?: string;
}

/**
 * Map a relation type onto the column it belongs in.
 *
 * Returns `null` for a type that belongs in none of the three columns —
 * `shared-ingredient`, `shared-method`, `similar-serving`, `diaspora` and
 * `descendant`. Those are real relations, but they are not what the
 * mockup's three columns mean, and forcing them in would misname them.
 */
export function connectionColumnFor(
  relationType: string,
): DishConnectionColumnKey | null {
  for (const column of DISH_CONNECTION_COLUMNS) {
    if ((column.relationTypes as readonly string[]).includes(relationType)) {
      return column.key;
    }
  }
  return null;
}

/**
 * The relation types that are DIRECTIONAL — they point from one dish to
 * another, and the direction is the claim.
 *
 * Used to decide whether a relation may be shown as "Influenced by", where
 * the direction is what the column asserts.
 */
export function isDirectionalRelation(relationType: string): boolean {
  return relationType === "ancestor" || relationType === "descendant";
}
