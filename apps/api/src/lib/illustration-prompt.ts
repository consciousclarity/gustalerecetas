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

// =====================================================================
// THE LENGTH BUDGET
// =====================================================================

/**
 * THE MAXIMUM LENGTH OF A PROMPT, IN CHARACTERS.
 *
 * MiniMax `image-01` REJECTS a prompt longer than 1500 characters, with
 * `invalid params, prompt length must be less than 1500` and a status
 * code of 2013 ("Invalid input parameters"). That is a documented limit
 * of `POST /v1/image_generation` -- the only image endpoint, and the
 * only model it accepts is `image-01`.
 *
 * It is a HARD limit and it is enforced by the PROVIDER, at request
 * time, which is the worst place to discover it: the request is built,
 * the job row is claimed, the attempt counter is incremented, and only
 * then does the provider say no. So the limit is checked LOCALLY, before
 * any network call and before any row is written.
 *
 * THE NUMBER IS 1499, NOT 1500, because the provider's own wording is
 * "must be LESS THAN 1500". A prompt of exactly 1500 characters is
 * therefore already too long, and a limit of 1500 would let it through.
 */
export const PROMPT_MAX_CHARS = 1499;

/**
 * THE FIXED BOILERPLATE, AND ITS SHARE OF THE BUDGET.
 *
 * Everything the builder says that does not come from the brief -- the
 * house style, the light, the isolation rule, the no-text line -- is
 * what a longer brief eats into. So the boilerplate has a budget of
 * its own, and the test asserts it, because a future edit that adds a
 * sentence to the boilerplate is a future edit that silently eats the
 * room a nine-component flagship dish needs.
 *
 * It is measured on a brief with NO components and NO exclusions, so
 * what is left is the boilerplate plus the four editorial lines. The
 * current figure is about 720.
 */
export const PROMPT_FIXED_CHARS_BUDGET = 900;

// =====================================================================
// THE HOUSE STYLE
// =====================================================================

/**
 * THE ARCHIVAL MONOGRAPH PLATE STYLE.
 *
 * This is the site's visual direction, written down once, so that every
 * illustration the pipeline makes belongs to the same book.
 *
 * IT IS A CONSTANT, NOT A PARAMETER, and that is deliberate. The style
 * is an EDITORIAL decision, not a per-brief choice: it is not a field of
 * `IllustrationBrief`, so it does not enter `canonicalizeBrief()`, so it
 * does not enter `hashBrief()`. A brief that is re-captioned, reordered
 * or re-edited still costs no call because of anything said here.
 *
 * WHAT THAT MEANS FOR THE LEDGER, AND IT IS WORTH BEING EXPLICIT.
 *
 * `anatomy_illustration_jobs` deduplicates on
 * (dish_id, preparation_key, brief_revision_hash). The brief hash does
 * NOT move when this constant changes -- only `hashPrompt()` does. So a
 * house-style revision does NOT create a new job row, and an editor who
 * re-runs the same brief will find the EXISTING job and get the
 * DEDUPLICATED result rather than a fresh generation. That is correct
 * behaviour for the brief, but it means a style revision is NOT
 * self-applying: the already-generated plates keep the old style until
 * the brief itself changes (or a human re-runs the dish). The
 * `prompt_revision` column on the job row is what makes the two
 * distinguishable after the fact -- it stores `hashPrompt()`, so two
 * jobs with the same brief hash and different prompt revisions are
 * visible in the ledger. See the idempotency note in the PR body.
 *
 * THE STYLE ITSELF.
 *
 * The direction is an ARCHIVAL MONOGRAPH with BOTANICAL ETCHINGS: a
 * reference plate in a warm parchment book, drawn in fine charcoal ink
 * and washed with restrained natural-pigment colour.
 *
 * Every clause below earns its place:
 *
 *   - the LINEWORK is fine charcoal editorial linework, because a
 *     monograph plate is an ENGRAVED drawing, not a painted one;
 *   - the WASHES are restrained and true to nature, because a plate
 *     that flatters a colour teaches the reader a colour that is not
 *     in the dish (the same reason the light is fixed below);
 *   - the GROUND is plain and matte warm parchment, and the margin is
 *     generous, because the quiet margin is what makes the drawing
 *     read as a plate in a book rather than as a cropped photograph;
 *   - the COMPONENTS are crisply separated, because the overlay
 *     markers are placed ON the drawing by number and a marker that
 *     lands on a smudge is a marker pointing at nothing;
 *   - and the EXCLUSIONS close the door on the one failure mode this
 *     style invites -- a "vintage plate" is exactly the kind of image
 *     that comes back carrying a decorative border, a banner, a
 *     numeral, an arrow or a watermark.
 *
 * The paragraph is a single block because the model composes better
 * from prose than from a form, and the whole point of the style is
 * that it reads as one instruction rather than as a checklist.
 */
export const ARCHIVAL_MONOGRAPH_STYLE = [
  "An archival culinary monograph plate: fine charcoal-ink linework, restrained natural-pigment watercolor and gouache washes, true to life.",
  "Matte warm-parchment ground (#f6f1e7 / #efe8da), generous quiet margin.",
  "Components crisply separated, so a numbered marker touches none.",
  "No border, title banner, numeral, arrow, watermark or lettering.",
].join(" ");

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
 *   6. the house style -- the archival monograph plate
 *   7. the components -- each on its own line, so they are visibly
 *      SEPARATED and each one is a thing the reader can point at
 *   8. the exclusions
 *   9. the no-text line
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
 *
 * THE STYLE IS FIXED TOO, and for the same reason. The house style is
 * `ARCHIVAL_MONOGRAPH_STYLE`, and it sits AFTER the light and BEFORE the
 * components -- because the style says HOW the plate is drawn and the
 * components say WHAT is on it, and the light says how the colours are
 * seen. The style is not a brief field, so it never reaches the brief
 * hash: changing the house style changes the prompt and the prompt hash,
 * and nothing else.
 */
export function buildEditorialPrompt(brief: IllustrationBrief): string {
  const parts: string[] = [];

  // THE SUBJECT, THE MOMENT, THE VESSEL, THE VIEWPOINT.
  //
  // Each of these is a brief field with the SMALLEST wrapper that still
  // reads as English. They used to be padded with sentences that said
  // nothing the brief had not already said -- "and only what is in front
  // of the viewer at that moment is shown" is the serving moment, told
  // back -- and that padding is what pushed the prompt past the
  // provider's hard 1500-character ceiling.
  parts.push(`An editorial food illustration of ${brief.preparation.trim()}.`);
  parts.push(`At the moment: ${brief.servingMoment.trim()}.`);
  parts.push(`It is served in ${brief.vessel.trim()}.`);
  parts.push(`Viewpoint: ${brief.angle.trim()}.`);
  parts.push(`Natural daylight, soft and even, no harsh shadow.`);

  // ── THE HOUSE STYLE ────────────────────────────────────────────────
  //
  // The light above is fixed because a plate's colours must be
  // trustworthy. The style is fixed because the plates must belong to
  // the SAME BOOK: a catalogue whose every plate is drawn in one hand
  // reads as a monograph, and a catalogue whose plates each invent
  // their own look reads as a pile of pictures.
  //
  // The style also carries the components' separation requirement,
  // because a marker can only be placed on a component that is
  // visibly its own thing.
  parts.push(ARCHIVAL_MONOGRAPH_STYLE);

  const components = sortedNonEmpty(brief.visibleComponents);
  if (components.length > 0) {
    parts.push(`Components, each clearly separated:`);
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
    //
    // ONE PARAGRAPH, NOT THREE. These three sentences used to be three
    // paragraphs, and they said the same thing three times over: that
    // the picture is a diagram of one subject and not a photograph of a
    // meal. The repetition cost roughly 200 characters of a prompt that
    // has a HARD 1500-character ceiling (see PROMPT_MAX_CHARS), and it
    // did not make the instruction any stronger -- a model reads one
    // clear statement of the rule exactly as well as three.
    //
    // Every phrase the rule is asserted on is kept: "single, isolated
    // subject", "not like a photograph of a meal", "no other dish",
    // "no utensil of any kind" and "no person". So is the positive half
    // of the rule, "composed like a diagram", which is what makes the
    // drawing an archival DIAGRAM rather than a photograph.
    parts.push(
      "The picture is a single, isolated subject: one bowl, composed like a diagram, not like a photograph of a meal. There is no other dish, no utensil of any kind, no person.",
    );
    parts.push(`Not present:`);
    for (const exclusion of exclusions) {
      parts.push(`- ${exclusion}`);
    }
  }

  parts.push(NO_TEXT_INSTRUCTION);

  return parts.join("\n");
}

/**
 * IS THIS PROMPT WITHIN THE LENGTH BUDGET?
 *
 * The check is deliberately a SEPARATE, PURE function rather than a
 * check buried inside the builder, because there are two places that
 * need it and they are far apart:
 *
 *   - `minimax-illustration.ts`, which is the last gate before the
 *     provider is called, and
 *   - `illustration-jobs.ts`, which must refuse the work BEFORE it
 *     claims a job row, so a too-long brief never leaves a failed row
 *     behind.
 *
 * Both call this one function, so the two gates cannot drift apart.
 */
export function isPromptWithinBudget(prompt: string): boolean {
  return prompt.length <= PROMPT_MAX_CHARS;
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
