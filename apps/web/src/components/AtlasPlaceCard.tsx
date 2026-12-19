import { useEffect, useState } from "react";

import type { AtlasPlace } from "../lib/atlasPageModel";
import { publicLabelOf } from "../lib/atlasPageModel";
import { EVIDENCE_LABELS } from "../lib/evidenceLabel";

/**
 * THE ATLAS'S PLACE CARD — the card that opens when a reader chooses
 * a place.
 *
 * WHY IT IS AN ISLAND
 * -------------------
 *
 * The SELECTION is a client's fact — the reader clicked a mark on a
 * canvas, and only the browser knows that. So the card's CONTENT is
 * the island's.
 *
 * But the card's FRAME is the server's: the heading and the empty
 * copy are in the HTML, so a reader without JavaScript still meets
 * the card and is told what it is for. The island fills the frame
 * when a place is chosen, and leaves it alone otherwise.
 *
 * WHY A DOM EVENT
 * ---------------
 *
 * The map reports a selection through a `atlas:place-selected` event
 * on the document. A CALLBACK PROP cannot cross Astro's island
 * boundary — it arrives as `null` — so the map and the card talk
 * through the document, which both of them can reach.
 *
 * THE CARD'S FACTS
 * ----------------
 *
 * The card repeats what the LIST already says about the place — the
 * name, the kind, the evidence and the dish count — and it adds the
 * one thing the list cannot: the place's families, and its
 * coordinates, so a reader who cannot see the map can still read
 * where the place is.
 */
interface Props {
  /** The places the page holds, so the card can find the chosen one. */
  places: AtlasPlace[];
  /** The card's heading — the server's. */
  heading: string;
  /** The copy when no place is chosen — the server's. */
  emptyText: string;
}

export default function AtlasPlaceCard({ places, heading, emptyText }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const onSelected = (event: Event) => {
      const detail = (event as CustomEvent<{ placeId: string | null }>).detail;
      setSelectedId(detail?.placeId ?? null);
    };
    document.addEventListener("atlas:place-selected", onSelected);
    return () => {
      document.removeEventListener("atlas:place-selected", onSelected);
    };
  }, []);

  const place = selectedId
    ? (places.find((p) => p.id === selectedId) ?? null)
    : null;

  return (
    <>
      <h2 id="atlas-card-heading" className="atlas-card__heading">
        {heading}
      </h2>
      {place ? (
        <div className="atlas-card__body" data-atlas-card-body>
          <p className="atlas-card__name">
            {place.name}
            {place.localName ? (
              <span
                className="atlas-card__local"
                lang={place.isoCode ?? undefined}
              >
                {place.localName}
              </span>
            ) : null}
          </p>
          <dl className="atlas-card__facts">
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Kind</dt>
              <dd className="atlas-card__definition">{place.entityType}</dd>
            </div>
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Evidence</dt>
              <dd className="atlas-card__definition">
                {atlasEvidenceLabel(place.evidence)}
              </dd>
            </div>
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Dishes</dt>
              <dd className="atlas-card__definition">
                {place.dishes === 1 ? "1 dish" : `${place.dishes} dishes`}
              </dd>
            </div>
            {place.families.length > 0 ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Families</dt>
                <dd className="atlas-card__definition">
                  {place.families
                    .map((family) => family.replace(/-/g, " "))
                    .join(", ")}
                </dd>
              </div>
            ) : null}
            {place.lat !== null && place.lng !== null ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Coordinates</dt>
                <dd className="atlas-card__definition">
                  {place.lat.toFixed(3)}, {place.lng.toFixed(3)}
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : (
        <p className="atlas-card__empty" data-atlas-card-empty>
          {emptyText}
        </p>
      )}
    </>
  );
}

/**
 * THE LABEL THE CARD SHOWS — the site's one vocabulary.
 *
 * It is a MODULE FUNCTION and not a PROP, because Astro cannot
 * serialise a function across an island's boundary: a function prop
 * arrives as `null`, and the card would then throw the moment a
 * place was chosen. Importing the shared module gives the card and
 * the server the same mapping, and there is nothing to serialise.
 */
export function atlasEvidenceLabel(status: string): string {
  return EVIDENCE_LABELS[publicLabelOf(status)];
}
