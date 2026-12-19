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

/**
 * WHERE A STEP'S POINT IS, OR WHY IT IS NOT THERE.
 *
 * `located` -- the dish carries a coordinate, so the step is a point
 * on the map.
 * `named_only` -- the record NAMES a place but carries no coordinate
 * for it. The step is a place in words and not a point on the map.
 * `unknown` -- the record carries neither.
 *
 * The distinction matters because a place NAME is not proof of a
 * point, and a page that draws a mark it had to guess at would be
 * overstating the record.
 */
export type ThreadLocationStatus = "located" | "named_only" | "unknown";

/**
 * ONE STEP OF THE STORY: A PLACE IN THE THREAD.
 *
 * The steps are the thread's DISHES -- one per dish, in the
 * editorial order -- and NOT the claims. A claim is a dated, sourced
 * chapter, and a dish can have six of them or none at all. The story
 * walks the PLACES.
 */
export interface ThreadStep {
  /** 1-based, and the number the reader sees on the map. */
  number: number;
  id: string;
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  /** The place's NAME. Not proof that a point exists. */
  originName: string | null;
  lat: number | null;
  lng: number | null;
  locationStatus: ThreadLocationStatus;
  role: LineageRole;
  explanation: string | null;
  changedElements: string[];
  confidenceLevel: LineageConfidence;
  relation: ThreadRelation;
}

/**
 * THE LINE BETWEEN TWO NEIGHBOURING STEPS.
 *
 * `recorded` -- a sourced relation runs between these two dishes, so
 * the map draws a line and the text says what it is.
 *
 * `no_recorded_movement` -- WE HAVE NO RECORDED MOVEMENT between
 * them. That is not a claim that nothing happened: it is the honest
 * statement that the record does not carry one, and the page says
 * exactly that.
 */
export type ThreadConnectionStatus = "recorded" | "no_recorded_movement";

export interface ThreadMovement {
  id: string;
  relationship: string;
  relationshipName: string;
  reason: string | null;
  strength: number;
  /** True when the line may carry an arrow. */
  directed: boolean;
  /** Which way the arrow points: "forward" or "backward". */
  direction: "forward" | "backward";
}

export interface ThreadConnection {
  fromNumber: number;
  toNumber: number;
  status: ThreadConnectionStatus;
  /**
   * True when the two steps are NEIGHBOURS in the story's order.
   *
   * The neighbours always have an entry, whatever the record says, so
   * the page can say for each step the reader walks past whether
   * anything is recorded between it and the next one.
   */
  adjacent: boolean;
  movement: ThreadMovement | null;
}

export interface LineageDetailResponse {
  lineage: LineageSummary;
  longDescription: string | null;
  groupedDishes: LineageDishGroup[];
  /** WP-C4: the claims that make Journey 4 walkable. */
  claims: ThreadClaim[];
  /** WP-V4 Step 4: the path the reader walks -- one place per dish. */
  steps: ThreadStep[];
  /** WP-V4 Step 4: whether a recorded movement links each neighbouring pair. */
  connections: ThreadConnection[];
}
