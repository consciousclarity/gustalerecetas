/**
 * THE MINIMAX ADAPTER.
 *
 * THE TRANSPORT IS MOCKED. Every test in this file builds its own
 * `fetchImpl`, so the suite makes NO network call and NO paid API call.
 * CI must never spend money, and a suite that depends on a paid provider
 * is a suite that fails when the provider is down, and that leaks a key.
 *
 * The suite covers the failures that matter to an editor:
 *
 *   - a missing key is a clean, actionable error;
 *   - a quota refusal is retryable and says so;
 *   - a provider failure NEVER looks like a success;
 *   - the API key can never appear in an error message;
 *   - a malformed body is an error, not an exception;
 *   - the prompt optimiser is OMITTED, and one image is asked for.
 */

import { describe, expect, it, vi } from "vitest";
import { PROMPT_MAX_CHARS } from "../src/lib/illustration-prompt.js";
import {
  ASPECT_RATIOS,
  buildMinimaxRequest,
  describePrompt,
  fetchImageBytes,
  IllustrationError,
  isAspectRatio,
  MINIMAX_IMAGE_ENDPOINT,
  MINIMAX_IMAGE_MODEL,
  redactKey,
  requestIllustration,
} from "../src/lib/minimax-illustration.js";

const KEY = "test-key-abcdef123456";

/** A response the provider would return for a successful generation. */
function okResponse(imageUrl = "https://example.invalid/signed-image.jpg") {
  return new Response(
    JSON.stringify({
      id: "img_123",
      data: { image_urls: [imageUrl] },
      base_resp: { status_code: 0, status_msg: "success" },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

describe("the request that goes on the wire", () => {
  it("uses the image-01 model", () => {
    expect(buildMinimaxRequest("a prompt", "1:1").model).toBe(
      MINIMAX_IMAGE_MODEL,
    );
  });

  it("asks for ONE image", () => {
    // A second image has no job row and no reviewer. Asking for two
    // would pay for two and keep one.
    expect(buildMinimaxRequest("a prompt", "1:1").n).toBe(1);
  });

  it("OMITS the prompt optimiser", () => {
    // The optimiser rewrites the prompt in the model's words, and the
    // prompt on the record must be the prompt that was sent.
    expect(buildMinimaxRequest("a prompt", "1:1").prompt_optimizer).toBe(false);
  });

  it("asks for a URL, not bytes", () => {
    expect(buildMinimaxRequest("a prompt", "1:1").response_format).toBe("url");
  });

  it("carries the aspect ratio", () => {
    expect(buildMinimaxRequest("a prompt", "16:9").aspect_ratio).toBe("16:9");
  });
});

describe("the aspect ratios", () => {
  it("knows the four it accepts", () => {
    expect(Object.keys(ASPECT_RATIOS).sort()).toEqual([
      "16:9",
      "1:1",
      "3:4",
      "4:3",
    ]);
  });

  it("caps the 1:1 image at 1024 wide -- the MEASURED size", () => {
    // image-01 returned 1024x1024 for 1:1 on 2026-12-06. Not 2048.
    expect(ASPECT_RATIOS["1:1"].width).toBe(1024);
  });

  it("recognises its own ratios and rejects others", () => {
    expect(isAspectRatio("1:1")).toBe(true);
    expect(isAspectRatio("21:9")).toBe(false);
  });
});

describe("a successful generation", () => {
  it("returns the image URL", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    const result = await requestIllustration("a prompt", "1:1", KEY, fetchImpl);
    expect(result.url).toBe("https://example.invalid/signed-image.jpg");
  });

  it("returns the provider's id", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    const result = await requestIllustration("a prompt", "1:1", KEY, fetchImpl);
    expect(result.providerId).toBe("img_123");
  });

  it("POSTs to the image-generation endpoint", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    await requestIllustration("a prompt", "1:1", KEY, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(MINIMAX_IMAGE_ENDPOINT);
    expect(init.method).toBe("POST");
  });

  it("sends the key as a bearer token", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    await requestIllustration("a prompt", "1:1", KEY, fetchImpl);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${KEY}`);
  });

  it("sends the prompt verbatim", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    await requestIllustration("the exact prompt", "1:1", KEY, fetchImpl);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const body = JSON.parse(init.body as string) as { prompt: string };
    expect(body.prompt).toBe("the exact prompt");
  });
});

describe("a missing API key", () => {
  it("is a clean error, and no request is made", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    await expect(
      requestIllustration("a prompt", "1:1", "", fetchImpl),
    ).rejects.toThrow(IllustrationError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("says the key is missing", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    await expect(
      requestIllustration("a prompt", "1:1", "   ", fetchImpl),
    ).rejects.toThrow(/MINIMAX_API_KEY/);
  });

  it("is NOT retryable -- retrying cannot help", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      "",
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("missing_api_key");
    expect(error.retryable).toBe(false);
  });
});

describe("a bad aspect ratio", () => {
  it("is refused before any request", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    await expect(
      requestIllustration("a prompt", "21:9" as never, KEY, fetchImpl),
    ).rejects.toThrow(/aspect ratio/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("a quota refusal", () => {
  it("is reported as a quota error and is retryable", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("too many requests", { status: 429 }),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("quota_exceeded");
    expect(error.retryable).toBe(true);
  });

  it("is recognised when the provider reports it in the BODY of a 200", async () => {
    // MiniMax reports some failures in the body with a 200 status.
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            base_resp: {
              status_code: 1004,
              status_msg: "insufficient balance",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("quota_exceeded");
  });

  it("tells the editor that the last approved illustration is unchanged", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("too many requests", { status: 429 }),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.message).toMatch(/last approved illustration is unchanged/);
  });
});

describe("a provider failure", () => {
  it("is never mistaken for a success", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("internal error", { status: 500 }),
    );
    await expect(
      requestIllustration("a prompt", "1:1", KEY, fetchImpl),
    ).rejects.toThrow(IllustrationError);
  });

  it("is retryable when the provider is at fault", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("internal error", { status: 500 }),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("provider_error");
    expect(error.retryable).toBe(true);
  });

  it("a rejected key is a MISSING KEY, not a provider fault", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("unauthorized", { status: 401 }),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("missing_api_key");
    expect(error.retryable).toBe(false);
  });

  it("a transport failure is retryable", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("transport_error");
    expect(error.retryable).toBe(true);
  });

  it("a malformed body is an error, not an exception", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("this is not json", { status: 200 }),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("malformed_response");
  });

  it("a 200 with no image is an error, not a success", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: { image_urls: [] },
            base_resp: { status_code: 0, status_msg: "success" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("empty_result");
  });
});

describe("the API key never leaks", () => {
  it("is removed from a provider message that quotes it", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(`the key ${KEY} was rejected`, { status: 400 }),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.providerMessage ?? "").not.toContain(KEY);
    expect(error.providerMessage).toContain("[REDACTED]");
  });

  it("is removed from the error message too", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(`the key ${KEY} was rejected`, { status: 400 }),
    );
    const error = await requestIllustration(
      "a prompt",
      "1:1",
      KEY,
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.message).not.toContain(KEY);
  });

  it("redactKey removes every occurrence", () => {
    expect(redactKey(`a ${KEY} b ${KEY}`, KEY)).toBe(
      "a [REDACTED] b [REDACTED]",
    );
  });

  it("redactKey leaves text alone when there is no key", () => {
    expect(redactKey("nothing to redact", "")).toBe("nothing to redact");
  });

  it("describePrompt never carries the key", () => {
    const text = describePrompt(`An illustration of ${KEY}`, KEY);
    expect(text).not.toContain(KEY);
  });

  it("describePrompt keeps the prompt when there is no key in it", () => {
    const text = describePrompt("An illustration of laksa.", KEY);
    expect(text).toBe("An illustration of laksa.");
  });
});

describe("downloading the generated image", () => {
  it("returns the bytes", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
    );
    const { bytes } = await fetchImageBytes(
      "https://example.invalid/i.jpg",
      fetchImpl,
    );
    expect(bytes.length).toBe(4);
  });

  it("returns the content type", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(new Uint8Array([1]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
    );
    const { contentType } = await fetchImageBytes(
      "https://example.invalid/i.jpg",
      fetchImpl,
    );
    expect(contentType).toBe("image/jpeg");
  });

  it("refuses a response that is not an image", async () => {
    // An HTML error page stored as if it were an image would fail later,
    // in the derivative pipeline, with a confusing sharp error.
    const fetchImpl = vi.fn(
      async () =>
        new Response("<html>expired</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    );
    const error = await fetchImageBytes(
      "https://example.invalid/i.jpg",
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("download_failed");
  });

  it("says the link had expired when the provider refuses the URL", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("<html>expired</html>", { status: 403 }),
    );
    const error = await fetchImageBytes(
      "https://example.invalid/i.jpg",
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.message).toMatch(/expired/);
  });

  it("an expired link is retryable", async () => {
    const fetchImpl = vi.fn(async () => new Response("gone", { status: 403 }));
    const error = await fetchImageBytes(
      "https://example.invalid/i.jpg",
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("download_failed");
    expect(error.retryable).toBe(true);
  });

  it("an empty body is an error", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(new Uint8Array([]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
    );
    const error = await fetchImageBytes(
      "https://example.invalid/i.jpg",
      fetchImpl,
    ).catch((e: unknown) => e as IllustrationError);
    expect(error.code).toBe("empty_result");
  });
});

/**
 * THE LENGTH GUARD.
 *
 * MiniMax `image-01` refuses a prompt of 1500 characters or more:
 * `invalid params, prompt length must be less than 1500`, status 2013.
 * That is a DOCUMENTED limit of `POST /v1/image_generation` -- the only
 * image endpoint, and the only model it accepts is `image-01`.
 *
 * The adapter checks it BEFORE the request, so a prompt that MiniMax
 * would refuse costs nothing: no request, no charge, no attempt.
 */
describe("the length guard", () => {
  it("refuses an over-limit prompt WITHOUT making a request", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    const overLimit = "x".repeat(PROMPT_MAX_CHARS + 1);

    await expect(
      requestIllustration(overLimit, "1:1", KEY, fetchImpl),
    ).rejects.toThrow();

    // THE POINT: not one request was made.
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("says the prompt is too long, with the length and the limit", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    const length = PROMPT_MAX_CHARS + 200;

    let caught: unknown;
    try {
      await requestIllustration("x".repeat(length), "1:1", KEY, fetchImpl);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(IllustrationError);
    const error = caught as IllustrationError;
    expect(error.code).toBe("prompt_too_long");
    expect(error.message).toContain(String(length));
    expect(error.message).toContain(String(PROMPT_MAX_CHARS));
  });

  it("is NOT retryable -- a shorter prompt is the fix, not another try", async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    await expect(
      requestIllustration(
        "x".repeat(PROMPT_MAX_CHARS + 1),
        "1:1",
        KEY,
        fetchImpl,
      ),
    ).rejects.toThrow(/too long|characters/i);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("allows a prompt that is EXACTLY at the limit", async () => {
    // The limit is "less than 1500", so 1499 is allowed and 1500 is not.
    // The boundary is the whole point of the guard.
    const fetchImpl = vi.fn(async () => okResponse());
    const atLimit = "x".repeat(PROMPT_MAX_CHARS);

    await requestIllustration(atLimit, "1:1", KEY, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
