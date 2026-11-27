/**
 * The upload route's ORPHAN CLEANUP.
 *
 * WHY THIS TEST EXISTS
 * --------------------
 * `POST /api/media/upload` writes the MinIO object FIRST, then inserts
 * the `media` row. If the insert fails, the object is an ORPHAN: in the
 * bucket, referenced by nothing.
 *
 * The cleanup used to be:
 *
 *     void removeObject(PRIVATE_BUCKET, key).catch((cleanupErr) => {
 *       request.log.error({ err: cleanupErr, key }, "orphan cleanup failed");
 *     });
 *
 * -- fire-and-forget, NOT awaited. Two consequences:
 *
 *   1. The HTTP response could go out before the delete ran, so a
 *      process restart, a container swap or a slow delete lost the
 *      object entirely.
 *   2. A failure inside `removeObject` was only logged. Nothing
 *      retried it and nothing reclaimed it -- the comment promised "the
 *      next sweep can pick up unattached/ keys older than 1 hour", and
 *      THERE WAS NO SWEEP.
 *
 * PROVEN ON PRODUCTION, 2026-11-27: 11 orphaned objects, 1548 KB, all
 * from 2026-10-17. `scripts/sweep-orphan-media.sh` now reclaims them,
 * but the cheaper fix is not to create them.
 *
 * WHY THIS TEST DOES NOT NEED A MINIO SERVER
 * -----------------------------------------
 * CI has no MinIO, so a test that needs one would SKIP -- and a gate
 * that never runs is not a gate. So the storage calls are MOCKED: the
 * test drives the route's CONTROL FLOW, which is exactly what the fix
 * changed.
 *
 * The old code could not pass this test: `void removeObject(...)`
 * returns before the delete completes, so `removeObject` had not been
 * called by the time the response was returned. The await makes it
 * deterministic.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

// ── the storage layer is mocked ──────────────────────────────────────────
// The route imports these from ../src/lib/minio.js. The mock records
// what was called and lets the test fail the upload or the delete.
const calls = {
  uploads: [] as string[],
  removes: [] as string[],
  removeShouldFail: false,
};

vi.mock("../src/lib/minio.js", () => ({
  PUBLIC_BUCKET: "gustale-public",
  PRIVATE_BUCKET: "gustale-media",
  uploadStream: vi.fn(async (_bucket: string, key: string) => {
    calls.uploads.push(key);
    return { key, etag: "etag" };
  }),
  // The delete is ASYNCHRONOUS and it RECORDS THE CALL AFTER A TICK.
  //
  // This is what makes the test a real gate. The old code was
  //
  //     void removeObject(PRIVATE_BUCKET, key).catch(...)
  //
  // -- fire-and-forget. A synchronous mock would record the call before
  // returning, so the old code would PASS the assertion and the test
  // would prove nothing. With the recording deferred by a tick, the
  // fire-and-forget version has NOT recorded the call by the time the
  // response is returned, and the assertion fails -- which is exactly
  // the race that lost objects in production.
  removeObject: vi.fn(async (_bucket: string, key: string) => {
    await new Promise((r) => setTimeout(r, 5));
    calls.removes.push(key);
    if (calls.removeShouldFail) throw new Error("simulated delete failure");
    return true;
  }),
  statObject: vi.fn(async () => ({ size: 1 })),
  measureObjectWidth: vi.fn(async () => ({ width: 1, height: 1 })),
  presignGet: vi.fn(async () => "https://example.invalid/signed"),
  presignPut: vi.fn(async () => "https://example.invalid/presigned"),
  bucketsExist: vi.fn(async () => ({
    publicBucket: true,
    privateBucket: true,
  })),
  ensureBuckets: vi.fn(async () => {}),
  assertPrivateBucketIsNotPublic: vi.fn(async () => {}),
  ensurePublicBucketPolicy: vi.fn(async () => {}),
  getClient: vi.fn(() => ({})),
  generateStorageKey: vi.fn(() => "unattached/test-orphan-key.jpg"),
  copyObject: vi.fn(async () => {}),
  MediaStorageError: class extends Error {},
}));

const { db } = await import("@gustale/db");
const { buildServer } = await import("../src/server.js");
const authModule = await import("../src/auth.js");

const mockGetSession = vi.spyOn(authModule.auth.api, "getSession");

const CONTRIBUTOR = {
  id: "test-contributor-id",
  email: "[email protected]",
  name: "Test Contributor",
  emailVerified: true,
  role: "contributor" as const,
  displayName: "Tester",
};

function asContributor(): void {
  mockGetSession.mockResolvedValue({
    user: CONTRIBUTOR,
    session: {
      id: "s",
      userId: CONTRIBUTOR.id,
      expiresAt: new Date(),
      token: "t",
      ipAddress: null,
      userAgent: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  } as never);
}

function buildMultipart(
  fields: Record<string, string>,
  file: { name: string; mimeType: string; content: Buffer },
): { body: Buffer; headers: { "content-type": string } } {
  const boundary = `----gustale-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="${name}"\r\n\r\n` +
          `${value}\r\n`,
      ),
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${file.name}"\r\n` +
        `Content-Type: ${file.mimeType}\r\n\r\n`,
    ),
  );
  parts.push(file.content);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return {
    body: Buffer.concat(parts),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

// A VALID 1x1 JPEG (411 bytes).
//
// It has to be a genuinely decodable JPEG: the route runs a STRICT
// decode with sharp -- `failOn: "warning"` -- BEFORE it uploads
// anything, so a truncated fixture is rejected with `unreadable_image`
// and never reaches the cleanup path at all. That is the right
// behaviour (validating first means a rejected file is never written),
// and it means this test needs a real image.
const TINY_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APn+iiigD//Z",
  "base64",
);

describe("POST /api/media/upload — the orphan cleanup", () => {
  beforeEach(() => {
    calls.uploads.length = 0;
    calls.removes.length = 0;
    calls.removeShouldFail = false;
    // The auth spy must NOT be restored: the route reads
    // `auth.api.getSession` on every request, and restoring it would
    // take the session mock with it. Only the storage mock's recorded
    // calls are reset, above.
    asContributor();
  });

  afterAll(() => {
    mockGetSession.mockRestore();
  });

  it("removes the object when the DB insert fails", async () => {
    asContributor();
    const app = await buildServer();

    // Make the INSERT fail, so the route reaches its cleanup path.
    const failingInsert = vi.fn(() => {
      throw new Error("simulated DB insert failure");
    });
    // biome-ignore lint/suspicious/noExplicitAny: a test double
    (db as any).insert = failingInsert;

    try {
      const res = await app.inject({
        method: "POST",
        url: "/api/media/upload",
        ...buildMultipart(
          { altText: "orphan probe", credit: "Test", license: "CC0" },
          { name: "orphan.jpg", mimeType: "image/jpeg", content: TINY_JPEG },
        ),
      });

      expect(
        res.statusCode,
        `the body was: ${JSON.stringify(res.json())}`,
      ).toBeGreaterThanOrEqual(500);

      // The object WAS uploaded ...
      expect(calls.uploads.length).toBe(1);

      // ... and it WAS removed, BEFORE the response was returned.
      //
      // THIS IS THE ASSERTION THE OLD CODE FAILED. With
      // `void removeObject(...)` the delete was still in flight when the
      // response went out, so `calls.removes` could still be empty here.
      // The await makes it deterministic.
      expect(calls.removes).toEqual(calls.uploads);
    } finally {
      await app.close();
    }
  });

  it("still reports the original error when the cleanup itself fails", async () => {
    asContributor();
    const app = await buildServer();
    calls.removeShouldFail = true;

    const failingInsert = vi.fn(() => {
      throw new Error("simulated DB insert failure");
    });
    // biome-ignore lint/suspicious/noExplicitAny: a test double
    (db as any).insert = failingInsert;

    try {
      const res = await app.inject({
        method: "POST",
        url: "/api/media/upload",
        ...buildMultipart(
          { altText: "orphan probe", credit: "Test", license: "CC0" },
          { name: "orphan.jpg", mimeType: "image/jpeg", content: TINY_JPEG },
        ),
      });

      // The caller still gets the ORIGINAL failure -- a failed delete
      // must not mask the insert failure that caused it.
      expect(res.statusCode).toBeGreaterThanOrEqual(500);
      expect(res.json().message ?? "").not.toContain(
        "simulated delete failure",
      );
    } finally {
      await app.close();
    }
  });
});
