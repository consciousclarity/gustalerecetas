/**
 * THE ATLAS'S LIVE FILTERING.
 *
 * The atlas page is SERVER-RENDERED and carries every place in its
 * HTML. That is what makes it crawlable and what makes it work with
 * JavaScript off: every place is in the markup, so a crawler and a
 * screen reader reach the same places the map draws.
 *
 * And it is what makes this island SMALL. The island does not fetch
 * anything and it does not render any place rows. It filters the rows
 * the server already rendered, in place, and it updates the URL.
 *
 * WHY THE FILTERS ARE AN ISLAND AND NOT THE PAGE
 * -----------------------------------------------
 *
 * The site is static HTML, so a query string cannot change the HTML
 * a static file server returns: `/atlas?family=curry` and `/atlas`
 * are the SAME BYTES. So the filtering has to happen in the browser:
 * the server sends every place, and the island narrows it.
 *
 * THE THREE LAYER SWITCHES ARE NOT HERE
 * -------------------------------------
 *
 * "show associated", "show venues" and "show recorded movements"
 * switch MAP layers on and off, and what the map draws is the map's
 * business. They live in `AtlasMapIsland.tsx`, not here.
 *
 * This island owns the place LIST: the search, the family, the
 * evidence labels, the count, the URL, and the empty state.
 */

import {
  type AtlasPlace,
  type AtlasQuery,
  filterPlaces,
  NO_EVIDENCE,
} from "./atlasPageModel.ts";

export { NO_EVIDENCE } from "./atlasPageModel.ts";

/** All four public evidence labels, in canonical order. */
export const ALL_EVIDENCE_VALUES = [
  "documented",
  "likely",
  "disputed",
  "unverified",
] as const;

/** All four atlas map layers, in canonical order. */
export const ALL_ATLAS_LAYERS: AtlasQuery["layers"] = [
  "associated",
  "venues",
  "movements",
  "variations",
];

/**
 * Derive the serialized `evidence` filter string from the currently checked
 * checkbox values.
 *
 * - None checked -> `NO_EVIDENCE` (matches nothing)
 * - All checked  -> `""` (unfiltered)
 * - Subset       -> comma-separated unique values
 */
export function evidenceValueFromChecked(
  checkedValues: string[],
  totalOptions: number = ALL_EVIDENCE_VALUES.length,
): string {
  const unique = Array.from(
    new Set(
      checkedValues
        .map((value) => value.trim().toLowerCase())
        .filter((value) => value.length > 0 && value !== NO_EVIDENCE),
    ),
  );
  if (unique.length === 0) return NO_EVIDENCE;
  if (totalOptions > 0 && unique.length >= totalOptions) return "";
  return unique.join(",");
}

/** What the island is told when it starts. */
export interface AtlasLiveFilterData {
  /** The places the server rendered, with the data the filter needs. */
  places: AtlasPlace[];
  /** The families in the catalogue, for the filter's vocabulary. */
  families: Array<{ value: string; label: string; places: number }>;
  /** The evidence labels the reader can choose. */
  evidence: Array<{ value: string; label: string }>;
}

/** The state the island starts in — the server's state. */
export interface AtlasLiveState {
  q: string;
  family: string;
  /** The evidence labels, as a comma-separated list. */
  evidence: string;
  /** Flavor tag filter (Dish Data Spectrum). */
  flavor?: string;
  /** Heat level filter (Dish Data Spectrum). */
  heat?: string;
  /** Divergence filter ("any" | "1" | "2" | "3"). */
  divergence?: string;
  /** The map layers that are on. */
  layers: AtlasQuery["layers"];
}

/**
 * THE PLACES THAT MATCH THE STATE.
 *
 * The SAME rules the server's filter uses, so the island and the
 * server never disagree about what a filter means.
 */
export function applyAtlasFilter(
  places: AtlasPlace[],
  state: AtlasLiveState,
): AtlasPlace[] {
  // THE MODEL'S RULES, not a second set. The island and the server
  // must never disagree about what a filter means, and the only way
  // to guarantee that is for there to be ONE implementation.
  return filterPlaces(places, {
    q: state.q,
    family: state.family,
    evidence: state.evidence,
    flavor: state.flavor ?? "",
    heat: state.heat ?? "",
    divergence: state.divergence ?? "",
    layers: state.layers,
  });
}

/**
 * THE URL'S QUERY STRING FOR THE STATE.
 *
 * The layers are in the URL too, so a reader who shares a link shares
 * what the map is drawing.
 */
export function atlasQueryString(state: AtlasLiveState): string {
  const sp = new URLSearchParams();
  if (state.q.trim()) sp.set("q", state.q.trim());
  if (state.family) sp.set("family", state.family);
  if (state.evidence) sp.set("evidence", state.evidence);
  if (state.flavor) sp.set("flavor", state.flavor);
  if (state.heat) sp.set("heat", state.heat);
  if (state.divergence) sp.set("divergence", state.divergence);
  if (state.layers.length < 4) sp.set("layers", state.layers.join(","));
  return sp.toString();
}

/**
 * THE STATE FROM A URL'S QUERY STRING.
 *
 * So a reader who arrives with a link gets that link's view, and the
 * island starts where the link pointed.
 */
export interface AtlasLayerCheckboxState {
  layer: AtlasQuery["layers"][number];
  checked: boolean;
  defaultChecked: boolean;
}

/**
 * Resolve the map's starting layers when the `client:visible` map island
 * mounts.
 *
 * The layer switches sit above the map (e.g. above the fold on mobile),
 * so a reader can toggle a switch BEFORE `AtlasMapIsland` hydrates.
 *
 * - If any checkbox already differs from its server-rendered
 *   `defaultChecked`, the reader changed it before the map mounted:
 *   keep the DOM checkboxes intact and adopt them as the map's layers.
 * - Otherwise, if the URL explicitly specifies `layers`, apply the URL
 *   layers and sync the checkboxes to match.
 * - Otherwise, keep the DOM checkboxes as-is.
 */
export function resolveInitialAtlasLayers(
  search: string,
  checkboxes: AtlasLayerCheckboxState[],
): {
  layers: AtlasQuery["layers"];
  shouldSyncCheckboxes: boolean;
} {
  const domLayers = checkboxes.filter((cb) => cb.checked).map((cb) => cb.layer);
  const userToggledBeforeMount = checkboxes.some(
    (cb) => cb.checked !== cb.defaultChecked,
  );
  if (userToggledBeforeMount) {
    return { layers: domLayers, shouldSyncCheckboxes: false };
  }
  const sp = new URLSearchParams(search);
  if (sp.has("layers")) {
    return {
      layers: atlasStateFromQuery(search).layers,
      shouldSyncCheckboxes: true,
    };
  }
  return {
    layers:
      checkboxes.length > 0
        ? domLayers
        : ([...ALL_ATLAS_LAYERS] as AtlasQuery["layers"]),
    shouldSyncCheckboxes: false,
  };
}

export function atlasStateFromQuery(search: string): AtlasLiveState {
  const sp = new URLSearchParams(search);
  const rawLayers = sp.getAll("layers");
  const layers =
    rawLayers.length > 0
      ? Array.from(
          new Set(
            rawLayers
              .flatMap((entry) => entry.split(","))
              .map((part) => part.trim())
              .filter(
                (part): part is AtlasQuery["layers"][number] =>
                  part === "associated" ||
                  part === "venues" ||
                  part === "movements" ||
                  part === "variations",
              ),
          ),
        )
      : ([...ALL_ATLAS_LAYERS] as AtlasQuery["layers"]);

  const rawEvidence = sp.getAll("evidence");
  let evidence = "";
  if (rawEvidence.length > 0) {
    const parts = rawEvidence
      .flatMap((entry) => entry.split(","))
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    const valid = Array.from(
      new Set(
        parts
          .filter((part) => part !== NO_EVIDENCE)
          .map((part) => part.toLowerCase()),
      ),
    );
    if (valid.length === 0 && parts.includes(NO_EVIDENCE)) {
      evidence = NO_EVIDENCE;
    } else if (valid.length > 0) {
      evidence = evidenceValueFromChecked(valid, ALL_EVIDENCE_VALUES.length);
    }
  }

  return {
    q: sp.get("q") ?? "",
    family: sp.get("family") ?? "",
    evidence,
    flavor: sp.get("flavor") ?? "",
    heat: sp.get("heat") ?? "",
    divergence: sp.get("divergence") ?? "",
    layers,
  };
}
