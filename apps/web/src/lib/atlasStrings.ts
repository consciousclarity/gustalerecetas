/**
 * THE ATLAS PAGE'S STRINGS.
 *
 * Every piece of copy the atlas page shows, in one place, so the page
 * and the tests read the same words.
 *
 * WHY A STRINGS MODULE
 * --------------------
 *
 * The site's own pages do this (`homeStrings.ts`, `dishStrings.ts`),
 * and the reason is the same: a page's copy is part of its contract,
 * and a test can only assert a sentence that lives somewhere it can
 * read.
 */

/** THE SABI'S LINE — the guide, not a fact. */
export const ATLAS_SABI = "Not sure where to start? Pick a place you know.";

/** THE PAGE'S TITLE. */
export const ATLAS_TITLE = "The atlas";

/**
 * THE LEDE.
 *
 * The spec's own clause: "…at the precision its source gives. An
 * area stays an area." The first sentence says what the atlas is; the
 * second says the promise the map keeps.
 */
export const ATLAS_LEDE =
  "Where the catalogue's dishes are associated with, and what each association rests on — at the precision its source gives. An area stays an area.";

/** THE PAGE'S DESCRIPTION. */
export const ATLAS_DESCRIPTION =
  "The places the catalogue's dishes are associated with, what each association rests on, and how the places relate.";

/**
 * THE FILTERS' HEADING.
 *
 * "Filters" and not "Find a place", because "Find a place" is the
 * SEARCH FIELD's label and the card carries both. A heading that
 * repeats a field's own label is a heading that says nothing.
 */
export const ATLAS_FILTERS_HEADING = "Filters";

/** THE SEARCH FIELD'S LABEL. */
export const ATLAS_SEARCH_LABEL = "Find a place";

/** THE SEARCH FIELD'S PLACEHOLDER. */
export const ATLAS_SEARCH_PLACEHOLDER = "A place's name, or its country code";

/** THE FAMILY FILTER'S LABEL. */
export const ATLAS_FAMILY_LABEL = "Family";

/** THE FAMILY FILTER'S EMPTY OPTION. */
export const ATLAS_FAMILY_ALL = "Every family";

/** THE TASTE & DIVERGENCE PROGRESSIVE DISCLOSURE SUMMARY. */
export const ATLAS_TASTE_DISCLOSURE = "Taste & divergence";

/** THE FLAVOR FILTER'S LABEL & EMPTY OPTION. */
export const ATLAS_FLAVOR_LABEL = "Flavor";
export const ATLAS_FLAVOR_ALL = "Every flavor";

/** THE HEAT LEVEL FILTER'S LABEL & EMPTY OPTION. */
export const ATLAS_HEAT_LABEL = "Heat level";
export const ATLAS_HEAT_ALL = "Any heat level";

/** THE DIVERGENCE FILTER'S LABEL & EMPTY OPTION. */
export const ATLAS_DIVERGENCE_LABEL = "Divergence";
export const ATLAS_DIVERGENCE_ALL = "All places";

/** THE EVIDENCE FILTER'S LABEL. */
export const ATLAS_EVIDENCE_LABEL = "Evidence labels";

/** THE LAYER SWITCHES' HEADING. */
export const ATLAS_LAYERS_HEADING = "On the map";

/** THE LAYER SWITCHES. */
export const ATLAS_LAYERS: { id: string; label: string }[] = [
  { id: "associated", label: "Associated places" },
  { id: "venues", label: "Venues" },
  { id: "movements", label: "Recorded movements" },
  { id: "variations", label: "Regional variations" },
];

/** THE KEY'S HEADING. */
export const ATLAS_KEY_HEADING = "The key";

/** THE LIST'S HEADING. */
export const ATLAS_LIST_HEADING = "Every place";

/** THE LIST'S EMPTY STATE. */
export const ATLAS_EMPTY = "No place matches that yet.";

/** THE MAP'S LOADING COPY. */
export const ATLAS_MAP_LOADING = "Loading the map…";

/**
 * THE MAP'S FALLBACK COPY.
 *
 * The same sentence the dish page's map uses, and for the same
 * reason: it tells the reader that the LIST is the record, so a
 * failed map is not a hole in the page.
 */
export const ATLAS_MAP_FALLBACK =
  "The map couldn't load. Every place is listed below it.";

/** THE MAP'S EMPTY COPY. */
export const ATLAS_MAP_EMPTY = "There is nothing to draw on the map yet.";

/** THE OSM CREDIT. */
export const ATLAS_OSM_CREDIT = "© OpenStreetMap contributors";

/** THE PLACE CARD'S HEADING. */
export const ATLAS_CARD_HEADING = "The place";

/** THE PLACE CARD'S EMPTY COPY — no place is selected. */
export const ATLAS_CARD_EMPTY =
  "Choose a place on the map, or pick one from the list.";
