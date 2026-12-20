/**
 * Opt-in MiniMax Planner for Stage 3 Contributor Draft Copilot (`POST /api/a2ui/draft-assist`).
 *
 * SECURITY & EPISTEMIC GUARANTEES:
 *   1. Opt-in only: requires BOTH `A2UI_LIVE_PLANNER=true` AND `MINIMAX_API_KEY`.
 *      CI and local dev default to deterministic mode ($0 LLM spend).
 *   2. Never fabricates coordinates or slugs: `origin` stays strictly bound to
 *      PostGIS `geoCandidates`; `slugAvailable` and `duplicates` stay DB-grounded.
 *   3. Every extracted claim is forced to `evidence: "unverified"` in code.
 *   4. Fail-safe fallback: any network timeout (8s), non-200 status, malformed
 *      JSON, or research-furniture leak falls back cleanly to the deterministic
 *      surface without failing the contributor's request.
 */

import { z } from "zod";
import {
  type DraftAssistRequest,
  type DraftAssistResponse,
  type DraftClaimCheck,
  slugifyDishName,
} from "./draft-copilot.js";
import {
  DEFAULT_MINIMAX_TEXT_MODEL,
  extractJsonObject,
  MINIMAX_TEXT_ENDPOINT,
  type MiniMaxPlannerCallOptions,
  redactMiniMaxKey,
} from "./minimax-planner.js";
import { assertNoResearchFurniture } from "./sanitize.js";

const llmDraftPlanSchema = z.object({
  canonicalName: z.string().trim().min(2).max(200).optional(),
  shortDescription: z.string().trim().min(10).max(480),
  longDescription: z.string().trim().min(10).max(4000).optional(),
  claims: z.array(z.string().trim().min(12).max(320)).max(6).optional(),
});

export type ValidatedDraftMiniMaxPlan = z.infer<typeof llmDraftPlanSchema>;

export interface PlanDraftSurfaceOptions {
  livePlanner?: boolean;
  apiKey?: string;
  model?: string;
  endpoint?: string;
  fetchImpl?: MiniMaxPlannerCallOptions["fetchImpl"];
  timeoutMs?: number;
  onFallback?: (reason: string) => void;
}

export async function requestDraftMiniMaxPlan(
  request: DraftAssistRequest,
  base: DraftAssistResponse,
  opts: MiniMaxPlannerCallOptions,
): Promise<ValidatedDraftMiniMaxPlan> {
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
      "You are the editorial draft-structuring assistant for Gustale (an evidence-graded culinary atlas).",
      "Respond ONLY with a single JSON object matching:",
      '{"canonicalName": string (optional), "shortDescription": string (<= 480 chars), "longDescription": string (optional, <= 4000 chars), "claims": string[] (max 6 atomic factual claims)}',
      "Rules:",
      "- Use ONLY facts present in the contributor's notes; never invent history, dates, coordinates, or citations.",
      "- Write concise, neutral encyclopedic prose in the requested locale without markdown or internal keys.",
      "- Keep claims atomic (one verifiable historical, regional, or ingredient statement per string).",
    ].join("\n");

    const userPrompt = JSON.stringify({
      locale: request.locale,
      explicitDishName: request.dishName ?? null,
      notes: request.notes.slice(0, 4000),
      matchedGeoPlaces: base.dataModel.geoCandidates.map((g) => g.name),
      existingDuplicates: base.dataModel.duplicates.map((d) => d.name),
    });

    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        temperature: 0.2,
        max_tokens: 600,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: timeoutController.signal,
    });

    if (!res.ok) {
      throw new Error(`MiniMax draft planner HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      reply?: string;
    };
    const content =
      payload.choices?.[0]?.message?.content ?? payload.reply ?? "";
    if (!content.trim()) {
      throw new Error("MiniMax draft planner returned empty content");
    }

    const parsed = llmDraftPlanSchema.parse(extractJsonObject(content));
    assertNoResearchFurniture(parsed);
    return parsed;
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new Error(redactMiniMaxKey(rawMsg, opts.apiKey));
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onParentAbort);
  }
}

export function applyDraftMiniMaxPlan(
  base: DraftAssistResponse,
  plan: ValidatedDraftMiniMaxPlan,
): DraftAssistResponse {
  const canonicalName =
    plan.canonicalName?.trim() || base.dataModel.proposed.canonicalName;
  const slug = slugifyDishName(canonicalName) || base.dataModel.proposed.slug;
  const hasUrls = base.dataModel.detectedUrls.length > 0;

  const claims: DraftClaimCheck[] =
    plan.claims && plan.claims.length > 0
      ? plan.claims.map((statement, idx) => ({
          id: `claim-${idx + 1}`,
          statement,
          evidence: "unverified",
          hasUrlHint: hasUrls,
          guidance: hasUrls
            ? "Verify which attached source URL directly supports this statement before moderator review."
            : "No source URL attached yet — add a primary or scholarly reference after creating the draft.",
        }))
      : base.dataModel.claims;

  const slugAvailable = !base.dataModel.duplicates.some(
    (d) => d.slug === slug || d.exactSlugMatch,
  );

  return {
    ...base,
    surface: {
      ...base.surface,
      plannerMode: "llm",
    },
    dataModel: {
      ...base.dataModel,
      slugAvailable,
      proposed: {
        ...base.dataModel.proposed,
        canonicalName,
        slug,
        shortDescription: plan.shortDescription,
        longDescription:
          plan.longDescription ?? base.dataModel.proposed.longDescription,
      },
      claims,
    },
  };
}

/**
 * Hybrid Stage 3 draft planner:
 *   - Starts from the deterministic DB-grounded surface (always valid).
 *   - When `A2UI_LIVE_PLANNER=true` and `MINIMAX_API_KEY` are present, asks
 *     MiniMax to refine the editorial summary and atomic claim split.
 *   - Falls back cleanly to deterministic mode on any error.
 */
export async function planDraftA2UISurface(
  request: DraftAssistRequest,
  base: DraftAssistResponse,
  signal?: AbortSignal,
  options?: PlanDraftSurfaceOptions,
): Promise<DraftAssistResponse> {
  const liveEnabled =
    options?.livePlanner ?? process.env.A2UI_LIVE_PLANNER === "true";
  const apiKey = options?.apiKey ?? process.env.MINIMAX_API_KEY ?? "";

  if (!liveEnabled || !apiKey) {
    return base;
  }

  try {
    const plan = await requestDraftMiniMaxPlan(request, base, {
      apiKey,
      model:
        options?.model ??
        process.env.MINIMAX_TEXT_MODEL ??
        DEFAULT_MINIMAX_TEXT_MODEL,
      endpoint: options?.endpoint,
      fetchImpl: options?.fetchImpl,
      timeoutMs: options?.timeoutMs,
      signal,
    });
    return applyDraftMiniMaxPlan(base, plan);
  } catch (err) {
    options?.onFallback?.(err instanceof Error ? err.message : String(err));
    return base;
  }
}
