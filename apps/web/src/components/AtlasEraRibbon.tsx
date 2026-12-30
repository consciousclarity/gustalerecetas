import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  buildAtlasEraOptions,
  ERA_ALL,
  journeyPickerOptions,
  readAtlasTimeFromQuery,
} from "../lib/atlasMovements";
import type { DiffusionGraph } from "../lib/diffusion-graph";

export interface AtlasEraRibbonProps {
  graph: DiffusionGraph;
}

/**
 * THE ERA RIBBON & JOURNEY FOCUS BAR.
 *
 * Sits directly beneath the /atlas map. Offers precision-honest era
 * bands (Before 1600 -> 1950-present + Undated) instead of a continuous
 * year slider, plus a one-select dish journey focuser so the reader can
 * isolate a single dish's space-time path without spaghetti overlap.
 */
export default function AtlasEraRibbon({ graph }: AtlasEraRibbonProps) {
  const eras = useMemo(() => buildAtlasEraOptions(graph), [graph]);
  const journeys = useMemo(() => journeyPickerOptions(graph), [graph]);

  const [eraId, setEraId] = useState<string>(ERA_ALL);
  const [dishSlug, setDishSlug] = useState<string | null>(null);
  const eraRef = useRef<string>(eraId);
  const dishRef = useRef<string | null>(dishSlug);
  const pillsRef = useRef<HTMLDivElement | null>(null);
  const pillRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const hasInteractedRef = useRef<boolean>(false);
  eraRef.current = eraId;
  dishRef.current = dishSlug;

  const scrollPillIntoView = useCallback(
    (targetEraId: string, instant = false) => {
      const container = pillsRef.current;
      const pill = pillRefs.current.get(targetEraId);
      if (!container || !pill) return;
      if (container.scrollWidth <= container.clientWidth) return;

      const prefersReduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const containerRect = container.getBoundingClientRect();
      const pillRect = pill.getBoundingClientRect();
      const pillOffsetInScroll =
        pillRect.left - containerRect.left + container.scrollLeft;
      const centeredLeft =
        pillOffsetInScroll - (container.clientWidth - pillRect.width) / 2;
      const maxScroll = container.scrollWidth - container.clientWidth;
      const targetLeft = Math.max(0, Math.min(maxScroll, centeredLeft));

      if (typeof container.scrollTo === "function") {
        container.scrollTo({
          left: targetLeft,
          behavior: instant || prefersReduced ? "auto" : "smooth",
        });
      } else {
        container.scrollLeft = targetLeft;
      }
    },
    [],
  );

  const writeTimeToUrl = (nextEra: string, nextDish: string | null) => {
    if (typeof location === "undefined") return;
    const sp = new URLSearchParams(location.search);
    if (nextEra && nextEra !== ERA_ALL) {
      sp.set("era", nextEra);
    } else {
      sp.delete("era");
    }
    if (nextDish) {
      sp.set("journey", nextDish);
    } else {
      sp.delete("journey");
    }
    const qs = sp.toString();
    const nextUrl = `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`;
    const currentUrl = `${location.pathname}${location.search}${location.hash}`;
    if (nextUrl !== currentUrl) {
      history.replaceState(null, "", nextUrl);
    }
  };

  // Read-only hydration from the URL on mount: NEVER call replaceState here,
  // so sibling islands (AtlasPlaceCard, AtlasMapIsland) always read the intact
  // query string regardless of hydration order.
  useEffect(() => {
    if (typeof location === "undefined") return;
    const fromUrl = readAtlasTimeFromQuery(location.search, graph);
    if (fromUrl.eraId !== ERA_ALL) {
      eraRef.current = fromUrl.eraId;
      setEraId(fromUrl.eraId);
    }
    if (fromUrl.dishSlug !== null) {
      dishRef.current = fromUrl.dishSlug;
      setDishSlug(fromUrl.dishSlug);
    }
  }, [graph]);

  useEffect(() => {
    const onJourneySelected = (event: Event) => {
      const detail = (event as CustomEvent<{ dishSlug: string | null }>).detail;
      const nextDish = detail?.dishSlug ?? null;
      dishRef.current = nextDish;
      setDishSlug(nextDish);
      writeTimeToUrl(eraRef.current, nextDish);
    };
    const onBeatSelected = (event: Event) => {
      const detail = (
        event as CustomEvent<{ beatId: string | null; dishSlug?: string }>
      ).detail;
      if (detail?.dishSlug) {
        dishRef.current = detail.dishSlug;
        setDishSlug(detail.dishSlug);
        writeTimeToUrl(eraRef.current, detail.dishSlug);
      }
    };
    const onClearFocus = () => {
      if (dishRef.current === null) return;
      dishRef.current = null;
      setDishSlug(null);
      writeTimeToUrl(eraRef.current, null);
    };
    document.addEventListener("atlas:journey-selected", onJourneySelected);
    document.addEventListener("atlas:journey-beat-selected", onBeatSelected);
    document.addEventListener("atlas:place-selected", onClearFocus);
    document.addEventListener("atlas:variation-selected", onClearFocus);
    document.addEventListener("atlas:connection-selected", onClearFocus);
    return () => {
      document.removeEventListener("atlas:journey-selected", onJourneySelected);
      document.removeEventListener(
        "atlas:journey-beat-selected",
        onBeatSelected,
      );
      document.removeEventListener("atlas:place-selected", onClearFocus);
      document.removeEventListener("atlas:variation-selected", onClearFocus);
      document.removeEventListener("atlas:connection-selected", onClearFocus);
    };
  }, []);

  useEffect(() => {
    scrollPillIntoView(eraId, !hasInteractedRef.current);
  }, [eraId, scrollPillIntoView]);

  const selectEra = (nextEra: string) => {
    hasInteractedRef.current = true;
    const sameEra = eraRef.current === nextEra;
    eraRef.current = nextEra;
    setEraId(nextEra);
    writeTimeToUrl(nextEra, dishRef.current);
    document.dispatchEvent(
      new CustomEvent("atlas:era-changed", { detail: { eraId: nextEra } }),
    );
    if (sameEra) {
      scrollPillIntoView(nextEra, false);
    }
  };

  const onPillKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = Math.min(eras.length - 1, index + 1);
    } else if (event.key === "ArrowLeft") {
      nextIndex = Math.max(0, index - 1);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = eras.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const targetEra = eras[nextIndex];
    if (!targetEra) return;
    hasInteractedRef.current = true;
    pillRefs.current.get(targetEra.id)?.focus();
    scrollPillIntoView(targetEra.id, false);
  };

  const selectJourney = (nextSlug: string | null) => {
    dishRef.current = nextSlug;
    setDishSlug(nextSlug);
    writeTimeToUrl(eraRef.current, nextSlug);
    document.dispatchEvent(
      new CustomEvent("atlas:journey-selected", {
        detail: { dishSlug: nextSlug },
      }),
    );
  };

  const activeIndex = Math.max(
    0,
    eras.findIndex((e) => e.id === eraId),
  );
  const canStepPrev = activeIndex > 0;
  const canStepNext = activeIndex < eras.length - 1;

  if (eras.length <= 1 && journeys.length === 0) return null;

  return (
    <section
      className="atlas-era-ribbon"
      aria-label="Journeys through time"
      data-atlas-era-ribbon
    >
      <div className="atlas-era-ribbon__top">
        <span className="atlas-era-ribbon__label">Journeys through time</span>
        {journeys.length > 0 ? (
          <div className="atlas-era-ribbon__journey">
            <label className="atlas-era-ribbon__select-wrap">
              <span className="atlas-era-ribbon__select-label">
                Focus a dish
              </span>
              <select
                className="atlas-era-ribbon__select"
                aria-label="Focus a dish journey"
                value={dishSlug ?? ""}
                onChange={(event) => selectJourney(event.target.value || null)}
              >
                <option value="">All dishes ({journeys.length})</option>
                {journeys.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name} ({item.beats} beats)
                  </option>
                ))}
              </select>
            </label>
            {dishSlug ? (
              <button
                type="button"
                className="atlas-era-ribbon__clear"
                onClick={() => selectJourney(null)}
              >
                Clear focus
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="atlas-era-ribbon__bar">
        <button
          type="button"
          className="atlas-era-ribbon__step"
          aria-label="Previous era"
          disabled={!canStepPrev}
          onClick={() => {
            if (canStepPrev) selectEra(eras[activeIndex - 1].id);
          }}
        >
          ←
        </button>

        <div
          ref={pillsRef}
          className="atlas-era-ribbon__pills"
          role="group"
          aria-label="Filter journeys by era"
        >
          {eras.map((era, index) => {
            const isSelected = era.id === eraId;
            return (
              <button
                key={era.id}
                ref={(node) => {
                  if (node) {
                    pillRefs.current.set(era.id, node);
                  } else {
                    pillRefs.current.delete(era.id);
                  }
                }}
                type="button"
                className={
                  isSelected
                    ? "atlas-era-ribbon__pill is-active"
                    : "atlas-era-ribbon__pill"
                }
                aria-pressed={isSelected}
                data-atlas-era={era.id}
                onClick={() => selectEra(era.id)}
                onFocus={(event) => {
                  if (event.currentTarget.matches(":focus-visible")) {
                    scrollPillIntoView(era.id, false);
                  }
                }}
                onKeyDown={(event) => onPillKeyDown(event, index)}
              >
                <span className="atlas-era-ribbon__pill-label">
                  {era.label}
                </span>
                <span className="atlas-era-ribbon__pill-count">
                  {era.beatCount}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="atlas-era-ribbon__step"
          aria-label="Next era"
          disabled={!canStepNext}
          onClick={() => {
            if (canStepNext) selectEra(eras[activeIndex + 1].id);
          }}
        >
          →
        </button>
      </div>
    </section>
  );
}
