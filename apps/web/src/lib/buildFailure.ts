/**
 * How the static build reacts to an API error.
 *
 * THE RULE
 * --------
 * A 404 from the API means "this dish does not exist". That is a fact
 * about the content, and the page bakes its not-found state -- correct,
 * and the build carries on.
 *
 * ANYTHING ELSE is a broken API: a 500, a timeout, a parse failure. The
 * page CANNOT be built, because the data it would bake is wrong or
 * missing. And a baked not-found page is the WORST outcome available:
 *
 *   - the static file EXISTS on disk, so nginx serves it with HTTP 200;
 *   - so a status-code check cannot see it;
 *   - so the deploy goes green while the site serves not-found pages in
 *     place of real dish pages;
 *   - and the build itself succeeds, so nothing in the pipeline objects.
 *
 * That is the failure the deploy's dish-page check (Check 5) exists to
 * alarm about. The fix here is the root cause: a broken API must FAIL
 * THE BUILD, so the deploy fails closed and the old pages keep serving.
 *
 * WHY IT IS SAFE TO FAIL ON THE FIRST ERROR
 * ------------------------------------------
 * A build with one broken dish page is not deployable, so there is no
 * partial output worth keeping. And the realistic cause is SYSTEMATIC --
 * a schema mismatch or a wrong column name hits every dish -- so
 * failing on the first one saves the ~30 minutes the rest of the build
 * would have taken to produce output nobody can ship.
 *
 * A TRANSIENT error will not trip it: `api.ts`'s `fetchWithRetry`
 * already retries 5xx and network errors before the caller sees them.
 */

/** True when the error is the API saying "no such thing" (HTTP 404). */
export function isApiNotFound(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: unknown }).status;
  return status === 404;
}

/**
 * The error to throw when the API failed for a reason that is not a 404.
 *
 * The message says what happened AND what the alternative would have
 * been, because the log is what a future reader has.
 */
export function buildAbort(what: string, err: unknown): Error {
  const detail = err instanceof Error ? err.message : String(err);
  return new Error(
    `[build aborted] ${what} failed with a non-404 error: ${detail}. ` +
      `Baking this as a not-found page would ship HTTP 200 over a broken page, ` +
      `so the build stops here instead.`,
    { cause: err },
  );
}
