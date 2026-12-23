/**
 * WHICH SOURCES HAVE A PAGE.
 *
 * `/sources/<id>` is pre-rendered from `GET /api/sources`, which lists only
 * the sources behind a published history chapter. A dish cites many others,
 * and the ledger linked those to pages that were never built. Same pattern
 * as `ingredientPages.ts`: one fetch per build, and an unreachable API gives
 * an empty set, so a source is then linked to its document and never to a
 * dead page.
 */
import { listSources } from "./api.js";

let cached: Promise<ReadonlySet<string>> | null = null;

export function getSourcePageIndex(): Promise<ReadonlySet<string>> {
  cached ??= listSources().then(
    (res) => new Set((res.sources ?? []).map((s) => s.id)),
    () => new Set<string>(),
  );
  return cached;
}
