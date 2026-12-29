import { depthEvidenceLabel } from "./depth-tier.js";

// ─── The verdict's vocabulary ──────────────────────────────────────────
//
// These are the roles that assert DESCENT — one dish came out of the
// other, or out of the same tradition with a documented route. A shared
// lineage concept with one of these roles is DOCUMENTED LINEAGE.
//
// A role that asserts a RELATIONSHIP WITHOUT DESCENT is a parallel /
// convergent reading. `cousin` is the clearest case: two branches of
// one family, neither the ancestor of the other.
export const DESCENT_ROLES = new Set([
  "ancestor",
  "descendant",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "trade_route_spread",
  "colonial_spread",
]);

export const PARALLEL_ROLES = new Set([
  "cousin",
  "parallel_evolution",
  "technique_relative",
  "ingredient_relative",
  "possible_influence",
]);

/**
 * A relation type that is a CLASSIFICATION rather than a link between
 * two dishes. `family` says "these are both soups"; it does not say
 * "these two dishes are related". The payload keeps these apart from
 * the lineage verdict so the UI never renders a family classification
 * as a relationship claim.
 */
export const CLASSIFICATION_RELATIONS = new Set(["family"]);

// ─── The response shapes ───────────────────────────────────────────────

export interface CompareCitation {
  title: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  evidence: string | null;
}

export interface CompareCover {
  url: string;
  altText: string | null;
  credit: string | null;
  license: string | null;
}

export interface CompareSummary {
  slug: string;
  /** The canonical name, the same as the heading of the dish's own page. */
  name: string;
  /** Every name row, so that the page can pick the name at home by its own rule. */
  names: Array<{
    language: string;
    script: string | null;
    name: string;
    kind: string;
    isPrimary: boolean;
  }>;
  shortDescription: string | null;
  family: string | null;
  // Human-readable origin place name from `geo_entities.name` (matching the
  // dish page's `origin.name`), never raw PostGIS EWKB hex; null if unset.
  originLocation: string | null;
  originIsoCode: string | null;
  originDateEarliest: number | null;
  originDateLatest: number | null;
  //
  // A place is shown by its NAME and its KIND. There is no slug: the
  // geo vocabulary carries no reader-facing URL segment for a place,
  // and inventing one would point at a page that does not exist.
  places: Array<{ name: string; isoCode: string | null; kind: string | null }>;
  cover: CompareCover | null;
  depthAvailable: boolean;
}

export interface CompareCultureItem {
  id: string;
  kind: string | null;
  placeLabel: string | null;
  periodLabel: string | null;
  label: string;
  scopeNote: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareVenue {
  id: string;
  name: string;
  nameGloss: string | null;
  placeLabel: string | null;
  role: string | null;
  yearsLabel: string | null;
  status: string | null;
  statusCheckedAt: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareJourneyBeat {
  id: string;
  sequence: number;
  placeName: string;
  label: string;
  title: string | null;
  dateLabel: string | null;
  yearApprox: number | null;
  scopeNote: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareJourneyMovement {
  id: string;
  label: string;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareAnatomyPart {
  id: string;
  number: number;
  label: string | null;
  whatItDoes: string | null;
  xPct: number;
  yPct: number;
}

export interface CompareSourceStats {
  total: number;
  byEvidence: Record<string, number>;
}

export interface CompareDepth {
  culture: CompareCultureItem[];
  venues: CompareVenue[];
  journey: { beats: CompareJourneyBeat[]; movements: CompareJourneyMovement[] };
  anatomy: CompareAnatomyPart[];
  sourceStats: CompareSourceStats;
}

/** A vocabulary item that the diff moves between the three buckets. */
export interface CompareVocabularyItem {
  id: string;
  slug: string;
  name: string;
  note: string | null;
}

export interface CompareDiff {
  shared: CompareVocabularyItem[];
  uniqueToA: CompareVocabularyItem[];
  uniqueToB: CompareVocabularyItem[];
}

export interface CompareLineageEntry {
  lineageSlug: string;
  lineageName: string;
  lineageShortDescription: string | null;
  /** The role A asserts about this lineage. */
  roleA: string | null;
  confidenceA: string | null;
  changedElementsA: string[];
  explanationA: string | null;
  /** The role B asserts about the same lineage. */
  roleB: string | null;
  confidenceB: string | null;
  changedElementsB: string[];
  explanationB: string | null;
  /**
   * The `dish_lineages` row carries no source id, so the CITATION for a
   * lineage claim comes from the culture/venue rows that cite the same
   * source — the editorial claim and its evidence travel together
   * through the bundle, and the source is what backs the row. When no
   * source can be tied to the lineage row, this is null and the UI shows
   * the claim WITHOUT a badge rather than inventing a tier.
   *
   * THE CITATION IS PER SIDE, NOT PER ENTRY.
   * ----------------------------------------
   * Each side asserts its OWN claim about the shared concept, so each
   * side needs its OWN evidence. A single citation on the entry would
   * have to mean "the source behind whichever side happened to have
   * one" — and then it would be printed under the other side's claim
   * too, as if that source supported a claim it says nothing about.
   *
   * So A's claim carries A's citation and B's carries B's. When a side
   * has no source of its own, its citation is null and that side shows
   * the claim without a badge. A missing citation must never become a
   * borrowed one.
   */
  citationA: CompareCitation | null;
  evidenceA: string | null;
  citationB: CompareCitation | null;
  evidenceB: string | null;
}

export interface CompareRelationEntry {
  relationType: string;
  relationName: string | null;
  reason: string | null;
  isSymmetric: boolean;
  strength: number;
  classification: boolean;
  /**
   * Which dish the relation STARTS FROM, in the payload's A/B terms.
   *
   * "A influenced B" and "B influenced A" are different facts, and a
   * payload that does not say which is which leaves the reader unable
   * to tell them apart. The schema allows both directions of a
   * relation type, so both rows can come back for one pair -- and
   * without a direction they would be two identical-looking rows
   * that the UI could not even key apart.
   *
   * For a symmetric relation this is always "a", because there is no
   * direction to report.
   */
  direction: "a" | "b";
  /**
   * A stable identity for this relation, so the UI can key it.
   *
   * It carries the direction, so the two directions of one relation
   * type get DIFFERENT keys, and it carries the type, so the same
   * fact is not rendered twice under two names.
   */
  id: string;
}

import type {
  CompareDivergence,
  CompareDivergenceSide,
} from "./dish-divergence.js";

export type { CompareDivergence, CompareDivergenceSide };

export interface CompareVerdict {
  /**
   * The discriminator. One of:
   *   "documented_lineage" — a shared lineage with a DESCENT role.
   *   "parallel"          — a shared lineage with a parallel role.
   *   "shared_concept"    — a shared lineage, but no descent asserted.
   *   "family_only"       — related only by a family/technique relation.
   *   "unconnected"       — no lineage and no relation.
   */
  kind:
    | "documented_lineage"
    | "parallel"
    | "shared_concept"
    | "family_only"
    | "unconnected";
  /** A one-line, reader-facing statement of what the relationship is. */
  summary: string;
  documentedLineage: CompareLineageEntry[];
  parallel: CompareLineageEntry[];
  sharedConcept: CompareLineageEntry[];
  relations: CompareRelationEntry[];
}

export interface CompareResponse {
  a: CompareSummary;
  b: CompareSummary;
  verdict: CompareVerdict;
  divergence?: CompareDivergence | null;
  ingredients: { a: CompareDiff; b: CompareDiff };
  categories: { a: CompareDiff; b: CompareDiff };
  depth: { a: CompareDepth; b: CompareDepth };
  overlap: {
    ingredients: string[];
    categories: string[];
    culture: Array<{ label: string; sourceId: string | null }>;
    journey: Array<{ label: string; dateLabel: string | null }>;
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────

export function readerCitation(src: {
  title: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  sourceClass: string | null;
}): CompareCitation {
  return {
    title: src.title,
    publisher: src.publisher,
    year: src.year,
    url: src.url,
    evidence: depthEvidenceLabel({ sourceClass: src.sourceClass }),
  };
}

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

/**
 * Split a vocabulary set into the three diff buckets.
 *
 * The set difference is by ID, so two entries with the same NAME but
 * different ids are still different entries — which is right: the
 * vocabulary is the authority, not the label.
 */
/**
 * Split two dishes' vocabulary into shared and unique buckets.
 *
 * WHY THE SIDES ARE NAMED, NOT POSITIONAL
 * ---------------------------------------
 * The buckets are labelled by which DISH owns the item, not by which
 * argument came first. That distinction is not cosmetic: the payload
 * exposes `a` and `b`, and the page prints "Only in <dish>" using
 * `b`'s bucket for B's column and `a`'s bucket for A's column. If the
 * buckets were positional, computing B's diff by passing B first
 * would put B's own ingredients in `uniqueToA` -- and the page would
 * print A's ingredients under the heading "Only in B", with the
 * counts still adding up perfectly.
 *
 * So `diffVocabulary` always takes (A's items, B's items) and always
 * returns items in the dish they belong to, whoever called it.
 */
export function diffVocabulary(
  aItems: CompareVocabularyItem[],
  bItems: CompareVocabularyItem[],
): CompareDiff {
  const bIds = new Set(bItems.map((i) => i.id));
  const aIds = new Set(aItems.map((i) => i.id));

  const shared = aItems
    .filter((i) => bIds.has(i.id))
    .sort((x, y) => x.name.localeCompare(y.name));
  const uniqueToA = aItems
    .filter((i) => !bIds.has(i.id))
    .sort((x, y) => x.name.localeCompare(y.name));
  const uniqueToB = bItems
    .filter((i) => !aIds.has(i.id))
    .sort((x, y) => x.name.localeCompare(y.name));

  return { shared, uniqueToA, uniqueToB };
}

export function computeCompareVerdict(
  lineageByConcept: Map<string, CompareLineageEntry>,
  relations: CompareRelationEntry[],
): CompareVerdict {
  // ── The verdict ───────────────────────────────────────────────────
  //
  // The buckets are decided by the ROLES the two dishes assert on a
  // shared lineage concept, in this order:
  //
  //   1. either side asserts a DESCENT role → documented lineage
  //   2. either side asserts a PARALLEL role → parallel
  //   3. the concept is shared but only weakly → shared concept
  //
  // The order matters: a concept where A says `descendant` and B
  // says `cousin` is DOCUMENTED LINEAGE (the descent is attested),
  // even though B's own view of it is parallel.
  const documentedLineage: CompareLineageEntry[] = [];
  const parallel: CompareLineageEntry[] = [];
  const sharedConcept: CompareLineageEntry[] = [];

  for (const entry of lineageByConcept.values()) {
    const roles = [entry.roleA, entry.roleB].filter((r): r is string => !!r);
    const hasDescent = roles.some((r) => DESCENT_ROLES.has(r));
    const hasParallel = roles.some((r) => PARALLEL_ROLES.has(r));

    if (hasDescent) {
      documentedLineage.push(entry);
    } else if (hasParallel) {
      parallel.push(entry);
    } else {
      sharedConcept.push(entry);
    }
  }

  const sortByName = (x: CompareLineageEntry, y: CompareLineageEntry): number =>
    x.lineageName.localeCompare(y.lineageName);
  documentedLineage.sort(sortByName);
  parallel.sort(sortByName);
  sharedConcept.sort(sortByName);

  let verdictKind: CompareVerdict["kind"];
  let verdictSummary: string;

  if (documentedLineage.length > 0) {
    verdictKind = "documented_lineage";
    const names = documentedLineage.map((e) => e.lineageName).join(", ");
    verdictSummary = `These two dishes are documented as sharing the ${names} ${
      documentedLineage.length === 1 ? "line" : "lines"
    }.`;
  } else if (parallel.length > 0) {
    verdictKind = "parallel";
    const names = parallel.map((e) => e.lineageName).join(", ");
    verdictSummary = `These two dishes sit in the same ${names} tradition without a documented descent between them.`;
  } else if (sharedConcept.length > 0) {
    verdictKind = "shared_concept";
    const names = sharedConcept.map((e) => e.lineageName).join(", ");
    verdictSummary = `These two dishes share the ${names} ${
      sharedConcept.length === 1 ? "lineage" : "lineages"
    }, but no descent is claimed between them.`;
  } else if (relations.length > 0) {
    const nonClassification = relations.filter((r) => !r.classification);
    if (nonClassification.length > 0) {
      verdictKind = "family_only";
      const names = nonClassification
        .map((r) => r.relationName ?? r.relationType)
        .join(", ");
      verdictSummary = `These two dishes are linked by ${names} — a likeness, not a shared history.`;
    } else {
      verdictKind = "family_only";
      verdictSummary =
        "These two dishes are classified in the same family, which is a grouping rather than a link between them.";
    }
  } else {
    verdictKind = "unconnected";
    verdictSummary =
      "Nothing in the Atlas connects these two dishes yet. They may still share ingredients — that is a comparison of parts, not of history.";
  }

  return {
    kind: verdictKind,
    summary: verdictSummary,
    documentedLineage,
    parallel,
    sharedConcept,
    relations,
  };
}

export function sourceStatsFor(
  culture: CompareCultureItem[],
  venues: CompareVenue[],
): CompareSourceStats {
  const byEvidence: Record<string, number> = {};
  const seen = new Set<string>();
  for (const item of [...culture, ...venues]) {
    const tier = item.evidence ?? "unverified";
    byEvidence[tier] = (byEvidence[tier] ?? 0) + 1;
    if (item.citation?.title) seen.add(item.citation.title);
  }
  return { total: seen.size, byEvidence };
}

export function buildCompareDepth(
  culture: CompareCultureItem[],
  venues: CompareVenue[],
  beats: CompareJourneyBeat[],
  movements: CompareJourneyMovement[],
  anatomy: CompareAnatomyPart[],
): CompareDepth {
  return {
    culture,
    venues,
    journey: { beats, movements },
    anatomy,
    sourceStats: sourceStatsFor(culture, venues),
  };
}
