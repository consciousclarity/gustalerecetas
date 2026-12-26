// A MINIMAL Astro project that prerenders ONLY the Field Guide's
// preview fixture.
//
// WHY THIS EXISTS
// ---------------
// The site's own build renders 16,524 pages across 11 locales and
// takes about seven hours. The preview fixture is one page at the
// bottom of that queue, so proving it prerenders means waiting seven
// hours for one file.
//
// This project has the same Preact compat integration and the same imports,
// and it builds one route in seconds. It answers a single question:
// does the fixture page prerender without an error?
//
// IT PROVES NOTHING ELSE. It is not the site's build, it does not
// check the dish pages, and it must never be mistaken for them.
//
// Usage:
//   cd apps/web/scripts/fixture-build
//   node --experimental-strip-types ../../../scripts/hermes/fixture-build.mjs

import preact from "@astrojs/preact";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [preact({ compat: true })],
  // Only the fixture. The site's own pages are not in this project.
  srcDir: "./src",
  publicDir: "./public",
  outDir: "./dist",
});
