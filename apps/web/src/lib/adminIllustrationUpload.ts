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
 * THE SOURCES A CAPTION CAN COME FROM.
 *
 * Each is optional, because each is optional in the world: a job may
 * carry no caption, an editor may not have typed one into the upload
 * panel, and the MiniMax brief may have none either.
 */
export interface ApprovalCaptionSources {
  /**
   * THE CAPTION STORED ON THE JOB ROW.
   *
   * For an uploaded plate this is the caption the editor typed into the
   * upload panel, and it is the source that SURVIVES A PAGE RELOAD --
   * so it is the one that cannot be wrong.
   */
  jobBriefScopeCaption?: string | undefined;
  /** The caption the editor has typed into the upload panel, right now. */
  uploadScopeCaption?: string | undefined;
  /** The caption in the MiniMax brief form. */
  briefScopeCaption?: string | undefined;
  /** The preparation, for the fallback sentence. */
  preparation?: string | undefined;
  /** The dish's slug, for the fallback sentence. */
  slug?: string | undefined;
}

/**
 * RESOLVE THE CAPTION AN APPROVAL PUBLISHES.
 *
 * WHY THE ORDER IS FIXED
 * ----------------------
 *
 * The Approve button sends ONE caption, and it becomes the reader's
 * scope caption AND the image's alt text. Which caption that is
 * depends on where the job came from, and the old code got it wrong in
 * a way that lost the editor's work: it read ONLY the MiniMax brief
 * form's caption, so approving an UPLOADED plate published "An
 * illustration of this dish." and threw away the caption the editor
 * had written for that very picture.
 *
 * So the sources are consulted in a fixed order, and the FIRST one
 * with something to say wins:
 *
 *   1. THE JOB'S OWN STORED CAPTION. It is the caption that came in
 *      with these bytes, and it is still there after a reload.
 *   2. THE UPLOAD PANEL'S CAPTION. The editor's most recent intent.
 *   3. THE BRIEF FORM'S CAPTION. The MiniMax path's caption.
 *   4. THE FALLBACK. An honest sentence built from the preparation, or
 *      from the slug when there is no preparation.
 *
 * A caption that is only whitespace is NOT a caption: it must never
 * win over a real one.
 */
export function resolveApprovalCaption(
  sources: ApprovalCaptionSources,
): string {
  const candidates = [
    sources.jobBriefScopeCaption,
    sources.uploadScopeCaption,
    sources.briefScopeCaption,
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const trimmed = candidate.trim();
    if (trimmed.length > 0) return trimmed;
  }

  const subject =
    (sources.preparation ?? "").trim() || (sources.slug ?? "").trim();
  return `An illustration of ${subject}.`;
}

/**
 * THE SOURCES AN APPROVAL ALT TEXT CAN COME FROM.
 *
 * The caption explains editorial scope ("One plate of Marseille
 * bouillabaisse..."); the alt text describes what is visually in the
 * picture for screen readers ("A shallow bowl of orange saffron
 * broth..."). When an editor writes a dedicated alt text, it wins;
 * otherwise it falls back cleanly to the resolved scope caption.
 */
export interface ApprovalAltTextSources {
  /** Dedicated alt text entered in THIS job's own review box right now. */
  jobApprovalAltText?: string | undefined;
  /** Alt text stored on THIS job's brief row at upload time (survives reload). */
  jobBriefAltText?: string | undefined;
  /** Resolved scope caption for THIS job, used as fallback when blank. */
  fallbackCaption: string;
}

export function resolveApprovalAltText(
  sources: ApprovalAltTextSources,
): string {
  const candidates = [sources.jobApprovalAltText, sources.jobBriefAltText];
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const trimmed = candidate.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return sources.fallbackCaption;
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
