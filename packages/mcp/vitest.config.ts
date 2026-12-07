import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Every worker builds the fixture once and removes it when it
    // exits. Vitest runs each test FILE in its own worker, so the
    // cleanup has to be per-worker -- a global teardown runs in only
    // one of them and the rest leak their directory.
    setupFiles: ["test/setup.ts"],
  },
});
