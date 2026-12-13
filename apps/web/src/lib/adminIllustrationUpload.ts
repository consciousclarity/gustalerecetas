/**
 * THE FINISHED-PLATE UPLOAD, AS A MODULE OF ITS OWN.
 *
 * WHY THIS IS NOT IN `api.ts`
 * ---------------------------
 *
 * `api.ts` reads `import.meta.env`, which is an ASTRO/VITE thing and
 * does not exist under plain Node. So a module that imports it cannot
 * be imported by the web test suite, which runs under
 * `node --test --experimental-strip-types`.
 *
 * That would make this the one part of the admin illustration client
 * that can never be tested -- and this is the part where the two
 * mistakes live that no amount of reading the component would reveal.
 *
 * So the upload is its own module, and it takes the API base as an
 * ARGUMENT. `api.ts` passes the real base; a test passes "".
 *
 * THE TWO MISTAKES THIS MODULE EXISTS TO AVOID
 * ---------------------------------------------
 *
 *   1. SETTING THE CONTENT-TYPE BY HAND. A `FormData` body carries
 *      its own multipart boundary, and the browser puts that boundary
 *      in the content-type header. A hand-written
 *      `content-type: multipart/form-data` -- even the right value --
 *      leaves the boundary out, and the server then receives a body
 *      it cannot parse. So the client must NOT set the header.
 *
 *   2. RETRYING A STREAMED BODY. A `FormData` body is a STREAM, and a
 *      stream that has been sent once cannot be sent again. A retry
 *      would upload an EMPTY body, and it would look like a
 *      successful upload of nothing.
 *
 * The second one is why this does NOT go through the shared
 * `fetchWithRetry` helper: that helper defaults the content-type to
 * JSON and re-issues the request on failure. This is ONE SHOT. If it
 * fails, the editor sees the error and presses Upload again, which is
 * what they would do anyway.
 */

/** The status and the parsed body of a failed call. */
export class UploadApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown, message: string) {
    super(message);
    this.name = "UploadApiError";
    this.status = status;
    this.body = body;
  }
}

/** What the upload route returns. */
export interface UploadIllustrationResult {
  job: unknown;
  deduplicated: boolean;
  uploaded: boolean;
}

/**
 * SEND A FINISHED PLATE.
 *
 * @param apiBase The API's base URL. "" means the current origin.
 * @param slug The dish.
 * @param formData The multipart body. It is sent UNALTERED.
 */
export async function postFinishedPlate(
  apiBase: string,
  slug: string,
  formData: FormData,
): Promise<UploadIllustrationResult> {
  const res = await fetch(
    `${apiBase}/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/upload`,
    {
      method: "POST",
      body: formData,
      credentials: "include",
      cache: "no-store",
    },
  );

  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = await res.text().catch(() => null);
    }
    throw new UploadApiError(
      res.status,
      body,
      `POST /api/admin/dishes/${slug}/illustrations/upload failed (${res.status})`,
    );
  }

  return (await res.json()) as UploadIllustrationResult;
}
