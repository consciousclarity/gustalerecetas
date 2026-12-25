import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  postFinishedPlate,
  resolveApprovalAltText,
  resolveApprovalCaption,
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

/**
 * THE CAPTION AN APPROVAL PUBLISHES.
 *
 * WHY THIS IS A FUNCTION AND NOT A LINE IN THE COMPONENT
 * -------------------------------------------------------
 *
 * The editor's Approve button sends ONE caption, and it becomes the
 * reader's scope caption AND the image's alt text. So the question
 * "which caption?" has exactly one answer, and it depends on which
 * path the job came from:
 *
 *   - a GENERATED job has a caption in the MiniMax brief form,
 *   - an UPLOADED job has a caption the editor typed into the
 *     upload panel, and it is ALSO stored on the job row, because
 *     the job row is what an approval can read after the page has
 *     been reloaded.
 *
 * THE BUG THIS FUNCTION EXISTS TO FIX
 * ----------------------------------
 *
 * The Approve handler used to read ONLY the brief form's caption.
 * So an editor who uploaded a plate with a caption -- and then
 * approved it -- published "An illustration of this dish." instead,
 * and the caption they wrote was silently lost. The caption is the
 * one piece of editorial text that says what the reader is looking
 * at, so losing it is losing the point of the picture.
 *
 * So the caption is resolved in a fixed order, and the FIRST source
 * that has something to say wins:
 *
 *   1. THE JOB'S OWN STORED CAPTION. This is the one that was
 *      actually uploaded with these bytes, and it survives a page
 *      reload -- so it is the source that cannot be wrong.
 *   2. THE UPLOAD PANEL'S CAPTION. The editor's most recent intent
 *      in this session.
 *   3. THE BRIEF FORM'S CAPTION. The MiniMax path's caption.
 *   4. THE FALLBACK. An honest sentence built from the preparation
 *      or the slug.
 */
describe("resolveApprovalCaption — the caption an approval publishes", () => {
  it("prefers the JOB'S OWN stored caption over everything else", () => {
    const caption = resolveApprovalCaption({
      jobBriefScopeCaption: "Bouillabaisse, as it is served in Marseille.",
      uploadScopeCaption: "A different caption from the upload panel.",
      briefScopeCaption: "A different caption from the brief form.",
      preparation: "Bouillabaisse, Marseille",
      slug: "bouillabaisse",
    });

    assert.equal(
      caption,
      "Bouillabaisse, as it is served in Marseille.",
      "the caption stored on the job row is the one that was uploaded with these bytes, so it wins",
    );
  });

  it("falls back to the UPLOAD panel's caption when the job has none", () => {
    const caption = resolveApprovalCaption({
      jobBriefScopeCaption: "",
      uploadScopeCaption: "  Laksa, as it is served in Singapore.  ",
      briefScopeCaption: "A different caption from the brief form.",
      preparation: "Laksa, Singapore",
      slug: "laksa",
    });

    assert.equal(
      caption,
      "Laksa, as it is served in Singapore.",
      "the upload panel's caption is the editor's own text for this plate, and it is trimmed",
    );
  });

  it("falls back to the BRIEF form's caption when there is no upload caption", () => {
    const caption = resolveApprovalCaption({
      jobBriefScopeCaption: "",
      uploadScopeCaption: "   ",
      briefScopeCaption: "  Chicken rice as it is served in Singapore.  ",
      preparation: "Hainanese chicken rice, Singapore",
      slug: "hainanese-chicken-rice",
    });

    assert.equal(
      caption,
      "Chicken rice as it is served in Singapore.",
      "a generated job's caption is the brief form's, and it is trimmed",
    );
  });

  it("falls back to the preparation when there is no caption at all", () => {
    const caption = resolveApprovalCaption({
      jobBriefScopeCaption: "",
      uploadScopeCaption: "",
      briefScopeCaption: "",
      preparation: "Bouillabaisse, Marseille",
      slug: "bouillabaisse",
    });

    assert.equal(
      caption,
      "An illustration of Bouillabaisse, Marseille.",
      "with no caption anywhere, an honest sentence is built from the preparation",
    );
  });

  it("falls back to the slug when there is no caption and no preparation", () => {
    const caption = resolveApprovalCaption({
      jobBriefScopeCaption: "",
      uploadScopeCaption: "",
      briefScopeCaption: "",
      preparation: "",
      slug: "bouillabaisse",
    });

    assert.equal(
      caption,
      "An illustration of bouillabaisse.",
      "with nothing at all, the dish's own slug is the honest last resort",
    );
  });

  it("treats a WHITESPACE-ONLY job caption as no caption at all", () => {
    const caption = resolveApprovalCaption({
      jobBriefScopeCaption: "   ",
      uploadScopeCaption: "The plate the editor uploaded.",
      briefScopeCaption: "",
      preparation: "Laksa",
      slug: "laksa",
    });

    assert.equal(
      caption,
      "The plate the editor uploaded.",
      "a blank caption is not a caption: it must not win over a real one",
    );
  });

  it("trims the JOB's own caption", () => {
    const caption = resolveApprovalCaption({
      jobBriefScopeCaption: "  The plate the editor uploaded.  ",
      uploadScopeCaption: "",
      briefScopeCaption: "",
      preparation: "Laksa",
      slug: "laksa",
    });

    assert.equal(
      caption,
      "The plate the editor uploaded.",
      "the stored caption is trimmed like every other source",
    );
  });

  it("TOLERATES a job whose brief is not an object at all", () => {
    const caption = resolveApprovalCaption({
      jobBriefScopeCaption: undefined,
      uploadScopeCaption: "",
      briefScopeCaption: "",
      preparation: "",
      slug: "laksa",
    });

    assert.equal(caption, "An illustration of laksa.");
  });
});

describe("resolveApprovalAltText", () => {
  it("prefers this job's typed alt text over its stored brief alt text and caption", () => {
    assert.equal(
      resolveApprovalAltText({
        jobApprovalAltText: "  A shallow bowl of orange saffron broth.  ",
        jobBriefAltText: "Stored upload alt",
        fallbackCaption: "Scope caption",
      }),
      "A shallow bowl of orange saffron broth.",
    );
  });

  it("falls back to this job's stored brief alt text when the input is blank", () => {
    assert.equal(
      resolveApprovalAltText({
        jobApprovalAltText: "   ",
        jobBriefAltText: "Four pieces of poached fish in saffron broth.",
        fallbackCaption: "Scope caption",
      }),
      "Four pieces of poached fish in saffron broth.",
    );
  });

  it("falls back to this job's scope caption when neither alt text is set", () => {
    assert.equal(
      resolveApprovalAltText({
        jobApprovalAltText: "",
        jobBriefAltText: "  ",
        fallbackCaption: "One plate of Marseille bouillabaisse.",
      }),
      "One plate of Marseille bouillabaisse.",
    );
  });

  it("keeps alt text isolated per job when two pictures are waiting in the queue", () => {
    const waitingJobs = [
      {
        id: "job-moussaka-1",
        brief: {
          scopeCaption: "Moussaka caption A.",
          altText: "Square slice of moussaka showing four layers.",
        },
      },
      {
        id: "job-moussaka-2",
        brief: {
          scopeCaption: "Moussaka caption B.",
        },
      },
    ];

    const altTextByJobId: Record<string, string> = {
      "job-moussaka-1": "Edited alt text for picture 1.",
    };

    const altForJob1 = resolveApprovalAltText({
      jobApprovalAltText: altTextByJobId[waitingJobs[0].id],
      jobBriefAltText: waitingJobs[0].brief.altText,
      fallbackCaption: waitingJobs[0].brief.scopeCaption,
    });
    const altForJob2 = resolveApprovalAltText({
      jobApprovalAltText: altTextByJobId[waitingJobs[1].id],
      jobBriefAltText: waitingJobs[1].brief.altText,
      fallbackCaption: waitingJobs[1].brief.scopeCaption,
    });

    assert.equal(altForJob1, "Edited alt text for picture 1.");
    assert.equal(
      altForJob2,
      "Moussaka caption B.",
      "picture 1's alt text must never leak onto picture 2",
    );
  });
});
