/**
 * THE DIFFUSION GRAPH'S TYPES.
 *
 * These mirror `apps/web/scripts/generate-diffusion-graph.mjs` exactly.
 * The generator writes the JSON and this file says what is in it; when
 * one changes and the other does not, the typecheck says so.
 *
 * WHY A SEPARATE FILE AND NOT THE GENERATOR'S
 * --------------------------------------------
 * The generator is a `.mjs` build script -- plain JavaScript, so it
 * runs under `node` without a build step. The web app is TypeScript.
 * The types therefore live here, on this side of the wall, and the
 * generator's output is checked against them by
 * `test-diffusion-graph.mjs`, which reads the generated JSON and
 * asserts the shape. A generator that quietly changed a field name
 * would otherwise be caught by nothing until a page rendered wrong.
 */

export interface DiffusionEra {
  id: string;
  label: string;
}

export interface DiffusionSource {
  title: string | null;
  url: string | null;
  class: string | null;
}

/**
 * A journey beat: one dated (or undated) place in a dish's history.
 */
export interface DiffusionBeat {
  id: string;
  /** The dish the beat belongs to. */
  dish: string;
  /** The dish's display name. */
  dishName: string;
  /** The beat's position in the dish's journey. */
  seq: number;
  /** The place, as the record names it. */
  place: string | null;
  lat: number | null;
  lng: number | null;
  /** The country the point lies in. The /atlas page adds it at build time. */
  countryIso?: string | null;
  /** The anchor year. NOT always a fact about that year -- see `precision`. */
  year: number | null;
  /**
   * The era the beat falls in, or null when it cannot be placed.
   *
   * This is the FIRST of `eras`. A beat whose period straddles an era
   * boundary -- a decade anchored at 1950 is the 1950s, and the
   * 1950s sit ON the boundary -- is in BOTH eras, and `eras` holds
   * them all. Read `eras`, not `era`, when you need to know every
   * era a beat belongs to.
   */
  era: string | null;
  /**
   * Every era the beat is in. Empty when the beat has no date and
   * therefore cannot be placed in one.
   *
   * A beat in more than one era is one whose period straddles a
   * boundary -- putting it in a single era would claim more than the
   * record says.
   */
  eras: string[];
  /** `exact` | `decade` | `century` | `range` | null. */
  precision: string | null;
  /** The record's own date wording. */
  dateLabel: string | null;
  /** The kind of evidence: `primary_record`, `archival_record`, ... */
  evidence: string | null;
  /** The editor's word: `documented`, `likely`, `possible`, `parallel`. */
  confidence: string | null;
  /** What the place is to the dish: `attestation`, `circulation`, ... */
  role: string | null;
  label: string | null;
  title: string | null;
  locator: string | null;
  sourceTitle: string | null;
  sourceUrl: string | null;
  sourceClass: string | null;
  /** Whether the beat has coordinates and can be drawn. */
  plotted: boolean;
}

/**
 * An evidenced movement between two beats of the SAME dish.
 *
 * There is no cross-dish edge, and that is deliberate: a movement
 * row is a claim about one dish's history, and two dishes sharing an
 * ingredient is not a claim about either of them.
 */
export interface DiffusionEdge {
  id: string;
  dish: string;
  from: string;
  to: string;
  label: string | null;
  confidence: string | null;
  sourceTitle: string | null;
  sourceUrl: string | null;
  /**
   * The source class of the movement's own source (S1..S7).
   *
   * The API does not send this on a movement, so the generator
   * recovers it from the beats' sources by id. It is `null` when it
   * cannot be recovered -- and a movement whose class cannot be
   * checked is NOT drawn.
   */
  sourceClass: string | null;
  /**
   * Whether this movement is drawn as an arc: it must be citable AND
   * both of its endpoints must have coordinates.
   */
  plotted: boolean;
}

/**
 * A dish with a journey.
 */
export interface DiffusionNode {
  slug: string;
  name: string;
  cover: string | null;
  /** The ingredient categories evidenced for this dish. */
  categories: string[];
  beats: number;
  plottedBeats: number;
  /** Whether it is one of the five flagship dishes. */
  flagged: boolean;
  lat: number | null;
  lng: number | null;
}

export interface DiffusionCounts {
  dishes: number;
  beats: number;
  /**
   * The evidenced MOVEMENTS: every `dish_journey_movements` row the
   * graph carries, whether or not it can be drawn.
   */
  edges: number;
  /**
   * The evidenced movements that are actually DRAWN as arcs -- the
   * ones whose two ends both have coordinates.
   *
   * `plottedEdges` is never greater than `edges`. The difference is
   * the number of movements that are listed and citable but have no
   * arc, because one of their ends has no coordinates.
   */
  plottedEdges: number;
  undatedBeats: number;
  unplacedBeats: number;
  /**
   * The beats whose period STRADDLES an era boundary -- a decade
   * anchored at 1950 is the 1950s, and the 1950s sit on the
   * boundary.
   *
   * A straddling beat is counted in EACH era it touches, so the era
   * counts sum to more than the beat count. This is the count that
   * makes the difference explainable rather than mysterious.
   */
  straddlingBeats: number;
  hiddenBeats: number;
  eras: Record<string, number>;
  categories: Record<string, number>;
  evidence: Record<string, number>;
  precision: Record<string, number>;
  confidence: Record<string, number>;
}

export interface DiffusionGraph {
  generatedBy: string;
  source: string | null;
  eras: DiffusionEra[];
  nodes: DiffusionNode[];
  beats: DiffusionBeat[];
  edges: DiffusionEdge[];
  counts: DiffusionCounts;
}
