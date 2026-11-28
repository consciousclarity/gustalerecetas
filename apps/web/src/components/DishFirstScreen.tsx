/**
 * THE FIRST SCREEN — the dish page's answer to "what is this dish?"
 *
 * WHY THIS EXISTS
 *
 * A visitor lands on a dish page from a search result, usually on a
 * phone. The brief asks for six things on the first screen:
 *
 *     1. the name (H1)
 *     2. the native-script name
 *     3. the cover
 *     4. a plain one-line description
 *     5. the characteristic ingredients
 *     6. the origin statement, or its uncertainty
 *
 * Measured on `origin/main` at 390x844, the H1 started at 566px and the
 * facts table at 826px — the name was two thirds of the way down the
 * first screen, behind a full-width photograph and its caption and
 * licence line. The origin statement was a row of the facts table, so a
 * reader who wanted to know where the dish was from had to scroll past
 * the title, the description and four other rows to find it.
 *
 * So the first screen is built as a BLOCK, with the six items in the
 * order a reader asks them, and the block is sized so it fits a phone
 * screen.
 *
 * WHAT IS *NOT* HERE
 *
 * The characteristic ingredients are a strip of the ingredients that
 * define the dish, each linking to its own ingredient page. They carry
 * NO QUANTITIES: the brief says dish pages show no quantities, and the
 * quantity belongs to the recipe, not to the dish.
 *
 * The origin line states the place and the kind of association, with
 * the evidence label attached. It is NOT an assertion of origin. The
 * evidence rules are the site's own: the origin of most of these dishes
 * is contested or unrecorded, and the line says which of those it is.
 *
 * WHEN A PIECE IS MISSING
 *
 * The native-script name is rendered only when the record supports it.
 * The origin line is rendered only when there is an origin to state.
 * The ingredient strip is rendered only when there are ingredients to
 * list. A missing piece is not a placeholder box — the block simply
 * carries what the record holds, and the layout does not reserve space
 * for something that is not there.
 */

import { EvidenceLabel } from "./EvidenceLabel";

export interface DishFirstScreenIngredient {
  /** The ingredient's display name. */
  name: string;
  /** The ingredient's slug, for the link to its own page. */
  slug: string;
}

export interface DishFirstScreenOrigin {
  /** The place's name — a country, a region, a city. */
  name: string;
  /** The kind of association, in the site's own vocabulary. */
  relationship?: string | null;
  /** The evidence status: documented, likely, disputed, unverified. */
  status?: string | null;
  /** True when the association was inherited rather than checked. */
  unevidenced?: boolean;
}

export interface DishFirstScreenProps {
  dishName: string;
  /** The description, in the site's plain voice. */
  description?: string | null;
  /** The name the dish carries at home, in its own script. */
  nativeName?: string | null;
  /** The language of the native name, for the `lang` attribute. */
  nativeLanguage?: string | null;
  /** True when the native name is written right to left. */
  nativeRtl?: boolean;
  /** The characteristic ingredients, without quantities. */
  ingredients?: DishFirstScreenIngredient[];
  /** The origin, if the record has one. */
  origin?: DishFirstScreenOrigin | null;
  /** True when the dish's claims have not yet been checked against a source. */
  unevidenced?: boolean;
  /** The number of edits, for the provenance line. */
  editCount?: number | null;
  /** The date of the last update, ISO. */
  updatedAt?: string | null;
}

/**
 * The relationship vocabulary, in the order the reader meets it.
 *
 * "Associated with" is the site's own phrase for a place a dish is
 * connected to. It is deliberately NOT "origin", and NOT "from": most
 * of these dishes have a contested or unrecorded origin, and the line
 * that tells a reader which is which has to be able to say it.
 *
 * The corpus's own relationship values are almost all
 * `legacy_unreviewed` -- the inherited, unreviewed association -- which
 * says what KIND of connection it is not. It maps to the same plain
 * "Associated with", because the honest statement is the connection,
 * and the evidence label beside it carries the doubt.
 */
const RELATIONSHIP_LABELS: Record<string, string> = {
  invention: "Associated with",
  emergence: "Associated with",
  tradition: "Associated with",
  community: "Associated with",
  documentation: "Associated with",
  spread: "Associated with",
  presence: "Associated with",
  legacy_unreviewed: "Associated with",
};

/**
 * The origin line's wording, by evidence status.
 *
 * The four labels are the site's own (D21-7): Documented, Likely,
 * Disputed, Unverified. Each one gets a sentence that says the same
 * thing in a different way, so the strength of the wording always
 * matches the strength of the evidence.
 */
function originSentence(status: string | null | undefined): string {
  switch ((status ?? "").toLowerCase()) {
    case "documented":
      return "Its association with this place is documented.";
    case "likely":
      return "Its association with this place is likely.";
    case "disputed":
      return "Its association with this place is disputed.";
    case "unverified":
      return "Its association with this place has not yet been checked against a source.";
    default:
      return "Its association with this place has not yet been checked against a source.";
  }
}

/**
 * The first screen's content block.
 *
 * It renders the six items, in order, and nothing else. The cover and
 * the title are rendered by the page around it, because the cover must
 * sit in the DOM in the right place for the LCP element to be the
 * photograph.
 */
export function DishFirstScreen({
  dishName,
  description,
  nativeName,
  nativeLanguage,
  nativeRtl,
  ingredients,
  origin,
  unevidenced,
}: DishFirstScreenProps) {
  const hasOrigin = Boolean(origin?.name);
  const hasIngredients = Boolean(ingredients && ingredients.length > 0);

  return (
    <div className="dish-first">
      {/* The native-script name sits directly under the H1, in the dish's
        own script. The `lang` attribute does the real work: a screen
        reader switches to the language's own pronunciation, and the
        browser's own font fallback covers the script.

        It is rendered ONLY when the record supports it. A transliteration
        printed under the title reads as the authoritative name, and a
        guess is worse than a gap. */}
      {nativeName ? (
        <p
          className="dish-first__native"
          lang={nativeLanguage ?? undefined}
          dir={nativeRtl ? "rtl" : undefined}
        >
          {nativeName}
        </p>
      ) : null}

      {/* The one-line description. Plain words, no classification
        vocabulary — it says what the dish IS, not what kind of thing
        the site's database thinks it is. */}
      {description ? <p className="dish-first__desc">{description}</p> : null}

      {/* The characteristic ingredients — the ones a reader would name
        when identifying the dish. No quantities: a dish is not a
        recipe, and the quantities belong to the recipe. */}
      {hasIngredients ? (
        <div className="dish-first__ingredients">
          <h2 className="dish-first__label">Key ingredients</h2>
          <ul className="dish-first__ing-list">
            {ingredients!.map((ing) => (
              <li key={ing.slug}>
                <a
                  className="dish-first__ing"
                  href={`/ingredients/${ing.slug}/`}
                >
                  {ing.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* The origin line — the place, the kind of association, and how
        strong the evidence is. It says "associated with", never
        "invented in": the site's rule is that an association records a
        connection and does not establish that the dish began there. */}
      {hasOrigin ? (
        <p className="dish-first__origin">
          <span className="dish-first__label">Where it belongs</span>
          <span className="dish-first__origin-name">{origin!.name}</span>
          {origin!.relationship ? (
            <span className="dish-first__origin-rel">
              {RELATIONSHIP_LABELS[origin!.relationship] ?? "Associated with"}
            </span>
          ) : null}
          <span className="dish-first__origin-note">
            {originSentence(origin!.status)}
          </span>
          {origin!.status ? (
            <EvidenceLabel
              evidenceStatus={origin!.status}
              hasSource={origin!.status === "documented"}
              subject="association"
            />
          ) : null}
        </p>
      ) : null}

      {/* The Pool A notice. It is the one thing on the first screen that
        qualifies everything else, so it belongs where the reader meets
        the claims — under the description, not buried in a section. */}
      {unevidenced ? (
        <p className="dish-first__evidence" role="note">
          <EvidenceLabel
            evidenceStatus="unevidenced"
            hasSource={false}
            subject="claim"
          />
          <span className="dish-first__evidence-text">
            Found through Wikipedia and classified, but the claims have not been
            checked against a source. Treat the details as a starting point, not
            as settled fact.
          </span>
        </p>
      ) : null}
    </div>
  );
}

export default DishFirstScreen;
