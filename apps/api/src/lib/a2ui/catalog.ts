/**
 * Authoritative Gustale A2UI v1.0 catalog exported as a TypeScript module.
 *
 * WHY `.ts` INSTEAD OF READING `.json` AT RUNTIME:
 * `apps/api/tsconfig.build.json` includes `"src/**\/*.ts"` only, so `tsc`
 * does not copy raw `.json` files into `dist/`. Exporting the catalog object
 * from TypeScript guarantees `GET /api/a2ui/catalog` works identically in
 * `tsx dev`, Vitest, and the production `pnpm deploy` Docker image.
 *
 * `apps/api/test/a2ui.test.ts` asserts deep equality between this export and
 * `catalog.v1.json` so the external JSON Schema file can never drift.
 */

export const GUSTALE_A2UI_CATALOG = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  catalogId: "https://gustale.com/a2ui/catalogs/atlas/v1/catalog.json",
  protocolVersion: "1.0",
  title: "Gustale Culinary Atlas A2UI Catalog",
  description:
    "Strict editorial component catalog grounded in Gustale's PostgreSQL/PostGIS culinary graph, 5-way relationship verdict, and 4-tier evidence vocabulary.",
  $defs: {
    DynamicString: {
      oneOf: [
        { type: "string" },
        {
          type: "object",
          required: ["@path"],
          properties: {
            "@path": { type: "string", pattern: "^/" },
          },
          additionalProperties: false,
        },
      ],
    },
    DynamicRef: {
      type: "object",
      required: ["@path"],
      properties: {
        "@path": { type: "string", pattern: "^/" },
      },
      additionalProperties: false,
    },
    ActionCall: {
      type: "object",
      required: ["name"],
      properties: {
        name: {
          type: "string",
          enum: [
            "select_dishes",
            "add_dish",
            "remove_dish",
            "filter_evidence",
            "compare_pair",
            "open_dish_page",
            "focus_map_place",
            "toggle_sources",
          ],
        },
        payload: {
          type: "object",
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    EvidenceTier: {
      type: "string",
      enum: ["documented", "likely", "disputed", "unverified"],
    },
    VerdictKind: {
      type: "string",
      enum: [
        "documented_lineage",
        "parallel",
        "shared_concept",
        "family_only",
        "unconnected",
      ],
    },
  },
  components: {
    Stack: {
      type: "object",
      description:
        "Vertical or horizontal layout stack matching Gustale editorial spacing.",
      required: ["children"],
      properties: {
        direction: {
          type: "string",
          enum: ["vertical", "horizontal"],
          default: "vertical",
        },
        gap: {
          type: "string",
          enum: ["sm", "md", "lg"],
          default: "md",
        },
        children: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
        },
      },
      additionalProperties: false,
    },
    Grid: {
      type: "object",
      description:
        "Responsive editorial grid collapsing cleanly to 1 column at 390px.",
      required: ["children"],
      properties: {
        columns: {
          type: "integer",
          enum: [2, 3, 4],
          default: 2,
        },
        children: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
        },
      },
      additionalProperties: false,
    },
    SectionHeader: {
      type: "object",
      description:
        "Editorial section heading with optional eyebrow and stateful filter/action chips.",
      required: ["title"],
      properties: {
        eyebrow: { $ref: "#/$defs/DynamicString" },
        title: { $ref: "#/$defs/DynamicString" },
        subtitle: { $ref: "#/$defs/DynamicString" },
        actions: {
          type: "array",
          items: {
            type: "object",
            required: ["label", "onClick"],
            properties: {
              label: { type: "string" },
              active: { type: "boolean" },
              onClick: { $ref: "#/$defs/ActionCall" },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
    DishCard: {
      type: "object",
      description:
        "Compact Gustale dish card bound strictly to a server-verified dish record in the surface data model.",
      required: ["dishRef"],
      properties: {
        dishRef: { $ref: "#/$defs/DynamicRef" },
        variant: {
          type: "string",
          enum: ["compact", "detailed"],
          default: "compact",
        },
        showNativeName: { type: "boolean", default: true },
        onOpen: { $ref: "#/$defs/ActionCall" },
        onRemove: { $ref: "#/$defs/ActionCall" },
      },
      additionalProperties: false,
    },
    EvidenceBadge: {
      type: "object",
      description:
        "Wraps Gustale's canonical EvidenceLabel component. Must reference a server-resolved tier.",
      required: ["tierRef"],
      properties: {
        tierRef: { $ref: "#/$defs/DynamicRef" },
        subject: {
          type: "string",
          enum: ["claim", "association", "thread", "beat"],
        },
        withMeaning: { type: "boolean", default: false },
      },
      additionalProperties: false,
    },
    LineageVerdictBanner: {
      type: "object",
      description:
        "Displays pairwise or multi-dish editorial relationship verdicts with per-side citations.",
      required: ["verdictRef"],
      properties: {
        verdictRef: { $ref: "#/$defs/DynamicRef" },
        showExplanations: { type: "boolean", default: true },
      },
      additionalProperties: false,
    },
    ConnectionStrip: {
      type: "object",
      description:
        "Renders typed published relations (resembles, influenced, family) between explored dishes.",
      required: ["edgesRef"],
      properties: {
        edgesRef: { $ref: "#/$defs/DynamicRef" },
        onlySourced: { type: "boolean", default: false },
        onNodeClick: { $ref: "#/$defs/ActionCall" },
      },
      additionalProperties: false,
    },
    IngredientDiffMatrix: {
      type: "object",
      description:
        "Compares shared vs. dish-specific ingredients and migratory ingredient categories across 2-4 dishes.",
      required: ["matrixRef"],
      properties: {
        matrixRef: { $ref: "#/$defs/DynamicRef" },
        mode: {
          type: "string",
          enum: ["ingredients", "categories", "both"],
          default: "both",
        },
      },
      additionalProperties: false,
    },
    JourneyBeatStrip: {
      type: "object",
      description:
        "Chronological dated historical beats and evidenced movement edges across the selected dishes.",
      required: ["beatsRef"],
      properties: {
        beatsRef: { $ref: "#/$defs/DynamicRef" },
        movementsRef: { $ref: "#/$defs/DynamicRef" },
        onBeatFocus: { $ref: "#/$defs/ActionCall" },
      },
      additionalProperties: false,
    },
    AtlasMapSync: {
      type: "object",
      description:
        "Displays geographic pins (and evidenced arcs only) with an accessible non-WebGL table fallback.",
      required: ["viewportRef"],
      properties: {
        viewportRef: { $ref: "#/$defs/DynamicRef" },
        mode: {
          type: "string",
          enum: ["summary_pins", "sync_atlas_globe"],
          default: "summary_pins",
        },
        onPlaceSelect: { $ref: "#/$defs/ActionCall" },
      },
      additionalProperties: false,
    },
    SourceList: {
      type: "object",
      description:
        "Deduplicated bibliography rendered strictly from verified database source records.",
      required: ["sourcesRef"],
      properties: {
        heading: {
          type: "string",
          default: "Exploration sources",
        },
        sourcesRef: { $ref: "#/$defs/DynamicRef" },
        collapsedByDefault: { type: "boolean", default: true },
      },
      additionalProperties: false,
    },
    SynthesisNote: {
      type: "object",
      description:
        "Visually separated summary note that cites only verified database source indices and names explicit data gaps.",
      required: ["body", "citedSourceIds"],
      properties: {
        mode: {
          type: "string",
          enum: ["deterministic", "ai_synthesis"],
          default: "deterministic",
        },
        body: { type: "string", maxLength: 700 },
        citedSourceIds: {
          type: "array",
          items: { type: "string" },
        },
        gapsNoted: {
          type: "array",
          items: { type: "string" },
        },
      },
      additionalProperties: false,
    },
  },
} as const;
