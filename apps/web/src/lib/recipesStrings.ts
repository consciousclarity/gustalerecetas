/**
 * INTERFACE STRINGS FOR THE RECIPES HUB AND RECIPE PAGE (WP-V4 Step 6).
 *
 * Every Sabi line lives here as an interface string (docs/design/SABI.md §3),
 * never stored as dish or recipe content.
 */

export const RECIPES_HUB_KICKER = "Recipes";
export const RECIPES_HUB_TITLE = "Cook it";
export const RECIPES_HUB_SABI =
  "I can't cook, I'm a bird. So every recipe says so until a person has made it and confirmed it.";

export const RECIPES_REVIEW_BADGE_UNCOOKED =
  "Not yet cooked by Gustale · needs review";
export const RECIPES_REVIEW_BADGE_COOKED_PREFIX =
  "Cooked and checked by Gustale on ";

export const RECIPES_HAVE_YOU_COOKED_TITLE = "Have you cooked one?";
export const RECIPES_HAVE_YOU_COOKED_BODY =
  "Every recipe here starts from published sources. If you make a dish and test the timings or quantities, tell us what held up and what needed adjusting.";
export const RECIPES_HAVE_YOU_COOKED_CTA = "Suggest a note or recipe →";

export const RECIPES_EMPTY_TITLE = "No recipes published yet";
export const RECIPES_EMPTY_FAILED_TITLE = "The recipe list could not be loaded";
export const RECIPES_EMPTY_BODY =
  "No recipe has passed the publishing gate yet. Every dish in the atlas is documented — what it is, where it belongs and what it is made of — while the recipes are being tested.";
export const RECIPES_EMPTY_FAILED_BODY =
  "The recipe service did not answer when this page was built, so the list below is empty because it could not be fetched — not because no recipe exists.";

export const RECIPE_NOW_LABEL = "Now";
export const RECIPE_DONE_LABEL = "Done";
export const RECIPE_SERVINGS_LABEL = "Servings";
export const RECIPE_SOURCING_HEADING = "Sourcing in";
export const RECIPE_SOURCES_HEADING = "Sources & confidence";

export const RECIPE_BEFORE_TITLE = "Before you start";
export const RECIPE_KEY_MOMENTS_TITLE = "What decides it";
export const RECIPE_FAILURES_TITLE = "Where this goes wrong";
export const RECIPE_VARIATIONS_TITLE = "Variations and disputes";
export const RECIPE_KEEPING_TITLE = "Keeping";

export const RECIPE_SUBSTITUTES_TITLE = "Substitutions";
export const RECIPE_EQUIPMENT_TITLE = "Equipment";
export const RECIPE_DECISIONS_TITLE = "Method decisions";
export const RECIPE_COOK_MODE_ON = "Cook mode on";
export const RECIPE_COOK_MODE_OFF = "Cook mode";
export const RECIPE_COPY_LIST = "Copy unchecked";
export const RECIPE_COPIED_LIST = "Copied";
export const RECIPE_ACCOUNTS_DIFFER = "Accounts differ";
export const RECIPE_KEY_MOMENT_TAG = "Key moment";
export const RECIPE_OPEN_INGREDIENT = "Open ingredient page ↗";

export const SUBSTITUTE_VERDICT_LABELS: Record<
  "suitable" | "approximate" | "not_suitable",
  string
> = {
  suitable: "Holds",
  approximate: "Changes it",
  not_suitable: "Doesn't work",
};

export const DIFFICULTY_LABELS: Record<
  "simple" | "moderate" | "demanding",
  string
> = {
  simple: "Simple",
  moderate: "Moderate",
  demanding: "Demanding",
};

/**
 * What a failed condition of the publishing check means for a READER. The
 * database's own wording is for editors ("a contributing source is S6/S7").
 */
export const RECIPE_CONDITION_TEXT: Record<string, string> = {
  "1": "The dish itself is not published yet.",
  "2": "Some ingredients do not have a page of their own yet.",
  "4": "Some lines are not tied to a source yet.",
  "5": "No strong source stands behind it yet.",
  "5a": "Some of the sources are newspapers or blogs, which count for less.",
  "6": "It does not rest on two independent sources yet.",
  "7": "For some lines, the exact place in the source is not named yet.",
};

export type SourcingRating = "easy" | "moderate" | "hard" | "unknown";

export const SOURCING_LABELS: Record<SourcingRating, string> = {
  easy: "Easy",
  moderate: "Moderate",
  hard: "Hard",
  unknown: "Unknown",
};

export function builtFromSourcesLine(sourceCount: number): string {
  if (sourceCount <= 0) return "No sources linked yet";
  return `Built from ${sourceCount} source${sourceCount === 1 ? "" : "s"}`;
}
