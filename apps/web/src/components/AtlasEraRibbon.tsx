import { useEffect, useMemo, useRef, useState } from "react";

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
  const urlReady = useRef(false);

  const [eraId, setEraId] = useState<string>(ERA_ALL);
  const [dishSlug, setDishSlug] = useState<string | null>(null);

  useEffect(() => {
    const fromUrl = readAtlasTimeFromQuery(location.search, graph);
    urlReady.current = true;
    if (fromUrl.eraId !== ERA_ALL) setEraId(fromUrl.eraId);
    if (fromUrl.dishSlug !== null) setDishSlug(fromUrl.dishSlug);
  }, [graph]);

  useEffect(() => {
    const onJourneySelected = (event: Event) => {
      const detail = (event as CustomEvent<{ dishSlug: string | null }>).detail;
      setDishSlug(detail?.dishSlug ?? null);
    };
    const onBeatSelected = (event: Event) => {
      const detail = (
        event as CustomEvent<{ beatId: string | null; dishSlug?: string }>
      ).detail;
      if (detail?.dishSlug) setDishSlug(detail.dishSlug);
    };
    const onClearFocus = () => {
      setDishSlug(null);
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
    if (!urlReady.current || typeof location === "undefined") return;
    const sp = new URLSearchParams(location.search);
    if (eraId && eraId !== ERA_ALL) {
      sp.set("era", eraId);
    } else {
      sp.delete("era");
    }
    if (dishSlug) {
      sp.set("journey", dishSlug);
    } else {
      sp.delete("journey");
    }
    const qs = sp.toString();
    const nextUrl = `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`;
    const currentUrl = `${location.pathname}${location.search}${location.hash}`;
    if (nextUrl !== currentUrl) {
      history.replaceState(null, "", nextUrl);
    }
  }, [eraId, dishSlug]);

  const selectEra = (nextEra: string) => {
    setEraId(nextEra);
    document.dispatchEvent(
      new CustomEvent("atlas:era-changed", { detail: { eraId: nextEra } }),
    );
  };

  const selectJourney = (nextSlug: string | null) => {
    setDishSlug(nextSlug);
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
          className="atlas-era-ribbon__pills"
          role="group"
          aria-label="Filter journeys by era"
        >
          {eras.map((era) => {
            const isSelected = era.id === eraId;
            return (
              <button
                key={era.id}
                type="button"
                className={
                  isSelected
                    ? "atlas-era-ribbon__pill is-active"
                    : "atlas-era-ribbon__pill"
                }
                aria-pressed={isSelected}
                data-atlas-era={era.id}
                onClick={() => selectEra(era.id)}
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
