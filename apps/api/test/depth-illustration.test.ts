/**
 * THE READER'S VIEW OF AN AI ILLUSTRATION.
 *
 * The depth route is the most-visited route on the site, and it is the
 * one that must never take a reader to a stale marker or to a picture
 * without saying what the picture is.
 *
 * These tests prove the three reader-facing contracts:
 *
 *   1. A part that was measured against a DIFFERENT picture is NOT
 *      served. A reader is never told something false about where a
 *      component sits.
 *   2. A part flagged `needs_review` is NOT served.
 *   3. An AI illustration SAYS SO, with its scope. The tool and model
 *      that drew it are production metadata and stay internal.
 *
 * And the fourth, which is the important one:
 *
 *   4. A picture that is NOT an AI illustration is EXACTLY as it was
 *      before Phase C. The hand-authored Chongqing drawing must not
 *      change shape because a new kind of picture exists.
 */

import { randomUUID } from "node:crypto";
import {
  anatomyIllustrationJobs,
  db,
  dishAnatomyParts,
  dishes,
  media,
} from "@gustale/db";
import { eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rejectIllustration } from "../src/lib/illustration-review.js";
import { buildServer } from "../src/server.js";

/**
 * THE `mediaOf()` HELPER.
 *
 * `expect(body.anatomy.media).not.toBeNull()` followed by
 * `mediaOf(body).url` promises the media is there -- but the `!`
 * makes TypeScript believe it, so if it is not, the test dies with
 * `Cannot read properties of undefined` instead of saying which
 * assertion failed.
 *
 * `mediaOf()` makes the promise CHECKED.
 */
function mediaOf(body: DepthBody): NonNullable<DepthBody["anatomy"]["media"]> {
  const media = body.anatomy.media;
  expect(media, "expected the depth route to serve a picture").not.toBeNull();
  expect(media, "expected the depth route to serve a picture").toBeDefined();
  return media as NonNullable<DepthBody["anatomy"]["media"]>;
}

/**
 * THE `oneRow()` HELPER.
 *
 * Inserting a media row and reading `rows[0]!` promises there is
 * exactly one. If there is not, TypeScript believes the promise and
 * the test dies with `Cannot read properties of undefined` -- a
 * message that says nothing about what was wrong.
 *
 * `oneRow()` makes the promise CHECKED, so the failure says what was
 * missing.
 */
function oneRow<T>(rows: T[]): T {
  expect(rows.length, "expected exactly one inserted row").toBe(1);
  const row = rows[0];
  expect(row, "expected an inserted row").toBeDefined();
  return row as T;
}

let app: FastifyInstance;
const cleanupDishIds: string[] = [];
const cleanupMediaIds: string[] = [];

beforeAll(async () => {
  app = await buildServer();
});

afterAll(async () => {
  if (cleanupMediaIds.length > 0) {
    await db
      .delete(dishAnatomyParts)
      .where(inArray(dishAnatomyParts.mediaId, cleanupMediaIds));
    await db.delete(media).where(inArray(media.id, cleanupMediaIds));
  }
  if (cleanupDishIds.length > 0) {
    await db.delete(dishes).where(inArray(dishes.id, cleanupDishIds));
  }
  await app.close();
});

async function makeDish(): Promise<{ id: string; slug: string }> {
  const slug = `phasec-depth-${randomUUID().slice(0, 8)}`;
  const inserted = await db
    .insert(dishes)
    .values({ canonicalName: "Phase C Depth Dish", slug, status: "published" })
    .returning({ id: dishes.id, slug: dishes.slug });
  const dish = inserted[0];
  if (!dish) throw new Error("could not create the test dish");
  cleanupDishIds.push(dish.id);
  return dish;
}

interface DepthBody {
  anatomy: {
    media: null | {
      url: string;
      altText: string | null;
      credit: string | null;
      aiIllustration?: {
        scopeCaption: string | null;
      };
    };
    parts: Array<{ id: string; number: number; label: string | null }>;
  };
}

describe("the depth route and the AI illustration", () => {
  it("does NOT serve a part that was confirmed against a different picture", async () => {
    const dish = await makeDish();

    // Two pictures for one dish: an OLD one and the CURRENT one.
    const oldMedia = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/old.webp`,
          mimeType: "image/webp",
          byteSize: 10,
          width: 1024,
          height: 1024,
          variants: {},
          assetVersion: "a".repeat(64),
        })
        .returning({ id: media.id }),
    );
    const newMedia = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/new.webp`,
          mimeType: "image/webp",
          byteSize: 10,
          width: 1024,
          height: 1024,
          variants: {},
          assetVersion: "b".repeat(64),
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(oldMedia.id, newMedia.id);

    // A part on the picture that is SERVED, but confirmed against a
    // DIFFERENT version of it.
    //
    // This is the state a replaced picture leaves behind: the
    // coordinates are the old ones, and the `asset_version` says which
    // picture they were measured on. The reader is looking at picture
    // "a" and this part was measured on picture "z" -- so its
    // coordinates are not true of what the reader can see, and it is
    // not served.
    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: oldMedia.id,
      number: 1,
      componentRef: "broth",
      label: "Stale part",
      xPct: "25.00",
      yPct: "30.00",
      assetVersion: "z".repeat(64),
      reviewState: "approved",
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as DepthBody;

    // THE POINT: the stale part is not in the reader's response.
    expect(body.anatomy.parts.some((p) => p.label === "Stale part")).toBe(
      false,
    );
  });

  it("does NOT serve a part flagged for re-confirmation", async () => {
    const dish = await makeDish();

    const currentMedia = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/current.webp`,
          mimeType: "image/webp",
          byteSize: 10,
          width: 1024,
          height: 1024,
          variants: {},
          assetVersion: "c".repeat(64),
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(currentMedia.id);

    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: currentMedia.id,
      number: 1,
      componentRef: "broth",
      label: "Needs review",
      xPct: "25.00",
      yPct: "30.00",
      assetVersion: "c".repeat(64),
      reviewState: "needs_review",
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as DepthBody;

    expect(body.anatomy.parts.some((p) => p.label === "Needs review")).toBe(
      false,
    );
  });

  it("DOES serve a part confirmed against the current picture", async () => {
    const dish = await makeDish();

    const currentMedia = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/ok.webp`,
          mimeType: "image/webp",
          byteSize: 10,
          width: 1024,
          height: 1024,
          variants: {},
          assetVersion: "d".repeat(64),
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(currentMedia.id);

    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: currentMedia.id,
      number: 1,
      componentRef: "broth",
      label: "Good part",
      xPct: "25.00",
      yPct: "30.00",
      assetVersion: "d".repeat(64),
      reviewState: "approved",
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    const body = res.json() as DepthBody;

    expect(body.anatomy.parts.some((p) => p.label === "Good part")).toBe(true);
  });

  it("serves a part with NO review state -- it is the hand-authored drawing", async () => {
    const dish = await makeDish();

    const handDrawn = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/hand.svg`,
          mimeType: "image/svg+xml",
          byteSize: 10,
          width: 1600,
          height: 1000,
          variants: {},
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(handDrawn.id);

    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: handDrawn.id,
      number: 1,
      componentRef: "broth",
      label: "Hand drawn part",
      xPct: "25.00",
      yPct: "30.00",
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    const body = res.json() as DepthBody;

    expect(body.anatomy.parts.some((p) => p.label === "Hand drawn part")).toBe(
      true,
    );
  });

  it("carries the AI provenance for an AI illustration", async () => {
    const dish = await makeDish();

    const illustrated = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/illustration-1024.webp`,
          mimeType: "image/webp",
          byteSize: 10,
          width: 1024,
          height: 1024,
          variants: {},
          assetVersion: "e".repeat(64),
          scopeCaption:
            "An illustration of the dish as it is served. It shows the parts, not the history.",
          credit: "AI-generated illustration (image-01)",
          provenance: {
            provider: "minimax",
            model: "image-01",
            generatedAt: "2026-12-06T00:00:00.000Z",
          },
          isAiIllustration: true,
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(illustrated.id);

    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: illustrated.id,
      number: 1,
      componentRef: "broth",
      label: "Illustrated part",
      xPct: "25.00",
      yPct: "30.00",
      assetVersion: "e".repeat(64),
      reviewState: "approved",
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    const body = res.json() as DepthBody;

    const ai = mediaOf(body).aiIllustration;
    expect(ai).toBeDefined();
    expect(ai?.scopeCaption).toContain("shows the parts, not the history");
    // Nothing in the public payload names the tool, the model or the run.
    expect(res.body).not.toMatch(/minimax|image-01|2026-12-06|AI-generated/i);
    expect(mediaOf(body).credit).toBeNull();
  });

  it("carries NO AI provenance for a picture that is not an AI illustration", async () => {
    const dish = await makeDish();

    const photo = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/photo.jpg`,
          mimeType: "image/jpeg",
          byteSize: 10,
          width: 800,
          height: 600,
          variants: {},
          credit: "A photographer",
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(photo.id);

    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: photo.id,
      number: 1,
      componentRef: "broth",
      label: "Photographed part",
      xPct: "25.00",
      yPct: "30.00",
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    const body = res.json() as DepthBody;

    expect(body.anatomy.media).not.toBeNull();
    // The key is ABSENT, not null, so the web side tests for presence.
    expect(mediaOf(body).aiIllustration).toBeUndefined();
    // And the ordinary credit is untouched.
    expect(mediaOf(body).credit).toBe("A photographer");
  });

  it("picks the SAME picture every time, whatever the query plan", async () => {
    const dish = await makeDish();

    // Two pictures, uploaded in one order. The reader must always get
    // the same one.
    const first = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/first.webp`,
          mimeType: "image/webp",
          byteSize: 10,
          width: 1024,
          height: 1024,
          variants: {},
          assetVersion: "f".repeat(64),
        })
        .returning({ id: media.id }),
    );
    const second = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/second.webp`,
          mimeType: "image/webp",
          byteSize: 10,
          width: 1024,
          height: 1024,
          variants: {},
          assetVersion: "g".repeat(64),
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(first.id, second.id);

    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: first.id,
      number: 1,
      componentRef: "broth",
      label: "First part",
      xPct: "25.00",
      yPct: "30.00",
      assetVersion: "f".repeat(64),
      reviewState: "approved",
    });
    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: second.id,
      number: 2,
      componentRef: "noodles",
      label: "Second part",
      xPct: "60.00",
      yPct: "60.00",
      assetVersion: "g".repeat(64),
      reviewState: "approved",
    });

    const urls = new Set<string>();
    const partSets = new Set<string>();
    for (let i = 0; i < 5; i += 1) {
      const res = await app.inject({
        method: "GET",
        url: `/api/dishes/${dish.slug}/depth`,
      });
      const body = res.json() as DepthBody;
      urls.add(mediaOf(body).url);
      partSets.add(
        body.anatomy.parts
          .map((p) => p.label)
          .sort()
          .join(","),
      );
    }

    // ONE picture, every time.
    expect(urls.size).toBe(1);
    expect(partSets.size).toBe(1);
  });

  it("serves the newest approved plate and its 9 markers when an older plate is replaced", async () => {
    const dish = await makeDish();
    const oldVersion = "1".repeat(64);
    const newVersion = "2".repeat(64);

    const oldMedia = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/illustration/old/illustration-1152.webp`,
          mimeType: "image/webp",
          byteSize: 100,
          width: 1152,
          height: 864,
          variants: {},
          assetVersion: oldVersion,
          scopeCaption: "Old plate caption",
          altText: "Old plate alt",
          isAiIllustration: true,
          provenance: {
            provider: "antigravity",
            model: "nano-banana",
            generatedAt: "2026-12-20T00:00:00.000Z",
          },
          uploadedAt: new Date("2026-12-20T00:00:00.000Z"),
        })
        .returning({ id: media.id }),
    );

    const newMedia = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/illustration/new/illustration-1152.webp`,
          mimeType: "image/webp",
          byteSize: 120,
          width: 1152,
          height: 864,
          variants: {},
          assetVersion: newVersion,
          scopeCaption: "One plate of Marseille bouillabaisse, with four fish.",
          altText: "A shallow bowl of orange saffron broth with four fish.",
          isAiIllustration: true,
          provenance: {
            provider: "antigravity",
            model: "nano-banana",
            generatedAt: "2026-12-24T12:30:00.000Z",
          },
          uploadedAt: new Date("2026-12-24T12:30:00.000Z"),
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(oldMedia.id, newMedia.id);

    // Older approved job + newer replacement approved job (like bouillabaisse).
    await db.insert(anatomyIllustrationJobs).values([
      {
        dishId: dish.id,
        preparationKey: "default",
        briefRevisionHash: "a".repeat(64),
        brief: { uploaded: true },
        status: "succeeded",
        provider: "antigravity",
        model: "nano-banana",
        prompt: "old",
        promptRevision: "a".repeat(64),
        aspectRatio: "4:3",
        assetMediaId: oldMedia.id,
        approvedMediaId: oldMedia.id,
        attemptCount: 1,
        createdBy: "admin",
        createdAt: new Date("2026-12-20T00:00:00.000Z"),
        updatedAt: new Date("2026-12-20T00:00:00.000Z"),
      },
      {
        dishId: dish.id,
        preparationKey: "default",
        briefRevisionHash: "b".repeat(64),
        brief: { uploaded: true },
        status: "succeeded",
        provider: "antigravity",
        model: "nano-banana",
        prompt: "new",
        promptRevision: "b".repeat(64),
        aspectRatio: "4:3",
        assetMediaId: newMedia.id,
        approvedMediaId: newMedia.id,
        attemptCount: 1,
        createdBy: "admin",
        createdAt: new Date("2026-12-24T12:30:00.000Z"),
        updatedAt: new Date("2026-12-24T12:35:00.000Z"),
      },
    ]);

    // 8 old invalidated markers on oldMedia
    await db.insert(dishAnatomyParts).values(
      Array.from({ length: 8 }, (_, idx) => ({
        dishId: dish.id,
        mediaId: oldMedia.id,
        number: idx + 1,
        componentRef: `old-part-${idx + 1}`,
        label: `Old Part ${idx + 1}`,
        xPct: "20.00",
        yPct: "20.00",
        assetVersion: null,
        reviewState: "needs_review" as const,
      })),
    );

    // 9 new approved markers on newMedia
    await db.insert(dishAnatomyParts).values(
      Array.from({ length: 9 }, (_, idx) => ({
        dishId: dish.id,
        mediaId: newMedia.id,
        number: idx + 1,
        componentRef: `new-part-${idx + 1}`,
        label: `New Part ${idx + 1}`,
        xPct: String(15 + idx * 8),
        yPct: "50.00",
        assetVersion: newVersion,
        reviewState: "approved" as const,
      })),
    );

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as DepthBody;

    const served = mediaOf(body);
    expect(served.url).toContain("/illustration/new/illustration-1152.webp");
    expect(served.aiIllustration?.scopeCaption).toBe(
      "One plate of Marseille bouillabaisse, with four fish.",
    );
    expect(served.altText).toBe(
      "A shallow bowl of orange saffron broth with four fish.",
    );
    expect(body.anatomy.parts).toHaveLength(9);
    expect(body.anatomy.parts.map((p) => p.label)).toEqual([
      "New Part 1",
      "New Part 2",
      "New Part 3",
      "New Part 4",
      "New Part 5",
      "New Part 6",
      "New Part 7",
      "New Part 8",
      "New Part 9",
    ]);
  });

  it("keeps a single-plate dish with one approved job working unchanged", async () => {
    const dish = await makeDish();
    const version = "3".repeat(64);
    const plate = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/illustration/single/illustration-1152.webp`,
          mimeType: "image/webp",
          byteSize: 90,
          width: 1152,
          height: 864,
          variants: {},
          assetVersion: version,
          scopeCaption: "Single plate caption",
          altText: "Single plate alt",
          isAiIllustration: true,
          provenance: {
            provider: "antigravity",
            model: "nano-banana",
            generatedAt: "2026-12-22T00:00:00.000Z",
          },
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(plate.id);

    await db.insert(anatomyIllustrationJobs).values({
      dishId: dish.id,
      preparationKey: "default",
      briefRevisionHash: "c".repeat(64),
      brief: { uploaded: true },
      status: "succeeded",
      provider: "antigravity",
      model: "nano-banana",
      prompt: "single",
      promptRevision: "c".repeat(64),
      aspectRatio: "4:3",
      assetMediaId: plate.id,
      approvedMediaId: plate.id,
      attemptCount: 1,
      createdBy: "admin",
    });

    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: plate.id,
      number: 1,
      componentRef: "coconut-milk",
      label: "Coconut Milk Broth",
      xPct: "47.00",
      yPct: "21.00",
      assetVersion: version,
      reviewState: "approved",
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as DepthBody;
    expect(mediaOf(body).url).toContain("/illustration/single/");
    expect(body.anatomy.parts).toHaveLength(1);
    expect(body.anatomy.parts[0]?.label).toBe("Coconut Milk Broth");
  });

  it("returns media: null and parts: [] cleanly for a dish with no drawing", async () => {
    const dish = await makeDish();

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as DepthBody;
    expect(body.anatomy.media).toBeNull();
    expect(body.anatomy.parts).toEqual([]);
  });

  it("clears approved_media_id on reject so rejecting an older approved plate never resurfaces it", async () => {
    const dish = await makeDish();
    const oldVersion = "4".repeat(64);
    const newVersion = "5".repeat(64);

    const oldMedia = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/illustration/old-rejected/illustration-1152.webp`,
          mimeType: "image/webp",
          byteSize: 100,
          width: 1152,
          height: 864,
          variants: {},
          assetVersion: oldVersion,
          scopeCaption: "Old plate",
          altText: "Old plate",
          isAiIllustration: true,
          provenance: {
            provider: "antigravity",
            model: "nano-banana",
            generatedAt: "2026-12-20T00:00:00.000Z",
          },
        })
        .returning({ id: media.id }),
    );

    const newMedia = oneRow(
      await db
        .insert(media)
        .values({
          storageKey: `dishes/${dish.slug}/illustration/current-live/illustration-1152.webp`,
          mimeType: "image/webp",
          byteSize: 120,
          width: 1152,
          height: 864,
          variants: {},
          assetVersion: newVersion,
          scopeCaption: "Current approved plate",
          altText: "Current approved plate",
          isAiIllustration: true,
          provenance: {
            provider: "antigravity",
            model: "nano-banana",
            generatedAt: "2026-12-24T12:30:00.000Z",
          },
        })
        .returning({ id: media.id }),
    );
    cleanupMediaIds.push(oldMedia.id, newMedia.id);

    const insertedJobs = await db
      .insert(anatomyIllustrationJobs)
      .values([
        {
          dishId: dish.id,
          preparationKey: "default",
          briefRevisionHash: "d".repeat(64),
          brief: { uploaded: true },
          status: "succeeded",
          provider: "antigravity",
          model: "nano-banana",
          prompt: "old",
          promptRevision: "d".repeat(64),
          aspectRatio: "4:3",
          assetMediaId: oldMedia.id,
          approvedMediaId: oldMedia.id,
          attemptCount: 1,
          createdBy: "admin",
          createdAt: new Date("2026-12-20T00:00:00.000Z"),
          updatedAt: new Date("2026-12-20T00:00:00.000Z"),
        },
        {
          dishId: dish.id,
          preparationKey: "default",
          briefRevisionHash: "e".repeat(64),
          brief: { uploaded: true },
          status: "succeeded",
          provider: "antigravity",
          model: "nano-banana",
          prompt: "new",
          promptRevision: "e".repeat(64),
          aspectRatio: "4:3",
          assetMediaId: newMedia.id,
          approvedMediaId: newMedia.id,
          attemptCount: 1,
          createdBy: "admin",
          createdAt: new Date("2026-12-24T12:30:00.000Z"),
          updatedAt: new Date("2026-12-24T12:35:00.000Z"),
        },
      ])
      .returning({
        id: anatomyIllustrationJobs.id,
        assetMediaId: anatomyIllustrationJobs.assetMediaId,
      });

    const oldJob = insertedJobs.find((j) => j.assetMediaId === oldMedia.id);
    expect(oldJob).toBeDefined();

    await db.insert(dishAnatomyParts).values({
      dishId: dish.id,
      mediaId: newMedia.id,
      number: 1,
      componentRef: "scorpionfish",
      label: "Scorpionfish",
      xPct: "31.00",
      yPct: "64.00",
      assetVersion: newVersion,
      reviewState: "approved",
    });

    // Reject the OLD previously-approved job.
    await rejectIllustration(
      (oldJob as { id: string }).id,
      "admin",
      "Superseded plate",
    );

    const [reloadedOld] = await db
      .select({
        status: anatomyIllustrationJobs.status,
        approvedMediaId: anatomyIllustrationJobs.approvedMediaId,
      })
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.id, (oldJob as { id: string }).id))
      .limit(1);

    expect(reloadedOld?.status).toBe("rejected");
    expect(reloadedOld?.approvedMediaId).toBeNull();

    // The depth route must STILL serve the current approved plate and its marker.
    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as DepthBody;
    expect(mediaOf(body).url).toContain("/illustration/current-live/");
    expect(body.anatomy.parts).toHaveLength(1);
    expect(body.anatomy.parts[0]?.label).toBe("Scorpionfish");
  });
});
