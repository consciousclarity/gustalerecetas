/**
 * The per-worker setup and teardown.
 *
 * WHY IT IS PER-WORKER AND NOT A GLOBAL TEARDOWN
 * ----------------------------------------------
 * Vitest runs each test FILE in its own worker process, so a global
 * teardown runs in ONE of them -- and each worker that built the
 * fixture left its directory behind. Four test files, four
 * directories, every run.
 *
 * So the cleanup has to happen in EVERY worker, and the only place
 * that is true for all of them is the worker's own exit.
 *
 * And the fixture is built ONCE per worker, not once per file: the
 * exporter is not fast, and the file is the same for every test.
 */
import { afterAll } from "vitest";
import { cleanupFixtures, fixtureDatabase } from "./fixture.js";

export function setup(): void {
  // Build it now, so the first test does not pay for it inside a
  // timeout.
  fixtureDatabase();
}

export function teardown(): void {
  cleanupFixtures();
}

afterAll(() => {
  teardown();
});
