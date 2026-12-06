/**
 * Mirrored A2UI v1.0 contract types and pure helpers for `apps/web`.
 *
 * Mirrors `apps/api/src/lib/a2ui/protocol.ts` using the same pattern as
 * `DishCompareIsland.tsx` (avoiding a new workspace package in Stage 1).
 */

export type EvidenceTier = "documented" | "likely" | "disputed" | "unverified";

export type VerdictKind =
  | "documented_lineage"
  | "parallel"
  | "shared_concept"
  | "family_only"
  | "unconnected";

export type A2UIActionName =
  | "select_dishes"
  | "add_dish"
  | "remove_dish"
  | "filter_evidence"
  | "compare_pair"
  | "open_dish_page"
  | "focus_map_place"
  | "toggle_sources";

export interface A2UIActionCall {
  name: A2UIActionName;
  payload?: Record<string, unknown>;
}

export interface A2UIComponentNode {
  id: string;
  type: string;
  props: Record<string, unknown>;
}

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
  arcs?: A2UIMapArc[];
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

export type A2UIWireEnvelope =
  | {
      createSurface: {
        surfaceId: string;
        catalogId: string;
        protocolVersion: string;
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

/** Resolve an A2UI `@path` JSON Pointer against the surface data model. */
export function resolvePointer(
  model: Record<string, unknown>,
  ref: unknown,
): unknown {
  if (!ref || typeof ref !== "object" || !("@path" in ref)) {
    return ref;
  }
  const rawPath = (ref as { "@path": unknown })["@path"];
  if (typeof rawPath !== "string" || !rawPath.startsWith("/")) {
    return undefined;
  }

  return rawPath
    .split("/")
    .filter(Boolean)
    .map((seg) => seg.replace(/~1/g, "/").replace(/~0/g, "~"))
    .reduce<unknown>((acc, segment) => {
      if (acc && typeof acc === "object" && Object.hasOwn(acc, segment)) {
        return (acc as Record<string, unknown>)[segment];
      }
      return undefined;
    }, model);
}

/** Parse one SSE `data: {...}` frame cleanly; returns null for comments/keepalives. */
export function parseSseEnvelope(frame: string): A2UIWireEnvelope | null {
  const dataLines = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());

  if (dataLines.length === 0) return null;
  const raw = dataLines.join("\n");
  if (!raw) return null;

  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") return null;
  return parsed as A2UIWireEnvelope;
}

/** Parse `?dishes=a,b,c&sourced=1&q=...` from `window.location.search`. */
export function parseExploreUrlParams(search: string): {
  slugs: string[];
  onlySourced: boolean;
  query: string;
} {
  const params = new URLSearchParams(search);
  const rawDishes = params.get("dishes") ?? "";
  const slugs = [
    ...new Set(
      rawDishes
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ].slice(0, 4);
  const onlySourced = params.get("sourced") === "1";
  const query = (params.get("q") ?? "").trim();
  return { slugs, onlySourced, query };
}
