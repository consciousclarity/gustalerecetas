/**
 * The dish page's INTERFACE strings.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 *
 * Some words on a dish page are the interface's, not the record's:
 *
 *   * Sabi's lines (docs/design/SABI.md §3: "Every Sabi line is an
 *     interface string in `lib/dishStrings.ts` ... translated with the
 *     page. Sabi lines are never stored as dish content.")
 *   * the empty-state lines (docs/design/DISH-PAGE.md §5 lists the
 *     verbatim empty line for every dish section).
 *
 * They live here, in code, because:
 *
 *   1. **THE INTERFACE MAY NOT STATE A FACT.** Sabi "never states a
 *      fact: no date, place, origin, ingredient, number or ranking"
 *      (SABI.md §2). A line that could be stored as dish content could
 *      be edited by a content lane and could then claim something. An
 *      interface string is not editable that way.
 *   2. **THEY ARE TRANSLATED WITH THE PAGE.** A stored string would
 *      carry one language; an interface string travels with the
 *      locale.
 *   3. **THEY ARE TESTABLE.** A test can assert that no Sabi line
 *      contains a digit, a place name or a ranking -- the rules
 *      SABI.md states as prohibitions.
 *
 * THE ORDER OF THE SECTIONS IS FIXED, AND SO IS THIS FILE'S SHAPE
 * --------------------------------------------------------------
 *
 * Every section that can be empty has an entry here, whatever its
 * empty state. A section that is missing a string would fall back to
 * something generic, and "fixed order, variable depth" (DESIGN.md §2)
 * means a section never disappears -- so every section needs its own
 * words.
 */

/** The locale a string is written in. */
export type DishStringLocale = "en";

/**
 * Sabi's lines, keyed by where they appear.
 *
 * ONE Sabi per screen region (SABI.md §2), so each key is a distinct
 * place on the page.
 */
export const DISH_SABI_LINES = {
  /**
   * The first screen, between the actions and the facts.
   *
   * DISH-PAGE.md §7: "one Sabi guide line between the actions and the
   * facts". It GUIDES the way -- it says what the page offers and
   * stops there. It states no fact about the dish.
   */
  firstScreen:
    "Start with who eats it, or follow its paper trail. I'll stop wherever a source does.",

  /**
   * The History section, when there are no stories.
   *
   * DISH-PAGE.md §7: "No stories recorded yet. If you've heard one, I'd
   * love to know where it was written down."
   */
  historyNoStories:
    "No stories recorded yet. If you've heard one, I'd love to know where it was written down.",

  /**
   * The Recipes section, when there is no recipe.
   *
   * DISH-PAGE.md §7: "No Gustale recipe for this one yet. I'm keeping
   * watch."
   */
  recipesEmpty: "No Gustale recipe for this one yet. I'm keeping watch.",

  /**
   * The Culture section, when the dish is new and nothing is recorded.
   *
   * DISH-PAGE.md §7: "I haven't found who eats it, or when, yet."
   */
  cultureEmpty: "I haven't found who eats it, or when, yet.",

  /**
   * The History section, when the dish is new and nothing is recorded.
   *
   * DISH-PAGE.md §7: "No dated record found yet. The trail starts with
   * your source."
   */
  historyEmpty: "No dated record found yet. The trail starts with your source.",

  /**
   * The Variants section, when the dish is new and nothing is recorded.
   *
   * DISH-PAGE.md §7: "No other forms recorded yet."
   */
  variantsEmpty: "No other forms recorded yet.",

  /**
   * A newly added dish, above the introduction.
   *
   * DISH-PAGE.md §7: "This dish has only just arrived. Its page grows
   * as sources are found."
   */
  newlyAdded:
    "This dish has only just arrived. Its page grows as sources are found.",
} as const;

/**
 * The empty-state line for each section (DISH-PAGE.md §5, verbatim).
 *
 * THE VERBATIM LINES ARE LOAD-BEARING.
 *
 * §5 lists the exact line for each section, and the design's own rule
 * is that "an empty section is one compact line; it never pads and it
 * never disappears" (DESIGN.md §2). A generic "Nothing here yet" for
 * every section would read as one undifferentiated absence, and the
 * reader would learn nothing about WHICH thing is missing.
 *
 * The lines that carry an action carry it as a SEPARATE string, so the
 * link's words are the interface's too.
 */
export const DISH_EMPTY_LINES = {
  culture: {
    text: "No culture records yet.",
    addLabel: "Know a source on how it's eaten? Add it →",
  },
  whatsInIt: {
    text: "No ingredients recorded yet.",
  },
  whereItBelongs: {
    text: "No place associations yet.",
  },
  history: {
    text: "No dated history for this dish yet.",
    addLabel: "Add a source →",
  },
  variants: {
    text: "No variants recorded yet.",
  },
  connections: {
    text: "No resemblance recorded · No recorded influence · Not yet classified.",
  },
  recipes: {
    text: "No recipe yet.",
    addLabel: "Browse recipes →",
  },
} as const;

/**
 * The kicker above each section's H2 (DISH-PAGE.md §2, "Rail label").
 *
 * These are MONO CAPS in the interface, and they name the section, not
 * the dish -- so they state nothing about this particular dish.
 */
export const DISH_SECTION_KICKERS = {
  /* The first screen has no H2, so it has no kicker either. */
  overview: "Overview",
  /* §2: "Culture | Culture | Who eats it, when and how" */
  culture: "Who eats it, when and how",
  /* §2: "What's in it | What's in it | Anatomy and ingredients" */
  whatsInIt: "Anatomy and ingredients",
  /* §2: "Where it belongs | Where | Places and historic venues" */
  whereItBelongs: "Places and historic venues",
  /* §2: "History | History | How it travelled and changed" */
  history: "How it travelled and changed",
  /* §2: "Variants | Variants | Forms of this dish" */
  variants: "Forms of this dish",
  /* §2: "Connections | Connections | Related dishes" */
  connections: "Related dishes",
  /* §2: "Recipes | Recipes | Cook it" */
  recipes: "Cook it",
  /* §2: "Sources | Sources | Evidence" */
  sources: "Evidence",
} as const;

/**
 * The lede under each section's H2, where the design gives one.
 *
 * A lede STATES WHAT THE SECTION HOLDS. It must not state a fact
 * ABOUT THE DISH -- "The places this dish is associated with" is about
 * the section, and it stays true whatever the dish turns out to have.
 */
export const DISH_SECTION_LEDES = {
  whereItBelongs:
    "The places this dish is associated with, and what each association rests on.",
} as const;

/**
 * The strings of "Where it belongs" (DISH-PAGE.md §4.5).
 *
 * THEY ARE INTERFACE STRINGS, NOT DISH FACTS.
 *
 * Every line here is about the SECTION -- what it holds, what it is
 * looking for, what it cannot promise -- and not about the dish. A
 * lede that said "Nasi goreng is a dish of Java" would be a claim
 * with no evidence label beside it, which is exactly what this site
 * does not do.
 *
 * The EXCEPTIONS are the two the spec fixes word for word, and both
 * are about the map's behaviour rather than about the dish:
 *
 *   * "The map couldn't load. Every place is listed beside it." --
 *     the WebGL fallback, and the second sentence is the point: it
 *     tells the reader the LIST is the record, so a failed map is not
 *     a hole in the page.
 *
 *   * "A live search of OpenStreetMap kitchens … Not a
 *     recommendation." -- the copy that keeps the block honest.
 */
export const DISH_WHERE_STRINGS = {
  /** The map's "Skip the map" link. */
  skipMap: "Skip the map",
  /** The map's loading line. */
  mapLoading: "Loading the map…",
  /**
   * THE WEBGL FALLBACK, EXACTLY AS THE SPEC GIVES IT.
   *
   * "on WebGL failure the text \"The map couldn't load. Every place
   * is listed beside it.\""
   */
  mapFallback: "The map couldn't load. Every place is listed beside it.",
  /** The OSM credit. */
  osmCredit: "Map data © OpenStreetMap contributors",
  /** What the map says when there is nothing to draw. */
  mapEmpty: "No place with coordinates is recorded for this dish yet.",
  /** The "Where it belongs" section's empty line. */
  placesEmpty: "No places are associated with this dish yet.",
  /** The heading of the related-dishes group. */
  relatedHeading: "Places of related dishes",
  /** The heading of the legacy group. */
  legacyHeading: "Unverified associations",
  /** The note under the legacy group's heading. */
  legacyNote:
    "Carried over from the old places and traditions list. No source supports them yet, so they are a starting point rather than a finding.",
  /** The historic venues' heading. */
  venuesHeading: "Historic venues",
  /** The competing claims' heading. */
  competingHeading: "Competing claims",
} as const;

/**
 * The action labels on the first screen (DISH-PAGE.md §4.1 §7).
 *
 * Each label names a COUNT, and the count is data -- so the label is a
 * TEMPLATE, and the number is filled in by the caller.
 */
export const DISH_FIRST_SCREEN_ACTIONS = {
  eatIt: "Eat it · {places} places · {venues} historic venues",
  cookIt: "Cook it · {recipes} recipes",
  followHistory: "Follow its history · {chapters} chapters",
  seeForms: "See {forms} forms",
} as const;

/**
 * Fill a template's placeholders.
 *
 * A count is a count: it is never written as a word ("one place"), so
 * the count and the noun always agree. An unknown count -- zero, or
 * missing -- returns null, and the caller renders nothing rather than
 * an action that promises something.
 */
export function fillDishString(
  template: string,
  values: Record<string, number | string | null | undefined>,
): string | null {
  let missing = false;
  const filled = template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = values[key];
    if (value === null || value === undefined || value === "") {
      missing = true;
      return "";
    }
    return String(value);
  });
  return missing ? null : filled;
}
