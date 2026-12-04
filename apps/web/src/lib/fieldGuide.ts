/**
 * THE FIELD GUIDE'S PURE LOGIC
 *
 * Everything in here is a FUNCTION OF DATA, with no DOM, no React and
 * no slug. That is deliberate, and it is the whole reason this file
 * exists:
 *
 *   - the letterbox geometry, which is the one piece of the anatomy
 *     explorer that can actually be WRONG, and which cannot be tested
 *     by clicking a button;
 *   - the map-search URL, which has to survive a native script, an
 *     ampersand and a combining accent;
 *   - the name options, which must keep their script and their
 *     accents, and must not branch on the dish.
 *
 * The components import from here, so the tests below test the code
 * that actually runs.
 */

/** The image's own rect inside its element, as fractions of the element. */
export interface ImageBox {
  /** The left edge of the image, as a fraction of the element's width. */
  left: number;
  /** The top edge of the image, as a fraction of the element's height. */
  top: number;
  /** The image's width, as a fraction of the element's width. */
  width: number;
  /** The image's height, as a fraction of the element's height. */
  height: number;
  /**
   * The element's width on the screen, in CSS pixels.
   *
   * It travels with the box because the marker separation needs it:
   * the target size is in CSS pixels, so the distance between two
   * markers has to be measured in CSS pixels too. Reading it out of
   * a ref inside a memo is a stale read -- the memo would not know
   * that the element had been resized.
   */
  stageWidth?: number;
  /** The element's height on the screen, in CSS pixels. */
  stageHeight?: number;
}

/**
 * THE LETTERBOX GEOMETRY.
 *
 * The drawing is an image with its own aspect ratio, placed in an
 * element whose aspect ratio may differ. When they differ the image is
 * letterboxed, and the ELEMENT is bigger than the IMAGE.
 *
 * So a marker at `x_pct = 35` must land at 35% of the IMAGE's width.
 * Taking it against the element's width is the classic bug: the
 * markers drift away from the drawing as the viewport changes, and
 * they look correct at exactly one window size.
 *
 * @param naturalWidth  the image's intrinsic width
 * @param naturalHeight the image's intrinsic height
 * @param elementWidth  the element's width in CSS pixels
 * @param elementHeight the element's height in CSS pixels
 */
export function computeImageBox(
  naturalWidth: number,
  naturalHeight: number,
  elementWidth: number,
  elementHeight: number,
): ImageBox | null {
  // The shape is not known yet: the caller holds the markers back
  // rather than placing them at a guessed position.
  if (!naturalWidth || !naturalHeight) return null;
  if (!elementWidth || !elementHeight) return null;

  const imageRatio = naturalWidth / naturalHeight;
  const boxRatio = elementWidth / elementHeight;

  let width: number;
  let height: number;
  if (imageRatio > boxRatio) {
    // The image is wider than the box: it fills the width, and the
    // letterbox is at the top and the bottom.
    width = elementWidth;
    height = elementWidth / imageRatio;
  } else {
    // The image is taller than the box (or the same shape): it fills
    // the height, and the letterbox is at the sides.
    height = elementHeight;
    width = elementHeight * imageRatio;
  }

  return {
    left: (elementWidth - width) / 2 / elementWidth,
    top: (elementHeight - height) / 2 / elementHeight,
    width: width / elementWidth,
    height: height / elementHeight,
  };
}

/**
 * WHERE A MARKER LANDS, in fractions of the stage element.
 *
 * The marker is a percentage of the drawing's viewBox, so it is a
 * percentage of the IMAGE's box -- and the image's box is the content
 * box computed above, offset inside the stage.
 */
export function markerPosition(
  box: ImageBox,
  xPct: number,
  yPct: number,
): { left: number; top: number } {
  return {
    left: box.left + (xPct / 100) * box.width,
    top: box.top + (yPct / 100) * box.height,
  };
}

/** The Google Maps search endpoint. */
export const MAPS_SEARCH = "https://www.google.com/maps/search/";

/**
 * THE SEARCH URL.
 *
 * Built with `URLSearchParams`, never by concatenating a string. A
 * hand-built query breaks on the first name that contains a space, an
 * ampersand, an apostrophe or a combining accent — and "Café de Hội"
 * contains all four.
 *
 * The name comes FIRST and the city SECOND, because that is the order
 * the phrase reads in a search box: "bouillabaisse Marseille".
 */
export function buildMapsSearchUrl(name: string, city: string): string {
  const trimmedName = name.trim();
  const trimmedCity = city.trim();
  const query = [trimmedName, trimmedCity].filter(Boolean).join(" ");
  const params = new URLSearchParams();
  params.set("api", "1");
  params.set("query", query);
  return `${MAPS_SEARCH}?${params.toString()}`;
}

/** What a name option is: the dish's own name, an alias, or a variant. */
export type FindItNameKind = "primary" | "alias" | "variant";

export interface FindItNameOption {
  /** The id of the option — stable, used as the select's value. */
  id: string;
  /** The name as it is written, in its own script, with its accents. */
  label: string;
  /** Which kind of name this is. */
  kind: FindItNameKind;
  /** The dish's own name in its own script, for the copy control. */
  native?: string | null;
}

/** The plain-language names of the three kinds, for the reader. */
export const FIND_IT_NAME_KIND_TEXT: Record<FindItNameKind, string> = {
  primary: "the dish's own name",
  alias: "also called",
  variant: "a variant",
};

/** One name as the dish record holds it. */
export interface FindItRawName {
  name: string;
  language: string;
  script?: string | null;
  kind?: string | null;
  isPrimary?: boolean;
}

/** One variant as the dish record holds it. */
export interface FindItRawVariant {
  name: string;
  slug: string;
}

/**
 * THE NAME OPTIONS.
 *
 * Three kinds, and the reader is told which is which. Every name keeps
 * its own script and its accents — a search for "Cafe de Hoi" when the
 * record says "Café de Hội" finds nothing.
 *
 * The dish's own name is always first, so the select's default is the
 * name the reader already knows.
 */
export function buildFindItNames(
  canonicalName: string,
  names: FindItRawName[],
  variants: FindItRawVariant[],
): FindItNameOption[] {
  // A dish whose record carries no name has no primary option. The
  // page renders the block only when there is something to search
  // for, and an empty option in the select would be a blank row the
  // reader has to notice and skip.
  const trimmed = canonicalName.trim();
  const primary: FindItNameOption | null = trimmed
    ? {
        id: "primary",
        label: canonicalName,
        kind: "primary",
        native: canonicalName,
      }
    : null;

  const aliases: FindItNameOption[] = names
    .filter((n) => n.name?.trim() && n.name.trim() !== trimmed)
    .map((n) => ({
      id: `name-${n.language}-${n.script ?? "latn"}-${n.name}`,
      label: n.name,
      kind: "alias" as const,
      native: n.name,
    }));

  const variantOptions: FindItNameOption[] = variants
    .filter((v) => v.name?.trim())
    .map((v) => ({
      id: `variant-${v.slug}`,
      label: v.name,
      kind: "variant" as const,
      native: v.name,
    }));

  return primary
    ? [primary, ...aliases, ...variantOptions]
    : [...aliases, ...variantOptions];
}
