/**
 * Where the place groups come from (docs/design/DISH-PAGE.md §4.5).
 *
 * EVERY ROW IS ABOUT THIS DISH. The atlas has no row for another dish's
 * places, so no group may say it has. "Places of related dishes" used to
 * stand over West Sumatra on the rendang page and over Sichuan on mapo tofu.
 *
 *   own      Where the dish is at home:
 *            historical_emergence, earliest_documentation,
 *            established_tradition
 *   related  Where it travelled (dashed mark):
 *            regional_adaptation, later_introduction
 *   legacy   Unverified: legacy_unreviewed, imported without a source
 *
 * A kind nobody classified goes to the dish's own group: hiding an unknown
 * kind would hide a claim.
 */
import type { WhereGroup } from "../components/dish/DishWhere";

/** The kinds that say the dish went somewhere from where it was at home. */
const TRAVELLED = new Set(["regional_adaptation", "later_introduction"]);

export function groupForRelationship(relationship: string): WhereGroup {
  if (relationship === "legacy_unreviewed") return "legacy";
  return TRAVELLED.has(relationship) ? "related" : "own";
}
