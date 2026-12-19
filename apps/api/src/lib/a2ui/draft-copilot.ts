/**
 * Stage 3 — Pure A2UI v1.0 Contributor Draft Copilot logic (zero DB dependency).
 *
 * Turns raw contributor notes (in any script) into structured, editable draft
 * review cards grounded against Gustale's existing dish & geo catalogues.
 *
 * EPISTEMIC INTEGRITY:
 *   - Uncited historical/origin claims are ALWAYS labelled `unverified` (never
 *     promoted to `documented` or `likely` by heuristics or AI).
 *   - Coordinates are ONLY suggested when matched against an active `geo_entities`
 *     row with a real PostGIS centroid — never fabricated.
 */

import { z } from "zod";
import { GUSTALE_A2UI_PROTOCOL_VERSION } from "./protocol.js";

export const GUSTALE_DRAFT_CATALOG_ID =
  "https://gustale.com/a2ui/catalogs/draft-copilot/v1/catalog.json" as const;

export const draftAssistRequestSchema = z.object({
  dishName: z.string().trim().max(200).optional(),
  notes: z
    .string()
    .trim()
    .min(5, "Enter at least a short note or dish name")
    .max(8000),
  locale: z.string().trim().min(2).max(10).default("en"),
});
export type DraftAssistRequest = z.infer<typeof draftAssistRequestSchema>;

export interface DraftDuplicateCandidate {
  slug: string;
  name: string;
  shortDescription: string | null;
  exactSlugMatch: boolean;
}

export interface DraftGeoCandidate {
  id: string;
  name: string;
  isoCode: string | null;
  entityType: string;
  lat: number;
  lng: number;
}

export interface DraftClaimCheck {
  id: string;
  statement: string;
  evidence: "unverified";
  hasUrlHint: boolean;
  guidance: string;
}

export interface DraftProposedFields {
  canonicalName: string;
  slug: string;
  shortDescription: string;
  longDescription: string;
  origin: {
    lat: number;
    lng: number;
    placeName: string;
    isoCode: string | null;
  } | null;
  originDateEarliest: number | null;
  originDateLatest: number | null;
}

export interface DraftCopilotDataModel {
  proposed: DraftProposedFields;
  slugAvailable: boolean;
  duplicates: DraftDuplicateCandidate[];
  geoCandidates: DraftGeoCandidate[];
  detectedUrls: string[];
  claims: DraftClaimCheck[];
  readinessWarnings: string[];
}

export const draftComponentTypeSchema = z.enum([
  "Stack",
  "DuplicateCheckCard",
  "DraftFieldCard",
  "GeoCandidateCard",
  "ClaimChecklistCard",
]);

export const draftA2UIComponentNodeSchema = z.object({
  id: z.string().min(1).max(80),
  type: draftComponentTypeSchema,
  props: z.record(z.string(), z.unknown()),
});

export type DraftA2UIComponentNode = z.infer<
  typeof draftA2UIComponentNodeSchema
>;

export interface DraftAssistResponse {
  surface: {
    surfaceId: "dish-draft-copilot";
    catalogId: typeof GUSTALE_DRAFT_CATALOG_ID;
    protocolVersion: typeof GUSTALE_A2UI_PROTOCOL_VERSION;
    locale: string;
    plannerMode: "deterministic" | "llm";
  };
  dataModel: DraftCopilotDataModel;
  rootId: "draft-root";
  components: DraftA2UIComponentNode[];
}

export function slugifyDishName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200);
}

/** Extract external HTTP(S) source URLs pasted by the contributor. */
export function extractSourceUrls(notes: string): string[] {
  const matches = notes.match(/https?:\/\/[^\s<>)\]"']+/gi) ?? [];
  const cleaned = matches
    .map((u) => u.replace(/[.,;:!?]+$/, ""))
    .filter((u) => u.length <= 500);
  return [...new Set(cleaned)].slice(0, 10);
}

/**
 * Conservatively extract earliest/latest year hints from contributor notes
 * (e.g. `1888`, `1930s`, `16th century`). Returns nulls if none appear.
 */
export function extractYearRange(notes: string): {
  earliest: number | null;
  latest: number | null;
} {
  const years: number[] = [];

  // Explicit 4-digit years (1000..2099)
  for (const match of notes.matchAll(/\b(1[0-9]{3}|20[0-9]{2})s?\b/g)) {
    const raw = match[1];
    if (!raw) continue;
    const y = Number.parseInt(raw, 10);
    if (y >= 1000 && y <= 2099) {
      years.push(y);
      if (match[0].endsWith("s")) years.push(Math.min(2099, y + 9));
    }
  }

  // Ordinal centuries (e.g. "16th century" -> 1500..1599)
  for (const match of notes.matchAll(
    /\b([1-2]?[0-9])(?:st|nd|rd|th)\s+century\b/gi,
  )) {
    const raw = match[1];
    if (!raw) continue;
    const c = Number.parseInt(raw, 10);
    if (c >= 1 && c <= 21) {
      years.push((c - 1) * 100);
      years.push(c * 100 - 1);
    }
  }

  if (years.length === 0) return { earliest: null, latest: null };
  const min = Math.min(...years);
  const max = Math.max(...years);
  return { earliest: min, latest: max === min ? null : max };
}

/** Infer a clean dish name from explicit input or the opening clause of notes. */
export function inferDishName(
  explicitName: string | undefined,
  notes: string,
): string {
  if (explicitName?.trim()) return explicitName.trim().slice(0, 200);
  const firstLine = notes.split(/\r?\n/)[0]?.trim() ?? "";
  const beforeSep = firstLine.split(/\s+[—–-]\s+|:\s+/)[0]?.trim() ?? firstLine;
  const trimmed = beforeSep.replace(/[.!?]+$/, "").trim();
  if (trimmed.length >= 2 && trimmed.length <= 80) return trimmed;
  return trimmed.split(/\s+/).slice(0, 4).join(" ").slice(0, 80);
}

/** Split contributor prose into atomic claim items needing citations. */
export function extractCandidateClaims(
  notes: string,
  detectedUrls: string[],
): DraftClaimCheck[] {
  const withoutUrls = notes.replace(/https?:\/\/\S+/gi, "").trim();
  const sentences = withoutUrls
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 18)
    .slice(0, 6);

  return sentences.map((sentence, idx) => ({
    id: `claim-${idx + 1}`,
    statement: sentence.slice(0, 320),
    evidence: "unverified",
    hasUrlHint: detectedUrls.length > 0,
    guidance:
      detectedUrls.length > 0
        ? "Verify which attached source URL directly supports this statement before moderator review."
        : "No source URL attached yet — add a primary or scholarly reference after creating the draft.",
  }));
}

/** Compose the deterministic A2UI v1.0 Draft Review surface. */
export function buildDraftA2UISurface(input: {
  request: DraftAssistRequest;
  duplicates: DraftDuplicateCandidate[];
  geoCandidates: DraftGeoCandidate[];
}): DraftAssistResponse {
  const { request, duplicates, geoCandidates } = input;
  const canonicalName = inferDishName(request.dishName, request.notes);
  const slug = slugifyDishName(canonicalName) || "new-dish-draft";

  const cleanNotes = request.notes.replace(/https?:\/\/\S+/gi, "").trim();
  const firstSentence =
    cleanNotes.split(/(?<=[.!?])\s+|\r?\n+/)[0]?.trim() ?? cleanNotes;
  const shortDescription = firstSentence.slice(0, 480);
  const longDescription = cleanNotes.slice(0, 19500);

  const detectedUrls = extractSourceUrls(request.notes);
  const { earliest, latest } = extractYearRange(request.notes);
  const claims = extractCandidateClaims(request.notes, detectedUrls);

  const topGeo = geoCandidates[0] ?? null;
  const slugAvailable = !duplicates.some((d) => d.exactSlugMatch);

  const readinessWarnings: string[] = [];
  if (!slugAvailable) {
    readinessWarnings.push(
      `Slug "${slug}" already exists in Gustale — open the existing dish or choose a more specific regional slug.`,
    );
  }
  if (!topGeo) {
    readinessWarnings.push(
      "No matching place in Gustale's geo vocabulary was detected — enter coordinates manually or add a place association after saving.",
    );
  }
  if (detectedUrls.length === 0) {
    readinessWarnings.push(
      "No source URL found in your notes. Drafts can still be saved now, but historical claims stay Unverified until cited.",
    );
  }

  const dataModel: DraftCopilotDataModel = {
    proposed: {
      canonicalName,
      slug,
      shortDescription,
      longDescription,
      origin: topGeo
        ? {
            lat: topGeo.lat,
            lng: topGeo.lng,
            placeName: topGeo.name,
            isoCode: topGeo.isoCode,
          }
        : null,
      originDateEarliest: earliest,
      originDateLatest: latest,
    },
    slugAvailable,
    duplicates,
    geoCandidates,
    detectedUrls,
    claims,
    readinessWarnings,
  };

  const children: string[] = [];
  const components: DraftA2UIComponentNode[] = [];

  if (duplicates.length > 0) {
    children.push("duplicates");
    components.push({
      id: "duplicates",
      type: "DuplicateCheckCard",
      props: {
        duplicatesRef: { "@path": "/duplicates" },
        onOpenDish: { name: "open_dish_page" },
      },
    });
  }

  children.push("fields");
  components.push({
    id: "fields",
    type: "DraftFieldCard",
    props: {
      proposedRef: { "@path": "/proposed" },
      onApply: { name: "apply_draft_fields" },
    },
  });

  if (geoCandidates.length > 0) {
    children.push("geo");
    components.push({
      id: "geo",
      type: "GeoCandidateCard",
      props: {
        candidatesRef: { "@path": "/geoCandidates" },
        onSelectGeo: { name: "apply_geo_candidate" },
      },
    });
  }

  children.push("claims");
  components.push({
    id: "claims",
    type: "ClaimChecklistCard",
    props: {
      claimsRef: { "@path": "/claims" },
      warningsRef: { "@path": "/readinessWarnings" },
      urlsRef: { "@path": "/detectedUrls" },
    },
  });

  components.unshift({
    id: "draft-root",
    type: "Stack",
    props: { children },
  });

  const validatedComponents = components.map((node) =>
    draftA2UIComponentNodeSchema.parse(node),
  );

  return {
    surface: {
      surfaceId: "dish-draft-copilot",
      catalogId: GUSTALE_DRAFT_CATALOG_ID,
      protocolVersion: GUSTALE_A2UI_PROTOCOL_VERSION,
      locale: request.locale,
      plannerMode: "deterministic",
    },
    dataModel,
    rootId: "draft-root",
    components: validatedComponents,
  };
}
