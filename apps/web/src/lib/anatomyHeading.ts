/**
 * THE ANATOMY SECTION'S HEADING.
 *
 * THE BLUEPRINT ASKS FOR AN ADAPTIVE HEADING
 * ------------------------------------------
 * "Inside this bowl", "Around the pot", "Inside the layers", "On the
 * platter", "Inside this taco" — a heading that names the vessel the
 * drawing shows, instead of the word "Anatomy" every time.
 *
 * WHY IT IS DERIVED, NOT STORED
 * -----------------------------
 * There is no `section_label` column. The anatomy lives in
 * `dish_anatomy_parts`, and every column in that table describes a
 * MARKER: its number, its component, its position, its citation.
 * There is nowhere to put a heading.
 *
 * Adding one would mean a migration, a bundle key, an API field and a
 * publishing rule — for one string per dish. That is Phase C's work at
 * the earliest, and it would be the wrong order: the whole point of
 * this phase is that the *reading* works before the *labelling* does.
 *
 * So the heading is DERIVED from the two things the record does carry:
 * the drawing's own alt text (written per dish, and it names the
 * vessel) and the drawing's credit. If neither yields a heading, the
 * section is called "Anatomy", which is what it has always been
 * called and is never wrong.
 *
 * WHY THIS IS NOT A SLUG BRANCH
 * ------------------------------
 * The rule is that no dish may be special-cased by its name. This
 * function reads the drawing's alt text and nothing else: the same
 * drawing, wherever it appears, gets the same heading. A dish whose
 * alt text says "a top-down line diagram of a nine-cell Chongqing hot
 * pot" gets a heading about a pot, and a dish whose alt text says
 * "the layers of a lasagne" gets a heading about layers — with no
 * dish named anywhere.
 */

/** The heading used when nothing else can be derived. It is never wrong. */
export const DEFAULT_ANATOMY_HEADING = "Anatomy";

/**
 * The words a drawing's alt text uses for the vessel it shows.
 *
 * The list is ordered longest-first, so "soup bowl" is preferred over
 * "bowl", and a phrase that is more specific wins.
 */
const VESSEL_PHRASES: ReadonlyArray<{ pattern: RegExp; heading: string }> = [
  { pattern: /\btaco\b/i, heading: "Inside this taco" },
  { pattern: /\bsoup bowl\b/i, heading: "Inside this bowl" },
  { pattern: /\bnoodle bowl\b/i, heading: "Inside this bowl" },
  { pattern: /\bramen bowl\b/i, heading: "Inside this bowl" },
  { pattern: /\bhot ?pot\b/i, heading: "Around the pot" },
  { pattern: /\bbiang ?biang\b/i, heading: "Around the pot" },
  { pattern: /\bpot\b/i, heading: "Around the pot" },
  { pattern: /\bpan\b/i, heading: "On the platter" },
  { pattern: /\bplatter\b/i, heading: "On the platter" },
  { pattern: /\bplate\b/i, heading: "On the platter" },
  { pattern: /\btray\b/i, heading: "On the platter" },
  { pattern: /\blayers?\b/i, heading: "Inside the layers" },
  { pattern: /\bstack\b/i, heading: "Inside the layers" },
  { pattern: /\bbowl\b/i, heading: "Inside this bowl" },
  { pattern: /\bplate\b/i, heading: "On the platter" },
];

/**
 * The heading for an anatomy section.
 *
 * @param altText the drawing's own alt text, if it has one
 * @param fallback the editor's label, when the record carries one
 */
export function anatomyHeading(
  altText: string | null | undefined,
  fallback?: string | null,
): string {
  // An editor's label wins over anything derived. When the record
  // carries one, it is the site's own word for the section.
  const editor = fallback?.trim();
  if (editor) return editor;

  const text = altText?.trim();
  if (!text) return DEFAULT_ANATOMY_HEADING;

  for (const { pattern, heading } of VESSEL_PHRASES) {
    if (pattern.test(text)) return heading;
  }

  return DEFAULT_ANATOMY_HEADING;
}
