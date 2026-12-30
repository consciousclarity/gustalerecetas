import type { MouseEvent } from "react";
import { useEffect, useMemo, useState } from "react";

import {
  type AtlasConnectionArc,
  buildDishJourneyView,
  connectionsTouchingPlace,
  ERA_ALL,
  formatBeatDate,
  journeysForPlace,
  readAtlasTimeFromQuery,
} from "../lib/atlasMovements";
import type { AtlasPlace, AtlasVariationPin } from "../lib/atlasPageModel";
import {
  divergenceTierLabel,
  pinKind,
  publicLabelOf,
} from "../lib/atlasPageModel";
import type { DiffusionGraph } from "../lib/diffusion-graph";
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
  /** Cross-dish recorded connections for Movement inspection & Place links. */
  movements?: AtlasConnectionArc[];
  /** Static diffusion graph of dated dish journeys. */
  diffusionGraph?: DiffusionGraph;
  /** The card's heading — the server's. */
  heading: string;
  /** The copy when no place is chosen — the server's. */
  emptyText: string;
}

export default function AtlasPlaceCard({
  places,
  variationPins = [],
  movements = [],
  diffusionGraph,
  heading,
  emptyText,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedVariationId, setSelectedVariationId] = useState<string | null>(
    null,
  );
  const [selectedConnectionId, setSelectedConnectionId] = useState<
    string | null
  >(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [focusedDishSlug, setFocusedDishSlug] = useState<string | null>(null);
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(null);
  const [activeEra, setActiveEra] = useState<string>(ERA_ALL);

  useEffect(() => {
    if (typeof location === "undefined" || !diffusionGraph) return;
    const fromUrl = readAtlasTimeFromQuery(location.search, diffusionGraph);
    if (fromUrl.eraId !== ERA_ALL) setActiveEra(fromUrl.eraId);
    if (fromUrl.dishSlug !== null) setFocusedDishSlug(fromUrl.dishSlug);
  }, [diffusionGraph]);

  useEffect(() => {
    const onSelected = (event: Event) => {
      const detail = (event as CustomEvent<{ placeId: string | null }>).detail;
      setSelectedVariationId(null);
      setSelectedConnectionId(null);
      setSelectedEdgeId(null);
      setFocusedDishSlug(null);
      setSelectedBeatId(null);
      setSelectedId(detail?.placeId ?? null);
    };
    const onVariationSelected = (event: Event) => {
      const detail = (event as CustomEvent<{ variationId: string | null }>)
        .detail;
      setSelectedId(null);
      setSelectedConnectionId(null);
      setSelectedEdgeId(null);
      setFocusedDishSlug(null);
      setSelectedBeatId(null);
      setSelectedVariationId(detail?.variationId ?? null);
    };
    const onConnectionSelected = (event: Event) => {
      const detail = (event as CustomEvent<{ movementId: string | null }>)
        .detail;
      setSelectedId(null);
      setSelectedVariationId(null);
      setSelectedEdgeId(null);
      setFocusedDishSlug(null);
      setSelectedBeatId(null);
      setSelectedConnectionId(detail?.movementId ?? null);
    };
    const onEdgeSelected = (event: Event) => {
      const detail = (event as CustomEvent<{ edgeId: string | null }>).detail;
      setSelectedId(null);
      setSelectedVariationId(null);
      setSelectedConnectionId(null);
      setSelectedBeatId(null);
      setSelectedEdgeId(detail?.edgeId ?? null);
    };
    const onJourneySelected = (event: Event) => {
      const detail = (event as CustomEvent<{ dishSlug: string | null }>).detail;
      const slug = detail?.dishSlug ?? null;
      setFocusedDishSlug(slug);
      setSelectedBeatId(null);
      if (slug) {
        setSelectedId(null);
        setSelectedVariationId(null);
        setSelectedConnectionId(null);
        setSelectedEdgeId(null);
      }
    };
    const onBeatSelected = (event: Event) => {
      const detail = (
        event as CustomEvent<{ beatId: string | null; dishSlug?: string }>
      ).detail;
      setSelectedId(null);
      setSelectedVariationId(null);
      setSelectedConnectionId(null);
      setSelectedEdgeId(null);
      if (detail?.dishSlug) setFocusedDishSlug(detail.dishSlug);
      setSelectedBeatId(detail?.beatId ?? null);
    };
    const onEraChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ eraId: string }>).detail;
      setActiveEra(detail?.eraId ?? ERA_ALL);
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
    document.addEventListener(
      "atlas:connection-selected",
      onConnectionSelected,
    );
    document.addEventListener("atlas:journey-edge-selected", onEdgeSelected);
    document.addEventListener("atlas:journey-selected", onJourneySelected);
    document.addEventListener("atlas:journey-beat-selected", onBeatSelected);
    document.addEventListener("atlas:era-changed", onEraChanged);
    return () => {
      list?.removeEventListener("click", onListClick);
      document.removeEventListener("atlas:place-selected", onSelected);
      document.removeEventListener(
        "atlas:variation-selected",
        onVariationSelected,
      );
      document.removeEventListener(
        "atlas:connection-selected",
        onConnectionSelected,
      );
      document.removeEventListener(
        "atlas:journey-edge-selected",
        onEdgeSelected,
      );
      document.removeEventListener("atlas:journey-selected", onJourneySelected);
      document.removeEventListener(
        "atlas:journey-beat-selected",
        onBeatSelected,
      );
      document.removeEventListener("atlas:era-changed", onEraChanged);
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
  const connection = selectedConnectionId
    ? (movements.find((m) => m.id === selectedConnectionId) ?? null)
    : null;
  const journeyEdge =
    selectedEdgeId && diffusionGraph
      ? (diffusionGraph.edges.find((e) => e.id === selectedEdgeId) ?? null)
      : null;
  const journeyEdgeFrom =
    journeyEdge && diffusionGraph
      ? (diffusionGraph.beats.find((b) => b.id === journeyEdge.from) ?? null)
      : null;
  const journeyEdgeTo =
    journeyEdge && diffusionGraph
      ? (diffusionGraph.beats.find((b) => b.id === journeyEdge.to) ?? null)
      : null;
  const journeyEdgeDishName =
    journeyEdge && diffusionGraph
      ? (diffusionGraph.nodes.find((n) => n.slug === journeyEdge.dish)?.name ??
        journeyEdge.dish)
      : null;

  const placeJourneys = useMemo(
    () =>
      place && diffusionGraph ? journeysForPlace(place, diffusionGraph) : [],
    [place, diffusionGraph],
  );
  const placeConnections = useMemo(
    () => (place ? connectionsTouchingPlace(place, movements) : []),
    [place, movements],
  );
  const dishJourney = useMemo(
    () =>
      focusedDishSlug && diffusionGraph
        ? buildDishJourneyView(focusedDishSlug, diffusionGraph, activeEra)
        : null,
    [focusedDishSlug, diffusionGraph, activeEra],
  );

  const onFocusJourneyClick = (event: MouseEvent<HTMLButtonElement>) => {
    const slug = event.currentTarget.getAttribute("data-journey-slug");
    if (!slug) return;
    document.dispatchEvent(
      new CustomEvent("atlas:journey-selected", {
        detail: { dishSlug: slug },
      }),
    );
  };

  const onClearJourney = () => {
    document.dispatchEvent(
      new CustomEvent("atlas:journey-selected", {
        detail: { dishSlug: null },
      }),
    );
  };

  const onFocusBeatClick = (event: MouseEvent<HTMLButtonElement>) => {
    const beatId = event.currentTarget.getAttribute("data-beat-id");
    const slug = event.currentTarget.getAttribute("data-journey-slug");
    if (!beatId || !slug) return;
    setSelectedBeatId(beatId);
    document.dispatchEvent(
      new CustomEvent("atlas:journey-beat-focus", {
        detail: { beatId, dishSlug: slug },
      }),
    );
  };

  const onSelectEdgeClick = (event: MouseEvent<HTMLButtonElement>) => {
    const edgeId = event.currentTarget.getAttribute("data-edge-id");
    if (!edgeId) return;
    document.dispatchEvent(
      new CustomEvent("atlas:journey-edge-selected", {
        detail: { edgeId },
      }),
    );
  };

  const onChooseVariation = (event: MouseEvent<HTMLButtonElement>) => {
    const id = event.currentTarget.getAttribute("data-variation-id");
    if (!id) return;
    document.dispatchEvent(
      new CustomEvent("atlas:variation-selected", {
        detail: { variationId: id },
      }),
    );
  };

  const cardHeading = variation
    ? "Regional variation"
    : journeyEdge
      ? "Documented movement"
      : connection
        ? "Cross-dish connection"
        : dishJourney
          ? "Dish journey"
          : heading;

  return (
    <>
      <div className="atlas-card__head">
        <h2 id="atlas-card-heading" className="atlas-card__heading">
          {cardHeading}
        </h2>
        {dishJourney ? (
          <button
            type="button"
            className="atlas-card__clear"
            onClick={onClearJourney}
          >
            Clear focus
          </button>
        ) : null}
      </div>
      {journeyEdge ? (
        <div className="atlas-card__body" data-atlas-card-body>
          <p className="atlas-card__name">
            {journeyEdge.label ?? `Movement of ${journeyEdgeDishName}`}
          </p>
          <dl className="atlas-card__facts">
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Dish</dt>
              <dd className="atlas-card__definition">
                <a
                  className="atlas-card__link"
                  href={`/dishes/${journeyEdge.dish}/`}
                >
                  {journeyEdgeDishName}
                </a>
                {" · "}
                <button
                  type="button"
                  className="atlas-card__inline-btn"
                  data-journey-slug={journeyEdge.dish}
                  onClick={onFocusJourneyClick}
                >
                  Focus full journey
                </button>
              </dd>
            </div>
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">From</dt>
              <dd className="atlas-card__definition">
                {journeyEdgeFrom?.place ?? "Place not named"}
                {journeyEdgeFrom
                  ? ` — ${formatBeatDate(journeyEdgeFrom)}${
                      journeyEdgeFrom.precision &&
                      journeyEdgeFrom.precision !== "exact"
                        ? ` (${journeyEdgeFrom.precision})`
                        : ""
                    }`
                  : ""}
              </dd>
            </div>
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">To</dt>
              <dd className="atlas-card__definition">
                {journeyEdgeTo?.place ?? "Place not named"}
                {journeyEdgeTo
                  ? ` — ${formatBeatDate(journeyEdgeTo)}${
                      journeyEdgeTo.precision &&
                      journeyEdgeTo.precision !== "exact"
                        ? ` (${journeyEdgeTo.precision})`
                        : ""
                    }`
                  : ""}
              </dd>
            </div>
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Confidence</dt>
              <dd className="atlas-card__definition">
                {journeyEdge.confidence
                  ? journeyEdge.confidence.replace(/_/g, " ")
                  : "Not stated"}
              </dd>
            </div>
            {journeyEdge.sourceTitle ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Source</dt>
                <dd className="atlas-card__definition">
                  {journeyEdge.sourceUrl ? (
                    <a
                      className="atlas-card__link"
                      href={journeyEdge.sourceUrl}
                      rel="noreferrer noopener"
                      target="_blank"
                    >
                      {journeyEdge.sourceTitle}
                    </a>
                  ) : (
                    journeyEdge.sourceTitle
                  )}
                  {journeyEdge.sourceClass
                    ? ` (${journeyEdge.sourceClass})`
                    : ""}
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : connection ? (
        <div className="atlas-card__body" data-atlas-card-body>
          <p className="atlas-card__name">
            {connection.from.name} ↔ {connection.to.name}
          </p>
          <dl className="atlas-card__facts">
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Relation</dt>
              <dd className="atlas-card__definition">
                {connection.relationshipName}
              </dd>
            </div>
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Dishes</dt>
              <dd className="atlas-card__definition">
                <a
                  className="atlas-card__link"
                  href={`/dishes/${connection.from.slug}/`}
                >
                  {connection.from.name}
                </a>
                {" · "}
                <a
                  className="atlas-card__link"
                  href={`/dishes/${connection.to.slug}/`}
                >
                  {connection.to.name}
                </a>
              </dd>
            </div>
            <div className="atlas-card__fact">
              <dt className="atlas-card__term">Note</dt>
              <dd className="atlas-card__definition">
                Cross-dish relation in the catalogue — not a single dish's dated
                timeline.
              </dd>
            </div>
          </dl>
        </div>
      ) : dishJourney ? (
        <div
          className="atlas-card__body"
          data-atlas-card-body
          data-atlas-journey-strip
        >
          <p className="atlas-card__name">
            <a
              className="atlas-card__link"
              href={`/dishes/${dishJourney.slug}/`}
            >
              {dishJourney.name}
            </a>
            <span className="atlas-card__local">
              {dishJourney.totalBeats === 1
                ? "1 recorded beat"
                : `${dishJourney.totalBeats} recorded beats`}
              {dishJourney.plottedBeats < dishJourney.totalBeats
                ? ` (${dishJourney.plottedBeats} on map)`
                : ""}
            </span>
          </p>

          <ol className="atlas-journey__list">
            {dishJourney.beats.map((beat) => {
              const isSelected = selectedBeatId === beat.id;
              return (
                <li
                  key={beat.id}
                  className={
                    beat.inActiveEra
                      ? "atlas-journey__item"
                      : "atlas-journey__item is-outside-era"
                  }
                >
                  <button
                    type="button"
                    className={
                      isSelected
                        ? "atlas-journey__beat is-selected"
                        : "atlas-journey__beat"
                    }
                    aria-pressed={isSelected}
                    data-beat-id={beat.id}
                    data-journey-slug={dishJourney.slug}
                    onClick={onFocusBeatClick}
                  >
                    <span className="atlas-journey__num" aria-hidden="true">
                      {beat.stepNumber}
                    </span>
                    <span className="atlas-journey__content">
                      <span className="atlas-journey__place">{beat.place}</span>
                      <span className="atlas-journey__meta">
                        {beat.dateText}
                        {beat.precision && beat.precision !== "exact"
                          ? ` · ${beat.precision}`
                          : ""}
                        {beat.confidence
                          ? ` · ${beat.confidence.replace(/_/g, " ")}`
                          : ""}
                        {!beat.plotted ? " · not on map (no coordinates)" : ""}
                      </span>
                      {beat.sourceTitle ? (
                        <span className="atlas-journey__source">
                          {beat.sourceTitle}
                          {beat.sourceClass ? ` (${beat.sourceClass})` : ""}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          {dishJourney.edges.length > 0 ? (
            <div className="atlas-place-journeys">
              <p className="atlas-place-journeys__heading">
                Recorded movements ({dishJourney.edges.length})
              </p>
              <ul className="atlas-journey__edges">
                {dishJourney.edges.map((edge) => (
                  <li
                    key={edge.id}
                    className={
                      edge.inActiveEra
                        ? "atlas-journey__item"
                        : "atlas-journey__item is-outside-era"
                    }
                  >
                    <button
                      type="button"
                      className="atlas-journey__edge-btn"
                      data-edge-id={edge.id}
                      onClick={onSelectEdgeClick}
                    >
                      <span className="atlas-journey__place">
                        {edge.label ??
                          `${edge.fromBeat?.place ?? "Unknown"} → ${edge.toBeat?.place ?? "Unknown"}`}
                      </span>
                      <span className="atlas-journey__meta">
                        {edge.fromBeat
                          ? formatBeatDate(edge.fromBeat)
                          : "Undated"}
                        {" → "}
                        {edge.toBeat ? formatBeatDate(edge.toBeat) : "Undated"}
                        {edge.confidence
                          ? ` · ${edge.confidence.replace(/_/g, " ")}`
                          : ""}
                        {edge.samePlace
                          ? " · same place"
                          : !edge.plotted
                            ? " · not on map"
                            : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : variation ? (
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
            {/* A country's mark stands in its middle. Its coordinates would
                read as a spot, so the card says how precise the record is. */}
            {pinKind(place) === "hollow" ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Precision</dt>
                <dd className="atlas-card__definition">Country only</dd>
              </div>
            ) : null}
            {place.entityType !== "country" &&
            place.lat !== null &&
            place.lng !== null ? (
              <div className="atlas-card__fact">
                <dt className="atlas-card__term">Coordinates</dt>
                <dd className="atlas-card__definition">
                  {place.lat.toFixed(3)}, {place.lng.toFixed(3)}
                </dd>
              </div>
            ) : null}
          </dl>
          {placeJourneys.length > 0 ? (
            <div className="atlas-place-journeys">
              <p className="atlas-place-journeys__heading">
                Journeys passing through here
              </p>
              <ul className="atlas-place-journeys__list">
                {placeJourneys.map((journey) => (
                  <li key={journey.slug}>
                    <button
                      type="button"
                      className="atlas-place-journeys__chip"
                      data-journey-slug={journey.slug}
                      onClick={onFocusJourneyClick}
                    >
                      <span>{journey.name}</span>
                      <span className="atlas-place-journeys__count">
                        {journey.totalBeats} beats
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {placeConnections.length > 0 ? (
            <p className="atlas-place-journeys__note">
              {placeConnections.length === 1
                ? "1 cross-dish connection highlighted on the map."
                : `${placeConnections.length} cross-dish connections highlighted on the map.`}
            </p>
          ) : null}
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
