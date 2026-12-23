/**
 * THE HOME PAGE'S STRINGS.
 *
 * Every string on the home page that is not DATA lives here, and the
 * reason is the same reason `lib/dishStrings.ts` exists: these are the
 * INTERFACE's words, not the record's.
 *
 * A content lane cannot edit an interface string into a claim about a
 * dish, and the home page is the one page where a claim would be most
 * expensive — it is the front door.
 *
 * SABI'S LINES LIVE HERE TOO.
 *
 * `docs/design/SABI.md` §3: "Every Sabi line is an interface string in
 * `lib/dishStrings.ts` (or the page's strings file), translated with the
 * page. Sabi lines are never stored as dish content."
 *
 * So the home page's Sabi lines are in this file, and they obey
 * SABI.md's two rules and two prohibitions:
 *
 *   - Sabi GUIDES or ADMITS. It never states a fact: no date, no place,
 *     no origin, no ingredient, no number, no ranking.
 *   - At most ONE Sabi per screen region. The hero has one, the thread
 *     band has one, and the evidence strip has one — each in its own
 *     region, and never inside a claim, a label, a fact row or a
 *     caption.
 *   - No exclamation marks. ≤ 25 words, first person, warm and plain.
 *
 * The evidence strip's line is "And when nobody knows yet, I'll say so."
 * — it ADMITS, which is the second of Sabi's two jobs. The hero's line
 * GUIDES. The thread band's line ADMITS what the band cannot show.
 */

/** The hero's kicker. The count is DATA and is filled in by the caller. */
export const HOME_HERO_KICKER = "An open atlas of food";

/** The hero's kicker, continued: the parts that are not data. */
// "Sourced" promised more than the corpus holds: many entries are still
// Unverified. What IS true of every claim is that it carries an
// evidence label (HOME_EVIDENCE_HEADING says so further down).
export const HOME_HERO_KICKER_TAIL = "every claim labelled";

/**
 * THE HERO'S HEADLINE.
 *
 * "Every dish has a place, a path and a *paper trail.*"
 *
 * The last three words are EMPHASISED — the design writes them in
 * italics, and the emphasis is on "paper trail": the trail IS the
 * point. A dish in an atlas is not a picture of food, it is a claim
 * with a source behind it.
 */
export const HOME_HERO_HEADLINE_LEAD = "Every dish has a place, a path and a";
export const HOME_HERO_HEADLINE_EM = "paper trail.";

/** The hero's lede. A plain sentence about what the site is. */
export const HOME_HERO_LEDE =
  "A dish here is not a photograph. It is a place it belongs to, a path it travelled, and the sources that let us say so.";

/** The search field's label. */
export const HOME_HERO_SEARCH_LABEL = "Search dishes, places and ingredients";

/** The search field's placeholder. Three kinds of thing to try. */
export const HOME_HERO_SEARCH_PLACEHOLDER =
  "Try moussaka, Indonesia or eggplant";

/**
 * SABI'S HERO LINE. It GUIDES.
 *
 * It says what the search is FOR, and it does not claim that the
 * search finds anything in particular. No number, no name, no promise
 * about the record.
 */
export const HOME_SABI_HERO =
  "Start with a name, a place or what it is made of. I'll take you to what the sources support.";

/** The "Dish of the week" card's kicker. */
export const HOME_WEEKLY_KICKER = "Dish of the week";

/** The "Dish of the week" card's label, when the dish has no source yet. */
export const HOME_WEEKLY_NO_CLAIM = "No sourced line for this dish yet.";

/** The thread band's kicker. */
export const HOME_THREAD_KICKER = "Follow a thread";

/** The thread band's link. */
export const HOME_THREAD_LINK = "Follow the thread →";

/**
 * SABI'S THREAD-BAND LINE. It ADMITS.
 *
 * The band shows ONE thread's dishes as a timeline. It cannot show
 * every link between them, so Sabi says what the band is not: it is
 * not the whole thread, and the gaps are real.
 */
export const HOME_SABI_THREAD =
  "A thread shows one line of kinship. Where a link is missing, the gap is real — I'll say so rather than draw it.";

/** The thread band's empty line, when the thread has no dishes. */
export const HOME_THREAD_EMPTY = "No dishes on this thread yet.";

/** The "Start with a dish" section's heading. */
export const HOME_START_HEADING = "Start with a dish";

/** The "Start with a dish" section's lede. */
export const HOME_START_LEDE =
  "Four dishes with a photograph, a description and a place they belong to.";

/** The "Start with a dish" section's link. The count is data. */
export const HOME_START_LINK = "All";

/** The "Start with a dish" section's link, in words. */
export const HOME_START_LINK_TAIL = "dishes →";

/** The "Three ways in" section's heading. */
export const HOME_WAYS_HEADING = "Three ways in";

/** The "Three ways in" section's lede. */
export const HOME_WAYS_LEDE =
  "Every dish can be found three ways, and none of them is better than the others.";

/** The three ways in, in order. */
export const HOME_WAYS = [
  {
    key: "place",
    title: "By place",
    lede: "Start on the map, where a dish's ground is drawn at the precision its source gives.",
    href: "/atlas",
    cta: "Open the atlas",
  },
  {
    key: "form",
    title: "By form",
    lede: "Start with what a dish IS. A family groups dishes by shape, and says nothing about where they came from.",
    href: "/families",
    cta: "Browse families",
  },
  {
    key: "ingredient",
    title: "By ingredient",
    lede: "Start with what it is MADE OF, and follow it across regions.",
    href: "/ingredients",
    cta: "Browse ingredients",
  },
] as const;

/** The evidence strip's heading. */
export const HOME_EVIDENCE_HEADING = "Every claim carries one label.";

/** The evidence strip's lede. */
export const HOME_EVIDENCE_LEDE =
  "Four labels, and every claim on this site carries one of them. The label says how far the source goes, not how good the claim is.";

/**
 * SABI'S EVIDENCE LINE. It ADMITS.
 *
 * The strip's own words, from PAGES.md: "And when nobody knows yet, I'll
 * say so." It says that the fourth label is not a failure — it is the
 * site being honest, and Sabi is the one saying it.
 */
export const HOME_SABI_EVIDENCE = "And when nobody knows yet, I'll say so.";

/**
 * THE FOUR LABELS, in the order the site presents them.
 *
 * The order is the evidence page's order: the strongest first, the
 * weakest last. The weakest one is last because the strip ends with
 * Sabi admitting that it is a real answer.
 */
export const HOME_EVIDENCE_LABELS = [
  {
    key: "documented",
    label: "Documented",
    meaning: "A source says so directly.",
  },
  {
    key: "likely",
    label: "Likely",
    meaning: "A source supports it, with room to argue.",
  },
  {
    key: "disputed",
    label: "Disputed",
    meaning: "Sources disagree, and the disagreement is recorded.",
  },
  {
    key: "unverified",
    label: "Unverified",
    meaning: "No source is attached yet.",
  },
] as const;

/**
 * SABI'S PHONE-SHEET LINE.
 *
 * The sheet is the whole navigation on a phone. It needs no line of
 * its own — but the quick results need a heading, and a heading is not
 * a Sabi line. This is that heading.
 */
export const HOME_QUICK_RESULTS_HEADING = "Quick results";
