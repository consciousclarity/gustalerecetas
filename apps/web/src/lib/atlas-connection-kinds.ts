/**
 * THE ATLAS'S CONNECTION KINDS — the three the reader is taught, and the
 * count of each that the legend shows.
 *
 * WHY THIS MODULE EXISTS
 * ----------------------
 * The atlas's legend used to teach FOUR kinds — "Same family",
 * "Resemblance", "Descent", "Migration" — from
 * `relationship-grammar.ts`. The blueprint's D21 says the site teaches
 * THREE kinds, and the same three the home page and the evidence page
 * already teach:
 *
 *   Associated with — a dish is part of food life somewhere.
 *   Resembles       — two things look or taste alike. NEVER descent.
 *   Influenced      — one thing influenced another. Directional, and it
 *                     needs a source that states the transmission.
 *
 * So the legend and the filter rail were speaking a different language
 * from the rest of the site, and a reader who had read the home page's
 * key met a second, contradictory vocabulary on the atlas.
 *
 * THE FOURTH KIND WAS DROPPED, NOT RENAMED
 * ----------------------------------------
 * "Same family" is CLASSIFICATION, not a relationship between two
 * dishes: it says which tradition a dish belongs to. The blueprint
 * dropped it as a connection kind for exactly that reason, and
 * `atlas-filters.ts` already refuses to DRAW it — `?kinds=family` on
 * the URL cannot bring it back to the map.
 *
 * But the legend still LISTED it. That was the bug: a legend entry
 * that promises a line the map will never draw is worse than no entry
 * at all, because it teaches the reader a kind that does not exist.
 *
 * The counts moved too. Of the 82 live connections, 47 were family
 * rows. The honest number of connections is 35, and the legend now
 * says 35.
 *
 * WHY THE DRAWING GRAMMAR STAYS FOUR
 * ----------------------------------
 * `relationship-grammar.ts` still has four groups, and that is
 * CORRECT: it is the DRAWING layer, and the drawing layer needs a
 * finer distinction than the label layer.
 *
 * "Descent" (one dish came from the other) and "Migration" (one dish
 * travelled to another place) are both INFLUENCES, so both are taught
 * as "Influenced" — but they are drawn differently, because they are
 * different assertions, and a reader who cannot tell them apart will
 * over-read one of them. Descent is a long-dashed arrow; migration is
 * a dotted arrow.
 *
 * So the two layers are kept apart on purpose:
 *
 *   `relationship-grammar.ts`     — HOW an edge is drawn.
 *   `atlas-connection-kinds.ts`    — WHAT the edge is called.
 *
 * `relationshipKindFor()` throws on an unclassified type, which is the
 * behaviour the drawing layer needs: an edge nobody explained is an
 * unreadable edge. This module must NOT throw — a type that is not
 * classified is simply not counted, because a legend that invents a
 * group for it would claim a number it was never told.
 */

import {
  type PublicRelationshipKind,
  publicRelationshipKind,
} from "./public-relationship.ts";
import {
  RELATIONSHIP_KINDS,
  type RelationshipKind,
  relationshipKindFor,
} from "./relationship-grammar.ts";

/**
 * The kinds the atlas's legend and filter rail teach, in teaching
 * order.
 *
 * This is the SAME list, in the SAME order, as `RelationshipKey`'s
 * `PUBLIC_RELATIONSHIP_ORDER` — the home page and the evidence page
 * already teach these three in this order, and the atlas must not
 * teach them in another order.
 *
 * "Associated with" IS in the list, and it is also the one kind the
 * atlas draws NOTHING for.
 *
 * That is not an oversight. "Associated with" is the family's public
 * name, and the atlas's map does not draw family edges — the
 * blueprint dropped them, and `atlas-filters.ts` refuses to draw them
 * whatever the URL asks for. So on the atlas the kind has no lines.
 *
 * Two things follow, and both are deliberate:
 *
 *   1. The legend does NOT show a count for a kind with no lines. A
 *      count of 0 next to "Associated with" would be a legend entry
 *      promising something the map does not draw.
 *   2. The rail's checkbox for it IS shown, because "Associated with"
 *      is a real relationship a reader can ask about, and the rail's
 *      job is to let them choose. It simply draws nothing today, and
 *      the rail says so.
 *
 * The kinds that are DRAWN are the ones with a count. See
 * `drawnAtlasConnectionKinds`.
 */
export const ATLAS_CONNECTION_KINDS: PublicRelationshipKind[] = [
  "associated",
  "resembles",
  "influenced",
];

/**
 * The kinds the atlas's map actually draws, in teaching order.
 *
 * This is the list the LEGEND uses. The legend is the map's key, so it
 * teaches the kinds the map draws — a kind with no lines is not in a
 * key.
 *
 * "Associated with" is not here, because the atlas draws no family
 * edges. On the live data that is the difference between a legend
 * claiming 82 connections and one claiming the 35 the map can show.
 */
export function drawnAtlasConnectionKinds(
  byRelationship: Record<string, number> | undefined,
): PublicRelationshipKind[] {
  const counts = countAtlasConnectionKinds(byRelationship);
  return ATLAS_CONNECTION_KINDS.filter((kind) => (counts.get(kind) ?? 0) > 0);
}

/**
 * The plain name of each kind, as the legend shows it.
 *
 * These strings are the site-wide vocabulary. They are written out
 * here rather than imported from `RelationshipKey.tsx` because that
 * file is a React COMPONENT and this one is a library module — and a
 * library module must not import a component. `public-relationship.ts`
 * owns the rule; this file owns the wording of the legend.
 *
 * The test `atlas-connection-kinds.test.ts` asserts that these labels
 * are the same strings `RelationshipKey` renders, so the two can never
 * drift apart silently.
 */
export const ATLAS_CONNECTION_KIND_LABELS: Record<
  PublicRelationshipKind,
  string
> = {
  associated: "Associated with",
  resembles: "Resembles",
  influenced: "Influenced",
};

/**
 * One sentence: what a line of this kind asserts.
 *
 * The wording is the blueprint's, and it is deliberately careful about
 * the two claims that are easy to over-read:
 *
 *   - "Associated with" does NOT say the dish was invented there.
 *   - "Resembles" says nothing about history.
 */
export const ATLAS_CONNECTION_KIND_MEANINGS: Record<
  PublicRelationshipKind,
  string
> = {
  associated:
    "These two are part of food life together — the same tradition, the same food world. It does not say the tradition travelled, or that either dish was invented there.",
  resembles:
    "These two look or taste alike — in form, serving, technique or ingredient. It says nothing about history, and a resemblance never becomes an arrow.",
  influenced:
    "One of these influenced the other. The direction is part of the claim, and it needs a source that states the transmission.",
};

/**
 * The relation types the atlas NEVER counts as connections.
 *
 * `family` is in here, and this is the whole point of the module.
 *
 * A family row says which tradition a dish belongs to. The blueprint
 * dropped it as a connection kind for that reason, and the map's
 * drawing layer already refuses to draw it — `atlas-filters.ts` keeps
 * `family` out of the enabled set whatever the URL asks for.
 *
 * So a legend entry for families would promise a line the map never
 * draws, and a count of 47 next to it would be a number the reader
 * could never see on the map. Worse: of the 82 live connections, 47
 * are family rows, so a legend that counted them would claim 82
 * connections when the map draws 35.
 *
 * The honest number of connections is the one the legend's own list
 * reaches. That is 35 on the live data.
 */
export const NEVER_COUNTED_RELATION_TYPES: readonly string[] = ["family"];

/**
 * The count of each kind, summed over the relation types in it.
 *
 * The counts come from the API's `byRelationship` breakdown, so the
 * legend never claims a number it has not been told.
 *
 * A relation type that is not classified — or that classifies as
 * `null`, which is what `connection_proposed` does — is NOT counted.
 * That is the safe answer: a legend entry that claimed a count the
 * data never gave would be a number the reader could not check.
 *
 * A relation type the atlas never DRAWS is not counted either, even
 * when it classifies as a kind. See
 * `NEVER_COUNTED_RELATION_TYPES`.
 */
export function countAtlasConnectionKinds(
  byRelationship: Record<string, number> | undefined,
): Map<PublicRelationshipKind, number> {
  const counts = new Map<PublicRelationshipKind, number>();
  for (const kind of ATLAS_CONNECTION_KINDS) {
    counts.set(kind, 0);
  }
  if (!byRelationship) return counts;

  for (const [relationType, count] of Object.entries(byRelationship)) {
    const kind = publicRelationshipKind(relationType);
    // `null` = not classified, or a proposed connection whose direction
    // is not established. Not counted, and not invented.
    if (!kind) continue;
    // A type the map never draws is not a connection the reader can
    // see, so it is not counted. Otherwise the legend would name a
    // number the map does not show.
    if (NEVER_COUNTED_RELATION_TYPES.includes(relationType)) continue;
    counts.set(kind, (counts.get(kind) ?? 0) + count);
  }
  return counts;
}

/**
 * The total number of connections the legend is talking about.
 *
 * This is the sum over the KINDS, not the sum over the relation
 * types. It is smaller than the API's `count`, because family rows are
 * not connections the reader is taught — and the legend's "Show all N
 * connections" must agree with the legend's own list, or the number
 * refers to something the legend does not show.
 */
export function totalAtlasConnections(
  byRelationship: Record<string, number> | undefined,
): number {
  const counts = countAtlasConnectionKinds(byRelationship);
  let total = 0;
  for (const count of counts.values()) total += count;
  return total;
}

/**
 * The relation types the atlas knows about.
 *
 * These are the slugs the grammar classifies. The list is a literal so
 * this module does not depend on live data to know its own vocabulary,
 * and so a missing type is a change to this file rather than a silent
 * difference between the legend and the map.
 */
export const KNOWN_RELATION_TYPES: readonly string[] = [
  "family",
  "similar_form",
  "similar_technique",
  "similar-serving",
  "similar_serving",
  "shared-ingredient",
  "shared_ingredient",
  "often_compared_with",
  "regional-cousin",
  "shared-method",
  "ancestor",
  "developed_from",
  "adapted_from",
  "influenced_by",
  "diaspora",
  "regional_variant_of",
];

/**
 * The drawing groups a public kind covers.
 *
 * The map DRAWS four groups — family, likeness, descent, migration —
 * and the legend TEACHES three kinds. This is the mapping between
 * them, and it is the reason the two layers are kept apart.
 *
 * "Influenced" covers BOTH descent and migration. They are different
 * assertions — one dish came from the other, or one dish travelled to
 * another place — and they are drawn differently for that reason. But
 * a reader who has read the key knows three kinds, and a kind that
 * silently owned two different line patterns would be a kind the
 * legend could not honestly draw.
 *
 * So the reader is taught "Influenced", the map draws descent one way
 * and migration another, and both switch together when the reader
 * switches "Influenced" off.
 *
 * The mapping is DERIVED from the vocabulary, not hand-written: for
 * each relation type, the public kind comes from
 * `publicRelationshipKind()` and the drawing group comes from
 * `relationshipKindFor()`. A relation type nobody classified is
 * simply not in any group — which is the safe answer, because an
 * unclassified edge must never join a kind by accident.
 */
export function drawingGroupsForKind(
  kind: PublicRelationshipKind,
): RelationshipKind[] {
  const groups = new Set<RelationshipKind>();
  for (const relationType of KNOWN_RELATION_TYPES) {
    if (publicRelationshipKind(relationType) !== kind) continue;
    // A relation type the map never draws is not in a drawing group.
    // `family` is the one: the atlas refuses to draw it, so the
    // legend must not offer a switch that would put it back. The
    // legend's "Associated with" row therefore has no lines, and the
    // map's filter — not the legend — is what keeps it that way.
    if (NEVER_COUNTED_RELATION_TYPES.includes(relationType)) continue;
    try {
      groups.add(relationshipKindFor(relationType));
    } catch {
      // A type the grammar does not know is not drawable, so it is not
      // in a drawing group. It is still counted by its public kind.
    }
  }
  return [...groups];
}

/**
 * The drawing groups a kind covers, in the grammar's own order.
 *
 * The order is the grammar's, so the first group of a kind is the
 * same group every time — which matters, because the legend's line
 * sample and marker show that first group.
 */
export function orderedDrawingGroupsForKind(
  kind: PublicRelationshipKind,
): RelationshipKind[] {
  const groups = new Set(drawingGroupsForKind(kind));
  return RELATIONSHIP_KINDS.filter((g) => groups.has(g));
}
