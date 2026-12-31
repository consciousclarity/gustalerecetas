/**
 * THE FOUR ENTITY PAGES' INTERFACE STRINGS.
 *
 * WHY A STRINGS FILE
 * ------------------
 *
 * Sabi's lines and the empty states are THE INTERFACE'S WORDS, not the
 * record's. They travel with the locale, and a content lane cannot edit
 * them into a claim about a dish (SABI.md §3).
 *
 * THE RULES EVERY LINE HERE OBEYS
 * -------------------------------
 *
 *   * FIRST PERSON, one or two sentences, at most 25 words.
 *   * NO FACT. No date, place, origin, ingredient, number or ranking.
 *     So no digits, and no mid-sentence capitalised word.
 *   * NO EXCLAMATION MARK.
 *   * ATLAS-STYLE's banned words still apply.
 *
 * The strings the SPEC fixes verbatim are marked FIXED. Those are the
 * page's own voice about the page -- not Sabi's -- and PAGES.md gives
 * them word for word, so they are reproduced exactly.
 */

/* ────────────────────────────────────────────────────────────────────────
   THE FAMILY PAGE — the two FIXED sentences.
   ──────────────────────────────────────────────────────────────────────── */

/**
 * THE FAMILY PAGE'S FIXED SENTENCE.
 *
 * PAGES.md gives it word for word, and it is the sentence that stops a
 * reader from concluding that a family shares an origin. It is the
 * PAGE's voice, not Sabi's: it states what the page shows, which is
 * not a fact about the world.
 */
export const FAMILY_FIXED_SENTENCE =
  "A family groups dishes by what they are. It says nothing about where they came from.";

/**
 * SABI'S LINE ON THE FAMILY PAGE.
 *
 * FIXED by PAGES.md. It points the reader at the thing that DOES carry
 * history -- the thread -- and it does not say that any thread exists.
 */
export const FAMILY_SABI_NO_HISTORY =
  "Looking for history? Families don't carry any. Follow a route instead.";

/* ────────────────────────────────────────────────────────────────────────
   THE SEARCH PAGE.
   ──────────────────────────────────────────────────────────────────────── */

/**
 * THE SEARCH PAGE'S SABI LINE.
 *
 * It guides the way: it says what the field does and what to try. It
 * does not say how many results there are.
 */
export const SEARCH_SABI =
  "Type what you are after — a dish, a place, an ingredient — and I will look through the catalogue.";

/**
 * THE SEARCH FIELD'S LABEL.
 *
 * A label, not a placeholder: a placeholder disappears when the reader
 * types, and a field with no label is not labelled for a screen reader.
 */
export const SEARCH_FIELD_LABEL = "Search the catalogue";

/**
 * THE EMPTY QUERY STATE.
 *
 * The page's own voice. It says what the page does and how to use it.
 */
export const SEARCH_NO_QUERY =
  "Search across dishes, ingredients, places, routes and families. Put a word in the field above and the catalogue answers in groups.";

/**
 * SABI'S LINE FOR AN EMPTY QUERY.
 */
export const SEARCH_SABI_NO_QUERY =
  "Nothing to look up yet. Give me a word and I will search the whole catalogue.";

/**
 * SABI'S SUGGESTION FOR AN EMPTY GROUP.
 *
 * One line per group, because "no threads" and "no places" are
 * different gaps and one suggestion would be noise in four places.
 *
 * Each says the group is empty and points somewhere else -- it never
 * says why the group is empty, because the page does not know why.
 */
export const SEARCH_GROUP_EMPTY: Record<string, string> = {
  dish: "No dish carries that name yet. Try the ingredient, or the place it comes from.",
  ingredient:
    "No ingredient matches that yet. The dish pages carry the long names.",
  place: "No place matches that yet. The countries directory carries the rest.",
  thread:
    "No route carries that yet. A route is a shared idea, and some ideas are still only in the dishes.",
  family: "No family matches that yet. Families group dishes by what they are.",
};

/**
 * THE SEARCH'S RESULT COUNT LINE.
 *
 * The numbers live here, in the interface's own voice, and NOT in
 * Sabi's line: Sabi states no fact, and a count is a fact.
 *
 * THE NOUN IS GIVEN IN BOTH FORMS, AND THAT IS THE POINT.
 *
 * The first version took ONE noun and appended an "s" when the count
 * was not one -- so a group of one ingredient read "1 ingredients".
 * The count was right and the word was wrong, and the screenshot showed
 * it plainly.
 *
 * DE-PLURALISING THE NOUN IS NOT THE FIX. "Ingredients" does not
 * become "ingredient" by dropping a letter: "Dishes" would become
 * "dishe", and a noun that ends in "s" but not "es" ("Place") would
 * become "Plac". So the singular is given, as the record's own word.
 */
export function searchResultCount(
  total: number,
  noun: string,
  singularNoun?: string,
): string {
  if (total === 0) return `No ${noun} found`;
  if (total === 1 && singularNoun) return `1 ${singularNoun}`;
  return `${total} ${noun}`;
}

/**
 * THE "ALL" CHIP'S LABEL AND THE PER-GROUP LABELS.
 *
 * The order the spec names: All · Dishes · Ingredients · Places ·
 * Threads · Families.
 */
export const SEARCH_GROUP_LABELS: Record<string, string> = {
  all: "All",
  dish: "Dishes",
  ingredient: "Ingredients",
  place: "Places",
  lineage: "Routes",
  family: "Families",
};

/**
 * THE SINGULAR OF EACH GROUP.
 *
 * "1 ingredients" is not English, and the chip is the reader's first
 * read of the search's shape. So a group with ONE result is named in
 * the singular -- and the singular sits in the COUNT's own element, so
 * the chip reads "Ingredient 1" beside "Ingredients 12".
 *
 * The count is its own element on purpose: a screen reader reads the
 * label and the count as two things, and "Ingredients 1" announces the
 * group before the number.
 */
export const SEARCH_GROUP_LABELS_SINGULAR: Record<string, string> = {
  all: "All",
  dish: "Dish",
  ingredient: "Ingredient",
  place: "Place",
  lineage: "Route",
  family: "Family",
};

/**
 * THE ORDER THE CHIPS APPEAR IN.
 */
export const SEARCH_GROUP_ORDER = [
  "dish",
  "ingredient",
  "place",
  "lineage",
  "family",
] as const;

/**
 * WHY A DISH MATCHED.
 *
 * The API says which field matched (`matchedOn`), and the site says so
 * beside the name -- because a reader who searched a PLACE and sees an
 * unfamiliar dish needs to know why it is in the list.
 *
 * "name" is not shown: "because of its name" is noise.
 */
export const SEARCH_MATCH_LABELS: Record<string, string> = {
  "other-name": "also known by this name",
  place: "because of its place",
  family: "because of its family",
  cuisine: "because of its cuisine",
  flavor: "because of its flavor",
  description: "because of its description",
};

/**
 * THE SEARCH RESULTS' HEADING.
 */
export const SEARCH_RESULTS_HEADING = "Results";

/**
 * THE SEARCH'S NOTHING-AT-ALL LINE.
 *
 * Every group empty: the page says so and points at the directory,
 * which is a real page with a real list.
 */
export const SEARCH_NOTHING_FOUND =
  "Nothing in the catalogue matches that. The countries directory and the family list are worth a look.";

/**
 * SABI'S LINE WHEN NOTHING AT ALL MATCHED.
 */
export const SEARCH_SABI_NOTHING =
  "I found nothing for that one. The directories are worth a look — the catalogue is still growing.";

/**
 * "ASK FOR THIS DISH" — the line, the button and the four answers.
 *
 * The line is only shown when the server said that no result fits
 * (`offersRequest` in searchDemand.ts), so "not in the atlas yet" is
 * true when the reader sees it.
 */
export function askMissing(query: string): string {
  return `“${query}” is not in the atlas yet.`;
}
export const ASK_BUTTON = "Ask for this dish";
export const ASK_SENDING = "Saving…";
export const ASK_PRIVACY = "We count the word, not who asked.";
export const ASK_SAVED = "Saved. The most wanted dishes are researched first.";
export const ASK_NOT_A_DISH =
  "That does not look like the name of a dish, so it was not saved.";
export const ASK_FAILED = "That could not be saved. Please try again later.";

/** The search page's own sentence about the count. */
export const SEARCH_COUNT_NOTE =
  "We count which words are searched, to choose the next dish. The count holds nothing about you.";

/**
 * THE SEARCH'S LOADING LINE.
 *
 * The search is RUNNING. It is not an empty result and not a failure,
 * and the line says so: a reader who sees "put a word in the field"
 * while their word is already being looked up has been told the
 * opposite of what is true.
 */
export const SEARCH_LOADING = "Looking through the catalogue…";

/**
 * THE SEARCH'S FAILURE LINE.
 *
 * A failed fetch is NOT an empty result. The page says so.
 */
export const SEARCH_FAILED =
  "The search couldn't be loaded for this version of the page. The directories below still work.";

/**
 * THE READER WITHOUT JAVASCRIPT.
 *
 * The site's search results are the island's work, and that is a
 * property of the BUILD -- nginx serves `dist/` with `try_files`, and
 * a query string is not part of the file path, so `/search?q=x` and
 * `/search` are the same bytes.
 *
 * So this line tells the reader what is TRUE: the field above still
 * works (it is a plain GET form), and the directories are below. It
 * does not promise results the reader cannot have.
 */
export const SEARCH_NO_JS =
  "The grouped results need JavaScript. The field above still works, and the directories below are always here.";

/**
 * THE DIRECTORIES A NO-JS READER CAN USE.
 *
 * The five sections the search covers, each of which is a static page
 * and works without JavaScript. They are the reader's way in when the
 * search cannot answer.
 */
export const NOSCRIPT_DIRECTORIES: Array<{ href: string; label: string }> = [
  { href: "/dishes", label: "Dishes" },
  { href: "/ingredients", label: "Ingredients" },
  { href: "/places", label: "Places" },
  { href: "/routes", label: "Routes" },
  { href: "/families", label: "Families" },
];

/* ────────────────────────────────────────────────────────────────────────
   THE INGREDIENTS, ON THEIR SHELVES.
   ──────────────────────────────────────────────────────────────────────── */

const NUMBERS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];

export function ingredientsLede(ingredients: number, shelves: number): string {
  const word = NUMBERS[shelves] ?? String(shelves);
  return `${ingredients} ingredients on ${word} ${shelves === 1 ? "shelf" : "shelves"}, the way you would look for them in a kitchen.`;
}
export const INGREDIENTS_FIND = "Find an ingredient";
export const INGREDIENTS_FIND_EXAMPLE = "Tahini, pomodoro, 大蒜 …";
export const INGREDIENTS_ORDER = "How to sort";
export const INGREDIENTS_BY_SHELF = "By shelf";
export const INGREDIENTS_BY_LETTER = "A to Z";
export const INGREDIENTS_ALL_SHELVES = "All shelves";
export const INGREDIENTS_HAS_MAP = "Travel map";
export const INGREDIENTS_SABI_NOT_FOUND =
  "I have nothing by that name on my shelves yet.";

/* ────────────────────────────────────────────────────────────────────────
   THE INGREDIENT PAGE.
   ──────────────────────────────────────────────────────────────────────── */

/** The names, in their own scripts. */
export const INGREDIENT_NAMES_HEADING = "What people call it";
export function ingredientMoreNames(count: number): string {
  return `${count} more`;
}

/**
 * THE KITCHEN.
 */
export const INGREDIENT_KITCHEN_HEADING = "In the kitchen";
export const INGREDIENT_FORMS_HEADING = "What you can get";
export const INGREDIENT_USE_HEADING = "How it is used";
export const INGREDIENT_CARE = "Take care.";
export function ingredientNotTheSame(name: string): string {
  return `Not the same: ${name}.`;
}

/**
 * THE DISH GRID.
 */
export function ingredientDishesHeading(name: string): string {
  return `Dishes with ${name}`;
}
export const INGREDIENT_OPTIONAL = "optional";

/**
 * THE TRAVEL MAP.
 */
export const INGREDIENT_JOURNEY_HEADING = "How it travelled";
export const JOURNEY_PLAY = "Play";
export const JOURNEY_SLIDER = "Move through time";
export const JOURNEY_WHOLE = "The whole journey";
export const JOURNEY_SOURCE = "Source:";
export const JOURNEY_KEY_CARRIED =
  "A source says it was carried from there. The line is not the exact road.";
export const JOURNEY_KEY_RECORDED = "It was there. How it came is not known.";
export const JOURNEY_CERTAINTY = {
  likely: "Likely",
  disputed: "Disputed",
} as const;

/** No researched journey yet. The gap is the record's; Sabi frames it. */
export const INGREDIENT_JOURNEY_EMPTY =
  "Its journey has not been researched yet.";
export const INGREDIENT_SABI_NO_JOURNEY =
  "I haven't followed this one yet. If you know where its story was written down, I would like to hear.";
export const INGREDIENT_ADD_SOURCE = "Add a source";

/**
 * THE SOURCES.
 */
export function ingredientSourcesLabel(count: number): string {
  return `${count} ${count === 1 ? "source" : "sources"}`;
}

/**
 * THE INGREDIENT PAGE'S EMPTY STATE — no dishes use it.
 */
export const INGREDIENT_NO_DISHES =
  "No published dish lists this ingredient yet.";

export const INGREDIENT_SABI_NO_DISHES =
  "Nothing in the catalogue lists it yet. It may still be in the ingredient directory.";

/* ────────────────────────────────────────────────────────────────────────
   THE FAMILY PAGE.
   ──────────────────────────────────────────────────────────────────────── */

/**
 * THE FAMILY PAGE'S SABI LINE, when the family carries dishes.
 */
export const FAMILY_SABI =
  "Here are the dishes the record files under this family. I will keep the routes separate — they carry the history.";

/**
 * THE FAMILY PAGE'S EMPTY STATE.
 */
export const FAMILY_EMPTY = "No published dish is filed under this family yet.";

export const FAMILY_SABI_EMPTY =
  "Nothing is filed under it yet. The family list carries the ones that have dishes.";

/**
 * THE RELATED FAMILIES AND THREADS' HEADINGS.
 */
export const FAMILY_RELATED_HEADING = "Related families";
export const FAMILY_THREADS_HEADING = "Routes that pass through these dishes";

/**
 * THE FAMILY PAGE'S KICKER.
 */
export function familyKicker(dishCount: number): string {
  return `Family · ${dishCount} ${dishCount === 1 ? "dish" : "dishes"}`;
}

/* ────────────────────────────────────────────────────────────────────────
   THE PLACE PAGE.
   ──────────────────────────────────────────────────────────────────────── */

/**
 * THE PLACE'S KIND, as the reader sees it.
 *
 * A country, a region, a historical state with its dates. The record
 * carries `entity_type`, `subdivision_type` and `dissolved`; the dates
 * are the historical state's years.
 */
export function placeKindLabel(
  entityType: string | null,
  subdivisionType: string | null,
  dissolved: string | null,
): string {
  const type = (entityType ?? "").toLowerCase();
  if (type === "country") return "Country";
  if (type === "region") {
    const sub = subdivisionType ? ` (${subdivisionType})` : "";
    return `Region${sub}`;
  }
  if (type === "historical_state" || type === "historical state") {
    return dissolved ? `Historical state · ${dissolved}` : "Historical state";
  }
  if (type === "city" || type === "town") return "City";
  if (type === "locality") return "Locality";
  if (!type) return "Place";
  return entityType ?? "Place";
}

/**
 * THE PLACE PAGE'S SABI LINE, when most associations are unverified.
 *
 * It ADMITS the unknown. It does not say how many, and it does not
 * say why.
 */
export const PLACE_SABI_MOST_UNVERIFIED =
  "Most of these are still Unverified. No source is attached yet, so I can't call it a finding.";

/**
 * THE PLACE PAGE'S SABI LINE, when the associations carry evidence.
 */
export const PLACE_SABI =
  "Here are the dishes the record files under this place, each with what its evidence says.";

/**
 * THE MAP'S COPY.
 *
 * "Skip the map" comes first (COMPONENTS.md's MapFrame), and the map's
 * states are the Thread map's three states.
 */
export const PLACE_MAP_SKIP = "Skip the map";
export const PLACE_MAP_LOADING = "The map is loading.";
export const PLACE_MAP_FALLBACK =
  "The map couldn't load. Every place is listed beside it.";
export const PLACE_MAP_EMPTY =
  "The record holds no position for this place yet.";

/**
 * THE MAP'S CREDIT.
 *
 * One credit, not two: MapLibre's own attribution control is hidden and
 * the site's credit stays (the Thread map's rule).
 */
export const PLACE_MAP_CREDIT = "Map © OpenStreetMap contributors";

/**
 * THE DISHES' HEADING.
 */
export const PLACE_DISHES_HEADING = "Dishes here";

/**
 * THE HISTORIC VENUES' HEADING.
 */
export const PLACE_VENUES_HEADING = "Historic venues here";

/**
 * THE THREADS' HEADING.
 */
export const PLACE_THREADS_HEADING = "Routes passing through";

/**
 * THE PLACE PAGE'S EMPTY STATE — no associations.
 */
export const PLACE_EMPTY =
  "No published dish is associated with this place yet.";

export const PLACE_SABI_EMPTY =
  "Nothing is filed under it yet. The place directory carries the ones that do have dishes.";

/**
 * THE VENUES' EMPTY STATE.
 */
export const PLACE_NO_VENUES = "No historic venue is recorded here yet.";

/**
 * THE PLACE PAGE'S KICKER.
 */
export function placeKicker(kind: string, dishCount: number): string {
  return `${kind} · ${dishCount} ${dishCount === 1 ? "dish" : "dishes"}`;
}

/**
 * THE ASSOCIATION'S RELATIONSHIP LABELS.
 *
 * The API gives the relationship type; the reader sees the label the
 * API sends, and this map covers the legacy types the API groups under
 * "Unverified associations".
 */
export const PLACE_RELATIONSHIP_LABELS: Record<string, string> = {
  origin: "Origin",
  place_of_origin: "Place of origin",
  regional_variant: "Regional variant",
  variant: "Variant",
  association: "Associated with",
  legacy_unreviewed: "Unverified associations",
};

/**
 * THE LABEL FOR A RELATIONSHIP THE MAP DOES NOT KNOW.
 */
export function placeRelationshipLabel(relationship: string): string {
  return (
    PLACE_RELATIONSHIP_LABELS[relationship] ??
    relationship
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
  );
}

/**
 * WHETHER A ROW SHOULD PRINT ITS RELATIONSHIP AT ALL.
 *
 * The `legacy_unreviewed` group is a CATCH-ALL: it is the set of rows
 * carried over from the legacy places list that no source supports,
 * and it is not one of the six relationship types. So it says nothing
 * about HOW a dish is connected to the place -- and printing
 * "Unverified associations" beside every one of those rows repeats a
 * catch-all label twenty times.
 *
 * The row already shows its evidence ("Unverified"), which is the
 * honest statement about those rows. So the catch-all's label is
 * omitted, and the six REAL relationship types are printed.
 */
export function placeRowShowsRelationship(relationship: string): boolean {
  return relationship !== "legacy_unreviewed";
}

/**
 * THE VENUE'S ROLE, as a reader reads it.
 *
 * The record's three roles are machine words -- `credited_with`,
 * `early_recorded`, `long_standing` -- and a reader who sees
 * "credited_with" next to a restaurant's name learns nothing. The
 * three say, in order:
 *
 *   credited_with   the record credits this venue with the dish
 *   early_recorded  the record's earliest mention of the dish is here
 *   long_standing   the venue has served the dish for a long time
 *
 * A role the map does not know is rendered from its own words, so a
 * new role reads as English rather than as a slug.
 */
export const PLACE_VENUE_ROLE_LABELS: Record<string, string> = {
  credited_with: "Credited with the dish",
  early_recorded: "Earliest recorded here",
  long_standing: "Long-standing",
};

export function placeVenueRoleLabel(role: string | null): string | null {
  if (!role) return null;
  return (
    PLACE_VENUE_ROLE_LABELS[role] ??
    role
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
  );
}

/**
 * THE PLATE'S ALT TEXT — the ingredient page's archival frame.
 */
export const INGREDIENT_PLATE_LABEL = "Archival plate frame";
