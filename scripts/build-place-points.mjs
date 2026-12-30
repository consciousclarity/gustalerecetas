#!/usr/bin/env node
/**
 * Build apps/web/src/data/place-points.json -- one neutral point for
 * every country and every first-level region, keyed by ISO code.
 *
 * WHY THIS FILE EXISTS
 *
 * A place in the catalogue mostly has no coordinates of its own. The map
 * used to borrow the point of the first dish it found for the place, so
 * Spain, Cuba and Venezuela were pinned on Lima (arroz con pollo) and
 * the United States on Hong Kong. A place's mark has to stand in the
 * place.
 *
 * SOURCE
 *
 * Natural Earth 5.1.2 (public domain): the label point of each country
 * (1:50m admin-0, LABEL_X / LABEL_Y) and of each first-level region
 * (1:10m admin-1, longitude / latitude). Rounded to 0.01 degree.
 *
 * The file is read at BUILD time only. No reader downloads it.
 *
 *   mkdir /tmp/ne && cd /tmp/ne
 *   base=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson
 *   curl -LO $base/ne_50m_admin_0_countries.geojson
 *   curl -LO $base/ne_10m_admin_1_states_provinces.geojson
 *   node scripts/build-place-points.mjs /tmp/ne
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const folder = process.argv[2];
if (!folder) {
  console.error("usage: build-place-points.mjs <folder with the two files>");
  process.exit(2);
}
const read = (file) =>
  JSON.parse(readFileSync(join(folder, file), "utf-8")).features;
const round = (n) => Math.round(n * 100) / 100;

const points = new Map();
const add = (code, lng, lat) => {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
  if (!points.has(code)) points.set(code, [round(lng), round(lat)]);
};

for (const { properties: p } of read("ne_50m_admin_0_countries.geojson")) {
  const code = /^[A-Z]{2}$/.test(p.ISO_A2) ? p.ISO_A2 : p.ISO_A2_EH;
  if (/^[A-Z]{2}$/.test(code ?? "")) add(code, p.LABEL_X, p.LABEL_Y);
}
for (const { properties: p } of read(
  "ne_10m_admin_1_states_provinces.geojson",
)) {
  const code = p.iso_3166_2 ?? "";
  // Natural Earth marks codes it made up itself with "~" or "X0".
  if (/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(code) && !/-X\d/.test(code))
    add(code, p.longitude, p.latitude);
}

const codes = [...points.keys()].sort();
const out = join(
  dirname(fileURLToPath(import.meta.url)),
  "../apps/web/src/data/place-points.json",
);
writeFileSync(
  out,
  `{\n${codes.map((c) => `  "${c}": [${points.get(c).join(", ")}]`).join(",\n")}\n}\n`,
);
console.log(`${codes.length} points written to ${out}`);
