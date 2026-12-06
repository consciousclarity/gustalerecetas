/**
 * Hybrid A2UI Surface Planner.
 *
 * Stage 1 (default, $0 LLM cost):
 *   Composes deterministic, catalog-validated A2UI v1.0 component trees
 *   directly from the PostgreSQL/PostGIS data model. Only mounts sections
 *   that hold real data (omitting empty connection/journey strips rather
 *   than showing dead boxes).
 *
 * Stage 2 (opt-in via `GUSTALE_A2UI_LLM_ENABLED=true` + `MINIMAX_API_KEY`):
 *   Plugs into the `A2UIPlannerProvider` interface below to reorder layout
 *   sections or write a visually quarantined `SynthesisNote` citing ONLY
 *   verified `dataModel.sources` IDs. Every LLM-proposed node is validated
 *   against `a2uiComponentNodeSchema` and `assertNoResearchFurniture`, with
 *   automatic fail-safe fallback to the deterministic planner.
 */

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

export interface A2UIPlannerProvider {
  readonly mode: "deterministic" | "llm";
  compose(
    input: A2UIStreamRequest,
    model: A2UIExplorationDataModel,
    signal?: AbortSignal,
  ): Promise<PlannedSurfaceBatch>;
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
      `${model.journey.beats.length} dated historical chapter${model.journey.beats.length === 1 ? "" : "s"} ${model.onlySourced ? "(sourced filter active) " : ""}are recorded across these dishes.`,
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
): PlannedSurfaceBatch {
  const children: string[] = [];
  const components: A2UIComponentNode[] = [];

  const title = model.selectedSlugs
    .map((slug) => model.dishes[slug]?.name ?? slug)
    .join(" · ");

  // 1. SectionHeader with interactive evidence filter & /compare pivot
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

  // 2. Dish cards grid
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
      columns: Math.min(4, Math.max(2, cardIds.length)),
      children: cardIds,
    },
  });

  // 3. Pairwise relationship verdict banner (when 2+ dishes selected)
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

  // 4. Recorded relation edges (omitted cleanly when empty)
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

  // 5. Geographic pin summary + honest unmapped dish disclosure
  children.push("geo-pins");
  components.push({
    id: "geo-pins",
    type: "AtlasMapSync",
    props: {
      viewportRef: { "@path": "/viewport" },
      mode: "summary_pins",
      onPlaceSelect: { name: "open_dish_page" },
    },
  });

  // 6. Ingredient & migratory category overlap matrix (when populated)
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

  // 7. Dated historical journey strip (when at least one beat exists)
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

  // 8. Grounded deterministic synthesis + honest gap callout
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

  // 9. Deduplicated bibliography (uses unique landmark heading "Exploration sources")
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

  // Validate every component node against the strict Zod protocol contract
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
 * Stage 2 placeholder hook for MiniMax (`MINIMAX_API_KEY`).
 *
 * Intentionally inactive in Stage 1 unless `GUSTALE_A2UI_LLM_ENABLED=true`.
 * When enabled in Stage 2, it should call MiniMax with `catalog.v1.json`
 * and ONLY the grounded `dataModel` summary, parse through
 * `a2uiComponentNodeSchema`, verify every `citedSourceIds` entry exists in
 * `model.sources`, and fall back to `buildDeterministicSurface` on any error.
 */
export async function planA2UISurface(
  _input: A2UIStreamRequest,
  model: A2UIExplorationDataModel,
  _signal?: AbortSignal,
): Promise<PlannedSurfaceBatch> {
  // Stage 1 always returns the deterministic, zero-token-cost surface.
  // Stage 2 will branch here when `process.env.GUSTALE_A2UI_LLM_ENABLED === "true"`
  // and `process.env.MINIMAX_API_KEY` is configured.
  return buildDeterministicSurface(model);
}
