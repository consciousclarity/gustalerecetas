/**
 * THE ATLAS PAGE'S MODEL — the pure functions the page and the map
 * share, and the tests exercise on their own.
 *
 * WHY A MODEL
 * -----------
 *
 * The atlas page is a map, a filter rail, a key and a list. The list
 * and the rail are SERVER-RENDERED, and the map is an island. So the
 * rules that decide "which places are on this page" have to live in
 * one place that both sides can read, and the rules have to be
 * testable without a browser, a build, or a running API — the same
 * reason `dishesBrowseModel.ts` exists for the dishes list.
 *
 * THE STATIC-SITE CONSEQUENCE
 * --------------------------
 *
 * The site is 100% static: nginx serves `dist/` with `try_files $uri
 * $uri/index.html =404`, and a query string is not part of `$uri`. So
 * a query string CANNOT vary the server's HTML — `/atlas?family=curry`
 * and `/atlas` are the same bytes.
 *
 * That has two consequences this model owns:
 *
 *   1. The server renders EVERY place, and the filter is a CLIENT
 *      enhancement that shows and hides rows already in the document.
 *      It fetches nothing, so there is no N+1 and every place is in
 *      the markup for a crawler and a screen reader.
 *
 *   2. Because the server cannot know the reader's viewport, "the
 *      places in view" cannot mean "the places the map is looking at".
 *      It means the places of the current set, and the page says so.
 *      The map's viewport is the map's business.
 *
 * THE EVIDENCE VOCABULARY
 * -----------------------
 *
 * The labels come from `lib/evidenceLabel.ts` — the site's ONE
 * vocabulary, which maps the database's `evidence_status` onto the
 * four public labels. This model does not have a second one.
 */

import { countryCodeToShade } from "./countryShapes.ts";
import { divergenceTierLabel as dishDivergenceTierLabel } from "./dishDivergence.ts";
import { heatLevelLabel } from "./dishSpectrum.ts";
import { type EvidenceLabel, evidenceLabel } from "./evidenceLabel.ts";

/**
 * THE MARKER FOR "NO EVIDENCE LABEL IS WANTED".
 *
 * The evidence filter's state is the LIST OF THE CHECKED LABELS, and
 * an empty list means "NO LABEL IS WANTED" -- which is a filter that
 * matches NOTHING.
 *
 * It cannot be "", because "" is the model's "no filter" and would
 * show every place: unchecking the last box would silently
 * UN-filter instead of emptying the list.
 *
 * So the state carries a MARKER, and the model reads that marker as
 * "match nothing". It is a string that cannot be a label, because
 * every label is one of the site's four.
 */
export const NO_EVIDENCE = "\u0000none";

/**
 * A place, as the atlas page knows it.
 *
 * This is the shape the bulk endpoint returns: `GET /api/atlas/places`.
 */
export interface AtlasPlace {
  id: string;
  name: string;
  localName: string | null;
  isoCode: string | null;
  /** "country" | "region" | "city" | "continent" | "planet". */
  entityType: string;
  /** The point the place's mark stands on, when one is known. */
  lat: number | null;
  lng: number | null;
  /** How many published dishes are associated with the place. */
  dishes: number;
  /** How many relationship types the place carries. */
  relationshipTypes: number;
  /** The best evidence among the place's associations. */
  evidence: string;
  /** The families of the place's dishes. */
  families: string[];
  /** Distinct Dish Data Spectrum flavor tags carried by the place's dishes. */
  flavors?: string[];
  /** Distinct Dish Data Spectrum heat levels carried by the place's dishes. */
  heatLevels?: string[];
  /** Distinct culinary divergence tiers (1-3) carried by the place's dishes. */
  divergenceTiers?: number[];
}

/** A regional variation pin for a divergent dish (migration 0077/0078). */
export interface AtlasVariationPin {
  id: string;
  dishSlug: string;
  dishName: string;
  divergenceTier?: 1 | 2 | 3 | 4 | null;
  entityRole?: string;
  label: string;
  countryCode: string | null;
  adminRegion: string | null;
  lat: number;
  lng: number;
  notes: string | null;
}

/** The four layers the map can draw. */
export type AtlasLayer = "associated" | "venues" | "movements" | "variations";

/** The state of the page's controls, as the URL carries it. */
export interface AtlasQuery {
  /** "find a place" — the place's name, local name or ISO code. */
  q: string | null;
  /** The family filter — a family slug. */
  family: string | null;
  /** The evidence labels the reader wants to see. */
  evidence: string | null;
  /** Flavor tag filter (Dish Data Spectrum). */
  flavor?: string | null;
  /** Heat level filter (Dish Data Spectrum). */
  heat?: string | null;
  /** Divergence filter ("any" | "1" | "2" | "3"). */
  divergence?: string | null;
  /** Which of the map layers to draw. */
  layers: AtlasLayer[];
}

/** The query with nothing set — the page's default state. */
export const DEFAULT_ATLAS_QUERY: AtlasQuery = {
  q: null,
  family: null,
  evidence: null,
  flavor: null,
  heat: null,
  divergence: null,
  layers: ["associated", "venues", "movements", "variations"],
};

/**
 * THE PLACE'S NAMES, IN EVERY FORM THE READER MIGHT USE.
 *
 * The "find a place" box matches the name, the LOCAL name and the ISO
 * code. A reader who types "GR" or "Ελλάδα" has to find Greece, and
 * the ISO code is how people look a country up.
 */
export function placeSearchText(place: AtlasPlace): string {
  return [place.name, place.localName ?? "", place.isoCode ?? ""]
    .filter((part) => part.length > 0)
    .join(" ")
    .toLowerCase();
}

/**
 * DOES THE PLACE MATCH THE SEARCH?
 *
 * The search is a plain case-insensitive substring match over the
 * place's names. Not a fuzzy match: a fuzzy match would find "Greece"
 * for "grecee" and the reader would wonder why.
 */
export function placeMatchesSearch(
  place: AtlasPlace,
  q: string | null,
): boolean {
  const needle = (q ?? "").trim().toLowerCase();
  if (needle.length === 0) return true;
  return placeSearchText(place).includes(needle);
}

/**
 * DOES THE PLACE CARRY THE FAMILY?
 *
 * A place's families are the families of its associated dishes. A
 * place with no family recorded matches no family filter — it is not
 * "in" a family, it has none.
 */
export function placeMatchesFamily(
  place: AtlasPlace,
  family: string | null,
): boolean {
  const wanted = (family ?? "").trim();
  if (wanted.length === 0) return true;
  return place.families.includes(wanted);
}

/**
 * THE EVIDENCE LABELS A PLACE MAY SHOW.
 *
 * The reader's choice is a LIST of the four public labels. A place
 * matches when its label is in the list.
 *
 * A list is what the control is: "evidence labels" is a set of
 * checkboxes, because a reader may want to see only the documented
 * places, or only the unverified ones, and the default is all four.
 */
export function placeMatchesEvidence(
  place: AtlasPlace,
  evidence: string | null,
): boolean {
  /*
     THE MARKER MEANS "NOTHING IS WANTED".

     The filter's evidence state is the LIST of the checked labels,
     and an empty list is a filter that matches NOTHING -- not a
     filter that matches everything. So the list carries a marker for
     "no label is wanted", and this reads it.

     The marker lives HERE, in the model, because the model is what
     reads it: putting it in the island's module would make the model
     import the island's module, and the island's module already
     imports the model.
  */
  if (evidence === NO_EVIDENCE) return false;
  const wanted = (evidence ?? "").trim();
  if (wanted.length === 0) return true;
  const labels = wanted
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
  if (labels.length === 0) return true;
  return labels.includes(publicLabelOf(place.evidence));
}

/** DOES THE PLACE CARRY THE FLAVOR TAG? */
export function placeMatchesFlavor(
  place: AtlasPlace,
  flavor: string | null | undefined,
): boolean {
  const wanted = (flavor ?? "").trim().toLowerCase();
  if (wanted.length === 0) return true;
  return (place.flavors ?? []).includes(wanted);
}

/** DOES THE PLACE CARRY THE HEAT LEVEL? */
export function placeMatchesHeat(
  place: AtlasPlace,
  heat: string | null | undefined,
): boolean {
  const wanted = (heat ?? "").trim().toLowerCase();
  if (wanted.length === 0) return true;
  return (place.heatLevels ?? []).includes(wanted);
}

/** DOES THE PLACE CARRY A DIVERGENT DISH OF THE CHOSEN TIER? */
export function placeMatchesDivergence(
  place: AtlasPlace,
  divergence: string | null | undefined,
): boolean {
  const wanted = (divergence ?? "").trim().toLowerCase();
  if (wanted.length === 0) return true;
  const tiers = place.divergenceTiers ?? [];
  if (wanted === "any") return tiers.length > 0;
  const tierNum = Number(wanted);
  if (!Number.isInteger(tierNum)) return false;
  return tiers.includes(tierNum);
}

/**
 * THE PLACES OF THE PAGE, AFTER THE FILTERS.
 *
 * The ORDER is by name, code point — the same order the API uses
 * (`COLLATE "C"`), so the page and the API agree and the order does
 * not depend on the server's locale.
 */
export function filterPlaces(
  places: AtlasPlace[],
  query: AtlasQuery,
): AtlasPlace[] {
  return places
    .filter(
      (place) =>
        placeMatchesSearch(place, query.q) &&
        placeMatchesFamily(place, query.family) &&
        placeMatchesEvidence(place, query.evidence) &&
        placeMatchesFlavor(place, query.flavor) &&
        placeMatchesHeat(place, query.heat) &&
        placeMatchesDivergence(place, query.divergence),
    )
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

const HEAT_ORDER = [
  "none",
  "mild",
  "medium",
  "hot",
  "very_hot",
  "regional_spectrum",
];

/** Human label for a divergence tier, matching dish pages. */
export function divergenceTierLabel(tier: number): string {
  return (
    dishDivergenceTierLabel(tier as 1 | 2 | 3 | 4) ??
    "Varies from place to place"
  );
}

/** Distinct flavors actually carried by places, sorted A-Z with place counts. */
export function flavorVocabulary(
  places: AtlasPlace[],
): { value: string; label: string; places: number }[] {
  const counts = new Map<string, number>();
  for (const place of places) {
    for (const tag of place.flavors ?? []) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({
      value,
      label: heatLevelLabel(value) ?? familyLabel(value),
      places: count,
    }))
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

/** Distinct heat levels actually carried by places, in culinary order. */
export function heatVocabulary(
  places: AtlasPlace[],
): { value: string; label: string; places: number }[] {
  const counts = new Map<string, number>();
  for (const place of places) {
    for (const level of place.heatLevels ?? []) {
      counts.set(level, (counts.get(level) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({
      value,
      label: heatLevelLabel(value) ?? familyLabel(value),
      places: count,
    }))
    .sort((a, b) => {
      const ia = HEAT_ORDER.indexOf(a.value);
      const ib = HEAT_ORDER.indexOf(b.value);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
    });
}

/** Distinct divergence tiers actually carried by places, plus "Any divergent dish". */
export function divergenceVocabulary(
  places: AtlasPlace[],
): { value: string; label: string; places: number }[] {
  const anyCount = places.filter(
    (p) => (p.divergenceTiers ?? []).length > 0,
  ).length;
  if (anyCount === 0) return [];
  const counts = new Map<number, number>();
  for (const place of places) {
    for (const tier of place.divergenceTiers ?? []) {
      counts.set(tier, (counts.get(tier) ?? 0) + 1);
    }
  }
  const options: { value: string; label: string; places: number }[] = [
    { value: "any", label: "Any divergent dish", places: anyCount },
  ];
  for (const [tier, count] of [...counts.entries()].sort(
    (a, b) => a[0] - b[0],
  )) {
    options.push({
      value: String(tier),
      label: divergenceTierLabel(tier),
      places: count,
    });
  }
  return options;
}

/**
 * THE FAMILY VOCABULARY THE FILTER OFFERS.
 *
 * Only the families places ACTUALLY carry — a dropdown of families
 * nothing has would be a control that cannot do anything. The list is
 * sorted by name, code point, and each entry carries how many places
 * have it, so the reader can see what choosing it would do.
 */
export function familyVocabulary(
  places: AtlasPlace[],
): { value: string; label: string; places: number }[] {
  const counts = new Map<string, { label: string; places: number }>();
  for (const place of places) {
    for (const slug of place.families) {
      const entry = counts.get(slug);
      if (entry) {
        entry.places += 1;
      } else {
        counts.set(slug, { label: familyLabel(slug), places: 1 });
      }
    }
  }
  return [...counts.entries()]
    .map(([slug, entry]) => ({
      value: slug,
      label: entry.label,
      places: entry.places,
    }))
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

/**
 * A FAMILY'S LABEL FROM ITS SLUG.
 *
 * "noodle-soup" is "Noodle soup". The slug is the family's own
 * identifier and the label is what the reader sees.
 */
export function familyLabel(slug: string): string {
  const words = slug.replace(/-/g, " ").trim();
  if (words.length === 0) return slug;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * THE PLACES THE MAP CAN DRAW.
 *
 * A place with no centroid cannot be drawn, so it is not in the map's
 * data — but it IS still in the list. The same split the dish page
 * makes: "the map shows what has coordinates, the list shows what
 * has a name".
 */
export function mappablePlaces(places: AtlasPlace[]): AtlasPlace[] {
  return places.filter(
    (place) =>
      (typeof place.lat === "number" && typeof place.lng === "number") ||
      // A COUNTRY needs no centroid: the map shades its shape, found by
      // its ISO code (lib/countryShapes.ts). Most places have no
      // centroid in the live data, so without this the atlas drew no
      // associated country at all.
      countryCodeToShade(place) !== null,
  );
}

/**
 * IS THE PLACE AN AREA, OR A POINT?
 *
 * A country, a region and a state are AREAS. A city is a POINT. The
 * map draws each at the precision the source claims — a country is
 * never a dot at its centre — so the same distinction the dish page's
 * map makes applies here.
 *
 * (The site has no "state" in `entityType`; a region with a
 * subdivision type is one, and the dish page's own list includes it.)
 */
export function isAreaPlace(entityType: string | null | undefined): boolean {
  if (!entityType) return false;
  const t = entityType.toLowerCase();
  return (
    t === "country" ||
    t === "state" ||
    t === "region" ||
    t === "subdivision" ||
    t === "territory"
  );
}

/**
 * WHICH KIND OF PIN A PLACE GETS.
 *
 * Owner's decision, 2026-12-30: SOLID when a source names the town or
 * the region, HOLLOW when the sources name only the country, and none
 * when no source names the place at all.
 */
export type AtlasPinKind = "solid" | "hollow";

export function pinKind(place: {
  entityType: string | null | undefined;
  evidence: string | null | undefined;
}): AtlasPinKind | null {
  if (place.evidence !== "evidenced") return null;
  const type = (place.entityType ?? "").toLowerCase();
  if (type === "country") return "hollow";
  if (type === "continent" || type === "planet" || type === "") return null;
  return "solid";
}

/**
 * THE PLACES THAT GET A PIN, solid or hollow.
 *
 * The design says: "one origin pin only when the origin is
 * Documented". A place gets the pin when its evidence is
 * `evidenced` — the database's word for Documented — and the place
 * has a point to put it on. `pinKind` says which pin it is.
 *
 * The pin is NOT free, and that is the point: the place's own value
 * in the legacy data is DISCOVERY data — a Wikidata lookup, not a
 * checked historical claim — so it does not get a pin on its own.
 */
export function originPinPlaces(places: AtlasPlace[]): AtlasPlace[] {
  return places.filter(
    (place) =>
      pinKind(place) !== null &&
      typeof place.lat === "number" &&
      typeof place.lng === "number",
  );
}

/**
 * THE KEY — the marks the map draws, and what each one means.
 *
 * The key is the reader's legend, so it says what each mark CLAIMS.
 * The teal areas are centres, not borders: the site's geography has
 * a centroid per place and no territory polygon, so an area drawn as
 * a circle is an approximation and the key says so.
 */
export interface AtlasKeyEntry {
  /** The mark's class, for the CSS. */
  mark: string;
  /** The mark's name. */
  label: string;
  /** What the mark means. */
  meaning: string;
}

/** THE KEY. */
export const ATLAS_KEY: AtlasKeyEntry[] = [
  {
    mark: "atlas-key__mark--area",
    label: "Associated area",
    meaning:
      "A place a dish is associated with. A country is shaded whole; a smaller region is drawn at its centre, so its area is approximate.",
  },
  {
    mark: "atlas-key__mark--venue",
    label: "Venue",
    /*
       THE HONEST MEANING.

       The key must not promise a mark the map will never draw. The
       catalogue's places are countries and regions -- there is no
       place of the kind a venue is -- so today the square is a
       kind the record does not carry yet.

       So the key says that, rather than describing a square the
       reader will never see. When the catalogue carries venues, this
       sentence becomes the description; until then it is the truth.
    */
    meaning:
      "A place a dish was made or recorded, as a small square. The catalogue carries none yet.",
  },
  {
    mark: "atlas-key__mark--pin",
    label: "Town or region",
    meaning:
      "A source names this town or region. The pin of a region stands at its centre.",
  },
  {
    mark: "atlas-key__mark--country-pin",
    label: "Country only",
    meaning:
      "The sources name the country, but no town or region in it. The ring stands in the country, not on a known spot.",
  },
  {
    mark: "atlas-key__mark--movement",
    label: "Recorded movement",
    meaning: "A connection the catalogue records between two dishes.",
  },
  {
    mark: "atlas-key__mark--variation",
    label: "Regional variation",
    meaning:
      "A documented regional expression of a divergent dish, pinned where it is made.",
  },
];

/**
 * THE PUBLIC LABEL OF A PLACE'S EVIDENCE STATE.
 *
 * The one vocabulary, called directly -- `lib/evidenceLabel.ts` is the
 * site's mapping, and this model does not have a second one.
 *
 * It is a FUNCTION in this module rather than a PROP on the island,
 * because Astro cannot serialise a function across an island's
 * boundary: a `labelOf` prop arrives as `null`, and the filter would
 * then match nothing at all. Importing the shared module gives both
 * sides ONE mapping, and there is nothing to serialise.
 */
export function publicLabelOf(evidenceStatus: string): EvidenceLabel {
  return evidenceLabel({ evidenceStatus });
}

/**
 * THE PAGE'S COUNT, AND WHAT IT COUNTS.
 *
 * The count is of the places on the page, and it says so. With no
 * filter it is the whole catalogue's places; with a filter it is the
 * filtered set's — and the wording changes, because a bare number
 * next to a filter would be read as the catalogue's.
 */
export function placeCountText(count: number, filtered: boolean): string {
  if (filtered) {
    return count === 1
      ? "1 place on this page"
      : `${count} places on this page`;
  }
  return count === 1 ? "1 place" : `${count} places`;
}
