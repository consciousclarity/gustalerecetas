/**
 * A scope note as a reader should see it.
 *
 * Some scope notes in the data are the research pipeline talking to
 * itself, not to a reader:
 *
 *   "Derived from verified depth bundle (s06-gnto-mousaka)."
 *   "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source."
 *
 * Both appeared under the first screen's flavour and serving strip.
 * A bundle id and a source-class scale mean nothing on a public page,
 * and the evidence label beside the note already says how well the
 * claim is supported. So:
 *
 *   - the "depth bundle" note is dropped: the citation beside it
 *     already names the source;
 *   - the "seed baseline" note says what it means in plain words.
 *
 * Every other note is the editor's own sentence and passes through.
 * The data keeps its notes; only what a reader sees changes.
 */
export function publicScopeNote(
  note: string | null | undefined,
): string | null {
  const text = note?.trim();
  if (!text) return null;
  if (/^derived from verified depth bundle\b/i.test(text)) return null;
  if (/^editorial seed baseline\b/i.test(text)) {
    return /typical range/i.test(text)
      ? "A typical range, not yet checked against a source."
      : "Not yet checked against a source.";
  }
  return text;
}
