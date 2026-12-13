import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  postFinishedPlate,
  UploadApiError,
} from "./adminIllustrationUpload.ts";

/**
 * THE FINISHED-PLATE UPLOAD, FROM THE BROWSER'S SIDE.
 *
 * The panel in `AdminIllustrationEditor` sends a finished plate to the
 * admin API. There are two ways to get that wrong that no amount of
 * looking at the component would reveal, so they are proved here:
 *
 *   1. SETTING THE CONTENT-TYPE BY HAND. A `FormData` body carries its
 *      own multipart boundary, and the browser puts it in the header.
 *      A hand-written `content-type: multipart/form-data` -- even the
 *      right value -- leaves the boundary out, and the server then
 *      receives a body it cannot parse. So the client must NOT set the
 *      header at all.
 *
 *   2. RETRYING A STREAMED BODY. A `FormData` body is a stream, and a
 *      stream that has been sent once cannot be sent again. A retry
 *      would upload an EMPTY body -- and it would look like a
 *      successful upload of nothing.
 *
 * The second one is why this does not go through the shared
 * `fetchWithRetry` helper: that helper defaults the content-type to
 * JSON and re-issues the request on failure.
 */

/** Run `body` with `fetch` mocked, and return the calls it made. */
async function capture(
  response: () => Response,
  body: () => Promise<void>,
): Promise<Array<{ url: string; init: RequestInit | undefined }>> {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: typeof input === "string" ? input : input.toString(),
      init,
    });
    return response();
  }) as typeof fetch;
  try {
    await body();
  } finally {
    globalThis.fetch = original;
  }
  return calls;
}

/** A response the client will accept. */
function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/** A form with a file and the fields the route needs. */
function aForm(): FormData {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([1, 2, 3])]), "plate.jpg");
  form.append("provider", "antigravity");
  form.append("model", "nano-banana");
  return form;
}

describe("postFinishedPlate — the finished-plate upload", () => {
  it("POSTs to the upload route", async () => {
    const calls = await capture(
      () =>
        okResponse({
          job: { id: "j1" },
          deduplicated: false,
          uploaded: true,
        }),
      async () => {
        await postFinishedPlate("", "laksa", aForm());
      },
    );

    assert.equal(calls.length, 1);
    const call = calls[0];
    assert.ok(call);
    assert.ok(
      call.url.includes("/api/admin/dishes/laksa/illustrations/upload"),
      `the upload must go to the upload route, got ${call.url}`,
    );
    assert.equal(call.init?.method, "POST");
  });

  it("does NOT set a content-type header", async () => {
    const calls = await capture(
      () =>
        okResponse({
          job: { id: "j1" },
          deduplicated: false,
          uploaded: true,
        }),
      async () => {
        await postFinishedPlate("", "laksa", aForm());
      },
    );

    const call = calls[0];
    assert.ok(call);
    const headers = (call.init?.headers ?? {}) as Record<string, string>;
    const contentType = Object.keys(headers).find(
      (k) => k.toLowerCase() === "content-type",
    );
    assert.equal(
      contentType,
      undefined,
      "the client must NOT set content-type: the browser's own multipart header carries the boundary, and a hand-written one breaks it",
    );
  });

  it("sends the credentials", async () => {
    const calls = await capture(
      () =>
        okResponse({
          job: { id: "j1" },
          deduplicated: false,
          uploaded: true,
        }),
      async () => {
        await postFinishedPlate("", "laksa", aForm());
      },
    );

    const call = calls[0];
    assert.ok(call);
    assert.equal(
      call.init?.credentials,
      "include",
      "the admin API is cookie-authenticated, so the session must be sent",
    );
  });

  it("sends the FormData itself, as the body", async () => {
    const form = aForm();
    const calls = await capture(
      () =>
        okResponse({
          job: { id: "j1" },
          deduplicated: false,
          uploaded: true,
        }),
      async () => {
        await postFinishedPlate("", "laksa", form);
      },
    );

    const call = calls[0];
    assert.ok(call);
    assert.equal(
      call.init?.body,
      form,
      "the FormData must be the body, unaltered",
    );
  });

  it("MAKES EXACTLY ONE REQUEST -- a FormData body cannot be re-sent", async () => {
    const calls = await capture(
      () =>
        new Response("boom", {
          status: 500,
          headers: { "content-type": "text/plain" },
        }),
      async () => {
        await assert.rejects(() => postFinishedPlate("", "laksa", aForm()));
      },
    );

    assert.equal(
      calls.length,
      1,
      "a failed upload must NOT be retried: the FormData body is a stream, and a re-sent stream is empty",
    );
  });

  it("raises an error carrying the server's message", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: "image_too_small",
          message:
            "A finished plate must be at least 320px on its shortest side. This one is 200x200.",
        }),
        { status: 400, headers: { "content-type": "application/json" } },
      )) as typeof fetch;

    try {
      await assert.rejects(
        () => postFinishedPlate("", "laksa", aForm()),
        (err: unknown) => {
          assert.ok(
            err instanceof UploadApiError,
            "the client must raise an UploadApiError",
          );
          assert.equal(err.status, 400);
          // The editor shows this message, so it must survive.
          const body = err.body as { message?: string } | null;
          assert.equal(
            body?.message,
            "A finished plate must be at least 320px on its shortest side. This one is 200x200.",
          );
          return true;
        },
      );
    } finally {
      globalThis.fetch = original;
    }
  });

  it("escapes the slug", async () => {
    const calls = await capture(
      () =>
        okResponse({
          job: { id: "j1" },
          deduplicated: false,
          uploaded: true,
        }),
      async () => {
        await postFinishedPlate("", "a b/c", aForm());
      },
    );
    const call = calls[0];
    assert.ok(call);
    assert.ok(
      !call.url.includes("a b/c"),
      "a slug with a slash must not become two path segments",
    );
    assert.ok(call.url.includes("a%20b%2Fc"));
  });
});
