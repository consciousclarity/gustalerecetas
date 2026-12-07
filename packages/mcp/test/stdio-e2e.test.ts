/**
 * The real MCP stdio end-to-end test.
 *
 * It spawns the BUILT `dist/cli.js` as a child process -- not the
 * source, not an in-process server -- and drives it with the
 * official SDK's `StdioClientTransport` and `Client`.
 *
 * WHY THE BUILT BINARY AND NOT THE SOURCE
 * ---------------------------------------
 * The stdio transport is the whole contract. The client's pipe
 * carries the JSON-RPC frames and NOTHING else. So the thing under
 * test has to be the thing that ships: `dist/cli.js`.
 *
 * AND THE STDOUT PURITY CHECK IS THE POINT
 * -----------------------------------------
 * `node:sqlite` prints an ExperimentalWarning the first time it is
 * used. On stdout -- which is the MCP frame channel -- that is not a
 * cosmetic problem: it is a byte on the wire that is not a JSON-RPC
 * frame, and a client that reads a frame off that pipe can
 * desynchronise and hang.
 *
 * So the warning is redirected to stderr, and this test ASSERTS that
 * stdout carried only JSON-RPC.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fixtureDatabase, fixtureManifest } from "./fixture.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");

let client: Client;
let transport: StdioClientTransport;

beforeAll(async () => {
  if (!existsSync(CLI)) {
    throw new Error(
      `the built CLI is not there: ${CLI}. Run the build before the tests.`,
    );
  }

  transport = new StdioClientTransport({
    command: process.execPath,
    args: [CLI, "--db", fixtureDatabase(), "--manifest", fixtureManifest()],
    stderr: "pipe",
  });

  client = new Client({ name: "gustale-mcp-test", version: "1.0.0" });
  await client.connect(transport);
});

afterAll(async () => {
  await client?.close();
  await transport?.close();
});

describe("the MCP stdio end-to-end", () => {
  it("lists the six tools", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "compare_dishes",
      "get_dish",
      "get_lineage",
      "get_sources_for_dish",
      "get_sourcing_difficulty",
      "search_dishes",
    ]);
  });

  it("every tool has a description and an input schema", async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      expect(tool.description, `${tool.name} has no description`).toBeTruthy();
      expect(tool.inputSchema, `${tool.name} has no input schema`).toBeTruthy();
    }
  });

  // THE INPUT SCHEMA MUST BE JSON SCHEMA.
  //
  // The wire format carries JSON Schema. A zod object is not JSON
  // Schema -- it serialises to `{def: {shape: {...}}}` -- and a
  // client that cannot read the schema cannot tell what arguments to
  // send, so it cannot call the tool at all. Claude Desktop, Cursor
  // and Antigravity all need `type`, `properties` and `required`.
  it("every tool's inputSchema is REAL JSON Schema", async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      const schema = tool.inputSchema as unknown as Record<string, unknown>;

      expect(schema["type"], `${tool.name}'s schema has no type`).toBe(
        "object",
      );

      const properties = schema["properties"] as
        | Record<string, unknown>
        | undefined;
      expect(
        properties,
        `${tool.name}'s schema has no properties`,
      ).toBeDefined();
      expect(
        Object.keys(properties ?? {}).length,
        `${tool.name}'s schema has no properties`,
      ).toBeGreaterThan(0);

      // The zod internals must NOT be on the wire.
      expect(
        schema["def"],
        `${tool.name}'s schema carries zod's internals`,
      ).toBeUndefined();
      expect(
        schema["$schema"],
        `${tool.name}'s schema carries the $schema dialect`,
      ).toBeUndefined();
    }
  });

  it("every tool's required keys are the ones it really needs", async () => {
    const { tools } = await client.listTools();
    const byName = new Map(tools.map((t) => [t.name, t]));

    const requiredOf = (name: string): string[] => {
      const schema = byName.get(name)?.inputSchema as
        | { required?: string[] }
        | undefined;
      return schema?.required ?? [];
    };

    expect(requiredOf("search_dishes")).toEqual(["query"]);
    expect(requiredOf("get_dish")).toEqual(["slug"]);
    expect(requiredOf("get_lineage")).toEqual(["slug"]);
    expect(requiredOf("compare_dishes")).toEqual(["slugA", "slugB"]);
    expect(requiredOf("get_sources_for_dish")).toEqual(["slug"]);
    // The slug is required; the region and the country code are not.
    expect(requiredOf("get_sourcing_difficulty")).toEqual(["slug"]);
  });

  it("the optional arguments really are optional", async () => {
    const { tools } = await client.listTools();
    const byName = new Map(tools.map((t) => [t.name, t]));

    const propertiesOf = (name: string): Record<string, unknown> => {
      const schema = byName.get(name)?.inputSchema as
        | { properties?: Record<string, unknown> }
        | undefined;
      return schema?.properties ?? {};
    };

    const search = propertiesOf("search_dishes");
    expect(Object.keys(search).sort()).toEqual([
      "category",
      "cuisine",
      "family",
      "limit",
      "query",
    ]);

    const sources = propertiesOf("get_sources_for_dish");
    expect(Object.keys(sources).sort()).toEqual(["includeUnverified", "slug"]);
  });

  it("lists the manifest resource", async () => {
    const { resources } = await client.listResources();
    const uris = resources.map((r) => r.uri);
    expect(uris).toContain("gustale://dataset/manifest");
  });

  it("reads the manifest resource", async () => {
    const result = await client.readResource({
      uri: "gustale://dataset/manifest",
    });
    const text = (result.contents[0] as { text?: string }).text ?? "";
    const parsed = JSON.parse(text);
    expect(parsed.source).toBe("Gustale");
    expect(parsed.contentLicense).toBe("CC-BY-SA-4.0");
    expect(parsed.buildId).toBeTruthy();
  });

  it("refuses a resource it does not publish", async () => {
    // Without the check, ANY uri reads the manifest -- and the server
    // claims to serve a resource it does not have. A resource server
    // that answers a request for a resource it does not have is a
    // server whose answers cannot be trusted.
    await expect(
      client.readResource({ uri: "gustale://dataset/anything-else" }),
    ).rejects.toThrow();
  });

  it("calls search_dishes", async () => {
    const result = await client.callTool({
      name: "search_dishes",
      arguments: { query: "pho" },
    });
    const text = (result.content as Array<{ text?: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text);
    expect(parsed.results.map((r: { slug: string }) => r.slug)).toContain(
      "pho-vietnamese",
    );
  });

  it("calls get_dish", async () => {
    const result = await client.callTool({
      name: "get_dish",
      arguments: { slug: "pho-vietnamese" },
    });
    const text = (result.content as Array<{ text?: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text);
    expect(parsed.canonicalName).toBe("Phở");
    expect(parsed.attribution.source).toBe("Gustale");
  });

  it("calls get_lineage", async () => {
    const result = await client.callTool({
      name: "get_lineage",
      arguments: { slug: "pho-vietnamese" },
    });
    const text = (result.content as Array<{ text?: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text);
    expect(parsed.lineage.length).toBeGreaterThan(0);
  });

  it("calls compare_dishes", async () => {
    const result = await client.callTool({
      name: "compare_dishes",
      arguments: { slugA: "pho-vietnamese", slugB: "laksa" },
    });
    const text = (result.content as Array<{ text?: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text);
    expect(parsed.verdict.kind).toBe("documented_lineage");
  });

  it("calls get_sources_for_dish", async () => {
    const result = await client.callTool({
      name: "get_sources_for_dish",
      arguments: { slug: "pho-vietnamese" },
    });
    const text = (result.content as Array<{ text?: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text);
    expect(parsed.settledClaims.length).toBe(1);
    expect(parsed.unverifiedClaims.length).toBe(1);
  });

  it("calls get_sourcing_difficulty", async () => {
    const result = await client.callTool({
      name: "get_sourcing_difficulty",
      arguments: { slug: "pho-vietnamese", countryCode: "US" },
    });
    const text = (result.content as Array<{ text?: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text);
    // NO NUMERIC RATING: the availability inputs are not published.
    expect(parsed.rating).toBeNull();
  });

  it("reports an unknown dish as an error, not a crash", async () => {
    const result = await client.callTool({
      name: "get_dish",
      arguments: { slug: "no-such-dish" },
    });
    expect(result.isError).toBe(true);
  });
});

describe("the stdout purity", () => {
  it("stdout carried ONLY JSON-RPC frames", async () => {
    // The child's stdout IS the MCP frame channel. Anything else on it
    // -- a warning, a log line, a stray print -- is a byte a client
    // cannot parse, and a client that reads a frame off that pipe can
    // desynchronise.
    //
    // So this test runs the CLI for real, sends it one initialize
    // request, and reads its RAW stdout: every line on it must parse
    // as JSON, and every line must be a JSON-RPC frame.
    const child = spawn(
      process.execPath,
      [CLI, "--db", fixtureDatabase(), "--manifest", fixtureManifest()],
      {
        stdio: ["pipe", "pipe", "pipe"],
      },
    );

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });

    // A real MCP initialize handshake, so the child actually writes
    // frames -- and so the sqlite warning actually fires.
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "purity-check", version: "1.0.0" },
        },
      })}\n`,
    );

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 3000);
      child.stdout.on("data", () => {
        if (stdout.includes("\n")) {
          clearTimeout(timer);
          resolve();
        }
      });
    });

    child.kill("SIGTERM");

    const lines = stdout
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l !== "");

    // There must be at least one frame -- otherwise the test proved
    // nothing about a server that never spoke.
    expect(lines.length).toBeGreaterThan(0);

    for (const line of lines) {
      expect(
        () => JSON.parse(line),
        `stdout carried something that is not JSON: ${line}`,
      ).not.toThrow();

      const frame = JSON.parse(line) as { jsonrpc?: string; id?: unknown };
      expect(frame.jsonrpc, `a stdout line is not JSON-RPC: ${line}`).toBe(
        "2.0",
      );
      expect(frame.id, `a stdout line carries no id: ${line}`).toBeDefined();
    }

    // And the warning went to STDERR, where a diagnostic belongs.
    expect(stderr).toContain("ExperimentalWarning");
  });

  it("the diagnostic output goes to stderr, not stdout", async () => {
    // `--version` writes to stderr, so that a client reading the
    // frame channel is never handed a version string.
    const child = spawn(process.execPath, [CLI, "--version"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c: Buffer) => {
      stdout += c.toString("utf-8");
    });
    child.stderr.on("data", (c: Buffer) => {
      stderr += c.toString("utf-8");
    });
    await new Promise<void>((resolve) => {
      child.on("close", () => resolve());
    });

    expect(stdout).toBe("");
    expect(stderr.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
