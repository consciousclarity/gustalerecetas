import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DishMediaAttachment } from "../types/dish.ts";
import { resolveDishOgImage } from "./ogImage.ts";

function makeMedia(
  overrides: Partial<DishMediaAttachment> = {},
): DishMediaAttachment {
  return {
    attachmentId: "att-1",
    role: "cover",
    position: 0,
    attachedAt: "2026-12-01T00:00:00Z",
    mediaId: "m-1",
    storageKey: "dishes/pad-thai/cover.jpg",
    mimeType: "image/jpeg",
    byteSize: 123456,
    width: 1536,
    height: 1024,
    altText: "A plate of pad thai with lime and peanuts",
    credit: "CC BY-SA 4.0",
    license: "CC BY-SA 4.0",
    rightsStatement: null,
    sourceUrl: null,
    holdingInstitution: null,
    rightsCredit: null,
    publicUrl: "/media/dishes/pad-thai/cover.jpg",
    variantsUrls: {},
    variants: {},
    uploadedAt: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("resolveDishOgImage", () => {
  it("uses the dish's unedited cover photo with width, height and alt", () => {
    const res = resolveDishOgImage(
      makeMedia(),
      [],
      "Pad Thai",
      "https://gustale.com",
    );
    assert.deepEqual(res, {
      url: "https://gustale.com/media/dishes/pad-thai/cover.jpg",
      width: 1536,
      height: 1024,
      alt: "A plate of pad thai with lime and peanuts",
    });
  });

  it("falls back to dish name when cover altText is missing", () => {
    const res = resolveDishOgImage(
      makeMedia({ altText: "   " }),
      [],
      "Pad Thai",
      "https://gustale.com",
    );
    assert.equal(res?.alt, "Pad Thai");
  });

  it("returns null for SVG cover images", () => {
    const res = resolveDishOgImage(
      makeMedia({
        publicUrl: "/media/dishes/x/icon.svg",
        mimeType: "image/svg+xml",
      }),
      [],
      "Pad Thai",
      "https://gustale.com",
    );
    assert.equal(res, null);
  });

  it("falls back to cover role in media list when coverImage is null", () => {
    const res = resolveDishOgImage(
      null,
      [makeMedia({ role: "gallery", publicUrl: "/media/g.jpg" }), makeMedia()],
      "Pad Thai",
      "https://gustale.com",
    );
    assert.equal(
      res?.url,
      "https://gustale.com/media/dishes/pad-thai/cover.jpg",
    );
  });

  it("returns null when no cover photo exists", () => {
    assert.equal(
      resolveDishOgImage(null, [], "Pad Thai", "https://gustale.com"),
      null,
    );
  });
});
