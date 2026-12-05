/**
 * THE DISH NAME AS IT READS INSIDE A SENTENCE.
 *
 * WHY THIS EXISTS
 * ---------------
 * A dish's name is stored in the database as the dish's OWN name, and
 * for most dishes that is a lowercase word:
 *
 *     moussaka     agnolotti     appam     dim sum
 *
 * That is correct as a NAME -- "agnolotti" is not "Agnolotti" in an
 * Italian kitchen -- and the site's `<h1>` renders the name as it is.
 *
 * But a name dropped into the MIDDLE OF A SENTENCE reads wrong:
 *
 *     No historical journey is available for moussaka yet.
 *
 * The reader sees a lowercase word where an English sentence expects
 * a name. It was visible in the Phase B screenshots as "for moussaka
 * yet".
 *
 * WHY NOT CAPITALISE THE STORED NAME
 * ----------------------------------
 * Because most dish names are legitimately lowercase, and the live
 * database has 548 published dishes whose name is entirely lowercase.
 * Capitalising those would change how the dish is named everywhere --
 * the `<h1>`, the search results, the Atlas, the schema.org markup --
 * to fix a sentence.
 *
 * (Some of those 548 are also placeholder junk -- "bitter almond
 * cookie", "adrem" -- which is a DATA problem, not a rendering one,
 * and is not this helper's business.)
 *
 * THE RULE
 * --------
 * Capitalise the FIRST LETTER ONLY, and only when the name starts
 * with a letter. That is the smallest change that fixes the sentence
 * without touching how the dish is named.
 *
 *     moussaka        -> Moussaka
 *     agnolotti       -> Agnolotti
 *     appam           -> Appam
 *     dim sum         -> Dim sum
 *     5 spice         -> 5 spice      (starts with a digit)
 *     café au lait    -> Café au lait (an accent is a letter)
 *     ćevapčići       -> Ćevapčići
 *
 * The name is otherwise left exactly as it is -- no other letter is
 * touched, so "alphabet soup" becomes "Alphabet soup" and not
 * "Alphabet Soup".
 */

/**
 * The dish's name, as it should read inside an English sentence.
 *
 * Returns the name unchanged when it does not begin with a letter --
 * a name that starts with a digit ("5 spice") or a punctuation mark
 * is already correct there.
 */
export function dishNameInProse(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return trimmed;

  const first = trimmed[0];
  // A name that does not begin with a letter is left alone.
  if (!/\p{L}/u.test(first)) return trimmed;

  // Upper-case the first LETTER. `toLocaleUpperCase` on a single
  // character handles the accented Latin range without touching the
  // rest of the name, and without the ASCII-only behaviour of
  // `toUpperCase` on characters like the German "ß".
  return first.toLocaleUpperCase() + trimmed.slice(1);
}
