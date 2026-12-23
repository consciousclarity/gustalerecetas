/**
 * "Stories told about it" (docs/design/DISH-PAGE.md §4.6).
 *
 * §4.6: "**Stories told about it** (only with stories; conflicting ones
 * open with "These accounts conflict. Each is shown with its source;
 * none is preferred.")."
 *
 * WHY THE OPENING SENTENCE IS THERE
 * ---------------------------------
 *
 * When accounts conflict, the reader has to be told that BEFORE they
 * read them -- otherwise the first account reads as the answer and the
 * second reads as a correction. The sentence says three things at once:
 * these conflict; each has its own source; and the site picks none.
 *
 * IT IS THE SAME RULE AS THE COMPETING CLAIMS IN THE VENUES.
 *
 * §4.5: two venues credited with the dish are grouped under
 * "Competing claims" with a Disputed label, "no winner". §4.6 does the
 * same for stories, in words. A disputed story is not resolved by the
 * page: it is SHOWN, with its source, beside the other account.
 */
import type { DepthStory } from "../../lib/dishDepth";
import { EvidenceLabel } from "../EvidenceLabel";

export interface StoriesProps {
  /** The accounts. */
  stories: DepthStory[];
  /** The section's heading. */
  heading: string;
  /** The heading's anchor id. */
  headingId: string;
  /** The sentence that opens a conflicting set, verbatim. */
  conflictNote: string;
}

export default function Stories({
  stories,
  heading,
  headingId,
  conflictNote,
}: StoriesProps) {
  /*
     ONLY WITH STORIES.

     §4.6: "only with stories". A heading over nothing is a promise the
     section cannot keep, so the whole block is absent.
  */
  if (stories.length === 0) return null;

  /*
     THE CONFLICT.

     A set of stories conflicts when the API says any one of them is
     disputed. The site's rule is to show all of them and prefer none,
     so the conflict opens the block rather than marking a single row.
  */
  const disputed = stories.some((story) => story.disputed);

  return (
    <section className="dp-stories" aria-labelledby={headingId}>
      <h3 className="dp-stories__heading" id={headingId}>
        {heading}
      </h3>

      {disputed ? <p className="dp-stories__conflict">{conflictNote}</p> : null}

      <ul className="dp-stories__list">
        {stories.map((story) => (
          <li className="dp-stories__story" key={story.id}>
            <p className="dp-stories__claim">{story.claim}</p>
            <p className="dp-stories__foot">
              {/*
                  THE LABEL.

                  `resolvedTier` -- the API has already resolved the
                  tier from the source class, and a DISPUTED account is
                  "Disputed" whatever its class. So the badge says the
                  account conflicts, and the sentence above it says no
                  winner is picked.
              */}
              {story.evidence === "documented" ||
              story.evidence === "likely" ? null : (
                <EvidenceLabel
                  subject="claim"
                  resolvedTier={story.evidence}
                  hasSource={story.citation?.href !== null}
                />
              )}
              {story.attributedTo ? (
                <span className="dp-stories__attribution">
                  — {story.attributedTo}
                </span>
              ) : null}
              {story.citation?.title ? (
                <span className="dp-stories__citation">
                  {story.citation.title}
                  {story.citation.year ? ` (${story.citation.year})` : ""}
                </span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
