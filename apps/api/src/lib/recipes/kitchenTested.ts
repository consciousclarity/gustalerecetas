// Recipe style v3, decision D7 (2026-12-16): a Gustale recipe is built
// from several sources and published before anyone has cooked it, and the
// page says so. Only a person who cooked the exact recipe can change that,
// by recording it in `recipes.recipe_layout.kitchen_tested`.

/**
 * The kitchen-testing status from `recipe_layout.kitchen_tested`.
 *
 * "cooked" only when the record says so AND names when; everything
 * else is "not_cooked". The cook's name is not sent to the page.
 */
export function readKitchenTested(value: unknown): {
  status: "cooked" | "not_cooked";
  cookedOn: string | null;
} {
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (
      v.status === "cooked" &&
      typeof v.cooked_on === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(v.cooked_on) &&
      typeof v.cooked_by === "string" &&
      v.cooked_by.trim() !== ""
    ) {
      return { status: "cooked", cookedOn: v.cooked_on };
    }
  }
  return { status: "not_cooked", cookedOn: null };
}
