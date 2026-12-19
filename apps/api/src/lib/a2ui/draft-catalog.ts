/**
 * Authoritative Gustale Stage 3 Draft Copilot A2UI v1.0 catalog.
 *
 * Served by `GET /api/a2ui/draft-catalog` so clients and tests share one
 * strict component & action contract matching `DraftCopilotPanel.tsx`.
 */

import { GUSTALE_DRAFT_CATALOG_ID } from "./draft-copilot.js";
import { GUSTALE_A2UI_PROTOCOL_VERSION } from "./protocol.js";

export const GUSTALE_DRAFT_A2UI_CATALOG = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  catalogId: GUSTALE_DRAFT_CATALOG_ID,
  protocolVersion: GUSTALE_A2UI_PROTOCOL_VERSION,
  title: "Gustale Contributor Draft Copilot A2UI Catalog",
  description:
    "Strictly bounded A2UI v1.0 component catalog for authenticated contributor draft assistance on /dishes/new. Uncited claims stay unverified and coordinates come only from PostGIS geo_entities.",
  $defs: {
    pointer: {
      type: "object",
      required: ["@path"],
      additionalProperties: false,
      properties: {
        "@path": {
          type: "string",
          pattern: "^/[A-Za-z0-9_./-]*$",
        },
      },
    },
    action: {
      type: "object",
      required: ["name"],
      additionalProperties: false,
      properties: {
        name: {
          type: "string",
          enum: ["apply_draft_fields", "apply_geo_candidate", "open_dish_page"],
        },
        payload: {
          type: "object",
          additionalProperties: true,
        },
      },
    },
  },
  components: {
    Stack: {
      description: "Vertical layout stack of draft review cards.",
      type: "object",
      required: ["children"],
      additionalProperties: false,
      properties: {
        children: {
          type: "array",
          items: { type: "string", minLength: 1 },
          minItems: 1,
          maxItems: 8,
        },
      },
    },
    DuplicateCheckCard: {
      description:
        "Displays exact-slug or near-duplicate published dishes already in Gustale.",
      type: "object",
      required: ["duplicatesRef"],
      additionalProperties: false,
      properties: {
        duplicatesRef: { $ref: "#/$defs/pointer" },
        onOpenDish: { $ref: "#/$defs/action" },
      },
    },
    DraftFieldCard: {
      description:
        "Shows proposed canonical name, slug, matched PostGIS place, and extracted date range with a one-click apply action.",
      type: "object",
      required: ["proposedRef"],
      additionalProperties: false,
      properties: {
        proposedRef: { $ref: "#/$defs/pointer" },
        onApply: { $ref: "#/$defs/action" },
      },
    },
    GeoCandidateCard: {
      description:
        "Lists active PostGIS geo_entities matched from contributor notes so the contributor can apply verified coordinates.",
      type: "object",
      required: ["candidatesRef"],
      additionalProperties: false,
      properties: {
        candidatesRef: { $ref: "#/$defs/pointer" },
        onSelectGeo: { $ref: "#/$defs/action" },
      },
    },
    ClaimChecklistCard: {
      description:
        "Lists atomic unverified claims, detected source URLs, and readiness warnings before draft submission.",
      type: "object",
      required: ["claimsRef", "warningsRef", "urlsRef"],
      additionalProperties: false,
      properties: {
        claimsRef: { $ref: "#/$defs/pointer" },
        warningsRef: { $ref: "#/$defs/pointer" },
        urlsRef: { $ref: "#/$defs/pointer" },
      },
    },
  },
} as const;
