/**
 * The MCP server: the tools and the resource, over stdio.
 *
 * THE STDIO PURITY RULE
 * ---------------------
 * On a stdio transport, stdout IS the channel: every byte on it must
 * be an MCP JSON-RPC frame. A single stray line -- a Node
 * ExperimentalWarning, a debug log, a progress bar -- corrupts the
 * stream and the client's parser fails on it.
 *
 * So:
 *   - Node's experimental warnings are sent to STDERR, not stdout.
 *   - The SDK's own logging is off.
 *   - The CLI never writes to stdout except through the transport.
 *
 * The stdio end-to-end test asserts this: it reads the child's stdout
 * and requires every line to be valid JSON-RPC.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { TOOL_JSON_SCHEMAS, TOOL_SCHEMAS } from "./schemas.js";
import type { OpenDataStore } from "./store.js";
import {
  compareDishes,
  datasetManifest,
  getDish,
  getLineage,
  getSourcesForDish,
  getSourcingDifficulty,
  searchDishes,
} from "./tools.js";

/** The URI of the manifest resource. */
export const MANIFEST_URI = "gustale://dataset/manifest";

/** A tool result, as the SDK wants it. */
function toolResult(payload: unknown): {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
} {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

/**
 * A tool result that IS an error.
 *
 * The `isError` flag is what tells an MCP client the call did not
 * succeed. Without it, a client shows "no dish with the slug X" as
 * if it were an answer -- and an AI client that reads the payload
 * will treat a missing dish as a fact about the dish rather than as a
 * failure to find one.
 */
function toolError(payload: unknown): {
  content: Array<{ type: "text"; text: string }>;
  isError: true;
} {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2),
      },
    ],
    isError: true,
  };
}

/** The tools, with their descriptions and their schemas. */
export const TOOLS = [
  {
    name: "search_dishes",
    description:
      "Search Gustale's published dishes by name, description or any name a dish goes by -- including endonyms, so 'shakshouka' finds 'shakshuka'. The FTS5 index strips diacritics, so 'pho' finds 'Phở'. Optionally narrow by cuisine, family or category. Returns the dishes with their cuisines and families; use get_dish for the full record.",
    inputSchema: TOOL_SCHEMAS.search_dishes,
  },
  {
    name: "get_dish",
    description:
      "The full structured record for one dish: its names in every language, cuisines, families, categories, place associations, ingredients, anatomy, culture items, venues, journey beats and movements, and its images. Each image keeps its OWN licence and credit -- an AI-generated illustration is not CC-BY-SA and is never presented as one. Sections with no data come back empty and are named in the coverage summary, so a gap is visible rather than guessed at.",
    inputSchema: TOOL_SCHEMAS.get_dish,
  },
  {
    name: "get_lineage",
    description:
      "A dish's lineage: the lineage concepts it is attached to with their roles and confidence, the relations to other dishes in BOTH directions, and its journey beats and movements. Beats with no date are reported as undated rather than given a year.",
    inputSchema: TOOL_SCHEMAS.get_lineage,
  },
  {
    name: "compare_dishes",
    description:
      "Compare two dishes. The verdict separates a DOCUMENTED lineage from a parallel tradition from an unconnected pair, and it is decided by the documented lineage roles and relations -- never by what the dishes have in common. Two dishes that share an ingredient and nothing else are reported as unconnected. Returns owner-labelled ingredient buckets (shared, only A, only B), shared cuisines, families and categories, and each side's chronological span.",
    inputSchema: TOOL_SCHEMAS.compare_dishes,
  },
  {
    name: "get_sources_for_dish",
    description:
      "The sources behind a dish's claims: the claim text, its review status, its evidence status, the source's title, authors, year, URL and DOI, and the locator and excerpt where they exist. Claims that are NOT settled are kept in a separate list and must not be presented as established; pass includeUnverified to see them in the main list.",
    inputSchema: TOOL_SCHEMAS.get_sources_for_dish,
  },
  {
    name: "get_sourcing_difficulty",
    description:
      "The ingredient profile of a dish for a region or country, with an HONEST answer about the rating: Open Data v1 does not publish the regional availability, price-band or substitute tables the site's sourcing engine needs, so no numeric rating is returned. The ingredient profile is complete as published; the availability judgement is not in the export.",
    inputSchema: TOOL_SCHEMAS.get_sourcing_difficulty,
  },
] as const;

/**
 * Build the server.
 *
 * The store is opened by the caller, so the tests can pass in a local
 * database and the CLI can open a remote one.
 */
export function createServer(store: OpenDataStore): Server {
  const server = new Server(
    {
      name: "gustale",
      version: "0.1.0",
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      // THE JSON SCHEMA, NOT THE ZOD OBJECT.
      //
      // The wire format carries JSON Schema. Handing a client a zod
      // object hands it `{def: {shape: {...}}}` -- zod's internals --
      // and the client cannot tell what arguments the tool takes, so
      // it cannot call it. The low-level server does not convert.
      inputSchema: TOOL_JSON_SCHEMAS[t.name],
    })),
  }));

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
      {
        uri: MANIFEST_URI,
        name: "Gustale Open Data v1 manifest",
        description:
          "The build id, source fingerprint, licence, licence notice, coverage and row counts of the Open Data v1 export this server is reading.",
        mimeType: "application/json",
      },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    // THE URI IS CHECKED.
    //
    // Without this, ANY uri reads the manifest: a client asking for
    // "gustale://dataset/anything" gets the manifest back, and the
    // server claims to serve a resource it does not have. A resource
    // server that answers a request for a resource it does not have
    // is a server whose answers cannot be trusted.
    if (request.params.uri !== MANIFEST_URI) {
      throw new McpError(
        ErrorCode.InvalidParams,
        `No such resource: ${request.params.uri}. This server publishes one resource, ${MANIFEST_URI}.`,
      );
    }

    return {
      contents: [
        {
          uri: request.params.uri,
          mimeType: "application/json",
          text: JSON.stringify(datasetManifest(store), null, 2),
        },
      ],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    switch (name) {
      case "search_dishes":
        return toolResult(
          searchDishes(store, TOOL_SCHEMAS.search_dishes.parse(args ?? {})),
        );
      case "get_dish": {
        const parsed = TOOL_SCHEMAS.get_dish.parse(args ?? {});
        const dish = getDish(store, parsed);
        if (!dish) {
          return toolError({
            error: "unknown_dish",
            message: `No dish with the slug "${parsed.slug}" is in the published export.`,
            hint: "Use search_dishes to find the dish's slug -- a dish may be listed under another name.",
          });
        }
        return toolResult(dish);
      }
      case "get_lineage": {
        const parsed = TOOL_SCHEMAS.get_lineage.parse(args ?? {});
        const lineage = getLineage(store, parsed);
        if (!lineage) {
          return toolError({
            error: "unknown_dish",
            message: `No dish with the slug "${parsed.slug}" is in the published export.`,
            hint: "Use search_dishes to find the dish's slug -- a dish may be listed under another name.",
          });
        }
        return toolResult(lineage);
      }
      case "compare_dishes": {
        const compared = compareDishes(
          store,
          TOOL_SCHEMAS.compare_dishes.parse(args ?? {}),
        );
        // The comparison reports its own failures in the payload --
        // the same slug on both sides, or a slug that is not in the
        // export. Those are ERRORS, so they carry the flag.
        if (compared.error) {
          return toolError(compared);
        }
        return toolResult(compared);
      }
      case "get_sources_for_dish": {
        const parsed = TOOL_SCHEMAS.get_sources_for_dish.parse(args ?? {});
        const sources = getSourcesForDish(store, parsed);
        if (!sources) {
          return toolError({
            error: "unknown_dish",
            message: `No dish with the slug "${parsed.slug}" is in the published export.`,
            hint: "Use search_dishes to find the dish's slug -- a dish may be listed under another name.",
          });
        }
        return toolResult(sources);
      }
      case "get_sourcing_difficulty": {
        const parsed = TOOL_SCHEMAS.get_sourcing_difficulty.parse(args ?? {});
        const difficulty = getSourcingDifficulty(store, parsed);
        if (!difficulty) {
          return toolError({
            error: "unknown_dish",
            message: `No dish with the slug "${parsed.slug}" is in the published export.`,
            hint: "Use search_dishes to find the dish's slug -- a dish may be listed under another name.",
          });
        }
        return toolResult(difficulty);
      }
      default:
        return {
          content: [
            {
              type: "text" as const,
              text: `Unknown tool: ${name}`,
            },
          ],
          isError: true,
        };
    }
  });

  return server;
}

/**
 * Serve over stdio.
 *
 * Nothing here writes to stdout. The transport does, and only the
 * transport does.
 */
export async function serveStdio(store: OpenDataStore): Promise<void> {
  const server = createServer(store);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// The zod import is used by the schemas module, and re-exported so
// consumers of the package do not have to know about it.
export { z };
