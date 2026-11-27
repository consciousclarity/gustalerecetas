import type { DishMediaAttachment } from "../types/dish";
import { isArchivalMedia } from "./archivalMedia.ts";

/**
 * Media item shown in the full-bleed dish hero.
 * Prefer an explicit cover; otherwise the first item by position.
 * Callers that render a secondary gallery must exclude this item by mediaId.
 *
 * AN ARCHIVAL SCAN IS NEVER A COVER.
 *
 * The hero is a 4:3 frame with `object-fit: cover`, which CROPS whatever it
 * is given. An archival scan is shown unmodified or not at all — cropping one
 * would be an undeclared transformation and would break its licence. So a
 * scan is skipped when the hero is chosen, even if it is the only item.
 *
 * The attachment route refuses `role: "cover"` for a scan; this is the other
 * half of that rule, because a scan attached as `gallery` would otherwise be
 * promoted to the cover by the "no explicit cover" fallback — which is how
 * the crop happened even though every attachment said "gallery".
 */
export function selectDishHeroMedia(
  media: DishMediaAttachment[],
): DishMediaAttachment | null {
  // A scan is EXCLUDED ENTIRELY, including when it is the explicit cover.
  //
  // The explicit cover used to be returned before the archival check, so a
  // row attached as `role: "cover"` before the attach guard existed would
  // still be served as the hero -- and the hero crops. The exclusion is
  // applied to the whole list, so there is exactly one rule and no way to
  // reach the hero with a scan.
  //
  // The database trigger on media_attachments refuses a scan being attached
  // as a cover, so this cannot happen for a row written after migration
  // 0072. It stays as the reader-side half of the rule, for rows that
  // predate the trigger.
  const ordinary = media.filter((m) => !isArchivalMedia(m));
  if (ordinary.length === 0) return null;

  const explicitCover = ordinary.find((m) => m.role === "cover");
  if (explicitCover) return explicitCover;
  return [...ordinary].sort((a, b) => a.position - b.position)[0] ?? null;
}
