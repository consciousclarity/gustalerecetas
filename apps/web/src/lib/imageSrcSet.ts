/**
 * A `srcset` from the API's cover variants.
 *
 * Every cover is stored as WebP at 800 and 1536 px wide
 * (`variantsUrls`, keyed by width). The dish cards used only
 * `publicUrl` -- the 1536 px file -- even where the photo is drawn
 * 86 px wide, so a phone opening /dishes downloaded 4.4 MB of covers.
 * With a `srcset` and `sizes`, the browser takes the 800 px file for
 * a card and keeps 1536 for the large cover.
 *
 * Widths are sorted ascending; an empty or missing map gives
 * undefined, and the `<img>` falls back to its `src`.
 */
export function srcSetFromVariants(
  variants: Record<string, string> | null | undefined,
): string | undefined {
  if (!variants) return undefined;
  const entries = Object.entries(variants)
    .map(([width, url]) => [Number(width), url] as const)
    .filter(
      ([width, url]) =>
        Number.isFinite(width) &&
        width > 0 &&
        typeof url === "string" &&
        url.length > 0,
    )
    .sort((a, b) => a[0] - b[0]);
  return entries.length > 0
    ? entries.map(([width, url]) => `${url} ${width}w`).join(", ")
    : undefined;
}
