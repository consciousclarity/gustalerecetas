/**
 * THE DEPTH TIER RULE — what a reader is told about a claim's strength.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * The site has ONE public evidence vocabulary (see
 * `apps/web/src/lib/evidenceLabel.ts`): Documented, Likely, Disputed,
 * Unverified. That mapper works from a stored `confidence` field, and it
 * maps `documented` straight to Documented.
 *
 * For the depth tables that is wrong, and it is wrong in the direction
 * that matters. The house's own definition of Documented is "at least one
 * primary or scholarly source states it, and the excerpt has been
 * checked". A stored `confidence = 'documented'` is the EDITOR'S WORD
 * for that. It is not a fact the reader can check, and on the depth
 * pilot it was the editor's word for something the source did not say.
 *
 * The owner's rule, stated on 2026-11-30:
 *
 *     "Documented only with S1/S2."
 *
 * So the badge is COMPUTED from the SOURCE CLASS, not read from a
 * column. The source class is a fact about the source, stored in
 * `sources.source_class`, and it is the same fact the research sheet
 * recorded. A reader asking "why is this Likely?" gets an answer that
 * points at the source rather than at the editor.
 *
 * THE RULE, IN FULL
 * -----------------
 *   - a claim whose source is S1 or S2      -> Documented
 *   - a claim whose source is S3, S4 or S5   -> Likely
 *   - a claim whose source is S6 or S7      -> Unverified
 *   - a claim whose source class is missing -> Unverified
 *
 * S6 is Wikipedia, Wikidata and reference works; S7 is the
 * lowest-confidence lane. The research rules say S6 is for DISCOVERY
 * only -- "a reference work is not a source" -- so a claim resting on
 * one is not Likely, it is Unverified.
 *
 * WHY DISPUTED IS NOT HERE
 * ------------------------
 * Disputed is a fact about the SOURCES CONFLICTING, not about their
 * tier, and the depth tables carry it in their own column
 * (`dish_journey_stories.status = 'disputed'`). The caller passes it
 * in, and a dispute wins over the tier -- exactly as the house mapper
 * does. This module does not second-guess it.
 *
 * WHY THE TIER IS STORED ANYWAY
 * ------------------------------
 * `dish_venues.confidence` and `dish_culture_items.confidence` hold the
 * tier the editor assigned. They are the tier this function computes,
 * written down at migration time so the data carries its own
 * justification. The reader uses the COMPUTED value; the stored value
 * is what the migration's proofs check, and the mismatch between the two
 * is a data defect worth catching.
 */

/** The public labels. The same four the house uses, no more. */
export type DepthEvidenceLabel =
  | "documented"
  | "likely"
  | "disputed"
  | "unverified";

/** The four labels, as a reader sees them. */
export const DEPTH_EVIDENCE_LABELS: Record<DepthEvidenceLabel, string> = {
  documented: "Documented",
  likely: "Likely",
  disputed: "Disputed",
  unverified: "Unverified",
};

/**
 * The source classes that count as primary or scholarly.
 *
 * S1 is a primary source (an archival document, a contemporary
 * newspaper, a first-hand record). S2 is a scholarly source (an
 * academic work). Between them they are what the house means by
 * "a primary or scholarly source".
 */
export const DOCUMENTED_SOURCE_CLASSES: readonly string[] = ["S1", "S2"];

/**
 * The source classes that are reputable secondary sources.
 *
 * S3 is an institutional or professional body (a cooking association, a
 * museum); S4 is established press; S5 is a specialist trade or
 * academic-adjacent publication. These agree and none contradicts, which
 * is the house's definition of Likely.
 */
export const LIKELY_SOURCE_CLASSES: readonly string[] = ["S3", "S4", "S5"];

/**
 * The source classes that are NOT a source.
 *
 * S6 is Wikipedia, Wikidata and other reference works; the research
 * rules say they are for discovery only. S7 is the lowest lane. A claim
 * resting on one of these is Unverified: it has not been checked
 * against anything, and S6 is explicitly not evidence.
 */
export const UNVERIFIED_SOURCE_CLASSES: readonly string[] = ["S6", "S7"];

/** What the reader is told. */
export interface DepthTierInput {
  /**
   * The source's class: S1..S7.
   *
   * Null or unknown means the source has not been classified, and an
   * unclassified source cannot support a Documented claim.
   */
  sourceClass?: string | null;
  /**
   * Whether the sources conflict.
   *
   * A dispute wins over the tier: if credible sources contradict each
   * other the claim is Disputed whatever their class, and no winner is
   * picked.
   */
  disputed?: boolean | null;
}

/**
 * The label for a claim, given its source class.
 *
 * This is a PURE function. Every rule is a table lookup, so the whole
 * policy can be read in one screen and a test can assert every cell of
 * it.
 */
export function depthEvidenceLabel(input: DepthTierInput): DepthEvidenceLabel {
  // A dispute wins over everything else.
  if (input.disputed === true) {
    return "disputed";
  }

  const cls = (input.sourceClass ?? "").trim().toUpperCase();

  if (DOCUMENTED_SOURCE_CLASSES.includes(cls)) {
    return "documented";
  }
  if (LIKELY_SOURCE_CLASSES.includes(cls)) {
    return "likely";
  }
  // S6, S7, an unknown class, and a missing class all land here.
  return "unverified";
}

/**
 * The badge TEXT for a claim.
 */
export function depthEvidenceLabelText(
  input: DepthTierInput,
): string {
  return DEPTH_EVIDENCE_LABELS[depthEvidenceLabel(input)];
}

/**
 * The badge CSS class, so the web side uses the house vocabulary.
 */
export function depthEvidenceLabelClass(
  input: DepthTierInput,
): string {
  return `evidence-label--${depthEvidenceLabel(input)}`;
}

/**
 * Whether a source class may carry a Documented claim.
 *
 * The migration's proofs use this to check every row against the rule,
 * and the reader's own guard uses it to refuse a Documented badge that
 * the tier does not support.
 */
export function sourceClassCanDocument(sourceClass: string | null): boolean {
  const cls = (sourceClass ?? "").trim().toUpperCase();
  return DOCUMENTED_SOURCE_CLASSES.includes(cls);
}

/**
 * The tier the editor may store for a row with this source class.
 *
 * The stored `confidence` and the computed label must agree. Where they
 * do not, the STORED value is the defect -- it is the editor's word,
 * and the rule is the source class.
 */
export function expectedStoredConfidence(
  sourceClass: string | null,
): "documented" | "likely" | "unverified" {
  const cls = (sourceClass ?? "").trim().toUpperCase();
  if (DOCUMENTED_SOURCE_CLASSES.includes(cls)) return "documented";
  if (LIKELY_SOURCE_CLASSES.includes(cls)) return "likely";
  return "unverified";
}
