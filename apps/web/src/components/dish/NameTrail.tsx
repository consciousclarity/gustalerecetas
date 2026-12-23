/**
 * "The name over time" (docs/design/DISH-PAGE.md §4.6).
 *
 * §4.6: "**The name over time** (H3, only with ≥ 2 forms): forms
 * joined by thin rules, never arrows."
 *
 * COMPONENTS.md's `NameTrail`: "Name forms joined by 60 px hairlines,
 * never arrows; each links to its chapter or source."
 *
 * WHY NEVER ARROWS
 * ----------------
 *
 * An arrow says "this name BECAME that name" -- that one form replaced
 * another, that there is a single line of descent. The record does not
 * say that. A name can be recorded in two places at once, in two
 * languages, for two different communities, and both can be right.
 *
 * The site's own rule is the same one the history section follows:
 * a picture that asserts a sequence is a claim the data may not
 * support. A hairline says "these are in the same list". An arrow
 * would say something more, and it would say it without a source.
 *
 * So the forms are joined by a RULE -- the site's own hairline, the
 * same one that separates sections -- and each one carries its own
 * evidence label and its own citation, because each form is a claim
 * in its own right.
 */
import type { DepthNameForm } from "../../lib/dishDepth";
import { EvidenceLabel } from "../EvidenceLabel";

export interface NameTrailProps {
  /** The name forms, in the order they were recorded. */
  forms: DepthNameForm[];
  /** The section's heading. */
  heading: string;
  /** The heading's anchor id. */
  headingId: string;
}

export default function NameTrail({
  forms,
  heading,
  headingId,
}: NameTrailProps) {
  /*
     THE H3 ONLY WHEN THERE ARE AT LEAST TWO FORMS.

     §4.6: "only with ≥ 2 forms". One form is not a trail -- it is a
     name, and the section above already says what the dish is called.
     So the heading is absent rather than empty.
  */
  if (forms.length < 2) return null;

  return (
    <section className="dp-names" aria-labelledby={headingId}>
      <h3 className="dp-names__heading" id={headingId}>
        {heading}
      </h3>

      {/*
          THE FORMS.

          An `<ol>`, because they are in a sequence -- the order they
          were recorded in, which is the order the research put them
          in. And the list is the thing the hairlines join: the rule
          is a `::before` on each item except the first, so it is a
          RULE BETWEEN two forms and never a line pointing from one
          to the next.
      */}
      <ol className="dp-names__list">
        {forms.map((form) => (
          <li className="dp-names__form" key={form.id}>
            <span className="dp-names__name">{form.name}</span>
            {form.language ? (
              <span className="dp-names__language">{form.language}</span>
            ) : null}
            {form.dateLabel ? (
              <span className="dp-names__period">{form.dateLabel}</span>
            ) : null}
            <div className="dp-names__foot">
              {/*
                  THE LABEL.

                  `resolvedTier` -- because the API has ALREADY worked
                  out the tier from the source class, and the value IS
                  the answer. Passing it as an input scale would look
                  for "evidenced" or "provisional", find neither, and
                  render "Unverified" for a name the server has
                  already called documented.
              */}
              {form.evidence === "documented" ||
              form.evidence === "likely" ? null : (
                <EvidenceLabel
                  subject="claim"
                  resolvedTier={form.evidence}
                  hasSource={form.citation?.href !== null}
                />
              )}
              {form.citation?.title ? (
                <span className="dp-names__citation">
                  {form.citation.title}
                  {form.citation.year ? ` (${form.citation.year})` : ""}
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
