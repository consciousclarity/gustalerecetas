/**
 * Stage 2 MiniMax Text Planner for Gustale A2UI surfaces.
 *
 * SECURITY & EPISTEMIC GUARANTEES:
 *   1. Opt-in only: requires BOTH `A2UI_LIVE_PLANNER=true` AND `MINIMAX_API_KEY`.
 *      CI and local dev default to `false` (zero accidental spend).
 *   2. Server-side key isolation: `redactKey` strips any accidental key echo
 *      from error strings; key is never returned or logged.
 *   3. Grounding-only prompt: MiniMax receives ONLY the already-verified,
 *      sanitized `A2UIExplorationDataModel` summary (never raw DB rows or
 *      research furniture) and outputs a constrained JSON plan:
 *        - `synthesisBody`: concise grounded reader summary (<= 650 chars)
 *        - `citedSourceIds`: subset of `dataModel.sources[].id` ONLY
 *        - `sectionOrder`: optional reordering of existing deterministic section IDs
 *   4. Fail-safe fallback: any network timeout (8s), non-200 HTTP status,
 *      malformed JSON, or research-furniture leak falls back cleanly to the
 *      deterministic surface without failing the user's SSE stream.
 */

import { z } from "zod";
import {
  type A2UIExplorationDataModel,
  type A2UIStreamRequest,
  a2uiComponentNodeSchema,
} from "./protocol.js";
import { assertNoResearchFurniture } from "./sanitize.js";

export const MINIMAX_TEXT_ENDPOINT =
  "https://api.minimax.io/v1/text/chatcompletion_v2";

export const DEFAULT_MINIMAX_TEXT_MODEL = "MiniMax-Text-01";

const REORDERABLE_SECTIONS = new Set([
  "verdict",
  "connections",
  "geo-pins",
  "ingredient-matrix",
  "journey-beats",
]);

const llmPlanResponseSchema = z.object({
  synthesisBody: z.string().trim().min(10).max(650),
  citedSourceIds: z.array(z.string().trim().min(1)).max(24).default([]),
  sectionOrder: z.array(z.string().trim().min(1)).max(8).optional(),
});

export type ValidatedMiniMaxPlan = z.infer<typeof llmPlanResponseSchema>;

export function redactMiniMaxKey(text: string, apiKey: string): string {
  if (!apiKey) return text;
  return text.split(apiKey).join("[REDACTED]");
}

/** Build a compact, strictly reader-safe grounding summary for MiniMax. */
export function buildPlannerPromptContext(
  input: A2UIStreamRequest,
  model: A2UIExplorationDataModel,
): string {
  const summary = {
    userQuery: input.query ?? null,
    locale: model.locale,
    onlySourced: model.onlySourced,
    dishes: model.selectedSlugs.map((slug) => {
      const d = model.dishes[slug];
      return {
        slug,
        name: d?.name ?? slug,
        family: d?.family ?? null,
        places: (d?.places ?? []).map((p) => p.name),
        depthAvailable: d?.depthAvailable ?? false,
      };
    }),
    verdict: {
      overallKind: model.verdict.overallKind,
      headline: model.verdict.headline,
      pairs: model.verdict.pairs.map((p) => ({
        pair: `${p.dishAName} vs ${p.dishBName}`,
        kind: p.kind,
        sharedLineages: p.sharedLineages.map((l) => ({
          lineage: l.lineageName,
          roleA: l.roleA,
          roleB: l.roleB,
        })),
      })),
    },
    sharedIngredients: model.matrix.ingredients
      .filter((r) => r.sharedCount > 1)
      .slice(0, 10)
      .map((r) => `${r.name} (${r.sharedCount}/${model.selectedSlugs.length})`),
    sharedCategories: model.matrix.categories
      .filter((r) => r.sharedCount > 1)
      .slice(0, 10)
      .map((r) => `${r.name} (${r.sharedCount}/${model.selectedSlugs.length})`),
    beatCount: model.journey.beats.length,
    movementCount: model.journey.movements.length,
    sources: model.sources.slice(0, 20).map((s) => ({
      id: s.id,
      title: s.title,
      year: s.year,
      evidence: s.evidence,
    })),
    gaps: model.gaps,
  };
  return JSON.stringify(summary);
}

/** Extract JSON object even if the model wraps it in markdown fences. */
export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in MiniMax response");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

export interface MiniMaxPlannerCallOptions {
  apiKey: string;
  model?: string;
  endpoint?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

/**
 * Call MiniMax chat completion to produce a grounded synthesis and optional
 * section ordering strictly constrained to verified DB source IDs.
 */
export async function requestMiniMaxPlan(
  input: A2UIStreamRequest,
  dataModel: A2UIExplorationDataModel,
  opts: MiniMaxPlannerCallOptions,
): Promise<ValidatedMiniMaxPlan> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const endpoint = opts.endpoint ?? MINIMAX_TEXT_ENDPOINT;
  const modelName = opts.model ?? DEFAULT_MINIMAX_TEXT_MODEL;
  const timeoutMs = opts.timeoutMs ?? 8000;

  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  const onParentAbort = () => timeoutController.abort();
  opts.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const systemPrompt = [
      "You are the editorial synthesis planner for Gustale (an evidence-graded culinary atlas).",
      "Respond ONLY with a single JSON object matching:",
      '{"synthesisBody": string (<= 600 chars), "citedSourceIds": string[], "sectionOrder": string[]}',
      "Rules:",
      "- Never claim descent when verdict.overallKind is parallel, shared_concept, family_only, or unconnected.",
      "- Never invent dishes, dates, coordinates, or citations not present in the provided JSON.",
      "- citedSourceIds MUST only contain ids from sources[].id.",
      '- sectionOrder (optional) may only reorder subsets of ["verdict","connections","geo-pins","ingredient-matrix","journey-beats"].',
      "- Write concise, scholarly, plain prose without internal keys or markdown.",
    ].join("\n");

    const userPrompt = `Grounded Gustale data:\n${buildPlannerPromptContext(input, dataModel)}`;

    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        temperature: 0.2,
        max_tokens: 450,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: timeoutController.signal,
    });

    if (!res.ok) {
      throw new Error(`MiniMax planner HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      reply?: string;
    };
    const content =
      payload.choices?.[0]?.message?.content ?? payload.reply ?? "";
    if (!content.trim()) {
      throw new Error("MiniMax planner returned empty content");
    }

    const parsed = llmPlanResponseSchema.parse(extractJsonObject(content));
    assertNoResearchFurniture(parsed);

    // Enforce strict citation grounding: drop any ID not in dataModel.sources
    const validSourceIds = new Set(dataModel.sources.map((s) => s.id));
    const groundedCitations = parsed.citedSourceIds.filter((id) =>
      validSourceIds.has(id),
    );

    const safeOrder = parsed.sectionOrder?.filter((id) =>
      REORDERABLE_SECTIONS.has(id),
    );

    return {
      synthesisBody: parsed.synthesisBody,
      citedSourceIds:
        groundedCitations.length > 0
          ? groundedCitations
          : dataModel.sources.map((s) => s.id),
      sectionOrder: safeOrder && safeOrder.length > 0 ? safeOrder : undefined,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new Error(redactMiniMaxKey(rawMsg, opts.apiKey));
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Apply a validated MiniMax plan onto an already-built deterministic component
 * tree (reordering middle sections + upgrading SynthesisNote to `ai_synthesis`).
 */
export function applyMiniMaxPlanToSurface(
  baseComponents: z.infer<typeof a2uiComponentNodeSchema>[],
  plan: ValidatedMiniMaxPlan,
): z.infer<typeof a2uiComponentNodeSchema>[] {
  const updated = baseComponents.map((node) => {
    if (node.id === "synthesis" && node.type === "SynthesisNote") {
      return {
        ...node,
        props: {
          ...node.props,
          mode: "ai_synthesis",
          body: plan.synthesisBody,
          citedSourceIds: plan.citedSourceIds,
        },
      };
    }

    if (
      node.id === "root" &&
      node.type === "Stack" &&
      plan.sectionOrder &&
      Array.isArray(node.props.children)
    ) {
      const existing = node.props.children.map(String);
      const middlePresent = existing.filter((id) =>
        REORDERABLE_SECTIONS.has(id),
      );
      const desiredMiddle = [
        ...plan.sectionOrder.filter((id) => middlePresent.includes(id)),
        ...middlePresent.filter((id) => !plan.sectionOrder?.includes(id)),
      ];
      let cursor = 0;
      const reordered = existing.map((id) =>
        REORDERABLE_SECTIONS.has(id) ? (desiredMiddle[cursor++] ?? id) : id,
      );
      return {
        ...node,
        props: {
          ...node.props,
          children: reordered,
        },
      };
    }

    return node;
  });

  return updated.map((node) => a2uiComponentNodeSchema.parse(node));
}
