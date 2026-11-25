import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DishMediaAttachment } from "../types/dish.ts";
import { selectDishHeroMedia } from "./dishMedia.ts";

/**
 * A gallery-only ARCHIVAL SCAN must never become the dish cover.
 *
 * The cover is a 4:3 frame with `object-fit: cover`, so promoting a scan
 * there CROPS it — an undeclared transformation on a BY-SA image. The
 * attachment route refuses `role: "cover"` for a scan; this is the other
 * half of that rule, because the "no explicit cover" fallback is where a
 * gallery-only scan silently became the cover.
 */
function item(
  over: Partial<DishMediaAttachment> & { position: number },
): DishMediaAttachment {
  return {
    attachmentId: `att-${over.position}`,
    role: "gallery",
    attachedAt: "2026-11-24T00:00:00.000Z",
    mediaId: `med-${over.position}`,
    storageKey: `archival/med-${over.position}.webp`,
    mimeType: "image/webp",
    byteSize: 1000,
    width: 506,
    height: 700,
    altText: null,
    credit: null,
    license: null,
    rightsStatement: null,
    sourceUrl: null,
    holdingInstitution: null,
    rightsCredit: null,
    publicUrl: "/media/archival/med.webp",
    variantsUrls: {},
    ...over,
  } as DishMediaAttachment;
}

const SCAN = {
  rightsStatement: "https://creativecommons.org/licenses/by-sa/3.0/",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
  holdingInstitution: "Wereldmuseum Amsterdam",
  rightsCredit: "Photograph by P. Massaro, 1969, CC BY-SA 3.0",
};

describe("selectDishHeroMedia — an archival scan is never the cover", () => {
  it("promotes the first ordinary item when there is no explicit cover", () => {
    const hero = selectDishHeroMedia([
      item({ position: 0 }),
      item({ position: 1 }),
    ]);
    assert.equal(hero?.position, 0);
  });

  it("does NOT promote a gallery-only scan", () => {
    const hero = selectDishHeroMedia([item({ position: 0, ...SCAN })]);
    assert.equal(hero, null, "a scan must not be picked up as the cover");
  });

  it("skips a scan and takes the next ordinary item", () => {
    const hero = selectDishHeroMedia([
      item({ position: 0, ...SCAN }),
      item({ position: 1 }),
    ]);
    assert.equal(hero?.position, 1);
  });

  it("treats a PARTIALLY provenanced row as a scan (fail closed)", () => {
    const hero = selectDishHeroMedia([
      item({ position: 0, rightsStatement: SCAN.rightsStatement }),
    ]);
    assert.equal(hero, null, "a partial row is still an archival scan");
  });

  it("still prefers an explicit ORDINARY cover over a gallery scan", () => {
    const hero = selectDishHeroMedia([
      item({ position: 0, ...SCAN }),
      item({ position: 1, role: "cover" }),
    ]);
    assert.equal(hero?.role, "cover");
    assert.equal(hero?.position, 1);
  });

  it("ignores a scan attached as an EXPLICIT cover", () => {
    // The explicit cover used to be returned BEFORE the archival check, so
    // a row attached as `role: "cover"` before the attach guard existed
    // would still be served as the hero -- and the hero crops.
    const hero = selectDishHeroMedia([
      item({ position: 0, role: "cover", ...SCAN }),
      item({ position: 1 }),
    ]);
    assert.equal(
      hero?.position,
      1,
      "a scan must not be the hero, even as cover",
    );
  });

  it("ignores an explicit-cover scan even when it is the ONLY item", () => {
    const hero = selectDishHeroMedia([
      item({ position: 0, role: "cover", ...SCAN }),
    ]);
    assert.equal(hero, null, "a scan must not be the hero, even as cover");
  });
});
