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
 * The strings of "History" (DISH-PAGE.md §4.6).
 *
 * THEY ARE INTERFACE STRINGS, NOT DISH FACTS.
 *
 * Every line here is about the SECTION -- what it holds, what it
 * cannot promise -- and not about the dish. The lede names the dish
 * because the design gives it the dish's name, and that is the one
 * exception: the dish's own name is not a claim.
 *
 * "The earliest surviving record is not the moment of invention." is
 * the section's RULE, and it is fixed word for word: the oldest
 * chapter is the earliest record WE HAVE, not the beginning of the
 * dish, and a reader who mistakes the first row for the origin has
 * been told something false.
 */
export const DISH_HISTORY_STRINGS = {
  /**
   * THE LEDE, §4.6:
   *
   *   "Records of \u2039Dish\u203a across time and place, with dates as
   *   precise as each source allows."
   *
   * The dish's name is inserted, so the function takes it.
   */
  lede: (dishName: string) =>
    `Records of ${dishName} across time and place, with dates as precise as each source allows.`,
  /** The second half of the lede -- the section's rule, verbatim. */
  rule: "The earliest surviving record is not the moment of invention.",
  /** §4.6: "The name over time" (H3, only with \u2265 2 forms). */
  nameOverTime: "The name over time",
  /** §4.6: "Stories told about it" (only with stories). */
  storiesTold: "Stories told about it",
  /** §4.6: "What the records don't show yet" (dashed box). */
  gapHeading: "What the records don't show yet",
  /** The opening of a conflicting set of stories, verbatim. */
  conflictingStories:
    "These accounts conflict. Each is shown with its source; none is preferred.",
  /** The scope note's disclosure: §4.6's `<details>`. */
  doesNotEstablish: "What this record doesn't establish",
  /** The chapter's "what changed" chips' heading. */
  whatChanged: "What changed",
  /** §4.6: "Continues in \u2039\u2026\u203a \u2192". */
  continuesIn: (what: string) => `Continues in ${what} \u2192`,
  /** The "Add a source" link in the gap box. */
  addSource: "Add a source \u2192",
  /** The gap box's "Searched:" line. */
  searched: (where: string, when: string) => `Searched: ${where} (${when}).`,
  /** The journey map's "skip" link -- the map is the picture, not the record. */
  skipMap: "Skip the map",
  /** The map's loading line. */
  mapLoading: "Loading the map\u2026",
  /** The map's WebGL failure, verbatim. */
  mapFallback: "The map couldn't load. Every journey is listed beside it.",
  /** The OSM credit. */
  osmCredit: "Map data \u00a9 OpenStreetMap contributors",
  /** The map's empty line -- no chapter has a position. */
  mapEmpty: "No chapter has a position yet.",
  /** The < 900 px summary line: "Chapters 04-\u2039n\u203a: \u2039first\u203a to \u2039last\u203a \u2192". */
  chaptersSummary: (from: string, first: string, last: string) =>
    `Chapters ${from}: ${first} to ${last} \u2192`,
  /** The < 900 px "Show the journey on a map" button. */
  showJourneyMap: "Show the journey on a map",
  /** The section's empty line, §5. */
  empty: (dishName: string) =>
    `No dated history for ${dishName} yet. Add a source \u2192`,
} as const;

/**
 * The strings of WP-V3 Step 5 -- Variants, Connections, Recipes,
 * "Continue exploring", and the edit line with the sources
 * (DISH-PAGE.md §4.7 - §4.11).
 *
 * THEY ARE INTERFACE STRINGS, NOT DISH FACTS.
 *
 * Every line here is about the SECTION -- what it holds, what it
 * cannot promise -- and not about the dish. The empty lines are the
 * spec's words, because the spec names them: "No resemblance
 * recorded." and "No recorded influence." are two DIFFERENT
 * statements, and one generic "nothing here" for all three columns
 * would flatten exactly the distinction the columns exist to draw.
 */
export const DISH_STEP5_STRINGS = {
  /** §4.7: the variants section's compact line, when there are none. */
  variantsEmpty: "No other forms recorded yet.",
  /** §4.8: the three connections columns' empty texts, EXACTLY. */
  resemblesEmpty: "No resemblance recorded.",
  influencedByEmpty: "No recorded influence.",
  sameFamilyEmpty: "Not yet classified.",
  /** §4.8: the family's classification line. */
  familyLine: (family: string) => `${family} \u00b7 classification only`,
  /** §4.8: the note that a resemblance is not a descent. */
  membershipNote: "Membership records a shared idea, not descent.",
  /** §4.9: the recipes section's empty line, compact. */
  recipesEmpty: "No recipe yet.",
  /** §4.9: the recipes empty state's link. */
  browseRecipes: "Browse recipes \u2192",
  /** §4.9: what every recipe says until it has been cooked by us. */
  recipeNotCooked: "not yet cooked by Gustale, needs review",
  /** §4.10: the "Continue exploring" heading. */
  continueExploring: "Continue exploring",
  /** §4.10: the four paths, in the spec's order. */
  pathSameThread: "Same route",
  pathSameFamily: "More from this family",
  pathSharedIngredient: "Shares a key ingredient",
  pathSamePlace: "Eaten in the same place",
  /** §4.11: the edit line's suggestion link. */
  suggestCorrection: "Suggest a correction or a source \u2192",
  /** §4.11: the sources footer's evidence note. */
  evidenceFooter: "Claims without a qualifying source show as Unverified.",
  /** §4.11: the sources footer's link to the evidence page. */
  howEvidence: "How Gustale handles evidence \u2192",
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
  /** The OSM credit. CARTO's is `BASEMAP_CARTO_CREDIT`, its own link. */
  osmCredit: "Map data © OpenStreetMap contributors",
  /** What the map says when there is nothing to draw. */
  mapEmpty: "No place with coordinates is recorded for this dish yet.",
  /** Under the map, when the sources name only the country. */
  mapCountryOnly:
    "Country only: no town or region is recorded for this dish yet.",
  /** Under the map, when a source names a town or a region. */
  mapPinNote: (names: string[]) =>
    `${names.length === 1 ? "The pin" : "The pins"}: a source names ${names.join(" and ")}.`,
  /** The "Where it belongs" section's empty line. */
  placesEmpty: "No places are associated with this dish yet.",
  /** The heading of the places it was adapted in or introduced to. */
  relatedHeading: "Where it travelled",
  /** The heading of the legacy group. */
  legacyHeading: "Unverified associations",
  /** The note under the legacy group's heading. */
  legacyNote:
    "No source supports these places yet. Treat them as a starting point, not a finding.",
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

/**
 * THE BASEMAP'S OWN CREDIT, AS ITS OWN LINK.
 *
 * Both dish maps draw CARTO's vector basemap over OpenStreetMap data,
 * and MapLibre's attribution panel is hidden (dish-page.css), so the
 * frame's credit is the only one on the map and must name both. Each
 * provider gets its own link: "© CARTO" inside the OSM link would open
 * OpenStreetMap's copyright page.
 */
export const BASEMAP_CARTO_CREDIT = {
  href: "https://carto.com/attributions",
  label: "\u00a9 CARTO",
} as const;

/**
 * THE HEADINGS OF THE FOUR CHAPTERS, ONE DICTIONARY FOR EVERY DISH.
 *
 * The anatomy heading used to be derived from the drawing's alt text, so
 * laksa said "Inside this bowl" and tom yum said "Anatomy" for the same
 * section. A heading that changes from dish to dish cannot be learned.
 * Every heading on the page now comes from here.
 */
export const DISH_CHAPTERS = {
  essence: { title: "Essence & flavor", kicker: "What it is" },
  craft: { title: "Craft & regional variants", kicker: "How it is made" },
  chronicle: {
    title: "Chronicle & standing",
    kicker: "How it travelled and changed",
  },
  table: { title: "At the table & kinship", kicker: "How it is eaten" },
  sources: { title: "Sources & provenance", kicker: "Evidence" },
} as const;

/**
 * The notice on an entry with no verified statement.
 *
 * `cited` is for a page that does cite independent sources further down.
 * Saying "not checked against a source" above thirteen of them was false.
 */
export const DISH_UNEVIDENCED_NOTICE = {
  unchecked:
    "This entry started from Wikipedia and has not been checked against a source yet. Treat the details as a starting point, not as settled fact.",
  cited:
    "Details with a number on this page rest on the source with that number. The rest has not been checked yet, so treat it as a starting point.",
} as const;

export const DISH_CHAPTER_STRINGS = {
  anatomy: "Anatomy",
  components: "Parts and related forms",
  ingredients: "What's in it",
  technique: "The technique",
  processMechanism: "Process mechanism",
  moreTechnique: (n: number) =>
    `${n} more ${n === 1 ? "note" : "notes"} on technique`,
  variants: "Regional variants",
  variantsEmpty: "No regional forms recorded yet.",
  essenceEmpty: "No flavor record yet.",
  registers: "Official registers",
  timeline: "Timeline",
  nameAndMeaning: "Name and meaning",
  standing: "Where it stands today",
  moreStanding: (n: number) =>
    `${n} more present-day ${n === 1 ? "record" : "records"}`,
  eaten: "How it is served and eaten",
  questions: "Questions and answers",
  places: "Where it belongs",
  recipes: "Recipes",
  connections: "Related dishes",
  venues: "Historic venues",
  ledgerSummary: (n: number) =>
    `Sources & provenance ledger · ${n} ${n === 1 ? "source" : "sources"}`,
  ledgerMethod:
    "A numbered claim rests on the source with that number. A claim marked Unverified, Disputed or Oral tradition needs more care. The oldest record found is not the moment a dish was invented.",
  ledgerHow: "How Gustale handles evidence →",
  ledgerDiagram:
    "The anatomy drawing is an editorial diagram made with AI assistance. It shows the dish as described, not one real plate, and it is not evidence for any claim.",
  ledgerLimits: "What it does not establish",
  /** The only words the public page uses about how a diagram was made. */
  diagramCredit: "Editorial diagram · AI-assisted",
  diagramScope:
    "This is an editorial diagram, drawn with AI assistance. It shows the dish as described, not a photograph of one plate, and it is not evidence for a historical or venue claim.",
} as const;
