/**
 * THE PUBLIC-URL CONTRACT.
 *
 * A Phase C illustration is served to a reader as `/media/<key>`. For
 * that URL to work, the key the job service wrote has to satisfy the
 * rules that `pickPublicUrl` and `publishedRenditionCandidates` apply
 * -- and those rules are the ARCHIVAL rules, because the depth route
 * and the dish page share them.
 *
 * If a key does not satisfy them, the picture 404s at Caddy. Nothing
 * in the API fails: the depth route hands over a URL, the page renders
 * a broken image, and the failure looks like a Caddy problem rather
 * than a storage-naming one.
 *
 * So the contract is pinned here, against the REAL functions the
 * reader path uses.
 */
import { describe, expect, it } from "vitest";
import {
  isCanonicalPublicObjectKey,
  publishedRenditionCandidates,
} from "../src/lib/archival-scan.js";
import { mediaPublicUrl } from "../src/routes/media.js";

/**
 * THE `firstOf()` HELPER.
 *
 * `candidates[0]!` promises there is a first candidate. If there is
 * not, TypeScript believes the promise and the test dies with
 * `Cannot read properties of undefined` -- a message that says nothing
 * about what was wrong.
 */
function firstOf<T>(items: T[], what = "item"): T {
  expect(items.length, `expected at least one ${what}`).toBeGreaterThan(0);
  const item = items[0];
  expect(item, `expected a ${what}`).toBeDefined();
  return item as T;
}

/** The key shape the job service writes. Kept in sync by the test. */
function illustrationKey(slug: string, version: string, width: number): string {
  return `dishes/${slug}/illustration/${version}/illustration-${width}.webp`;
}

describe("the illustration's public URL", () => {
  it("resolves a key the reader path accepts", () => {
    const key = illustrationKey("laksa", "abc123def4567890", 1024);

    // The rule the reader path applies to every variant key.
    expect(isCanonicalPublicObjectKey(key)).toBe(true);

    // The rule the reader path applies to the storage key when there
    // are no variants: it must be in the public namespace.
    expect(key.startsWith("dishes/")).toBe(true);

    // And the URL it builds.
    expect(mediaPublicUrl(key)).toBe(
      "/media/dishes/laksa/illustration/abc123def4567890/illustration-1024.webp",
    );
  });

  it("is picked out of the variants map the way the reader path picks it", () => {
    const key = illustrationKey("laksa", "abc123def4567890", 1024);
    const candidates = publishedRenditionCandidates({
      variants: { "1024": key },
    });

    expect(candidates).toHaveLength(1);
    expect(firstOf(candidates, "candidate").width).toBe(1024);
    expect(firstOf(candidates, "candidate").key).toBe(key);
    expect(mediaPublicUrl(firstOf(candidates, "candidate").key)).toBe(
      mediaPublicUrl(key),
    );
  });

  it("is NOT rejected as a private master", () => {
    // The trap this test exists for: an upload-style key under
    // "unattached/" is PRIVATE, so the reader path refuses it. A
    // Phase C illustration must never be written there.
    expect(isCanonicalPublicObjectKey("unattached/abc123.jpg")).toBe(false);
    expect(
      isCanonicalPublicObjectKey(illustrationKey("laksa", "v1", 1024)),
    ).toBe(true);
  });

  it("publishes the WIDEST rendition first, so the reader gets the best one", () => {
    const variants = {
      "512": illustrationKey("laksa", "v1", 512),
      "1024": illustrationKey("laksa", "v1", 1024),
      "320": illustrationKey("laksa", "v1", 320),
    };
    const candidates = publishedRenditionCandidates({ variants });

    expect(candidates.map((c) => c.width)).toEqual([1024, 512, 320]);
    // The reader path takes the FIRST one.
    expect(mediaPublicUrl(firstOf(candidates, "candidate").key)).toContain(
      "illustration-1024.webp",
    );
  });

  it("rejects a width label that is not a canonical integer", () => {
    // A fractional or hex label parses to a number that does not mean
    // what the map says it means, so the reader path discards it. A
    // variant map that used one would silently lose its widest
    // rendition.
    const key = illustrationKey("laksa", "v1", 1024);
    const candidates = publishedRenditionCandidates({
      variants: { "1024.0": key },
    });
    expect(candidates).toHaveLength(0);
  });
});
