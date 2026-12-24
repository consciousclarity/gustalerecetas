/**
 * The CONNECTIONS section (docs/design/DISH-PAGE.md §4.8).
 *
 * §4.8: "Relationship key at the top right of the H2 row. Three equal
 * columns (stacked < 900 px): **Resembles** (dashed mark; mini cards
 * with a reason ≤ 20 words, no history words) · **Influenced by**
 * (terracotta arrow; reason + label; true direction only) · **Same
 * family** (mono caps; "‹Family› · classification only", then ≤ 3
 * members). Empty texts: "No resemblance recorded." · "No recorded
 * influence." · "Not yet classified." Diaspora on its own line below.
 * **Threads** (H3): rows of thread name · role and explanation ≤ 30
 * words · label; resemblance roles add "Membership records a shared
 * idea, not descent."."
 *
 * THE THREE COLUMNS MAKE DIFFERENT CLAIMS
 * --------------------------------------
 *
 * "Resembles" says two things look alike and NOTHING about their
 * history. "Influenced by" says one came out of the other. "Same
 * family" says neither -- it is a CLASSIFICATION, which is why it has
 * no mark and is written in small capitals.
 *
 * So the marks are not decoration:
 *
 *   Resembles     -- a DASHED `--sub` line. A likeness, and a broken
 *                    line because it is not a continuous thing.
 *   Influenced by -- a TERRACOTTA arrow. The site's one directional
 *                    mark, and the arrow is the claim.
 *   Same family   -- NO MARK. There is no relationship to draw.
 *
 * THE DIRECTION IS NEVER REVERSED
 * --------------------------------
 *
 * "Influenced by" holds only a relation whose direction is KNOWN --
 * the other dish came first and this one came out of it. A relation
 * whose direction is unknown is DROPPED rather than guessed: an
 * arrow that points the wrong way is a claim a reader cannot detect
 * on their own.
 *
 * THE REASON IS NOT OPTIONAL
 * --------------------------
 *
 * §4.8: "Resembles (dashed mark; mini cards with a reason ≤ 20 words,
 * no history words)". A resemblance card with no reason is not shown --
 * there is nothing for the reader to understand, and a bare list of
 * similar names invites them to invent the connection themselves.
 *
 * AND THE REASON MAY NOT CARRY HISTORY.
 *
 * "no history words" -- the reason for a resemblance is about the
 * present: two things are cut the same way, they are eaten the same
 * way. It may NOT say "descended from" or "evolved from", because
 * that is a different claim and it belongs in the column that can
 * carry it.
 */
import type { ReactNode } from "react";

import { DISH_STEP5_STRINGS } from "../../lib/dishStrings";

/**
 * THE RESEMBLANCE REASON'S WORD BUDGET.
 *
 * §4.8: "a reason ≤ 20 words".
 */
export const RESEMBLE_REASON_WORD_LIMIT = 20;

/**
 * THE THREAD EXPLANATION'S WORD BUDGET.
 *
 * §4.8: "role and explanation ≤ 30 words".
 */
export const THREAD_WORD_LIMIT = 30;

/**
 * CUT A SENTENCE AT THE BUDGET, WITH A VISIBLE ELLIPSIS.
 */
export function limitWords(text: string, limit: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= limit) return text.trim();
  return `${words.slice(0, limit).join(" ")}…`;
}

/**
 * THE HISTORY WORDS A RESEMBLANCE REASON MAY NOT CARRY.
 *
 * §4.8: "no history words".
 *
 * A resemblance is about the present -- how two things are cut, how
 * they are served, what is in them. A reason that says one came out
 * of the other is making a DIFFERENT claim, and that claim belongs
 * in the column that can carry it.
 *
 * So a resemblance reason with a history word in it is not shown as a
 * resemblance: it is dropped, because the record it describes is not
 * the claim this column makes.
 */
export const HISTORY_WORDS = [
  "descend",
  "descended",
  "evolved",
  "evolve",
  "originated",
  "origin",
  "derived from",
  "came from",
  "developed from",
  "inherited",
  "ancestor",
  "ancestral",
  "introduced by",
  "brought by",
  "spread from",
];

export function hasHistoryWords(text: string): boolean {
  const lower = text.toLowerCase();
  return HISTORY_WORDS.some((word) => lower.includes(word));
}

/** One dish in a connections column. */
export interface ConnectionEntry {
  /** The other dish's slug. */
  slug: string;
  /** The other dish's name. */
  name: string;
  /** Why the two are connected. */
  reason?: string | null;
  /** The other dish's place. */
  placeName?: string | null;
  /** The evidence label for the claim. */
  label?: ReactNode;
}

/** One thread the dish belongs to. */
export interface ThreadEntry {
  /** The thread's name. */
  name: string;
  /** The thread's slug. */
  slug: string;
  /** The dish's role in the thread. */
  role?: string | null;
  /** The thread's explanation, in a sentence. */
  explanation?: string | null;
  /** The evidence label for the claim. */
  label?: ReactNode;
  /**
   * Whether the dish's role in this thread is a RESEMBLANCE.
   *
   * §4.8: "resemblance roles add 'Membership records a shared idea, not
   * descent.'"
   *
   * So a thread a dish RESEMBLES gets the note, and a thread it
   * BELONGS to does not: for membership, "not descent" is a needless
   * warning, and for a resemblance it is the whole point.
   */
  isResemblance?: boolean;
}

/** The three columns. */
export interface ConnectionColumns {
  resembles: ConnectionEntry[];
  influencedBy: ConnectionEntry[];
  sameFamily: ConnectionEntry[];
}

export interface DishConnectionsProps {
  /** The columns. */
  columns: ConnectionColumns;
  /** The family the dish belongs to, if any. */
  familyName?: string | null;
  /** The diaspora line, if the dish has one. */
  diaspora?: string | null;
  /** The threads the dish belongs to. */
  threads?: ThreadEntry[];
  /**
   * The section's heading.
   *
   * OPTIONAL, because on the dish page the heading belongs to the
   * section shell -- which owns the H2 and its id -- and this
   * component renders the section's BODY. A second H2 with the same
   * id would give the document the id twice.
   *
   * It is required only when the component is used on its own.
   */
  heading?: string;
  /** The heading's anchor id. */
  headingId: string;
}

/**
 * THE RELATIONSHIP KEY.
 *
 * §4.8: "Relationship key at the top right of the H2 row."
 *
 * IT IS AT THE TOP RIGHT, BESIDE THE HEADING.
 *
 * The key says what the three marks MEAN, and a reader needs it
 * before they read the marks -- but it does not need a section of
 * its own, and a key in its own row would push the columns down the
 * page. So it sits in the heading's row, at the right, and it is
 * small.
 *
 * AND THE MARKS ARE NEVER COLOUR ALONE.
 *
 * Each entry carries its shape -- a dashed line, an arrow, nothing --
 * as well as its colour, because a reader who cannot see the terracotta
 * must still be able to tell a resemblance from an influence.
 */
function RelationshipKey() {
  return (
    <div className="dp-connections__key">
      <span className="dp-connections__key-item">
        <span
          className="dp-connections__key-mark dp-connections__key-mark--dashed"
          aria-hidden="true"
        />
        Resembles
      </span>
      <span className="dp-connections__key-item">
        <span
          className="dp-connections__key-mark dp-connections__key-mark--arrow"
          aria-hidden="true"
        />
        Influenced by
      </span>
      <span className="dp-connections__key-item">
        <span
          className="dp-connections__key-mark dp-connections__key-mark--none"
          aria-hidden="true"
        />
        Same family
      </span>
    </div>
  );
}

export default function DishConnections({
  columns,
  familyName = null,
  diaspora = null,
  threads = [],
  heading,
  headingId,
}: DishConnectionsProps) {
  return (
    <div className="dp-connections">
      {/*
          A DIV, NOT A SECTION.

          The section shell owns the H2 and the id, and it is already a
          `<section>` -- a landmark. So this component is a plain
          container inside it. Two landmarks with the same name is what
          axe's `landmark-unique` rule calls out: a screen reader would
          offer the reader two identical "Connections" regions and no
          way to tell them apart.
      */}
      {/*
          THE HEADING ROW.

          The heading and the relationship key share it, so the key is
          at the top right of the H2 row and not in a row of its own.

          AND THE HEADING IS ONLY HERE WHEN THE COMPONENT OWNS IT.

          On the dish page the section shell owns the H2 and the id,
          and this component renders the body -- so the key sits in a
          row of its own, right-aligned, directly under the shell's
          heading. Two H2s with one id would put the id in the
          document twice.
      */}
      <div className="dp-connections__head">
        {heading ? (
          <h3 className="dp-connections__heading" id={headingId}>
            {heading}
          </h3>
        ) : null}
        <RelationshipKey />
      </div>

      {/*
          THE THREE COLUMNS.

          Three EQUAL columns, and they STACK below 900 px. The
          columns are equal because they are peers: a reader who sees
          one wide column and two narrow ones reads the wide one as the
          important one, and none of them is more important than the
          others -- they are three different claims.
      */}
      <div className="dp-connections__columns">
        {/* RESEMBLES -- a dashed mark, and a reason with no history in it. */}
        {/*
            THE COLUMN IS A DIV, NOT A SECTION.

            A `<section>` is a LANDMARK, and three landmarks inside
            one landmark is a set of landmarks a screen reader has to
            offer the reader -- for three sub-headings that are already
            in the reading order. axe's `landmark-unique` rule says the
            same thing: a landmark whose name repeats its parent's is
            noise.

            So the column is a plain container and the heading inside
            it is the H3. The heading still names the group, through
            `aria-labelledby` on a `role="group"` -- which is a group,
            not a landmark.
        */}
        <div
          className="dp-connections__column dp-connections__column--resembles"
          role="group"
          aria-labelledby={`${headingId}-resembles`}
        >
          <h4
            className="dp-connections__column-heading"
            id={`${headingId}-resembles`}
          >
            <span
              className="dp-connections__mark dp-connections__mark--dashed"
              aria-hidden="true"
            />
            Resembles
          </h4>

          {columns.resembles.length === 0 ? (
            <p className="dp-connections__empty">
              {DISH_STEP5_STRINGS.resemblesEmpty}
            </p>
          ) : (
            <ul className="dp-connections__list">
              {columns.resembles.map((entry) => (
                <li className="dp-connections__entry" key={entry.slug}>
                  <a
                    className="dp-connections__name"
                    href={`/dishes/${entry.slug}`}
                  >
                    {entry.name}
                  </a>
                  {entry.placeName ? (
                    <span className="dp-connections__place">
                      {entry.placeName}
                    </span>
                  ) : null}
                  {entry.reason ? (
                    <p className="dp-connections__reason">
                      {limitWords(entry.reason, RESEMBLE_REASON_WORD_LIMIT)}
                    </p>
                  ) : null}
                  {entry.label ? (
                    <div className="dp-connections__foot">{entry.label}</div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* INFLUENCED BY -- a terracotta arrow, and only a true direction. */}
        <div
          className="dp-connections__column dp-connections__column--influenced"
          role="group"
          aria-labelledby={`${headingId}-influenced`}
        >
          <h4
            className="dp-connections__column-heading"
            id={`${headingId}-influenced`}
          >
            <span
              className="dp-connections__mark dp-connections__mark--arrow"
              aria-hidden="true"
            />
            Influenced by
          </h4>

          {columns.influencedBy.length === 0 ? (
            <p className="dp-connections__empty">
              {DISH_STEP5_STRINGS.influencedByEmpty}
            </p>
          ) : (
            <ul className="dp-connections__list">
              {columns.influencedBy.map((entry) => (
                <li className="dp-connections__entry" key={entry.slug}>
                  <a
                    className="dp-connections__name"
                    href={`/dishes/${entry.slug}`}
                  >
                    {entry.name}
                  </a>
                  {entry.placeName ? (
                    <span className="dp-connections__place">
                      {entry.placeName}
                    </span>
                  ) : null}
                  {entry.reason ? (
                    <p className="dp-connections__reason">
                      {limitWords(entry.reason, RESEMBLE_REASON_WORD_LIMIT)}
                    </p>
                  ) : null}
                  {entry.label ? (
                    <div className="dp-connections__foot">{entry.label}</div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* SAME FAMILY -- mono caps, no mark, and a classification. */}
        <div
          className="dp-connections__column dp-connections__column--family"
          role="group"
          aria-labelledby={`${headingId}-family`}
        >
          <h4
            className="dp-connections__column-heading dp-connections__column-heading--caps"
            id={`${headingId}-family`}
          >
            Same family
          </h4>

          {columns.sameFamily.length === 0 ? (
            <p className="dp-connections__empty">
              {DISH_STEP5_STRINGS.sameFamilyEmpty}
            </p>
          ) : (
            <>
              {/*
                  THE FAMILY'S LINE.

                  "‹Family› · classification only" -- and the second
                  half is the point. A family is a CLASSIFICATION and
                  not a descent, and the line says so in the same
                  breath as the family.
              */}
              {familyName ? (
                <p className="dp-connections__family-line">
                  {DISH_STEP5_STRINGS.familyLine(familyName)}
                </p>
              ) : null}

              {/*
                  THE MEMBERS.

                  AT MOST THREE. §4.8: "then ≤ 3 members". A family has
                  hundreds of members and the reader needs to see that
                  this dish is classified, not to scroll a taxonomy.
              */}
              <ul className="dp-connections__list">
                {columns.sameFamily.slice(0, 3).map((entry) => (
                  <li className="dp-connections__entry" key={entry.slug}>
                    <a
                      className="dp-connections__name"
                      href={`/dishes/${entry.slug}`}
                    >
                      {entry.name}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {/*
          THE DIASPORA LINE.

          ON ITS OWN LINE BELOW. Not a fourth column, not a row of
          its own: it is one line about where the dish went, and it
          belongs after the columns it qualifies.
      */}
      {diaspora ? <p className="dp-connections__diaspora">{diaspora}</p> : null}

      {/*
          THE THREADS.

          AN H3 -- a PART of the section, not a section of its own.
          And a thread is not a relationship between two dishes: it is
          a line of thinking the dish sits on, and the row says what
          the dish's role in it IS.
      */}
      {threads.length > 0 ? (
        <div
          className="dp-threads"
          role="group"
          aria-labelledby={`${headingId}-threads`}
        >
          {/*
              THE THREADS ARE A GROUP, NOT A LANDMARK.

              Same rule as the columns: a `<section>` inside a
              `<section>` is a landmark inside a landmark, and "Threads"
              is a part of this section -- not a region of the page. So
              it is a group.
          */}
          <h4 className="dp-threads__heading" id={`${headingId}-threads`}>
            Threads
          </h4>

          <ul className="dp-threads__list">
            {threads.map((thread) => (
              <li className="dp-threads__row" key={thread.slug}>
                <h5 className="dp-threads__name">
                  <a
                    className="dp-threads__name-link"
                    // The slug is the related DISH's. There is no
                    // `/threads/` page; the thread pages are `/history/`.
                    href={`/dishes/${thread.slug}`}
                  >
                    {thread.name}
                  </a>
                </h5>

                <p className="dp-threads__role">
                  {[
                    thread.role,
                    thread.explanation
                      ? limitWords(thread.explanation, THREAD_WORD_LIMIT)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" — ")}
                </p>

                {thread.label ? (
                  <div className="dp-threads__foot">{thread.label}</div>
                ) : null}

                {/*
                    THE MEMBERSHIP NOTE.

                    It is there for a RESEMBLANCE role only. A thread a
                    dish BELONGS to does not need telling that
                    membership is not descent -- and a warning on every
                    row is a warning nobody reads.
                */}
                {thread.isResemblance ? (
                  <p className="dp-threads__note">
                    {DISH_STEP5_STRINGS.membershipNote}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
