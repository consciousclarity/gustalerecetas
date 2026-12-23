#!/usr/bin/env node
/**
 * Build apps/web/public/data/countries.json -- the country shapes the
 * maps shade for a country-level association.
 *
 * WHY THIS FILE EXISTS
 *
 * A dish associated with "Indonesia" used to be drawn as a dot on the
 * country's stored coordinate -- for Indonesia that is Jakarta -- and a
 * dot reads as "this dish comes from here". The maps now shade the
 * whole country instead. The places carry an ISO 3166-1 alpha-2 code,
 * so the shapes are keyed by it.
 *
 * SOURCE
 *
 * Natural Earth 1:110m admin-0 countries, with 1:50m for the small
 * countries 1:110m omits (public domain), as
 * redistributed by the `world-atlas` package (ISC). The ISO numeric ids
 * are mapped to alpha-2 with `i18n-iso-countries` (MIT). Coordinates are
 * rounded to 0.01 degree (about 1 km), finer than either scale.
 *
 * The three packages are NOT dependencies of the site. Install them in a
 * scratch folder and point this script at its node_modules:
 *
 *   mkdir /tmp/geo && cd /tmp/geo && npm init -y &&
 *     npm i world-atlas@2 topojson-client@3 i18n-iso-countries@7
 *   node scripts/build-country-shapes.mjs /tmp/geo/node_modules
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const modules = process.argv[2];
if (!modules) {
  console.error("usage: build-country-shapes.mjs <scratch>/node_modules");
  process.exit(2);
}
const require = createRequire(join(modules, "noop.js"));
const { feature } = require("topojson-client");
const iso = require("i18n-iso-countries");

/*
   1:110m for every country it has, and 1:50m only for the small ones it
   leaves out (Singapore, Bahrain, Malta, ...). 1:50m for all of them was
   1.4 MB; a dish page's map does not need coastline detail, it needs
   the right country shaded.
*/
const load = (file) => {
  const topo = JSON.parse(
    readFileSync(join(modules, "world-atlas", file), "utf-8"),
  );
  return feature(topo, topo.objects.countries).features;
};
const coarse = load("countries-110m.json");
const coarseIds = new Set(coarse.map((f) => f.id));
const all = [
  ...coarse,
  ...load("countries-50m.json").filter((f) => f.id && !coarseIds.has(f.id)),
];

const round = (value) => Math.round(value * 100) / 100;
function roundRing(ring) {
  const out = [];
  for (const [x, y] of ring) {
    const point = [round(x), round(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== point[0] || last[1] !== point[1]) out.push(point);
  }
  return out;
}
function roundGeometry(geometry) {
  if (geometry.type === "Polygon") {
    return {
      type: "Polygon",
      coordinates: geometry.coordinates
        .map(roundRing)
        .filter((r) => r.length >= 4),
    };
  }
  return {
    type: "MultiPolygon",
    coordinates: geometry.coordinates
      .map((polygon) => polygon.map(roundRing).filter((r) => r.length >= 4))
      .filter((polygon) => polygon.length > 0),
  };
}

const features = [];
const skipped = [];
for (const f of all) {
  const alpha2 = f.id
    ? iso.numericToAlpha2(String(f.id).padStart(3, "0"))
    : null;
  if (!alpha2 || !f.geometry) {
    skipped.push(f.properties?.name ?? "?");
    continue;
  }
  features.push({
    type: "Feature",
    properties: { iso: alpha2, name: f.properties?.name ?? alpha2 },
    geometry: roundGeometry(f.geometry),
  });
}
features.sort((a, b) => a.properties.iso.localeCompare(b.properties.iso));

const out = join(
  new URL("..", import.meta.url).pathname,
  "apps/web/public/data/countries.json",
);
writeFileSync(out, JSON.stringify({ type: "FeatureCollection", features }));
console.log(
  `${features.length} countries written to ${out}; skipped (no ISO code): ${skipped.join(", ")}`,
);
