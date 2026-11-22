/**
 * The families directory must not invent a family.
 *
 * THE DEFECT THIS TEST EXISTS FOR
 *
 * `buildFamilyDirectory` bucketed every dish by
 *
 *     const key = d.familySlug ?? "other";
 *
 * The `?? "other"` manufactured a family that does not exist. "other"
 * is not a row in `dish_families`, so the build never emitted a
 * `/family/other/` page -- but the directory published a card
 * linking to it anyway. The link was live on gustale.com and it
 * returned 404.
 *
 * MEASURED ON LIVE, 2026-11-22:
 *
 *   live /families            84 cards, of which exactly ONE was dead:
 *                            `/family/other/` -> 404. The other 83
 *                            all resolve 200. It was the only dead
 *                            link among all 84.
 *   live /api/dishes          1,474 published dishes:
 *                              849 with familySlug = null
 *                                0 with familySlug = "other"   <- the
 *                                  slug only ever came from the `??`
 *                               83 distinct real families
 *   the "Other" card          849 dishes -- 57.6% of the catalogue,
 *                            behind a URL that does not exist
 *
 * WHY IT IS A BUG AND NOT A COSMETIC ONE. D21-6 says "Other" is not
 * a family: a dish with no FORM family appears in no family list. The
 * synthetic bucket also made the family COUNT wrong, which is the
 * other half of D21-6 ("one number from one query"). The API's
 * `/api/atlas/counts` says 123 families while `/families` listed 84.
 *
 * The 849 dishes are not a bug in the DATA. They are editorial work
 * (WP-R): 820 carry only an unlisted family and 29 carry no family
 * row at all, exactly as measured in the API's own comment in
 * `apps/api/src/routes/dishes.ts`. Classifying them needs the
 * owner's `approved-live`. Until then the honest public answer is
 * that they are unclassified -- so they must not appear in a family
 * list, and they must not drag a 404 into the sitemap's siblings.
 *
 * THE COMPANION HALF: the dish list's `family_slug` is already
 * filtered to `dish_families.listed = true` (migration 0058), so a
 * dish with only a placeholder family ("Dish", "Food") already comes
 * back with `familySlug = null`. This test pins the directory to
 * the SAME rule: one dish, one family, and no family means no entry.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildFamilyDirectory, type FamilyDish } from "./family-directory.ts";

function dish(
  slug: string,
  familySlug: string | null,
  familyName?: string | null,
): FamilyDish {
  return {
    canonicalName: slug,
    familySlug,
    familyName: familyName ?? null,
    originName: null,
  };
}

describe("buildFamilyDirectory", () => {
  it("does NOT create an 'other' family for dishes with no family", () => {
    const entries = buildFamilyDirectory([
      dish("moussaka-greek", "casserole", "Casserole"),
      dish("bibimbap", null),
      dish("nasi-goreng", null),
    ]);

    const slugs = entries.map((e) => e.slug);
    assert.ok(!slugs.includes("other"), "no 'other' family may be created");
    assert.deepEqual(slugs, ["casserole"]);
    assert.equal(entries[0].count, 1);
  });

  it("skips a dish whose familySlug is literally 'other'", () => {
    // Defensive: "other" is not in the family vocabulary, so even a
    // dish that somehow carried it must not become a family entry.
    const entries = buildFamilyDirectory([
      dish("mystery", "other", "Other"),
      dish("moussaka-greek", "casserole", "Casserole"),
    ]);

    assert.deepEqual(
      entries.map((e) => e.slug),
      ["casserole"],
    );
  });

  it("counts only the dishes that actually carry that family", () => {
    // The bug also corrupted the counts on the cards: the "Other" card
    // said 849 dishes, and the real families' counts were unaffected.
    const entries = buildFamilyDirectory([
      dish("a", "casserole", "Casserole"),
      dish("b", "casserole", "Casserole"),
      dish("c", "soup", "Soup"),
      dish("d", null),
      dish("e", null),
      dish("f", null),
    ]);

    const byslug = new Map(entries.map((e) => [e.slug, e.count]));
    assert.equal(byslug.get("casserole"), 2);
    assert.equal(byslug.get("soup"), 1);
    assert.equal(byslug.size, 2);
  });

  it("keeps every dish that HAS a family", () => {
    // The fix must not drop real families. 83 live families, 625
    // published dishes with a listed family.
    const entries = buildFamilyDirectory([
      dish("a", "casserole", "Casserole"),
      dish("b", "soup", "Soup"),
      dish("c", "bread", "Bread"),
    ]);

    assert.equal(entries.length, 3);
    assert.deepEqual(entries.map((e) => e.slug).sort(), [
      "bread",
      "casserole",
      "soup",
    ]);
  });

  it("returns an empty list when no dish has a family", () => {
    assert.deepEqual(
      buildFamilyDirectory([dish("a", null), dish("b", null)]),
      [],
    );
  });

  it("orders by dish count, then by name", () => {
    // The directory sorts biggest first; the sort must not change.
    const entries = buildFamilyDirectory([
      dish("a", "soup", "Soup"),
      dish("b", "casserole", "Casserole"),
      dish("c", "casserole", "Casserole"),
    ]);

    assert.deepEqual(
      entries.map((e) => e.slug),
      ["casserole", "soup"],
    );
  });
});
