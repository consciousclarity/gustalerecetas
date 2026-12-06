/**
 * A2UI v1.0 wire protocol and domain contracts for Gustale.
 *
 * Kept inside `apps/api/src/lib/a2ui` (and mirrored in
 * `apps/web/src/lib/a2ui/protocol.ts`) so Stage 1 stays 100% additive:
 * zero new workspace packages, zero pnpm-lock changes, and zero
 * Dockerfile cache invalidation.
 */

import { z } from "zod";

export const GUSTALE_A2UI_CATALOG_ID =
  "https://gustale.com/a2ui/catalogs/atlas/v1/catalog.json" as const;

export const GUSTALE_A2UI_PROTOCOL_VERSION = "1.0" as const;

export const evidenceTierSchema = z.enum([
  "documented",
  "likely",
  "disputed",
  "unverified",
]);
export type EvidenceTier = z.infer<typeof evidenceTierSchema>;

export const verdictKindSchema = z.enum([
  "documented_lineage",
  "parallel",
  "shared_concept",
  "family_only",
  "unconnected",
]);
export type VerdictKind = z.infer<typeof verdictKindSchema>;

export const allowedComponentTypeSchema = z.enum([
  "Stack",
  "Grid",
  "SectionHeader",
  "DishCard",
  "EvidenceBadge",
  "LineageVerdictBanner",
  "ConnectionStrip",
  "IngredientDiffMatrix",
  "JourneyBeatStrip",
  "AtlasMapSync",
  "SourceList",
  "SynthesisNote",
]);
export type AllowedComponentType = z.infer<typeof allowedComponentTypeSchema>;

export const actionNameSchema = z.enum([
  "select_dishes",
  "add_dish",
  "remove_dish",
  "filter_evidence",
  "compare_pair",
  "open_dish_page",
  "focus_map_place",
  "toggle_sources",
]);
export type A2UIActionName = z.infer<typeof actionNameSchema>;

export const actionCallSchema = z.object({
  name: actionNameSchema,
  payload: z.record(z.string(), z.unknown()).optional(),
});
export type A2UIActionCall = z.infer<typeof actionCallSchema>;

export const a2uiComponentNodeSchema = z.object({
  id: z.string().min(1).max(80),
  type: allowedComponentTypeSchema,
  props: z.record(z.string(), z.unknown()),
});
export type A2UIComponentNode = z.infer<typeof a2uiComponentNodeSchema>;

export const streamRequestSchema = z.object({
  surfaceId: z.string().trim().min(1).max(64).default("explore-main"),
  locale: z.string().trim().min(2).max(10).default("en"),
  mode: z.enum(["explore", "compare", "atlas_lens"]).default("explore"),
  query: z.string().trim().max(400).optional(),
  dishSlugs: z.array(z.string().trim().min(1).max(120)).max(4).default([]),
  onlySourced: z.boolean().default(false),
  action: actionCallSchema.optional(),
});
export type A2UIStreamRequest = z.infer<typeof streamRequestSchema>;

// ─── Grounded reader-facing domain shapes ──────────────────────────────

export interface A2UICitation {
  id: string;
  title: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  evidence: EvidenceTier;
}

export interface A2UICover {
  url: string;
  altText: string | null;
  credit: string | null;
  license: string | null;
}

export interface A2UIDishSummary {
  slug: string;
  name: string;
  nativeName: string | null;
  shortDescription: string | null;
  family: string | null;
  originDateEarliest: number | null;
  originDateLatest: number | null;
  places: Array<{ name: string; isoCode: string | null; kind: string | null }>;
  cover: A2UICover | null;
  lat: number | null;
  lng: number | null;
  depthAvailable: boolean;
  beatCount: number;
  cultureCount: number;
  venueCount: number;
}

export interface A2UIPairLineageClaim {
  lineageSlug: string;
  lineageName: string;
  lineageShortDescription: string | null;
  dishASlug: string;
  dishAName: string;
  roleA: string | null;
  confidenceA: string | null;
  explanationA: string | null;
  evidenceA: EvidenceTier | null;
  citationIdA: string | null;
  dishBSlug: string;
  dishBName: string;
  roleB: string | null;
  confidenceB: string | null;
  explanationB: string | null;
  evidenceB: EvidenceTier | null;
  citationIdB: string | null;
}

export interface A2UIPairVerdict {
  pairKey: string;
  dishASlug: string;
  dishAName: string;
  dishBSlug: string;
  dishBName: string;
  kind: VerdictKind;
  summary: string;
  sharedLineages: A2UIPairLineageClaim[];
}

export interface A2UIRelationEdge {
  id: string;
  fromSlug: string;
  fromName: string;
  toSlug: string;
  toName: string;
  relationType: string;
  relationName: string | null;
  reason: string | null;
  isSymmetric: boolean;
  classification: boolean;
  hasSource: boolean;
}

export interface A2UIVocabularyMatrixRow {
  id: string;
  slug: string;
  name: string;
  dishSlugs: string[];
  sharedByAll: boolean;
  sharedCount: number;
}

export interface A2UIIngredientMatrix {
  dishSlugs: string[];
  dishNames: Record<string, string>;
  ingredients: A2UIVocabularyMatrixRow[];
  categories: A2UIVocabularyMatrixRow[];
}

export interface A2UIJourneyBeatItem {
  id: string;
  dishSlug: string;
  dishName: string;
  sequence: number;
  placeName: string;
  label: string;
  title: string | null;
  dateLabel: string | null;
  yearApprox: number | null;
  evidence: EvidenceTier | null;
  citationId: string | null;
}

export interface A2UIJourneyMovementItem {
  id: string;
  dishSlug: string;
  dishName: string;
  label: string;
  evidence: EvidenceTier | null;
  citationId: string | null;
}

export interface A2UIMapPin {
  dishSlug: string;
  dishName: string;
  placeLabel: string;
  lat: number;
  lng: number;
  depthAvailable: boolean;
}

export interface A2UIMapArc {
  id: string;
  fromSlug: string;
  fromName: string;
  fromLat: number;
  fromLng: number;
  toSlug: string;
  toName: string;
  toLat: number;
  toLng: number;
  relationType: string;
  relationName: string | null;
  hasSource: boolean;
}

export interface A2UIViewportModel {
  pins: A2UIMapPin[];
  arcs: A2UIMapArc[];
  unmappedDishes: Array<{ slug: string; name: string }>;
}

export interface A2UIExplorationDataModel {
  query: string | null;
  locale: string;
  onlySourced: boolean;
  selectedSlugs: string[];
  dishes: Record<string, A2UIDishSummary>;
  verdict: {
    overallKind: VerdictKind;
    headline: string;
    pairs: A2UIPairVerdict[];
  };
  edges: A2UIRelationEdge[];
  matrix: A2UIIngredientMatrix;
  journey: {
    beats: A2UIJourneyBeatItem[];
    movements: A2UIJourneyMovementItem[];
  };
  viewport: A2UIViewportModel;
  sources: A2UICitation[];
  gaps: string[];
}

// ─── Wire envelopes (agent -> renderer) ────────────────────────────────

export type A2UIWireEnvelope =
  | {
      createSurface: {
        surfaceId: string;
        catalogId: typeof GUSTALE_A2UI_CATALOG_ID;
        protocolVersion: typeof GUSTALE_A2UI_PROTOCOL_VERSION;
        locale: string;
      };
    }
  | {
      updateDataModel: {
        surfaceId: string;
        path: "/";
        value: A2UIExplorationDataModel;
      };
    }
  | {
      updateComponents: {
        surfaceId: string;
        rootId: string;
        components: A2UIComponentNode[];
      };
    }
  | {
      done: {
        surfaceId: string;
        plannerMode: "deterministic" | "llm";
      };
    }
  | {
      error: {
        surfaceId: string;
        code: string;
        message: string;
      };
    };
