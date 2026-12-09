import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  directionsUrl,
  formatDistance,
  mapsSearchUrl,
  type NearbyVenue,
  nearbyRequestPath,
  nearText,
  pillTerms,
  rankVenues,
} from "./nearby.ts";

const venue = (id: string, lat: number, lng: number): NearbyVenue => ({
  id,
  name: id,
  lat,
  lng,
  distanceMeters: 0,
  tier: "exact_match",
  matchedOn: { kind: "name", value: id },
  address: null,
  cuisine: [],
  osmUrl: `https://www.openstreetmap.org/node/${id}`,
});

describe("nearbyRequestPath", () => {
  it("never puts the exact position in the URL", () => {
    const path = nearbyRequestPath(
      "chongqing-hot-pot",
      { kind: "point", exact: { lat: 29.563412, lng: 106.551287 } },
      ["重庆火锅"],
    );
    assert.match(path, /lat=29\.56&lng=106\.55/);
    assert.ok(!path.includes("29.5634"));
    assert.ok(path.includes("terms=%E9%87%8D"));
  });

  it("sends a typed place as q", () => {
    const path = nearbyRequestPath(
      "ramen",
      { kind: "place", text: " Le Panier " },
      [],
    );
    assert.equal(path, "/api/dishes/ramen/nearby?q=Le+Panier");
  });
});

describe("rankVenues", () => {
  it("re-measures from the exact point, drops what is out of range, keeps the closest", () => {
    const from = { lat: 0, lng: 0 };
    const ranked = rankVenues(
      [venue("far", 0, 0.2), venue("b", 0, 0.02), venue("a", 0, 0.01)],
      from,
      10_000,
    );
    assert.deepEqual(
      ranked.map((v) => v.id),
      ["a", "b"],
    );
    assert.ok(Math.abs(ranked[0]!.distanceMeters - 1112) < 5);
  });
});

describe("formatting and links", () => {
  it("formats distances for reading", () => {
    assert.equal(formatDistance(4), "10 m");
    assert.equal(formatDistance(349), "350 m");
    assert.equal(formatDistance(1234), "1.2 km");
    assert.equal(formatDistance(14_400), "14 km");
  });

  it("builds the documented map search and directions URLs", () => {
    assert.equal(
      mapsSearchUrl("重庆火锅", "Le Panier"),
      "https://www.google.com/maps/search/?api=1&query=%E9%87%8D%E5%BA%86%E7%81%AB%E9%94%85+near+Le+Panier",
    );
    assert.equal(
      directionsUrl({ lat: 29.5, lng: 106.5 }),
      "https://www.google.com/maps/dir/?api=1&destination=29.5%2C106.5",
    );
  });

  it("searches near the rounded point, never the exact one", () => {
    assert.equal(
      nearText(
        { kind: "point", exact: { lat: 29.563412, lng: 106.551287 } },
        null,
      ),
      "29.56,106.55",
    );
  });
});

describe("pillTerms", () => {
  it("keeps the dish's own names once each and leaves variants out", () => {
    const pills = pillTerms([
      { label: "Moussaka", kind: "primary" },
      { label: "moussaka", kind: "alias" },
      { label: "مسقعة", kind: "alias" },
      { label: "Musaca", kind: "alias" },
      { label: "Papoutsakia", kind: "variant" },
    ]);
    assert.deepEqual(
      pills.map((p) => p.label),
      ["Moussaka", "مسقعة", "Musaca"],
    );
  });
});
