// Mirrors apps/api/src/routes/lineages.ts + packages/db/src/schema/index.ts
//
// Lineage = dish ancestry / migration / transformation / influence story.
// Distinct from Family (form) and Cuisine (region).

export type LineageConfidence =
  | "documented"
  | "likely"
  | "probable"
  | "possible"
  | "uncertain"
  | "parallel_evolution";

export type LineageRole =
  | "ancestor"
  | "descendant"
  | "cousin"
  | "regional_variant"
  | "adaptation"
  | "fusion"
  | "diaspora_adaptation"
  | "trade_route_spread"
  | "colonial_spread"
  | "technique_relative"
  | "ingredient_relative"
  | "possible_influence"
  | "parallel_evolution"
  | "uncertain";

export interface LineageSummary {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  conceptSummary: string | null;
  originSummary: string | null;
  originRegions: string[];
  relatedRegions: string[];
  historicalForces: string[];
  primaryTechnique: string | null;
  techniques: string[];
  baseIngredients: string[];
  courseGroups: string[];
  relatedFamilies: string[];
  representativeDishes: string[];
  confidenceLevel: LineageConfidence;
  uncertaintyNote: string | null;
  culturalPracticeNote: string | null;
  sourceNotes: string | null;
  displayOrder: number;
  dishCount: number;
  relationCount: number;
}

export interface LineageListResponse {
  lineages: LineageSummary[];
  totalLineages: number;
  totalDishes: number;
  totalRelations: number;
  uncertainOrParallelCount: number;
  regions: string[];
  techniques: string[];
  historicalForces: string[];
  confidenceLevels: LineageConfidence[];
}

/**
 * WP-C4 / D21-5 — the public wording of a link between a thread and a
 * dish.
 *
 * "Influenced" only where a source exists, else "Resembles". The
 * blueprint's editorial rule (section 6, "Influence"): "Influence needs
 * a source that states the transmission. Without one the link is
 * Resembles, or stays in the thread's 'tentative' list."
 */
export type ThreadRelationKind = "influenced" | "resembles" | "tentative";

export interface ThreadRelation {
  kind: ThreadRelationKind;
  /** "Influenced" / "Resembles" / "Possibly related". */
  label: string;
  /** The one-line reason a Resembles link requires. */
  reason: string | null;
}

export interface LineageDishInGroup {
  id: string;
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  originName: string | null;
  role: LineageRole;
  explanation: string | null;
  changedElements: string[];
  confidenceLevel: LineageConfidence;
  sortOrder: number;
  /** WP-C4: "Influenced" only where a source exists, else "Resembles". */
  relation: ThreadRelation;
}

/**
 * WP-C4 — one claim about how a dish in this thread moved.
 *
 * The live `statements` table holds 1,354 rows that are ALL
 * `research_pending`, and NONE of them are about a lineage. A thread's
 * claims are therefore its dishes' journey beats: a dated, placed,
 * sourced chapter. A claim with no source is still shown, marked "No
 * source attached yet", and its label drops a level
 * (`beatEvidenceLabel`).
 */
export interface ThreadClaim {
  id: string;
  sequence: number;
  /** The chapter's own title, falling back to its label. */
  title: string;
  /** The chapter's explanation. */
  label: string;
  dateLabel: string | null;
  yearApprox: number | null;
  placeName: string;
  lat: number | null;
  lng: number | null;
  confidence: LineageConfidence;
  evidenceKind: string | null;
  locator: string | null;
  authors: string | null;
  scopeNote: string | null;
  regions: string[];
  dish: {
    slug: string;
    canonicalName: string;
  };
  /** The source that makes the claim a claim. Null means none yet. */
  source: {
    /** The source's id — the link to /sources/<id>, Journey 4's last leg. */
    id: string;
    title: string;
    url: string | null;
    sourceType: string;
    reliability: string | null;
    citationText: string | null;
  } | null;
}

export interface LineageDishGroup {
  title: string;
  note: string;
  dishes: LineageDishInGroup[];
}

export interface LineageDetailResponse {
  lineage: LineageSummary;
  longDescription: string | null;
  groupedDishes: LineageDishGroup[];
  /** WP-C4: the claims that make Journey 4 walkable. */
  claims: ThreadClaim[];
}
