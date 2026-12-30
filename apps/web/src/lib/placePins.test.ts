import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { countryOfPoint, mapMarksFor, pinPoint } from "./placePins.ts";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf-8");
const shapes = JSON.parse(read("../../public/data/countries.json")).features;

const place = (
  name: string,
  isoCode: string,
  entityType: string,
  unverified = false,
) => ({
  name,
  isoCode,
  entityType,
  unverified,
  evidence: unverified ? "unevidenced" : "evidenced",
});

test("every country's mark stands in that country", () => {
  // The bug this file ends: Spain, Cuba and Venezuela stood on Lima, and
  // the United States on Hong Kong.
  for (const iso of ["ES", "CU", "VE", "US", "DZ", "CL", "MY", "SG", "ID"]) {
    const point = pinPoint({ entityType: "country", isoCode: iso });
    assert.ok(point, iso);
    assert.equal(countryOfPoint(point.lat, point.lng, shapes), iso);
  }
});

test("a country never keeps a stored point, a region does", () => {
  const lima = { lat: -12.05, lng: -77.04 };
  const spain = pinPoint({ entityType: "country", isoCode: "ES", ...lima });
  assert.notDeepEqual(spain, lima);
  const padang = { lat: -0.79, lng: 100.65 };
  assert.deepEqual(
    pinPoint({ entityType: "region", isoCode: "ID-SB", ...padang }),
    padang,
  );
  // A region without a point takes its centre, and an unknown one none.
  assert.ok(pinPoint({ entityType: "region", isoCode: "IN-GA" }));
  assert.equal(pinPoint({ entityType: "region", isoCode: "IN-ZZ" }), null);
  assert.equal(pinPoint({ entityType: "country", isoCode: null }), null);
});

test("a coastal town belongs to its country, and the open sea to none", () => {
  assert.equal(countryOfPoint(43.3, 5.37, shapes), "FR"); // Marseille
  assert.equal(countryOfPoint(1.3521, 103.8198, shapes), "SG");
  assert.equal(countryOfPoint(21.03, 105.85, shapes), "VN"); // Hanoi
  assert.equal(countryOfPoint(0, -30, shapes), null);
});

test("the map draws the places the list names, not the stored origin", () => {
  // Bulgur: the stored origin is Lebanon, the source says Syria.
  const marks = mapMarksFor([place("Syria", "SY", "country")], {
    name: "Lebanon",
    isoCode: "LB",
    entityType: "country",
  });
  assert.deepEqual(
    marks.places.map((p) => p.name),
    ["Syria"],
  );
  assert.deepEqual(marks.pins, []);
  assert.equal(marks.countryOnly, true);
});

test("a sourced region gets the pin, and its country stays around it", () => {
  const marks = mapMarksFor(
    [
      place("Sichuan", "CN-SC", "region"),
      place("China", "CN", "country", true),
      place("Egypt", "EG", "country", true),
    ],
    null,
  );
  assert.deepEqual(
    marks.places.map((p) => p.name),
    ["China", "Sichuan"],
  );
  assert.deepEqual(
    marks.pins.map((p) => p.name),
    ["Sichuan"],
  );
  assert.equal(marks.countryOnly, false);
});

test("with no source there is no pin and no claim about precision", () => {
  const marks = mapMarksFor([place("Malaysia", "MY", "country", true)], null);
  assert.deepEqual(
    marks.places.map((p) => p.name),
    ["Malaysia"],
  );
  assert.deepEqual(marks.pins, []);
  assert.equal(marks.countryOnly, false);
  // No association at all: the stored country, shaded, still no pin.
  const bare = mapMarksFor([], {
    name: "Italy",
    isoCode: "IT",
    entityType: "country",
  });
  assert.deepEqual(
    bare.places.map((p) => p.name),
    ["Italy"],
  );
  assert.equal(bare.countryOnly, false);
});

test("the mock never gives a place the point of a dish", () => {
  // The production build reads the mock, so this is a production rule.
  const mock = read("../../scripts/mock-api.mjs");
  const start = mock.indexOf("function deriveAtlasPlaces(");
  const body = mock.slice(start, mock.indexOf("\n}\n", start));
  assert.ok(start > 0 && body.length > 500);
  assert.doesNotMatch(body, /coordsByDish|\.lat\b/);
});
