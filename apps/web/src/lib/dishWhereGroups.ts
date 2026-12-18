/**
 * Where the place groups come from (docs/design/DISH-PAGE.md §4.5).
 *
 * THE THREE GROUPS
 * ----------------
 *
 * §4.5: "Groups: the dish's own → "Places of related dishes" (dashed
 * mark) → unverified legacy."
 *
 * The spec names the three groups and their ORDER. It does not say
 * which relationship type lands in which group, and that is a design
 * decision, so it is made here -- once, in one place, with the reason
 * next to it -- rather than in the component that renders the list.
 *
 * THE DISH'S OWN
 * --------------
 *
 *     historical_emergence   where the dish came into being
 *     earliest_documentation where it was first written down
 *
 * Both are claims about THIS dish and THIS dish's own record. A place
 * in this group is a place the dish's own sources put the dish.
 *
 * PLACES OF RELATED DISHES
 * ------------------------
 *
 *     established_tradition  the cuisine or tradition the dish belongs to
 *     regional_adaptation    where the dish travelled, and how it changed
 *     later_introduction     where it arrived later
 *
 * These are claims about the dish's NEIGHBOURS: the tradition it
 * belongs to, and the places it spread to. The tradition is a place
 * the dish is AT, and the adaptation is a place the dish REACHED --
 * but in both cases the place is one step removed from the dish's
 * own record, so they carry the dashed mark.
 *
 * UNVERIFIED LEGACY
 * -----------------
 *
 *     legacy_unreviewed
 *
 * The rows the legacy import carried in with no source behind them.
 * They go last and they say so.
 *
 * A KIND NOBODY CLASSIFIED
 * ------------------------
 *
 * The six types are the whole vocabulary, but a row could carry
 * something else -- and hiding an unknown kind would be hiding a
 * claim. So an unknown kind goes in the DISH'S OWN group: it is
 * treated as a claim about this dish, which is the reading that does
 * not hide it. A kind that is nobody's business does not get its own
 * group, because a group per kind would be a group per coincidence.
 */
import type { WhereGroup } from "../components/dish/DishWhere";

/** The relationship types that are claims about the dish's own record. */
const OWN_RELATIONSHIPS = new Set([
  "historical_emergence",
  "earliest_documentation",
]);

/** The relationship types that are claims about the dish's neighbours. */
const RELATED_RELATIONSHIPS = new Set([
  "established_tradition",
  "regional_adaptation",
  "later_introduction",
]);

/**
 * THE GROUP A RELATIONSHIP LANDS IN.
 *
 * `legacy_unreviewed` is the legacy group, the three neighbour kinds
 * are the related group, and everything else -- including a kind
 * nobody has classified -- is the dish's own.
 */
export function groupForRelationship(relationship: string): WhereGroup {
  if (relationship === "legacy_unreviewed") return "legacy";
  if (RELATED_RELATIONSHIPS.has(relationship)) return "related";
  // `OWN_RELATIONSHIPS` is the named set; anything else is treated as
  // the dish's own, because a claim nobody classified is still a
  // claim and hiding it would be the wrong way to deal with it.
  void OWN_RELATIONSHIPS;
  return "own";
}
