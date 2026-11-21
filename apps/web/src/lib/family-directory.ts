/**
 * The families directory: which dishes are in which family.
 *
 * WHY THIS IS ITS OWN MODULE
 *
 * `browse.ts` imports `./api`, which reads `import.meta.env` -- an
 * Astro/Vite virtual that plain Node cannot resolve. So a test file
 * could not import `browse.ts` under the repo's own test runner
 * (`node --test --experimental-strip-types`). Everything in here is
 * pure: no fetch, no `import.meta`, no browser. That makes the rule
 * below directly testable, which matters because the rule has a
 * history of being wrong.
 *
 * D21-6: "Other" IS NOT A FAMILY.
 *
 * The directory used to bucket every dish by
 *
 *     const key = d.familySlug ?? "other";
 *
 * and that `??` MANUFACTURED a family. "other" is not a row in
 * `dish_families`, so the build never emitted a `/family/other/`
 * page -- but the directory published a card linking to it anyway.
 * The link was live on gustale.com and it returned 404.
 *
 * MEASURED ON LIVE, 2026-11-22:
 *
 *   live /families    84 cards, of which exactly ONE was dead:
 *                     `/family/other/` -> 404. The other 83 all
 *                     resolve 200. It was the only dead link of 84.
 *   live /api/dishes  1,474 published dishes:
 *                       849 with familySlug = null
 *                         0 with familySlug = "other"  <- the slug
 *                           only ever came from the `??`
 *                        83 distinct real families
 *   the "Other" card  849 dishes -- 57.6% of the catalogue, behind a
 *                     URL that does not exist
 *
 * It also made the family COUNT wrong, which is the other half of
 * D21-6 ("the family count is one number from one query"). The API's
 * `/api/atlas/counts` says 123 families while `/families` listed 84.
 *
 * The 849 dishes are not a data bug. They are editorial work (WP-R):
 * 820 carry only an UNLISTED family and 29 carry no family row at
 * all -- exactly as measured in the API's own comment in
 * `apps/api/src/routes/dishes.ts`. Classifying them needs the owner's
 * `approved-live`. Until then the honest public answer is that they
 * are unclassified, so they appear in no family list.
 */

/** The slice of a dish the family directory needs. */
export interface FamilyDish {
  canonicalName?: string | null;
  familySlug?: string | null;
  familyName?: string | null;
  originName?: string | null;
}

export interface FamilyEntry {
  slug: string;
  name: string;
  count: number;
  dishNames: string[];
  sampleOrigins: string[];
}

const FAMILY_LABELS: Record<string, string> = {
  "noodle-soup": "Noodle soups",
  soup: "Soups",
  stew: "Stews & braises",
  curry: "Curries",
  pasta: "Pasta",
  bread: "Breads",
  dumpling: "Dumplings",
  "rice-dish": "Rice dishes",
  "fried-rice": "Fried rice",
  kebab: "Grilled & skewered",
  salad: "Salads",
  pancake: "Flatbreads & griddled",
  casserole: "Casseroles & baked",
  sandwich: "Sandwiches",
  appetizer: "Appetizers",
  "main-course": "Main courses",
  side: "Side dishes",
  dessert: "Desserts",
  sauce: "Sauces & condiments",
  moussaka: "Moussaka",
  "stir-fry": "Stir-fries",
  "street-snack": "Street snacks",
  fermented: "Fermented",
  "egg-dishes": "Egg dishes",
};

export function familyLabel(slug: string): string {
  return (
    FAMILY_LABELS[slug] ??
    slug
      .split("-")
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(" ")
  );
}

/**
 * The slug a dish belongs to, or null when it has no family.
 *
 * "other" is rejected as well as null: it is not in the family
 * vocabulary, so a dish carrying it must not become a family entry
 * either. If the owner ever creates a real "other" family row, this
 * is the line that must change.
 */
export function familySlugFor(dish: FamilyDish): string | null {
  const slug = dish.familySlug;
  if (!slug || slug === "other") return null;
  return slug;
}

export function buildFamilyDirectory(
  dishes: readonly FamilyDish[],
): FamilyEntry[] {
  const groups = new Map<string, FamilyDish[]>();
  for (const d of dishes) {
    const key = familySlugFor(d);
    if (key === null) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(d);
  }
  return [...groups.entries()]
    .map(([slug, list]) => {
      const origins = [
        ...new Set(
          list.map((d) => d.originName).filter((x): x is string => Boolean(x)),
        ),
      ];
      return {
        slug,
        name: list[0]?.familyName || familyLabel(slug),
        count: list.length,
        dishNames: list
          .map((d) => d.canonicalName)
          .filter((x): x is string => Boolean(x))
          .slice(0, 8),
        sampleOrigins: origins.slice(0, 4),
      };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
