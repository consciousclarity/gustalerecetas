/**
 * THE ADMIN DISH DETAIL CARRIES THE ATTACHED PICTURES, FOR A DRAFT TOO.
 *
 * The editor read them from the public `GET /api/dishes/:slug`, which
 * answers 404 for a draft. So a photo attached to a draft was gone after a
 * reload, and "Remove" sent the media row's id where the detach route wants
 * the attachment's id.
 */

import { randomUUID } from "node:crypto";
import { db, dishes, media, mediaAttachments } from "@gustale/db";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as authModule from "../src/auth.js";
import { buildServer } from "../src/server.js";

const mockGetSession = vi.spyOn(authModule.auth.api, "getSession");

let app: FastifyInstance;
const DISH_ID = randomUUID();
const MEDIA_ID = randomUUID();
const ATTACHMENT_ID = randomUUID();
const SLUG = "zz-admin-media-fixture-draft";

beforeAll(async () => {
  app = await buildServer();
  await db.insert(dishes).values({
    id: DISH_ID,
    slug: SLUG,
    canonicalName: "Admin media fixture (draft)",
    status: "draft",
  });
  await db.insert(media).values({
    id: MEDIA_ID,
    storageKey: `test/${MEDIA_ID}.jpg`,
    bucket: "test",
    mimeType: "image/jpeg",
    byteSize: 1,
  });
  await db.insert(mediaAttachments).values({
    id: ATTACHMENT_ID,
    mediaId: MEDIA_ID,
    targetType: "dish",
    targetId: DISH_ID,
    role: "gallery",
    position: 0,
  });
});

afterAll(async () => {
  await db
    .delete(mediaAttachments)
    .where(eq(mediaAttachments.id, ATTACHMENT_ID));
  await db.delete(media).where(eq(media.id, MEDIA_ID));
  await db.delete(dishes).where(eq(dishes.id, DISH_ID));
  mockGetSession.mockRestore();
});

function as(role: "admin" | null): void {
  mockGetSession.mockResolvedValue(
    (role === null
      ? null
      : {
          user: {
            id: "test-admin-media",
            email: "admin-media@example.invalid",
            name: "Media Admin",
            emailVerified: true,
            role,
            displayName: "Media Admin",
          },
          session: {
            id: "s",
            userId: "test-admin-media",
            expiresAt: new Date(),
            token: "t",
            ipAddress: null,
            userAgent: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        }) as never,
  );
}

it("gives an administrator the attachment id of a draft's picture", async () => {
  as("admin");
  const res = await app.inject({
    method: "GET",
    url: `/api/admin/dishes/${SLUG}`,
  });
  expect(res.statusCode).toBe(200);
  expect(res.json().media).toEqual([
    expect.objectContaining({
      attachmentId: ATTACHMENT_ID,
      mediaId: MEDIA_ID,
      role: "gallery",
      position: 0,
    }),
  ]);
});

it("gives a stranger nothing", async () => {
  as(null);
  for (const [url, status] of [
    [`/api/admin/dishes/${SLUG}`, 401],
    [`/api/dishes/${SLUG}`, 404],
  ] as const) {
    const res = await app.inject({ method: "GET", url });
    expect(res.statusCode, url).toBe(status);
    expect(res.body).not.toContain(MEDIA_ID);
  }
});
