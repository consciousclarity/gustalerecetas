import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  type CountryShapeCollection,
  countryCodeToShade,
  shapesBounds,
  shapesFor,
} from "./countryShapes.ts";

const HERE = new URL(".", import.meta.url).pathname;
const shapes = JSON.parse(
  readFileSync(
    join(HERE, "..", "..", "public", "data", "countries.json"),
    "utf-8",
  ),
) as CountryShapeCollection;

test("only a country with an ISO code is shaded", () => {
  assert.equal(
    countryCodeToShade({ entityType: "country", isoCode: "id" }),
    "ID",
  );
  assert.equal(
    countryCodeToShade({ entityType: "Country", isoCode: "LB" }),
    "LB",
  );
  assert.equal(
    countryCodeToShade({ entityType: "region", isoCode: "ID" }),
    null,
  );
  assert.equal(countryCodeToShade({ entityType: "city", isoCode: "ID" }), null);
  assert.equal(
    countryCodeToShade({ entityType: "country", isoCode: null }),
    null,
  );
  assert.equal(
    countryCodeToShade({ entityType: "country", isoCode: "IDN" }),
    null,
  );
});

test("the shapes file covers the countries the atlas pins to capitals today", () => {
  // Indonesia (Jakarta), Lebanon (Beirut), Peru (Lima), Philippines
  // (Manila), India (Delhi), the US (Kansas) -- plus small countries the
  // 1:110m scale leaves out and the 1:50m fallback must supply.
  const have = new Set(shapes.features.map((f) => f.properties.iso));
  for (const code of [
    "ID",
    "LB",
    "PE",
    "PH",
    "IN",
    "US",
    "GR",
    "SG",
    "MT",
    "BH",
  ]) {
    assert.ok(have.has(code), `no shape for ${code}`);
  }
});

test("shapesFor returns the asked-for countries with the caller's properties", () => {
  const out = shapesFor(
    shapes,
    new Map([["ID", { name: "Indonesia", placeId: "p1" }]]),
  );
  assert.equal(out.length, 1);
  assert.equal(out[0]?.properties.iso, "ID");
  assert.equal(out[0]?.properties.placeId, "p1");
  assert.deepEqual(shapesFor(null, new Map([["ID", {}]])), []);
});

test("Indonesia's bounds span the archipelago, not a point at Jakarta", () => {
  const box = shapesBounds(shapesFor(shapes, new Map([["ID", {}]])));
  assert.ok(box);
  assert.ok(box.minLng < 100 && box.maxLng > 135, "Sumatra to Papua");
  assert.ok(box.minLat < -8 && box.maxLat > 4);
});

test("a country across the 180th meridian is framed by its main land, not the world", () => {
  for (const code of ["FJ", "RU", "US"]) {
    const box = shapesBounds(shapesFor(shapes, new Map([[code, {}]])));
    assert.ok(box, code);
    assert.ok(
      box.maxLng - box.minLng < 180,
      `${code} spans ${box.maxLng - box.minLng} degrees`,
    );
  }
});
