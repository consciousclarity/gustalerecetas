#!/usr/bin/env node
/**
 * The CLI: `gustale-mcp`.
 *
 * THE STDOUT PURITY RULE, ENFORCED HERE
 * -------------------------------------
 * On a stdio transport, stdout IS the protocol channel. So this
 * process:
 *
 *   - never writes to stdout except through the MCP transport;
 *   - writes its own diagnostics (the version, the help, the errors)
 *     to STDERR.
 *
 * ON NODE'S EXPERIMENTAL WARNINGS
 * -------------------------------
 * `node:sqlite` is still experimental in Node 22, and it prints a
 * warning on first use. That warning does NOT need to be redirected
 * here: Node's warning handler already writes to STDERR, so the
 * warning never reaches the frame channel.
 *
 * That was verified, not assumed -- a probe that imports `node:sqlite`
 * and writes a row prints the warning on stderr and NOTHING on
 * stdout.
 *
 * An earlier version of this file overrode `process.emitWarning` to
 * "redirect" it. The override was a no-op -- it re-emitted the
 * warning through the original function, which is what Node does
 * anyway -- so it was removed rather than kept as decoration. What
 * actually protects the stream is that this process never writes to
 * stdout itself, and the stdio end-to-end test proves it.
 */
import { serveStdio } from "./server.js";
import { type OpenDataStore, openStore, StoreError } from "./store.js";

const VERSION = "0.1.0";

/** What the CLI prints. Everything goes to stderr. */
function say(message: string): void {
  process.stderr.write(`${message}\n`);
}

interface CliOptions {
  db?: string | undefined;
  manifest?: string | undefined;
  baseUrl?: string | undefined;
  cacheDir?: string | undefined;
  help: boolean;
  version: boolean;
}

/** Parse the arguments. */
export function parseArgs(argv: readonly string[]): CliOptions {
  const options: CliOptions = { help: false, version: false };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--version" || arg === "-v") {
      options.version = true;
    } else if (arg === "--db") {
      options.db = argv[++i];
    } else if (arg === "--manifest") {
      options.manifest = argv[++i];
    } else if (arg === "--base-url") {
      options.baseUrl = argv[++i];
    } else if (arg === "--cache-dir") {
      options.cacheDir = argv[++i];
    } else if (arg?.startsWith("--db=")) {
      options.db = arg.slice("--db=".length);
    } else if (arg?.startsWith("--manifest=")) {
      options.manifest = arg.slice("--manifest=".length);
    } else if (arg?.startsWith("--base-url=")) {
      options.baseUrl = arg.slice("--base-url=".length);
    } else if (arg?.startsWith("--cache-dir=")) {
      options.cacheDir = arg.slice("--cache-dir=".length);
    }
  }

  return options;
}

const HELP = `gustale-mcp -- the official read-only MCP server for Gustale's Open Data v1.

USAGE
  gustale-mcp [options]

MODES
  Remote (default)   Fetch the Open Data v1 artefacts from
                     https://gustale.com/open-data/v1 , verify the
                     SQLite file's SHA-256 against the manifest, and
                     cache it. The cache is reused while the build id
                     matches, so the server works offline afterwards.

  Local              Point --db at a copy of gustale-open-data-v1.sqlite.
                     No network call is ever made.

OPTIONS
  --db <path>          A local Open Data v1 SQLite file. No network.
  --manifest <path>    A local dataset.json, for the local mode.
  --base-url <url>     The Open Data v1 base URL.
                       Default: https://gustale.com/open-data/v1
  --cache-dir <path>   Where the downloaded artefacts are cached.
  --help, -h           This text.
  --version, -v        The version.

ENVIRONMENT
  GUSTALE_MCP_DB            the same as --db
  GUSTALE_OPEN_DATA_URL     the same as --base-url
  GUSTALE_MCP_CACHE_DIR     the same as --cache-dir

LICENCE
  Content CC-BY-SA-4.0. Code AGPL-3.0. Media licences are per item:
  check each image's own licence and credit. An AI-generated
  illustration is not CC-BY-SA.
`;

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    say(HELP);
    return;
  }
  if (options.version) {
    say(VERSION);
    return;
  }

  let store: OpenDataStore;
  try {
    store = await openStore({
      dbPath: options.db,
      manifestPath: options.manifest,
      baseUrl: options.baseUrl,
      cacheDir: options.cacheDir,
    });
  } catch (error) {
    if (error instanceof StoreError) {
      say(`gustale-mcp: ${error.message}`);
      if (error.hint) say(`  ${error.hint}`);
      process.exitCode = 1;
      return;
    }
    const reason = error instanceof Error ? error.message : String(error);
    say(`gustale-mcp: could not load the Open Data v1 artefacts: ${reason}`);
    process.exitCode = 1;
    return;
  }

  try {
    await serveStdio(store);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    say(`gustale-mcp: ${reason}`);
    process.exitCode = 1;
  }
  // THE DATABASE STAYS OPEN.
  //
  // `serveStdio` returns as soon as the transport is CONNECTED, and
  // the server then keeps answering requests for as long as the
  // process lives. Closing the database here closed it underneath the
  // running server: the first tool call after the connection came back
  // with "database is not open".
  //
  // So the store is closed on the way OUT -- when the process is
  // ending -- and not on the way IN.
  process.on("exit", () => {
    store.close();
  });
}

// The error handler writes to STDERR, and exits non-zero. An
// unhandled rejection on stdout would corrupt the stream.
process.on("unhandledRejection", (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason);
  say(`gustale-mcp: ${message}`);
  process.exit(1);
});

await main();
