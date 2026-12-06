/**
 * THE EDITORIAL PROMPT BUILDER.
 *
 * This is the pure part of the illustration pipeline: it turns a structured
 * brief into the exact prompt that is sent to MiniMax `image-01`, and it
 * computes the hash that decides whether a brief has already been generated.
 *
 * IT IS PURE. No fetch, no database, no environment. That is deliberate:
 * the prompt is the editorial decision, and it has to be reviewable,
 * reproducible and testable without a network call or a database.
 *
 * WHY THE PROMPT IS BUILT RATHER THAN WRITTEN
 * ------------------------------------------
 * A hand-written prompt drifts. It ends up carrying "no text" for the
 * sixth time, in a slightly different wording, and one of them forgets the
 * exclusions. A builder makes the required parts mandatory: the exclusions
 * and the "no text" line are always present, always in the same words.
 *
 * WHY IT IS IN PIECES
 * -------------------
 * The pieces are numbered and labelled in the source but the final prompt
 * reads as prose, because a model composes a scene better from prose than
 * from a form.
 */

// =====================================================================
// THE BRIEF
// =====================================================================

/**
 * The seven editorial fields of a brief.
 *
 * The fields that change the IMAGE are: `preparation`, `servingMoment`,
 * `vessel`, `angle`, `visibleComponents`, `exclusions` and `aspectRatio`.
 *
 * The `scopeCaption` does NOT change the image -- it is the sentence the
 * reader sees beside the picture. It is deliberately EXCLUDED from the
 * hash, so re-captioning an approved illustration never costs a
 * regeneration.
 */
export interface IllustrationBrief {
  /** The precise preparation and locality. "Hainanese chicken rice, Singapore." */
  preparation: string;
  /** The moment the dish is served. "At the table, before the first spoonful." */
  servingMoment: string;
  /** The bowl, plate, basket or pan it is in. "A shallow white ceramic bowl." */
  vessel: string;
  /** The viewpoint. "Directly overhead, flat lay." */
  angle: string;
  /** What the reader can point at. ["poached chicken", "soy sauce", ...] */
  visibleComponents: string[];
  /** What must NOT appear. ["chopsticks", "hands", "a restaurant interior"] */
  exclusions: string[];
  /** The plain-language scope sentence the reader sees. */
  scopeCaption: string;
  /** The aspect ratio MiniMax is asked for. "1:1" | "16:9" | "4:3" | "3:4" */
  aspectRatio: string;
}

/**
 * THE FIELDS THAT AFFECT THE IMAGE.
 *
 * `scopeCaption` is not here, and that is the whole point: it is a
 * caption, not an image input.
 */
export const IMAGE_AFFECTING_BRIEF_FIELDS = [
  "preparation",
  "servingMoment",
  "vessel",
  "angle",
  "visibleComponents",
  "exclusions",
  "aspectRatio",
] as const;

export type ImageAffectingBriefField =
  (typeof IMAGE_AFFECTING_BRIEF_FIELDS)[number];

// =====================================================================
// THE CANONICAL FORM AND ITS HASH
// =====================================================================

/**
 * THE CANONICAL FORM OF A BRIEF.
 *
 * Two briefs that MEAN the same thing must produce the SAME hash, or a
 * double-click costs two MiniMax calls. So the canonical form:
 *
 *   - trims every string,
 *   - lowercases nothing (the case of a component name is not meaningful,
 *     but changing it would be surprising, so it is kept as written),
 *   - sorts the two LISTS, because "soy sauce, chilli" and "chilli, soy
 *     sauce" are the same brief -- but it sorts them so the editor cannot
 *     accidentally spend a generation by reordering a list,
 *   - drops EMPTY strings from the lists,
 *   - and serialises the fields in a FIXED order, not the order the
 *     editor typed them.
 */
export function canonicalizeBrief(
  brief: IllustrationBrief,
): Record<ImageAffectingBriefField, unknown> {
  return {
    preparation: brief.preparation.trim(),
    servingMoment: brief.servingMoment.trim(),
    vessel: brief.vessel.trim(),
    angle: brief.angle.trim(),
    visibleComponents: sortedNonEmpty(brief.visibleComponents),
    exclusions: sortedNonEmpty(brief.exclusions),
    aspectRatio: brief.aspectRatio.trim(),
  };
}

/** Trim, drop the empties, and sort -- so list order cannot cost a call. */
function sortedNonEmpty(values: string[]): string[] {
  return [
    ...new Set(values.map((v) => v.trim()).filter((v) => v.length > 0)),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * The sha256 of the canonical brief, hex.
 *
 * This is `brief_revision_hash`: the idempotency key's third component.
 *
 * It is computed with the Web Crypto API rather than `node:crypto` so that
 * the SAME function works in the API and in the browser -- the admin editor
 * can show the editor "this brief is unchanged since you last saved it"
 * without a round trip, and both sides compute the same number.
 *
 * The digest is over a canonical JSON string with sorted keys and no
 * whitespace, so it does not depend on the object's property order.
 */
export async function hashBrief(brief: IllustrationBrief): Promise<string> {
  const canonical = canonicalizeBrief(brief);
  const json = canonicalJson(canonical);
  const bytes = new TextEncoder().encode(json);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** JSON with sorted keys and no whitespace -- stable across engines. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
    .join(",")}}`;
}

// =====================================================================
// THE PROMPT
// =====================================================================

/**
 * THE LINE THAT MUST BE IN EVERY PROMPT.
 *
 * It is the single highest-value instruction for this use case: a food
 * illustration that carries a stray numeral, a label or a watermark is
 * worse than no illustration, because it looks like evidence.
 *
 * It is spelled identically every time, so it can be asserted on.
 */
export const NO_TEXT_INSTRUCTION =
  "No text, numerals, arrows, labels, logos or watermark.";

/**
 * BUILT THE EDITORIAL PROMPT.
 *
 * The prompt is assembled from the brief's parts in a fixed order, and it
 * always ends with the no-text line. The parts are:
 *
 *   1. the subject -- the preparation and its locality
 *   2. the moment -- when it is served and how it looks at that moment
 *   3. the vessel
 *   4. the viewpoint
 *   5. the light
 *   6. the components -- each on its own line, so they are visibly
 *      SEPARATED and each one is a thing the reader can point at
 *   7. the exclusions
 *   8. the no-text line
 *
 * THE COMPONENTS ARE ONE PER LINE ON PURPOSE. The requirement is that
 * the components be "clearly separated", and the cheapest way to buy that
 * from a model is to ask for each of them separately.
 *
 * THE LIGHT IS FIXED. "Natural daylight" is not a choice the editor
 * makes: a plate under warm tungsten renders the same colour as the same
 * plate under daylight, and an anatomy picture whose colours cannot be
 * trusted cannot be used to talk about what is in the dish. So the light
 * is part of the builder, not the brief.
 */
export function buildEditorialPrompt(brief: IllustrationBrief): string {
  const parts: string[] = [];

  parts.push(`An editorial food illustration of ${brief.preparation.trim()}.`);

  parts.push(
    `The moment shown is ${brief.servingMoment.trim()}, and only what is in front of the viewer at that moment is shown.`,
  );

  parts.push(`It is served in ${brief.vessel.trim()}.`);

  parts.push(`The viewpoint is ${brief.angle.trim()}.`);

  parts.push(
    `Natural daylight, soft and even, with no harsh shadow and no visible light source.`,
  );

  const components = sortedNonEmpty(brief.visibleComponents);
  if (components.length > 0) {
    parts.push(
      `The following components are visible, each one clearly separated from the others so that each can be pointed at individually:`,
    );
    for (const component of components) {
      parts.push(`- ${component}`);
    }
  }

  const exclusions = sortedNonEmpty(brief.exclusions);
  if (exclusions.length > 0) {
    // THE EXCLUSION LANGUAGE, AND WHY IT IS WORDED THIS WAY.
    //
    // The first real generation was a photograph-like bowl of laksa
    // that DID contain a spoon, a hand, a second bowl and two side
    // dishes -- every one of which the editor had excluded. The model
    // had not ignored the instruction; the instruction had lost to
    // the food-photograph prior. A food photograph ALWAYS has a spoon
    // in it and ALWAYS is shot on a table with other things on it.
    //
    // So the exclusion is not a list of things not to draw. It is a
    // statement about WHAT THE PICTURE IS: a single isolated subject
    // on an empty surface, the way a diagram is drawn and not the way
    // a photograph is taken. The list then names the specific things
    // that would make it a photograph instead.
    parts.push(
      "The picture is a single, isolated subject: one bowl, and nothing else in the frame.",
    );
    parts.push(
      "It is composed like a diagram on a plain surface, not like a photograph of a meal.",
    );
    parts.push(
      "There is no table setting and no surrounding scene: no other dish, no other bowl, no plate, no cutlery, no utensil of any kind, and no person.",
    );
    parts.push(`The following are not present anywhere in the image:`);
    for (const exclusion of exclusions) {
      parts.push(`- ${exclusion}`);
    }
  }

  parts.push(NO_TEXT_INSTRUCTION);

  return parts.join("\n");
}

/**
 * THE SHA256 OF THE PROMPT.
 *
 * It is stored beside the prompt so an auditor can tell whether two
 * approved illustrations were made from the same instructions, without
 * diffing the prompt text.
 */
export async function hashPrompt(prompt: string): Promise<string> {
  const bytes = new TextEncoder().encode(prompt);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
