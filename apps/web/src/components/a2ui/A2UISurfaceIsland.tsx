/**
 * Gustale A2UI Explorer Island (`/explore`).
 *
 * Mirrors `DishCompareIsland.tsx`:
 *   - `apps/web` stays `output: 'static'` — the island hydrates client-side
 *     and talks to same-origin `/api/a2ui/stream` (Caddy proxies to Fastify).
 *   - The URL (`?dishes=a,b,c&sourced=1`) is the single source of truth via
 *     `history.replaceState` so views stay bookmarkable and shareable.
 *   - Stage 1 runs deterministically ($0 LLM cost); Stage 2 adds MiniMax
 *     natural-language planning behind the same SSE wire contract.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type A2UIActionCall,
  type A2UIComponentNode,
  type A2UIExplorationDataModel,
  parseExploreUrlParams,
  parseSseEnvelope,
} from "../../lib/a2ui/protocol";
import { GUSTALE_A2UI_REGISTRY } from "./registry";

export interface ExploreCatalogueEntry {
  slug: string;
  name: string;
}

export interface ExploreQuickPick {
  label: string;
  slugs: string[];
  description: string;
}

interface A2UISurfaceIslandProps {
  catalogue: ExploreCatalogueEntry[];
  quickPicks: ExploreQuickPick[];
  locale?: string;
}

export function A2UISurfaceIsland({
  catalogue,
  quickPicks,
  locale,
}: A2UISurfaceIslandProps) {
  const effectiveLocale =
    locale?.trim() ||
    (typeof document !== "undefined" && document.documentElement.lang
      ? document.documentElement.lang.slice(0, 10)
      : "en");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [onlySourced, setOnlySourced] = useState(false);
  const [queryText, setQueryText] = useState("");
  const [pickerSlug, setPickerSlug] = useState("");

  const [dataModel, setDataModel] = useState<Record<string, unknown>>({});
  const [rootId, setRootId] = useState<string | null>(null);
  const [components, setComponents] = useState<A2UIComponentNode[]>([]);
  const [plannerMode, setPlannerMode] = useState<
    "deterministic" | "llm" | null
  >(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const catalogueMap = useMemo(
    () => new Map(catalogue.map((c) => [c.slug, c.name])),
    [catalogue],
  );

  const syncUrl = useCallback(
    (slugs: string[], sourced: boolean, q: string) => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams();
      if (slugs.length > 0) params.set("dishes", slugs.join(","));
      if (sourced) params.set("sourced", "1");
      if (q.trim()) params.set("q", q.trim());
      const next = params.toString()
        ? `${window.location.pathname}?${params.toString()}`
        : window.location.pathname;
      window.history.replaceState(null, "", next);
    },
    [],
  );

  const streamSurface = useCallback(
    async (opts: {
      slugs: string[];
      sourced: boolean;
      q?: string;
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
            surfaceId: "explore-main",
            locale: effectiveLocale,
            mode: "explore",
            query: opts.q?.trim() || undefined,
            dishSlugs: opts.slugs,
            onlySourced: opts.sourced,
            action: opts.action,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => null);
          const msg =
            (body as { message?: string } | null)?.message ??
            `Atlas explorer returned HTTP ${res.status}.`;
          throw new Error(msg);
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
            const envelope = parseSseEnvelope(frame);
            if (!envelope) continue;

            if ("updateDataModel" in envelope) {
              const nextModel = envelope.updateDataModel
                .value as A2UIExplorationDataModel;
              setDataModel(nextModel as unknown as Record<string, unknown>);
              setSelectedSlugs(nextModel.selectedSlugs);
              setOnlySourced(nextModel.onlySourced);
              syncUrl(
                nextModel.selectedSlugs,
                nextModel.onlySourced,
                nextModel.query ?? "",
              );
            } else if ("updateComponents" in envelope) {
              setRootId(envelope.updateComponents.rootId);
              setComponents(envelope.updateComponents.components);
            } else if ("done" in envelope) {
              setPlannerMode(envelope.done.plannerMode);
            } else if ("error" in envelope) {
              setError(envelope.error.message);
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError(
            err instanceof Error
              ? err.message
              : "Could not stream this atlas surface.",
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [effectiveLocale, syncUrl],
  );

  // Hydrate initial state from URL query string on mount
  useEffect(() => {
    const initial = parseExploreUrlParams(window.location.search);
    setSelectedSlugs(initial.slugs);
    setOnlySourced(initial.onlySourced);
    setQueryText(initial.query);

    if (initial.slugs.length > 0 || initial.query.length > 0) {
      void streamSurface({
        slugs: initial.slugs,
        sourced: initial.onlySourced,
        q: initial.query,
      });
    }

    return () => abortRef.current?.abort();
  }, [streamSurface]);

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

      const nextSourced =
        action.name === "filter_evidence" &&
        typeof payload.onlySourced === "boolean"
          ? payload.onlySourced
          : onlySourced;

      void streamSurface({
        slugs: selectedSlugs,
        sourced: nextSourced,
        q: queryText,
        action,
      });
    },
    [onlySourced, queryText, selectedSlugs, streamSurface],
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

  const addPickedDish = () => {
    if (!pickerSlug || selectedSlugs.includes(pickerSlug)) return;
    const next = [...selectedSlugs, pickerSlug].slice(0, 4);
    setPickerSlug("");
    void streamSurface({ slugs: next, sourced: onlySourced, q: queryText });
  };

  const handleQuerySubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!queryText.trim() && selectedSlugs.length === 0) return;
    void streamSurface({
      slugs: selectedSlugs,
      sourced: onlySourced,
      q: queryText,
    });
  };

  return (
    <div className="a2ui-workspace">
      {/* Quick-pick flagship sets */}
      {quickPicks.length > 0 && (
        <section className="a2ui-quickpicks" aria-label="Curated starting sets">
          <p className="a2ui-eyebrow">START WITH A CURATED SET</p>
          <div className="a2ui-chip-row">
            {quickPicks.map((pick) => (
              <button
                key={pick.label}
                type="button"
                className="a2ui-chip"
                title={pick.description}
                onClick={() => {
                  setQueryText("");
                  void streamSurface({
                    slugs: pick.slugs,
                    sourced: onlySourced,
                  });
                }}
              >
                {pick.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Dish selector (up to 4 dishes) + prompt box */}
      <section
        className="a2ui-controls a2ui-card"
        aria-label="Explorer controls"
      >
        <div className="a2ui-picker-row">
          <label htmlFor="a2ui-dish-select" className="a2ui-label">
            Add a published dish (up to 4)
          </label>
          <div className="a2ui-picker-inputs">
            <select
              id="a2ui-dish-select"
              className="a2ui-select"
              value={pickerSlug}
              onChange={(e) => setPickerSlug(e.target.value)}
              disabled={selectedSlugs.length >= 4}
            >
              <option value="">Choose a dish…</option>
              {catalogue.map((item) => (
                <option
                  key={item.slug}
                  value={item.slug}
                  disabled={selectedSlugs.includes(item.slug)}
                >
                  {item.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="a2ui-btn"
              onClick={addPickedDish}
              disabled={!pickerSlug || selectedSlugs.length >= 4 || loading}
            >
              Add dish
            </button>
          </div>
        </div>

        {selectedSlugs.length > 0 && (
          <div className="a2ui-selected-strip">
            {selectedSlugs.map((slug) => {
              const groundedDish = (
                dataModel.dishes as
                  | Record<string, { name?: string }>
                  | undefined
              )?.[slug];
              const displayLabel =
                groundedDish?.name ?? catalogueMap.get(slug) ?? slug;
              return (
                <span key={slug} className="a2ui-selected-pill">
                  {displayLabel}
                  <button
                    type="button"
                    className="a2ui-selected-pill__remove"
                    aria-label={`Remove ${displayLabel}`}
                    onClick={() => {
                      const next = selectedSlugs.filter((s) => s !== slug);
                      if (next.length === 0) {
                        setSelectedSlugs([]);
                        setRootId(null);
                        setComponents([]);
                        syncUrl([], onlySourced, "");
                      } else {
                        void streamSurface({
                          slugs: next,
                          sourced: onlySourced,
                          q: queryText,
                        });
                      }
                    }}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        )}

        <form className="a2ui-query-form" onSubmit={handleQuerySubmit}>
          <label htmlFor="a2ui-query-input" className="a2ui-label">
            Or name dishes to explore together
          </label>
          <div className="a2ui-picker-inputs">
            <input
              id="a2ui-query-input"
              type="search"
              className="a2ui-input"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="e.g. sour soups with lime, Thailand dishes, or Laksa and Tom Yum"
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
      </section>

      {error && (
        <p role="alert" className="a2ui-error">
          {error}
        </p>
      )}

      {loading && !rootId && (
        <p className="a2ui-muted" aria-live="polite">
          Grounding dishes, lineages, ingredients, and sources…
        </p>
      )}

      {rootId && (
        <div className="a2ui-surface">
          {plannerMode && (
            <p className="a2ui-eyebrow" aria-live="polite">
              {plannerMode === "llm"
                ? "SURFACE MODE · AI-SYNTHESIZED FROM ATLAS"
                : "SURFACE MODE · GROUNDED IN ATLAS"}
            </p>
          )}
          {renderNode(rootId)}
        </div>
      )}
    </div>
  );
}
