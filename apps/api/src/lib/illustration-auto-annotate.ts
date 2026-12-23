/**
 * VISION AUTO-ANNOTATION FOR APPROVED ANATOMY PLATES (Phase C).
 *
 * Inspects an approved dish anatomy plate using a vision model (Gemini)
 * grounded in the dish's canonical ingredients and description, returning
 * draft markers (`number`, `xPct`, `yPct`, `label`, `labelZh`, `whatItDoes`,
 * `componentRef`) for the admin editor to review and save.
 *
 * Safety properties:
 *   - Admin-only, never called on a reader path.
 *   - Opt-in behind `GEMINI_API_KEY` + `VISION_LIVE_ANNOTATION=true`.
 *   - API key is sent via `x-goog-api-key` header only (never query string,
 *     never logged, never echoed in errors).
 *   - Injectable `VisionTransport` so unit tests run deterministically at $0.
 *   - Returns draft annotations without writing to the DB; the editor saves
 *     explicitly after visual confirmation.
 */

import {
  db,
  dishes,
  dishIngredients,
  dishNames,
  ingredients,
  media,
} from "@gustale/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { httpError } from "../errors.js";
import type { AnnotationInput } from "./illustration-annotations.js";
import {
  getRouteIllustrationStorage,
  type IllustrationStorage,
} from "./illustration-storage.js";
import { PUBLIC_BUCKET } from "./minio.js";

export interface AutoAnnotateDishContext {
  canonicalName: string;
  slug: string;
  nativeNames: string[];
  shortDescription: string | null;
  scopeCaption: string | null;
  ingredients: Array<{
    name: string;
    slug: string;
    role: string | null;
  }>;
}

export interface VisionAnnotateRequest {
  imageBytes: Buffer;
  mimeType: string;
  prompt: string;
  model: string;
  apiKey: string;
}

export type VisionTransport = (
  req: VisionAnnotateRequest,
) => Promise<{ rawText: string }>;

const rawMarkerSchema = z.object({
  number: z.unknown().optional(),
  xPct: z.coerce.number(),
  yPct: z.coerce.number(),
  label: z.string().trim().min(1).max(200),
  labelZh: z.string().trim().max(200).nullable().optional(),
  whatItDoes: z.string().trim().max(600).nullable().optional(),
  componentRef: z.string().trim().max(200).nullable().optional(),
});

const rawResponseSchema = z.union([
  z.object({
    markers: z.array(rawMarkerSchema).min(1).max(30),
  }),
  z.array(rawMarkerSchema).min(1).max(30),
]);

/** Gemini Structured Outputs schema enforcing the exact JSON shape. */
const GEMINI_MARKERS_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    markers: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          number: { type: "INTEGER" },
          xPct: { type: "NUMBER" },
          yPct: { type: "NUMBER" },
          label: { type: "STRING" },
          labelZh: { type: "STRING", nullable: true },
          whatItDoes: { type: "STRING" },
          componentRef: { type: "STRING" },
        },
        required: [
          "number",
          "xPct",
          "yPct",
          "label",
          "whatItDoes",
          "componentRef",
        ],
      },
    },
  },
  required: ["markers"],
} as const;

function slugifyComponentRef(raw: string): string {
  const clean = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return clean || "component";
}

function clampCoord(val: number): number {
  if (!Number.isFinite(val)) return 50;
  return Math.round(Math.min(96, Math.max(4, val)) * 100) / 100;
}

/** Build the grounded prompt for Gemini Vision to locate visible dish parts. */
export function buildAutoAnnotatePrompt(ctx: AutoAnnotateDishContext): string {
  const nativeLine =
    ctx.nativeNames.length > 0
      ? `Names of the WHOLE DISH, never of one part: ${ctx.nativeNames.slice(0, 5).join(", ")}`
      : "";
  const ingLines =
    ctx.ingredients.length > 0
      ? ctx.ingredients
          .slice(0, 20)
          .map(
            (i) =>
              `- ${i.name} (slug: ${i.slug}${i.role ? `, role: ${i.role}` : ""})`,
          )
          .join("\n")
      : "- (none listed; infer from the visible dish)";

  return [
    `You are a culinary archivist annotating an approved anatomy plate of "${ctx.canonicalName}" (slug: ${ctx.slug}).`,
    nativeLine,
    ctx.shortDescription ? `Dish summary: ${ctx.shortDescription}` : "",
    ctx.scopeCaption ? `Plate scope: ${ctx.scopeCaption}` : "",
    "",
    "Known ingredients in the catalogue:",
    ingLines,
    "",
    "TASK:",
    "Inspect the attached dish illustration and identify 6 to 8 distinct, clearly visible parts/components in the image.",
    "For each part, return its exact center coordinate on the image as percentages:",
    "- xPct: 0 is the far left edge, 100 is the far right edge.",
    "- yPct: 0 is the top edge, 100 is the bottom edge.",
    "Spread the markers cleanly across the visible parts so no two markers sit within 8 percentage points of each other.",
    "",
    "Return ONLY valid JSON matching this exact schema:",
    "{",
    '  "markers": [',
    "    {",
    '      "number": 1,',
    '      "xPct": 42.5,',
    '      "yPct": 38.0,',
    '      "label": "Short English name of the visible part",',
    '      "labelZh": "This PART\'s own name in the language of the dish\'s home region, or null. Never the name of the dish.",',
    '      "whatItDoes": "One concise culinary sentence explaining what this part contributes to the dish.",',
    '      "componentRef": "matching-ingredient-slug-or-kebab-case-key"',
    "    }",
    "  ]",
    "}",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Parse and normalize the vision model's JSON into validated AnnotationInput[]. */
export function parseVisionAnnotations(
  rawText: string,
  /**
   * Every name of the dish. The prompt has to give the model these, and it
   * copied one onto a part: laksa's coconut broth was subtitled "laksa" in
   * Arabic. A part that carries its dish's name has no name of its own.
   */
  dishNames: readonly string[] = [],
): AnnotationInput[] {
  const fold = (s: string) => s.normalize("NFKC").trim().toLocaleLowerCase();
  const reserved = new Set(dishNames.map(fold));
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(unfenced);
  } catch {
    // Fallback: extract the outermost JSON object or array if prose slipped in.
    const objStart = unfenced.indexOf("{");
    const objEnd = unfenced.lastIndexOf("}");
    const arrStart = unfenced.indexOf("[");
    const arrEnd = unfenced.lastIndexOf("]");
    const pickArray =
      arrStart !== -1 &&
      arrEnd > arrStart &&
      (objStart === -1 || arrStart < objStart);
    const candidate = pickArray
      ? unfenced.slice(arrStart, arrEnd + 1)
      : objStart !== -1 && objEnd > objStart
        ? unfenced.slice(objStart, objEnd + 1)
        : null;
    if (!candidate) {
      throw httpError(
        502,
        "vision_malformed_response",
        "The vision model did not return valid JSON for marker placement.",
      );
    }
    try {
      parsedJson = JSON.parse(candidate);
    } catch {
      throw httpError(
        502,
        "vision_malformed_response",
        "The vision model did not return valid JSON for marker placement.",
      );
    }
  }

  const validated = rawResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    const detail = issue
      ? ` (${issue.path.join(".") || "root"}: ${issue.message})`
      : "";
    throw httpError(
      502,
      "vision_malformed_response",
      `The vision model response did not match the expected markers schema${detail}.`,
    );
  }

  const rawMarkers = (
    Array.isArray(validated.data) ? validated.data : validated.data.markers
  ).slice(0, 12);

  // Gemini Vision models occasionally emit 0–1000 normalized coordinates even
  // when asked for 0–100 percentages. Detect and rescale cleanly.
  const usesPerMille =
    rawMarkers.some((m) => m.xPct > 100 || m.yPct > 100) &&
    rawMarkers.every(
      (m) => m.xPct >= 0 && m.xPct <= 1000 && m.yPct >= 0 && m.yPct <= 1000,
    );
  const scale = usesPerMille ? 0.1 : 1;

  return rawMarkers.map((m, idx) => ({
    number: idx + 1,
    xPct: clampCoord(m.xPct * scale),
    yPct: clampCoord(m.yPct * scale),
    label: m.label,
    labelZh:
      m.labelZh && m.labelZh.length > 0 && !reserved.has(fold(m.labelZh))
        ? m.labelZh
        : null,
    whatItDoes: m.whatItDoes && m.whatItDoes.length > 0 ? m.whatItDoes : null,
    componentRef: slugifyComponentRef(m.componentRef || m.label),
    citationId: null,
  }));
}

/**
 * Build the candidate Gemini Vision endpoints for a request:
 * - Google AI Studio (`generativelanguage.googleapis.com`) is always tried first,
 *   since both legacy `AIza...` keys and post-May-2026 AI Studio `AQ.` keys use it.
 * - For `AQ.` auth keys, Vertex AI Express Mode (`aiplatform.googleapis.com`) is
 *   included as a single fallback in case the key is bound to Vertex AI instead.
 */
export function resolveGeminiVisionEndpoints(
  model: string,
  apiKey: string,
): string[] {
  const encodedModel = encodeURIComponent(model);
  const aiStudio = `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`;
  if (apiKey.trim().startsWith("AQ.")) {
    const vertex = `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`;
    return [aiStudio, vertex];
  }
  return [aiStudio];
}

/** Default Gemini Vision HTTP transport using x-goog-api-key header. */
export async function geminiVisionTransport(
  req: VisionAnnotateRequest,
): Promise<{ rawText: string }> {
  const endpoints = resolveGeminiVisionEndpoints(req.model, req.apiKey);
  const requestBody = JSON.stringify({
    contents: [
      {
        role: "user",
        parts: [
          { text: req.prompt },
          {
            inline_data: {
              mime_type: req.mimeType,
              data: req.imageBytes.toString("base64"),
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: GEMINI_MARKERS_RESPONSE_SCHEMA,
    },
  });

  let response: Response | undefined;
  for (let i = 0; i < endpoints.length; i += 1) {
    const endpoint = endpoints[i];
    if (!endpoint) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": req.apiKey,
        },
        body: requestBody,
        signal: controller.signal,
      });
    } catch {
      throw httpError(
        502,
        "vision_transport_error",
        "Could not reach the vision service. Please try again.",
      );
    } finally {
      clearTimeout(timer);
    }

    const hasFallback = i + 1 < endpoints.length;
    const isAuthOrRouteMismatch =
      response.status === 401 ||
      response.status === 403 ||
      response.status === 404;
    if (response.ok || !hasFallback || !isAuthOrRouteMismatch) {
      break;
    }
  }

  if (!response) {
    throw httpError(
      502,
      "vision_transport_error",
      "Could not reach the vision service. Please try again.",
    );
  }

  if (!response.ok) {
    const code =
      response.status === 429
        ? "vision_quota_exceeded"
        : "vision_provider_error";
    const msg =
      response.status === 429
        ? "The vision service rate limit was reached. Please wait a moment and try again."
        : `The vision service returned HTTP ${response.status}.`;
    throw httpError(response.status === 429 ? 429 : 502, code, msg);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    }>;
  };
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  const answerParts = parts.filter(
    (p) => !p.thought && typeof p.text === "string",
  );
  const rawText = (answerParts.length > 0 ? answerParts : parts)
    .map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!rawText) {
    throw httpError(
      502,
      "vision_empty_result",
      "The vision service returned an empty response.",
    );
  }

  return { rawText };
}

let routeVisionTransport: VisionTransport = geminiVisionTransport;

export function setRouteVisionTransport(
  transport: VisionTransport,
): VisionTransport {
  const prev = routeVisionTransport;
  routeVisionTransport = transport;
  return prev;
}

export function getRouteVisionTransport(): VisionTransport {
  return routeVisionTransport;
}

export interface AutoAnnotateOptions {
  dishId: string;
  dishSlug: string;
  mediaId: string;
  apiKey: string | undefined;
  model: string;
  liveAnnotationAllowed: boolean;
  storage?: IllustrationStorage;
  transport?: VisionTransport;
}

export async function autoAnnotateIllustration(
  options: AutoAnnotateOptions,
): Promise<{
  annotations: AnnotationInput[];
  provider: "gemini";
  model: string;
}> {
  if (!options.liveAnnotationAllowed || !options.apiKey) {
    throw httpError(
      503,
      "vision_not_configured",
      "Automatic marker placement is not enabled on this server (set GEMINI_API_KEY and VISION_LIVE_ANNOTATION=true).",
    );
  }

  const storage = options.storage ?? getRouteIllustrationStorage();
  if (!storage.get) {
    throw httpError(
      503,
      "storage_read_unavailable",
      "The configured illustration storage does not support reading plate bytes.",
    );
  }

  const [dishRow] = await db
    .select({
      canonicalName: dishes.canonicalName,
      slug: dishes.slug,
      shortDescription: dishes.shortDescription,
    })
    .from(dishes)
    .where(eq(dishes.id, options.dishId))
    .limit(1);

  if (!dishRow) {
    throw httpError(404, "not_found", `Dish "${options.dishSlug}" not found`);
  }

  const [mediaRow] = await db
    .select({
      id: media.id,
      storageKey: media.storageKey,
      mimeType: media.mimeType,
      scopeCaption: media.scopeCaption,
    })
    .from(media)
    .where(eq(media.id, options.mediaId))
    .limit(1);

  if (!mediaRow) {
    throw httpError(
      404,
      "media_not_found",
      `Media ${options.mediaId} not found`,
    );
  }

  const [nameRows, ingRows] = await Promise.all([
    db
      .select({ name: dishNames.name })
      .from(dishNames)
      .where(eq(dishNames.dishId, options.dishId)),
    db
      .select({
        name: ingredients.canonicalName,
        slug: ingredients.slug,
        role: dishIngredients.role,
      })
      .from(dishIngredients)
      .innerJoin(ingredients, eq(dishIngredients.ingredientId, ingredients.id))
      .where(eq(dishIngredients.dishId, options.dishId)),
  ]);

  const imageBytes = await storage.get(PUBLIC_BUCKET, mediaRow.storageKey);
  const prompt = buildAutoAnnotatePrompt({
    canonicalName: dishRow.canonicalName,
    slug: dishRow.slug,
    nativeNames: nameRows.map((n) => n.name),
    shortDescription: dishRow.shortDescription,
    scopeCaption: mediaRow.scopeCaption,
    ingredients: ingRows,
  });

  const transport = options.transport ?? getRouteVisionTransport();
  const { rawText } = await transport({
    imageBytes,
    mimeType: mediaRow.mimeType || "image/webp",
    prompt,
    model: options.model,
    apiKey: options.apiKey,
  });

  const annotations = parseVisionAnnotations(rawText, [
    dishRow.canonicalName,
    ...nameRows.map((n) => n.name),
  ]);
  return {
    annotations,
    provider: "gemini",
    model: options.model,
  };
}
