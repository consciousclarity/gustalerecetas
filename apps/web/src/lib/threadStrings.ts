/**
 * THE THREAD PAGE'S COPY.
 *
 * Every Sabi line here is an INTERFACE string (SABI.md §3): it guides
 * the way or admits what is not known. It never states a fact -- no
 * date, place, origin, ingredient, number or ranking -- and it never
 * speaks inside a claim, an evidence label, a source, a fact row or a
 * caption.
 *
 * They live in one file so the page and its tests read the same words,
 * and so a change to a Sabi line is one change.
 */

/**
 * THE HEADER'S KICKER.
 *
 * "Thread · ‹n› dishes · ‹label›" -- the count is the number of STEPS,
 * which is the number of dishes in the thread, and the label is the
 * thread's own confidence, read through the site's evidence
 * vocabulary.
 */
export const THREAD_KICKER_LABEL = "Route";

/**
 * THE PAGE'S TITLE.
 *
 * "The thread" reads as the page's name in the same way "The atlas"
 * is the atlas's name.
 */
export const THREAD_PAGE_TITLE = "The route";

/**
 * THE NOTE UNDER THE HEADER.
 *
 * THE RULE THE PAGE EXISTS TO STATE: a thread records a SHARED IDEA,
 * and a resemblance never becomes an arrow. It is a statement about
 * what the page shows, not a fact about a dish, so it is not Sabi's
 * line -- it is the page's own voice, and it sits under the header
 * beside the definition.
 */
export const THREAD_SHARED_IDEA_NOTE =
  "A route records a shared idea between dishes. It is not a family tree, and a resemblance never becomes an arrow.";

/**
 * THE LINK ABOVE THE BODY.
 *
 * It is a LINK to the list below, so it works with JavaScript off and
 * a keyboard reaches it first. It says what it does.
 */
export const THREAD_SKIP_STORY_LABEL = "Skip the story, show the list";

/**
 * THE LIST'S HEADING.
 *
 * The list is the same steps, as text. "Every place in the thread" is
 * true of the whole list and of nothing else, so it is not a heading
 * that changes with the reader's position.
 */
export const THREAD_LIST_HEADING = "Every place on the route";

/**
 * THE SMALL MULTIPLES' SECTION.
 *
 * "The thread at a glance" -- one mini map per dish, the same scale
 * and the same key, so the reader can compare the places.
 */
export const THREAD_AT_A_GLANCE_HEADING = "The route at a glance";
export const THREAD_AT_A_GLANCE_LEDE =
  "One map per dish, the same scale and the same key, so the places can be compared.";

/**
 * THE KEY, UNDER THE SMALL MULTIPLES.
 *
 * The key says what each mark CLAIMS, which is the map's own rule.
 */
export const THREAD_KEY_HEADING = "The key";
export const THREAD_KEY_STEP = {
  label: "A step on the route",
  meaning:
    "One place, numbered in the order the route tells. When the sources name only the country, the mark stands in the country, not on a known spot.",
};
export const THREAD_KEY_RECORDED = {
  label: "A recorded movement",
  meaning: "A source says these two are connected.",
};
export const THREAD_KEY_UNRECORDED = {
  label: "No recorded movement",
  meaning: "Nothing in the record links these two, so nothing joins them.",
};

/**
 * SABI, AT THE HEAD OF THE STORY.
 *
 * Sabi guides the way. It says what will happen, and it says what it
 * will NOT do -- the second half is the promise that matters, because
 * the reader is about to look at a map that mostly has no lines on it.
 *
 * It is 17 words, inside SABI.md's 25. The limit exists so a Sabi
 * line stays a LINE.
 */
export const THREAD_SABI_STORY =
  "I'll walk you through the route. Where no source links two places, I won't draw a line.";

/**
 * SABI, AT A STEP WITH NO RECORDED MOVEMENT.
 *
 * This is Sabi's SECOND job: admitting what is not known. It says the
 * record has nothing between these two places -- which is a statement
 * about the RECORD, not a claim that nothing happened.
 *
 * The two names are the reader's own, from the page, so the line
 * changes with the step. It is still an interface string: it states no
 * fact about the dishes.
 */
export function threadSabiNoMovement(
  fromPlace: string | null,
  toPlace: string | null,
): string {
  const from = fromPlace ?? "this place";
  const to = toPlace ?? "the next one";
  return `Between ${from} and ${to}, nothing in the record links them. So I'll leave the line out.`;
}

/**
 * THE RECORDED MOVEMENTS' HEADING.
 *
 * The page names every line the map draws, so a reader who cannot see
 * the map -- or who has JavaScript off, or who is reading the list
 * instead of the story -- learns the same thing the line says.
 */
export const THREAD_MOVEMENTS_HEADING = "The recorded movements";

/**
 * THE MOVEMENT'S OWN LINE.
 *
 * It names the two places and the relation, and it says WHICH step
 * each place is. The relation's name and its reason are the RECORD's
 * words, not Sabi's.
 */
export function threadMovementLine(
  fromNumber: number,
  fromPlace: string | null,
  toNumber: string | number,
  toPlace: string | null,
  relationshipName: string,
  reason: string | null,
): string {
  const from = fromPlace ?? `Step ${fromNumber}`;
  const to = toPlace ?? `Step ${toNumber}`;
  const suffix = reason ? ` — ${reason}` : "";
  return `${from} and ${to}: ${relationshipName}${suffix}.`;
}

/**
 * SABI, AT A STEP WITH A RECORDED MOVEMENT.
 *
 * Sabi does not state the fact -- the RECORD does, with its label and
 * its source, right beside the line. Sabi says where to look.
 */
export function threadSabiRecordedMovement(place: string | null): string {
  const where = place ?? "this place";
  return `I'll show you the line from ${where}. The source is beside it.`;
}

/**
 * SABI, AT A STEP WITH NO POINT.
 *
 * The step names a place but the record carries no coordinate for it,
 * so the map cannot draw it. Sabi says so -- which is admitting what
 * is not known, and is the honest thing to say about a place the
 * reader can see named but not pointed at.
 */
export const THREAD_SABI_NO_POINT =
  "I have no point for this place yet. Its name is here; where it sits is not.";

/**
 * SABI, AT A STEP WITH NO PLACE AT ALL.
 */
export const THREAD_SABI_NO_PLACE =
  "I have no place for this step, so there is nothing for me to point at.";

/**
 * THE EMPTY LIST.
 *
 * A thread with no dishes mapped to it is a real state, and it gets
 * the site's one-line empty pattern -- not an apology.
 */
export const THREAD_EMPTY = "No dishes are mapped to this route yet.";

/**
 * THE LOCATION, WHEN A STEP HAS NO POINT.
 *
 * The reader is told the place's name and told that the map has no
 * point for it. That is two sentences of truth about the record.
 */
export const THREAD_NO_POINT = "No point on the map yet";

/**
 * THE SMALL MULTIPLES' CAPTION.
 *
 * "‹n› · ‹place›" -- the number and the place, which is what the
 * component's spec asks for.
 */
export function threadGlanceCaption(
  number: number,
  place: string | null,
): string {
  return place ? `${number} · ${place}` : String(number);
}
