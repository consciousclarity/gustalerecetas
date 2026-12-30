/**
 * THE ONE PLACE A DISH STANDS FOR ON A MAP OF SEVERAL DISHES.
 *
 * A route's step and the end of a line on the atlas both need a single
 * point for a dish. The dish's stored point is mostly a capital city that
 * no source names, so the point comes from the dish's own sourced places,
 * by the same rule as its page (`stepPlace` in lib/placePins.ts).
 *
 * BUILD TIME ONLY, like placePins.ts.
 */

import { getDishAtlas } from "./api";
import { buildAbort, isApiNotFound } from "./buildFailure";
import { type DrawnPlace, stepPlace } from "./placePins";

/**
 * The place, null when the dish names none, or undefined when the dish has
 * no atlas record: then the caller keeps what it had.
 */
export async function getDishPlace(
  slug: string,
): Promise<DrawnPlace | null | undefined> {
  let atlas: Awaited<ReturnType<typeof getDishAtlas>>;
  try {
    atlas = await getDishAtlas(slug);
  } catch (err: unknown) {
    if (isApiNotFound(err)) return undefined;
    throw buildAbort(`GET /api/dishes/${slug}/atlas`, err);
  }
  const stored = atlas.legacy?.origin ?? null;
  return stepPlace(
    atlas.placesAndTraditions
      .filter((a) => a.entityKind === "place" && a.name)
      .map((a) => ({
        name: a.name as string,
        isoCode: a.isoCode ?? null,
        entityType: a.placeEntityType ?? "country",
        unverified: a.relationship === "legacy_unreviewed",
        evidence: a.evidence?.status ?? null,
      })),
    stored && {
      name: stored.name,
      isoCode: stored.isoCode,
      entityType: stored.entityType ?? "country",
    },
  );
}
