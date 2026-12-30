/**
 * Does a built page show the database's own notes to a reader?
 *
 * The legacy import wrote a note into every association it made:
 *
 *   "Migrated from the legacy origin_geo_id. ... DISCOVERY DATA, not a
 *    reviewed historical claim. It is not promoted to historical_emergence
 *    because no qualifying source supports that specific claim. The
 *    original value is preserved in legacy_value."
 *
 * That note was once printed on the public page. validate-build.mjs stops
 * a build that contains any of the words below.
 *
 * `historical_emergence` IS ALSO A VALUE
 * --------------------------------------
 * It is one of the six relationship types of a place, like
 * `established_tradition`. The props of an island carry it as
 *
 *   &quot;relationship&quot;:[0,&quot;historical_emergence&quot;]
 *
 * and the page shows its label instead. No dish had that type until
 * gus-276 (2026-12-30) gave it to tarte Tatin, with a source. The check
 * then read the value as a leaked note and stopped every rebuild of the
 * site. So this one spelling, the value of the key `relationship`, is taken
 * out before the page is searched. Everywhere else the word is still a leak.
 */
export const FORBIDDEN_INTERNAL_TERMS = [
  "origin_geo_id",
  "historical_emergence",
  "legacy_value",
  "dish_cuisines",
  "DISCOVERY DATA",
  "legacy_origin_geo_id",
  "legacy_dish_cuisines",
];

const RELATIONSHIP_VALUE =
  /&quot;relationship&quot;:\[0,&quot;historical_emergence&quot;\]/g;

/**
 * The first forbidden term in a page, or null.
 * @param {string} html
 * @returns {string | null}
 */
export function internalLeakIn(html) {
  const rest = html.replace(RELATIONSHIP_VALUE, "");
  return FORBIDDEN_INTERNAL_TERMS.find((term) => rest.includes(term)) ?? null;
}
