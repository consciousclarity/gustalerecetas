/**
 * Hybrid A2UI Surface Planner (Stage 1 deterministic + Stage 2 opt-in MiniMax).
 *
 * Stage 1 (default, $0 LLM cost):
 *   Composes deterministic, catalog-validated A2UI v1.0 component trees
 *   directly from the PostgreSQL/PostGIS data model.
 *
 * Stage 2 (opt-in via `A2UI_LIVE_PLANNER=true` + `MINIMAX_API_KEY`):
 *   Calls MiniMax ONLY when an open-ended natural-language `query` is present
 *   (structured button/filter actions stay deterministic at $0 cost). Every
 *   MiniMax output is strictly validated against `catalog.v1.json`,
 *   `citedSourceIds ⊆ dataModel.sources`, and `assertNoResearchFurniture`,
 *   falling back cleanly to the deterministic surface on any error.
 */

import {
  applyMiniMaxPlanToSurface,
  DEFAULT_MINIMAX_TEXT_MODEL,
  type MiniMaxPlannerCallOptions,
  requestMiniMaxPlan,
} from "./minimax-planner.js";
import {
  type A2UIComponentNode,
  type A2UIExplorationDataModel,
  type A2UIStreamRequest,
  a2uiComponentNodeSchema,
} from "./protocol.js";

export interface PlannedSurfaceBatch {
  rootId: string;
  components: A2UIComponentNode[];
  plannerMode: "deterministic" | "llm";
}

export interface PlanSurfaceOptions {
  livePlanner?: boolean;
  apiKey?: string;
  model?: string;
  fetchImpl?: MiniMaxPlannerCallOptions["fetchImpl"];
  timeoutMs?: number;
  onFallback?: (reason: string) => void;
}

function buildDeterministicSynthesisText(
  model: A2UIExplorationDataModel,
): string {
  const names = model.selectedSlugs.map((s) => model.dishes[s]?.name ?? s);
  const sharedIng = model.matrix.ingredients
    .filter((row) => row.sharedByAll)
    .map((row) => row.name);
  const sharedCat = model.matrix.categories
    .filter((row) => row.sharedByAll)
    .map((row) => row.name);

  const parts: string[] = [model.verdict.headline];
  if (sharedIng.length > 0) {
    parts.push(
      `All ${names.length} share ${sharedIng.slice(0, 5).join(", ")}.`,
    );
  } else if (sharedCat.length > 0) {
    parts.push(
      `Across the group, shared ingredient categories include ${sharedCat.slice(0, 5).join(", ")}.`,
    );
  }
  if (model.journey.beats.length > 0) {
    parts.push(
      `${model.journey.beats.length} dated historical chapter${model.journey.beats.length === 1 ? "" : "s"} ${model.onlySourced ? "(sourced filter active) " : ""}${model.journey.beats.length === 1 ? "is" : "are"} recorded across these dishes.`,
    );
  }
  return parts.join(" ").slice(0, 680);
}

/**
 * Stage 1 deterministic composer — zero LLM dependency, sub-millisecond,
 * and schema-validated on every emitted component node.
 */
export function buildDeterministicSurface(
  model: A2UIExplorationDataModel,
  mode: A2UIStreamRequest["mode"] = "explore",
): PlannedSurfaceBatch {
  const children: string[] = [];
  const components: A2UIComponentNode[] = [];

  const title = model.selectedSlugs
    .map((slug) => model.dishes[slug]?.name ?? slug)
    .join(" · ");

  const actions: Array<{
    label: string;
    active?: boolean;
    onClick: { name: string; payload?: Record<string, unknown> };
  }> = [
    {
      label: model.onlySourced
        ? "Showing sourced claims only"
        : "Only claims with a source",
      active: model.onlySourced,
      onClick: {
        name: "filter_evidence",
        payload: { onlySourced: !model.onlySourced },
      },
    },
  ];

  if (model.selectedSlugs.length === 2) {
    actions.push({
      label: "Open classic 2-dish /compare",
      onClick: {
        name: "compare_pair",
        payload: { a: model.selectedSlugs[0], b: model.selectedSlugs[1] },
      },
    });
  }

  children.push("header");
  components.push({
    id: "header",
    type: "SectionHeader",
    props: {
      eyebrow:
        model.selectedSlugs.length > 1
          ? `ATLAS EXPLORER · ${model.selectedSlugs.length} DISHES`
          : "ATLAS EXPLORER · 1 DISH",
      title,
      subtitle:
        model.query ??
        "Grounded directly in Gustale's published dishes, lineages, ingredients, and sourced history.",
      actions,
    },
  });

  const cardIds: string[] = [];
  for (const slug of model.selectedSlugs) {
    const cardId = `dish-${slug}`;
    cardIds.push(cardId);
    components.push({
      id: cardId,
      type: "DishCard",
      props: {
        dishRef: { "@path": `/dishes/${slug}` },
        variant: "compact",
        showNativeName: true,
        onOpen: { name: "open_dish_page", payload: { slug } },
        ...(model.selectedSlugs.length > 1
          ? { onRemove: { name: "remove_dish", payload: { slug } } }
          : {}),
      },
    });
  }

  children.push("dish-grid");
  components.push({
    id: "dish-grid",
    type: "Grid",
    props: {
      columns:
        mode === "atlas_lens" ? 2 : Math.min(4, Math.max(2, cardIds.length)),
      children: cardIds,
    },
  });

  if (model.verdict.pairs.length > 0) {
    children.push("verdict");
    components.push({
      id: "verdict",
      type: "LineageVerdictBanner",
      props: {
        verdictRef: { "@path": "/verdict" },
        showExplanations: true,
      },
    });
  }

  if (model.edges.length > 0) {
    children.push("connections");
    components.push({
      id: "connections",
      type: "ConnectionStrip",
      props: {
        edgesRef: { "@path": "/edges" },
        onlySourced: model.onlySourced,
        onNodeClick: { name: "open_dish_page" },
      },
    });
  }

  children.push("geo-pins");
  components.push({
    id: "geo-pins",
    type: "AtlasMapSync",
    props: {
      viewportRef: { "@path": "/viewport" },
      mode: mode === "atlas_lens" ? "sync_atlas_globe" : "summary_pins",
      onPlaceSelect: { name: "focus_map_place" },
    },
  });

  if (
    model.matrix.ingredients.length > 0 ||
    model.matrix.categories.length > 0
  ) {
    children.push("ingredient-matrix");
    components.push({
      id: "ingredient-matrix",
      type: "IngredientDiffMatrix",
      props: {
        matrixRef: { "@path": "/matrix" },
        mode: "both",
      },
    });
  }

  if (model.journey.beats.length > 0) {
    children.push("journey-beats");
    components.push({
      id: "journey-beats",
      type: "JourneyBeatStrip",
      props: {
        beatsRef: { "@path": "/journey/beats" },
        movementsRef: { "@path": "/journey/movements" },
      },
    });
  }

  children.push("synthesis");
  components.push({
    id: "synthesis",
    type: "SynthesisNote",
    props: {
      mode: "deterministic",
      body: buildDeterministicSynthesisText(model),
      citedSourceIds: model.sources.map((s) => s.id),
      gapsNoted: model.gaps,
    },
  });

  if (model.sources.length > 0) {
    children.push("sources");
    components.push({
      id: "sources",
      type: "SourceList",
      props: {
        heading: "Exploration sources",
        sourcesRef: { "@path": "/sources" },
        collapsedByDefault: true,
      },
    });
  }

  components.unshift({
    id: "root",
    type: "Stack",
    props: {
      direction: "vertical",
      gap: "lg",
      children,
    },
  });

  const validated = components.map((node) =>
    a2uiComponentNodeSchema.parse(node),
  );
  return {
    rootId: "root",
    components: validated,
    plannerMode: "deterministic",
  };
}

/**
 * Hybrid Stage 2 planner:
 *   - Runs deterministic surface composition first (always valid).
 *   - If `livePlanner` is enabled, `apiKey` is present, and the user submitted
 *     an open-ended text `query` (not just clicking a filter chip), invokes
 *     MiniMax to produce a grounded `SynthesisNote` + section emphasis.
 *   - On any error or timeout, falls back cleanly to the deterministic surface.
 */
export async function planA2UISurface(
  input: A2UIStreamRequest,
  model: A2UIExplorationDataModel,
  signal?: AbortSignal,
  options?: PlanSurfaceOptions,
): Promise<PlannedSurfaceBatch> {
  const base = buildDeterministicSurface(model, input.mode);

  const liveEnabled =
    options?.livePlanner ?? process.env.A2UI_LIVE_PLANNER === "true";
  const apiKey = options?.apiKey ?? process.env.MINIMAX_API_KEY ?? "";
  const hasFreeTextQuery = Boolean(input.query?.trim());
  const isPureFilterAction =
    input.action?.name === "filter_evidence" ||
    input.action?.name === "remove_dish" ||
    input.action?.name === "add_dish";

  if (!liveEnabled || !apiKey || !hasFreeTextQuery || isPureFilterAction) {
    return base;
  }

  try {
    const plan = await requestMiniMaxPlan(input, model, {
      apiKey,
      model:
        options?.model ??
        process.env.MINIMAX_TEXT_MODEL ??
        DEFAULT_MINIMAX_TEXT_MODEL,
      fetchImpl: options?.fetchImpl,
      timeoutMs: options?.timeoutMs,
      signal,
    });
    return {
      rootId: base.rootId,
      components: applyMiniMaxPlanToSurface(base.components, plan),
      plannerMode: "llm",
    };
  } catch (err) {
    options?.onFallback?.(err instanceof Error ? err.message : String(err));
    return base;
  }
}
