import type { MouseEvent } from "react";
import { useEffect, useState } from "react";

import type { AtlasPlace, AtlasVariationPin } from "../lib/atlasPageModel";
import { divergenceTierLabel, publicLabelOf } from "../lib/atlasPageModel";
import { heatLevelLabel } from "../lib/dishSpectrum";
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
  /** Regional variation pins for divergent dishes. */
  variationPins?: AtlasVariationPin[];
  /** The card's heading — the server's. */
  heading: string;
  /** The copy when no place is chosen — the server's. */
  emptyText: string;
}

export default function AtlasPlaceCard({
  places,
  variationPins = [],
  heading,
  emptyText,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedVariationId, setSelectedVariationId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const onSelected = (event: Event) => {
      const detail = (event as CustomEvent<{ placeId: string | null }>).detail;
      setSelectedVariationId(null);
      setSelectedId(detail?.placeId ?? null);
    };
    const onVariationSelected = (event: Event) => {
      const detail = (event as CustomEvent<{ variationId: string | null }>)
        .detail;
      setSelectedId(null);
      setSelectedVariationId(detail?.variationId ?? null);
    };
    const onListClick = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>(
        "[data-atlas-select-place]",
      );
      if (!button) return;
      const placeId = button.getAttribute("data-atlas-select-place");
      if (!placeId) return;
      document.dispatchEvent(
        new CustomEvent("atlas:place-selected", {
          detail: { placeId },
        }),
      );
      const card = document.querySelector<HTMLElement>(".atlas-card");
      if (card) {
        const reduced =
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        card.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "nearest",
        });
      }
    };
    const list = document.querySelector<HTMLElement>("[data-atlas-places]");
    list?.addEventListener("click", onListClick);
    document.addEventListener("atlas:place-selected", onSelected);
    document.addEventListener("atlas:variation-selected", onVariationSelected);
    return () => {
      list?.removeEventListener("click", onListClick);
      document.removeEventListener("atlas:place-selected", onSelected);
      document.removeEventListener(
        "atlas:variation-selected",
        onVariationSelected,
      );
    };
  }, []);

  useEffect(() => {
    const buttons = document.querySelectorAll<HTMLButtonElement>(
      "[data-atlas-select-place]",
    );
    for (const button of buttons) {
      const isSelected =
        selectedId !== null &&
        button.getAttribute("data-atlas-select-place") === selectedId;
      button.classList.toggle("is-selected", isSelected);
      button.setAttribute("aria-pressed", isSelected ? "true" : "false");
    }
  }, [selectedId]);

  const place = selectedId
    ? (places.find((p) => p.id === selectedId) ?? null)
    : null;
  const variation = selectedVariationId
    ? (variationPins.find((v) => v.id === selectedVariationId) ?? null)
    : null;

  const onChooseVariation = (event: MouseEvent<HTMLButtonElement>) => {
    const id = event.currentTarget.getAttribute("data-variation-id");
    if (!id) return;
    document.dispatchEvent(
      new CustomEvent("atlas:variation-selected", {
        detail: { variationId: id },
      }),
    );
  };

  return (
    <>
      <h2 id="atlas-card-heading" className="atlas-card__heading">
        {variation ? "Regional variation" : heading}
      </h2>
      {variation ? (
        <div className="atlas-card__body" data-atlas-card-body>
          <p className="atlas-card__name">{variation.label}</p>
          <dl className="atlas-card__facts">
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Dish</dt>
              <dd className="atlas-card__definition">
                <a
                  className="atlas-card__link"
                  href={`/dishes/${variation.dishSlug}/`}
                >
                  {variation.dishName}
                </a>
              </dd>
            </div>
            {variation.divergenceTier ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Divergence</dt>
                <dd className="atlas-card__definition">
                  {divergenceTierLabel(variation.divergenceTier)}
                </dd>
              </div>
            ) : null}
            {variation.adminRegion || variation.countryCode ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Region</dt>
                <dd className="atlas-card__definition">
                  {[variation.adminRegion, variation.countryCode]
                    .filter(Boolean)
                    .join(", ")}
                </dd>
              </div>
            ) : null}
            {variation.notes ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Notes</dt>
                <dd className="atlas-card__definition">{variation.notes}</dd>
              </div>
            ) : null}
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Coordinates</dt>
              <dd className="atlas-card__definition">
                {variation.lat.toFixed(3)}, {variation.lng.toFixed(3)}
              </dd>
            </div>
          </dl>
        </div>
      ) : place ? (
        <div className="atlas-card__body" data-atlas-card-body>
          <p className="atlas-card__name">
            <a className="atlas-card__link" href={`/places/${place.id}/`}>
              {place.name}
            </a>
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
            {(place.flavors ?? []).length > 0 ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Flavors</dt>
                <dd className="atlas-card__definition">
                  {(place.flavors ?? [])
                    .slice(0, 6)
                    .map((f) => f.replace(/-/g, " "))
                    .join(", ")}
                </dd>
              </div>
            ) : null}
            {(place.heatLevels ?? []).length > 0 ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Heat</dt>
                <dd className="atlas-card__definition">
                  {(place.heatLevels ?? [])
                    .map((level) => heatLevelLabel(level) ?? level)
                    .join(", ")}
                </dd>
              </div>
            ) : null}
            {(place.divergenceTiers ?? []).length > 0 ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Divergence</dt>
                <dd className="atlas-card__definition">
                  {(place.divergenceTiers ?? [])
                    .map((t) => divergenceTierLabel(t))
                    .join(" · ")}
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
      {variationPins.length > 0 ? (
        <details className="atlas-variations" data-atlas-variations-list>
          <summary className="atlas-variations__summary">
            Regional variations ({variationPins.length})
          </summary>
          <ul className="atlas-variations__list">
            {variationPins.map((pin) => {
              const isSelected = variation?.id === pin.id;
              return (
                <li key={pin.id} className="atlas-variations__item">
                  <button
                    type="button"
                    className={
                      isSelected
                        ? "atlas-variations__button is-selected"
                        : "atlas-variations__button"
                    }
                    data-variation-id={pin.id}
                    aria-pressed={isSelected}
                    onClick={onChooseVariation}
                  >
                    <span className="atlas-variations__label">{pin.label}</span>
                    <span className="atlas-variations__meta">
                      {pin.dishName}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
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
