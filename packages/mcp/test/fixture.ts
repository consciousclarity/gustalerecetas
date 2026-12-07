/**
 * The shared test setup: the fixture, built once, opened once.
 *
 * THE FIXTURE IS BUILT BY THE REAL EXPORTER
 * -----------------------------------------
 * `test/make-mcp-fixture.py` calls `scripts/export-open-data.py`'s own
 * `write_sqlite`, so the database the tests run against is produced by
 * the code that publishes the artefacts. A hand-written schema would
 * be what the MCP server was written against, so the test would agree
 * with the code by construction and prove nothing.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, "..", "..", "..");

/**
 * The python that runs the fixture generator.
 *
 * IT IS "python3" FROM THE PATH, NOT A HARDCODED PATH.
 *
 * The obvious thing is to point it at the interpreter on the machine
 * that happens to have the exporter's dependencies -- and that
 * interpreter does not exist on a GitHub Actions runner, so the
 * fixture generator fails with ENOENT and the whole suite goes red
 * for a reason that has nothing to do with the code.
 *
 * So the default is the PATH's "python3", which is what CI has, and
 * `GUSTALE_MCP_TEST_PYTHON` overrides it for a local environment
 * whose "python3" is not the one with `pyarrow`.
 */
const PYTHON = process.env.GUSTALE_MCP_TEST_PYTHON ?? "python3";

let fixtureDir: string | undefined;
let fixturePath: string | undefined;

/** The fixture's SQLite file, built once per test run. */
export function fixtureDatabase(): string {
  if (fixturePath) return fixturePath;

  fixtureDir = mkdtempSync(join(tmpdir(), "gustale-mcp-fixture-"));

  // The exporter writes the file; the path comes back on stdout.
  const stdout = execFileSync(
    PYTHON,
    [join(HERE, "make-mcp-fixture.py"), fixtureDir],
    { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const path = stdout.trim().split("\n").at(-1)?.trim();
  if (!path) {
    throw new Error("the fixture generator printed no path");
  }
  fixturePath = path;
  return fixturePath;
}

/** The fixture's dataset.json -- the manifest, as the export publishes it. */
export function fixtureManifest(): string {
  fixtureDatabase();
  return join(fixtureDir as string, "dataset.json");
}

/** Open the fixture read-only. */
export function openFixture(): DatabaseSync {
  return new DatabaseSync(fixtureDatabase(), { readOnly: true });
}

/**
 * Remove the fixture this run made.
 *
 * WITHOUT THIS, EVERY TEST RUN LEAVES A DIRECTORY BEHIND.
 *
 * The fixture is a real SQLite file -- a few hundred kilobytes -- in
 * a temporary directory. The operating system eventually prunes those,
 * but a test suite that fills the temporary directory on every run is
 * a suite that makes the machine slower for everybody, and a
 * developer who runs the tests a hundred times has a hundred
 * directories they did not ask for.
 */
export function cleanupFixtures(): void {
  if (fixtureDir) {
    rmSync(fixtureDir, { recursive: true, force: true });
    fixtureDir = undefined;
    fixturePath = undefined;
  }
}

/** The repository root, for the tests that read the repo's own files. */
export const REPO = REPO_ROOT;
