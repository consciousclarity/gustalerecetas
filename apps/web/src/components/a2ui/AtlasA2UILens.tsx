/**
 * Stage 2B — "Ask the Atlas" bidirectional A2UI Lens inside `/atlas`.
 *
 * Mounts inside `AtlasIsland`'s right-hand inspector panel alongside `PlacePanel`.
 *   - Map -> A2UI: selecting a place on `WorldMap` offers a 1-click button to
 *     explore that place's visible dishes through A2UI.
 *   - A2UI -> Map: clicking a dish's place focus button calls `onFocusPlace`,
 *     and toggling "Only claims with a source" syncs `AtlasIsland`'s `sourceOnly`
 *     filter directly.
 *   - Uses `mode: "atlas_lens"` so `AtlasMapSync` renders globe-focus controls
 *     rather than nesting a second MapLibre canvas inside `/atlas`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type A2UIActionCall,
  type A2UIComponentNode,
  type A2UIExplorationDataModel,
  parseSseEnvelope,
} from "../../lib/a2ui/protocol";
import type { MapDish } from "../../lib/api";
import { GUSTALE_A2UI_REGISTRY } from "./registry";

export interface AtlasA2UILensProps {
  selectedPlace: string | null;
  placeDishes: MapDish[];
  sourceOnly: boolean;
  locale?: string;
  onFocusPlace: (placeName: string) => void;
  onToggleSourceOnly: (next: boolean) => void;
}

export function AtlasA2UILens({
  selectedPlace,
  placeDishes,
  sourceOnly,
  locale,
  onFocusPlace,
  onToggleSourceOnly,
}: AtlasA2UILensProps) {
  const effectiveLocale =
    locale?.trim() ||
    (typeof document !== "undefined" && document.documentElement.lang
      ? document.documentElement.lang.slice(0, 10)
      : "en");
  const [queryText, setQueryText] = useState("");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [dataModel, setDataModel] = useState<Record<string, unknown>>({});
  const [rootId, setRootId] = useState<string | null>(null);
  const [components, setComponents] = useState<A2UIComponentNode[]>([]);
  const [plannerMode, setPlannerMode] = useState<
    "deterministic" | "llm" | null
  >(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const runLens = useCallback(
    async (opts: {
      slugs: string[];
      q?: string;
      sourced: boolean;
      action?: A2UIActionCall;
    }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);

      try {
        const res = await fetch("/api/a2ui/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            surfaceId: "atlas-lens",
            locale: effectiveLocale,
            mode: "atlas_lens",
            query: opts.q?.trim() || undefined,
            dishSlugs: opts.slugs,
            onlySourced: opts.sourced,
            action: opts.action,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(
            (body as { message?: string } | null)?.message ??
              `Atlas lens returned HTTP ${res.status}.`,
          );
        }

        if (!res.body) {
          throw new Error("Streaming response body is unavailable.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const env = parseSseEnvelope(frame);
            if (!env) continue;
            if ("updateDataModel" in env) {
              const model = env.updateDataModel
                .value as A2UIExplorationDataModel;
              setDataModel(model as unknown as Record<string, unknown>);
              setSelectedSlugs(model.selectedSlugs);
            } else if ("updateComponents" in env) {
              setRootId(env.updateComponents.rootId);
              setComponents(env.updateComponents.components);
            } else if ("done" in env) {
              setPlannerMode(env.done.plannerMode);
            } else if ("error" in env) {
              setError(env.error.message);
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError(
            err instanceof Error
              ? err.message
              : "Could not stream atlas lens results.",
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [effectiveLocale],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  const nodesById = useMemo(
    () => new Map(components.map((c) => [c.id, c])),
    [components],
  );

  const handleAction = useCallback(
    (action: A2UIActionCall) => {
      const payload = action.payload ?? {};
      if (
        action.name === "open_dish_page" &&
        typeof payload.slug === "string"
      ) {
        window.location.href = `/dishes/${encodeURIComponent(payload.slug)}`;
        return;
      }
      if (
        action.name === "compare_pair" &&
        typeof payload.a === "string" &&
        typeof payload.b === "string"
      ) {
        window.location.href = `/compare?a=${encodeURIComponent(payload.a)}&b=${encodeURIComponent(payload.b)}`;
        return;
      }
      if (
        action.name === "focus_map_place" &&
        typeof payload.placeLabel === "string"
      ) {
        onFocusPlace(payload.placeLabel);
        return;
      }

      const nextSourced =
        action.name === "filter_evidence" &&
        typeof payload.onlySourced === "boolean"
          ? payload.onlySourced
          : sourceOnly;

      if (action.name === "filter_evidence") {
        onToggleSourceOnly(nextSourced);
      }

      void runLens({
        slugs: selectedSlugs,
        q: queryText,
        sourced: nextSourced,
        action,
      });
    },
    [
      onFocusPlace,
      onToggleSourceOnly,
      queryText,
      runLens,
      selectedSlugs,
      sourceOnly,
    ],
  );

  const renderNode = useCallback(
    (id: string): React.ReactNode => {
      const renderTree = (nodeId: string): React.ReactNode => {
        const node = nodesById.get(nodeId);
        if (!node) return null;
        const renderer = GUSTALE_A2UI_REGISTRY[node.type];
        if (!renderer) return null;
        return renderer(node.props, {
          dataModel,
          nodesById,
          onAction: handleAction,
          renderNode: renderTree,
        });
      };
      return renderTree(id);
    },
    [dataModel, handleAction, nodesById],
  );

  const exploreHref =
    selectedSlugs.length > 0
      ? `/explore?dishes=${encodeURIComponent(selectedSlugs.join(","))}${sourceOnly ? "&sourced=1" : ""}`
      : "/explore";

  return (
    <div className="a2ui-lens">
      <div className="a2ui-lens__head">
        <p className="a2ui-eyebrow">
          ASK THE ATLAS · A2UI LENS
          {plannerMode && (
            <span>
              {" · "}
              {plannerMode === "llm" ? "AI-SYNTHESIZED" : "GROUNDED"}
            </span>
          )}
        </p>
        <p className="a2ui-muted">
          Ask by dish, ingredient, family, or place—results stay grounded in
          Gustale&apos;s published graph and sync with the map.
        </p>
      </div>

      {selectedPlace && placeDishes.length > 0 && (
        <button
          type="button"
          className="a2ui-chip a2ui-lens__place-btn"
          disabled={loading}
          onClick={() => {
            const topSlugs = placeDishes.slice(0, 4).map((d) => d.slug);
            setQueryText("");
            void runLens({ slugs: topSlugs, sourced: sourceOnly });
          }}
        >
          Explore {Math.min(4, placeDishes.length)} dish
          {placeDishes.length === 1 ? "" : "es"} from {selectedPlace}
        </button>
      )}

      <form
        className="a2ui-lens__form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!queryText.trim()) return;
          void runLens({
            slugs: [],
            q: queryText.trim(),
            sourced: sourceOnly,
          });
        }}
      >
        <label htmlFor="atlas-a2ui-query" className="a2ui-label">
          Explore by question or dish names
        </label>
        <div className="a2ui-picker-inputs">
          <input
            id="atlas-a2ui-query"
            type="search"
            className="a2ui-input"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="e.g. sour soups with lime, or Laksa and Tom Yum"
          />
          <button
            type="submit"
            className="a2ui-btn a2ui-btn--primary"
            disabled={loading}
          >
            {loading ? "Exploring…" : "Explore"}
          </button>
        </div>
      </form>

      <div className="a2ui-lens__footer-link">
        <a href={exploreHref}>Open full-page /explore →</a>
      </div>

      {error && (
        <p role="alert" className="a2ui-error">
          {error}
        </p>
      )}

      {rootId && (
        <div className="a2ui-surface a2ui-surface--compact">
          {renderNode(rootId)}
        </div>
      )}
    </div>
  );
}
