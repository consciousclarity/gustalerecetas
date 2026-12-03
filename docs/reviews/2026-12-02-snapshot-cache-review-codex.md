# Codex review: why the snapshot-cache tests were failing

**Reviewer:** OpenAI Codex CLI, via `ask_codex`, read-only mode.
**Reviewed:** `apps/web/src/lib/snapshotCacheShape.test.ts` and
`apps/web/scripts/fetch-live-snapshot.mjs`.

Codex was asked for the root cause of the two failing cache tests, whether
the TEST or the CODE was wrong, and what the fix should be.

Its finding was reproduced independently before the fix was written: the
fixture's request counter excluded the sub-resources `/journey`, `/atlas`,
`/map` and `/featured`, but not `/depth` -- the fifth sub-resource, added by
#379 (c640e94). The counter therefore read one dish-detail request plus one
depth request as TWO dish-detail requests. The cache itself was correct.

Codex also made a point that was taken: the request count alone is not proof
of a cache hit. A count of one is satisfied both by serving from the cache
and by reusing the probe's fresh payload. The repair therefore also renames
the cached detail and asserts the snapshot carries the renamed value, so the
test proves the CACHE was used and not merely that one request was made.

---
