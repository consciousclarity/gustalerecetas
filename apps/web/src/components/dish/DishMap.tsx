/**
 * The map of the associated place (docs/design/DISH-PAGE.md §4.5).
 *
 * WHAT THIS IS
 * ------------
 *
 * The picture half of "Where it belongs": the map of the places the
 * dish is associated with, beside the list of the claims.
 *
 * THE SPEC, VERBATIM (§4.5)
 * -------------------------
 *
 *   "**Map:** associated places teal (an area at the source's
 *   precision), venues small ink squares, a pin only for a town or region
 *   a source names, `cooperativeGestures`, "Skip the map" link,
 *   OSM credit; on WebGL failure the text "The map couldn't load.
 *   Every place is listed beside it.""
 *
 * AND COMPONENTS.md's `MapFrame`:
 *
 *   "radius `--radius-lg`, 1px `--line`, "Skip the map" link first, OSM
 *   credit bottom-right, `role="region"` + `aria-label`, cooperative
 *   gestures, a text fallback."
 *
 * THE THREE MARKS, AND WHAT EACH ONE CLAIMS
 * -------------------------------------------
 *
 *   * **The associated places, in TEAL** — an AREA, at the source's
 *     precision. A country is drawn as a country; a city as a city.
 *     The map draws the area the source claims and not a point
 *     standing in for it, because a pin on a country's centre says
 *     "here" and a country is not "here".
 *
 *   * **The venues, as small INK SQUARES** — square, not circle,
 *     because a circle is the origin's mark and a venue is not an
 *     origin. The shape carries the difference.
 *
 *   * **The origin pin, ONLY when the origin is Documented.** One pin,
 *     one place. The origin's own value in the legacy data is
 *     DISCOVERY data — a Wikidata lookup, not a checked historical
 *     claim — so it does not get a pin. The pin says "this is where
 *     the dish was documented", and that is a claim the record has to
 *     support.
 *
 * THE FALLBACK COPY IS EXACT
 * ---------------------------
 *
 * "The map couldn't load. Every place is listed beside it."
 *
 * That sentence is the point of the fallback: it tells the reader
 * that the map is not the record — the LIST is — so a failed map is
 * not a hole in the page. It is why the map is not the only way to
 * reach any of this.
 *
 * THE MAP IS AN ISLAND
 * --------------------
 *
 * It has to be: MapLibre imports `mapbox-gl`'s WebGL helpers at
 * module-load time, which crashes during Astro SSR. So it is mounted
 * with `client:visible` by the page, and the copy it needs before it
 * loads — the "Skip the map" link, the frame, the fallback — is
 * rendered by the page around it.
 */
import { BASEMAP_CARTO_CREDIT } from "../../lib/dishStrings";
import DishMapCanvas from "./DishMapCanvas";

export interface MapPlace {
  /** The place's name. */
  name: string;
  /** The ISO code, when the place has one. */
  isoCode: string | null;
  /** The place's latitude. */
  lat: number | null;
  /** The place's longitude. */
  lng: number | null;
  /**
   * The place's KIND, and the precision the source claimed.
   *
   * `country` is an area. `state` and `region` are areas. A `city` is
   * a point. The map draws each at the precision the source claims,
   * so a country is never a dot at its centre.
   */
  entityType: string;
}

export interface MapVenue {
  /** The venue's id. */
  id: string;
  /** The venue's name. */
  name: string;
  /** The venue's latitude. */
  lat: number | null;
  /** The venue's longitude. */
  lng: number | null;
}

export interface DishMapProps {
  /** The associated places, drawn in teal. */
  places: MapPlace[];
  /** The venues, drawn as ink squares. */
  venues: MapVenue[];
  /**
   * The pins: a town or a region that a source names, and nothing else.
   *
   * The dish's stored origin point is DISCOVERY data, so it never gets
   * a pin. `mapMarksFor` (lib/placePins.ts) decides.
   */
  pins: { name: string; lat: number; lng: number }[];
  /** The line under the map: what the pin rests on, or "Country only". */
  note?: string | null;
  /** The dish's name, for the region's accessible name. */
  dishName: string;
  /** The "Skip the map" link's target — the place list. */
  listId: string;
  /** The exact WebGL-failure copy. */
  fallbackText: string;
  /** The copy while the map is loading. */
  loadingText: string;
  /**
   * The OSM credit: a link's href and its text.
   *
   * NOT A ReactNode. This component is an island, and an island's
   * props are SERIALISED across the hydration boundary -- so a JSX
   * element passed in as a prop becomes an Astro render result, and
   * React cannot render it: "Objects are not valid as a React child".
   *
   * So the credit is two strings, and the component builds the link.
   */
  credit?: { href: string; label: string };
  /** What to say when there is nothing at all to draw. */
  emptyText: string;
}

/**
 * THE PLACES THAT GET AN AREA.
 *
 * A country, a state and a region are AREAS; a city is a POINT. The
 * map draws each at the precision the source claims.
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
 * THE MAP, WHEN IT HAS SOMETHING TO DRAW.
 *
 * The frame, the "Skip the map" link, the region, and the island. The
 * island draws the marks; the frame is what holds them.
 */
export default function DishMap({
  places,
  venues,
  pins,
  note,
  dishName,
  listId,
  fallbackText,
  loadingText,
  credit,
  emptyText,
}: DishMapProps) {
  const drawablePlaces = places.filter(
    (place) => typeof place.lat === "number" && typeof place.lng === "number",
  );
  const drawableVenues = venues.filter(
    (venue) => typeof venue.lat === "number" && typeof venue.lng === "number",
  );
  const hasAnything =
    drawablePlaces.length > 0 || drawableVenues.length > 0 || pins.length > 0;

  if (!hasAnything) {
    return (
      <div className="dp-map__frame dp-map__frame--empty">
        <p className="dp-map__empty">{emptyText}</p>
      </div>
    );
  }

  const frame = (
    <div className="dp-map__frame">
      {/*
        THE "SKIP THE MAP" LINK COMES FIRST.

        COMPONENTS.md: "Skip the map" link first. It is the reader's
        way past a picture they do not need, and it points at the LIST
        — because the list is where every place is named, so skipping
        the map loses nothing.
      */}
      <a className="dp-map__skip" href={`#${listId}`}>
        Skip the map
      </a>

      <div
        className="dp-map__region"
        role="region"
        aria-label={`Map of the places associated with ${dishName}`}
      >
        <DishMapCanvas
          places={drawablePlaces}
          venues={drawableVenues}
          pins={pins}
          loadingText={loadingText}
          fallbackText={fallbackText}
        />
      </div>

      {credit ? (
        <div className="dp-map__credit">
          <a href={credit.href} rel="noopener noreferrer" target="_blank">
            {credit.label}
          </a>
          {" · "}
          <a
            href={BASEMAP_CARTO_CREDIT.href}
            rel="noopener noreferrer"
            target="_blank"
          >
            {BASEMAP_CARTO_CREDIT.label}
          </a>
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      {frame}
      {note ? <p className="dp-map__precision">{note}</p> : null}
    </>
  );
}
