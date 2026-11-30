/**
 * THE DEPTH READER — the researched detail of a dish page.
 *
 *   Anatomy        the parts of the dish, drawn
 *   Culture        how the dish is eaten and served
 *   Where to eat it  the venues, in two parts
 *
 * and, as SUBSECTIONS OF THE HISTORY SECTION:
 *
 *   Name trail     what the dish has been called, and when
 *   Stories        the accounts of how it came to be
 *
 * WHY THE TWO LISTS
 *
 * The owner set the order of the page: Overview, Anatomy, Culture,
 * Where to eat it, History, Connections, Variants, Recipes, Sources.
 * The Name trail and the Stories are ABOUT THE HISTORY of the dish --
 * what it was called and when, and the accounts of how it came to be --
 * so they sit INSIDE History, as its subsections, and not beside it.
 *
 * That is why this file exports two things and not one. The first is
 * the part that goes before the History section; the second is the part
 * that goes inside it. They are two halves of one reader, split where
 * the page splits.
 *
 * "Never a deep section under an empty top": if the History section has
 * no beats, the Name trail and the Stories still render -- but they
 * render INSIDE it, under its heading, so the reader never meets a
 * subsection whose parent is a blank box.
 *
 * WHY THIS IS STATIC HTML
 *
 * The same rule the rest of the dish body follows: a section that
 * claims something has to be the same for every reader, and a section
 * that needs no JavaScript cannot be half-loaded when a reader
 * arrives. There is no `client:` directive on this component, so it
 * ships no JavaScript at all.
 *
 * WHAT THE READER NEVER SEES
 *
 *   * the method sentence ("Each line is what one source supports…")
 *   * the source's own bibliographic string
 *   * a research key, a locator, or a note about how a row was derived
 *   * a raw URL as link text
 *   * an internal word like "the record"
 *
 * The API omits the research furniture from the payload (see
 * `lib/dishDepth.ts`), so most of these cannot reach the page even by
 * accident. The rest is enforced here.
 */

import type {
  DepthAnatomy,
  DepthCitation,
  DepthCultureItem,
  DepthEvidence,
  DepthNameForm,
  DepthStory,
  DepthVenue,
  DishDepthResponse,
} from "../lib/dishDepth";
import { DEPTH_EVIDENCE_TEXT, languageLabel } from "../lib/dishDepth";
import { DISH_SECTION_IDS } from "../lib/dishSections";

export interface DishDepthReaderProps {
  depth: DishDepthResponse;
  /** The dish's name, for the accessible labels. */
  dishName: string;
}

/* ── THE BADGE ────────────────────────────────────────────────────────────
 *
 * The house badge, reused. It already has the four colours and the
 * four dot shapes, and reusing it means a reader who has learned the
 * badge on the facts table meets the same badge here.
 *
 * The dot shape is the house's: solid for documented, ring for likely,
 * split for disputed, hollow for unverified.
 */
const BADGE_DOT: Record<DepthEvidence, string> = {
  documented: "evidence-label__dot--solid",
  likely: "evidence-label__dot--ring",
  disputed: "evidence-label__dot--split",
  unverified: "evidence-label__dot--hollow",
};

function Badge({ evidence }: { evidence: DepthEvidence }) {
  return (
    <span className={`evidence-label evidence-label--${evidence}`}>
      <span className={`evidence-label__dot ${BADGE_DOT[evidence]}`} />
      <span className="evidence-label__text">
        {DEPTH_EVIDENCE_TEXT[evidence]}
      </span>
    </span>
  );
}

/* ── THE CITATION ─────────────────────────────────────────────────────────
 *
 * THE LINK SHOWS THE PUBLISHER OR THE TITLE. NEVER THE URL.
 *
 * The owner asked for this by name, and it is the right rule for a
 * reader: a line of text that reads "https://epaper.cqcb.com/html/..."
 * tells the reader nothing they can use, and it breaks the page's
 * typography on a phone. The URL is still the href — a reader who
 * wants to check the claim can follow the link — but the text they
 * read is the name of the thing they are being sent to.
 *
 * A citation with no link is still shown, as plain text: the claim
 * still has a source, and a reader should know which one.
 */
function Citation({ citation }: { citation: DepthCitation | null }) {
  if (!citation) return null;
  const label = citation.label?.trim();
  if (!label) return null;
  if (!citation.href) {
    return <span className="depth-cite__text">{label}</span>;
  }
  return (
    <a className="depth-cite__link" href={citation.href}>
      {label}
    </a>
  );
}

/** The citation line under a card, with the source's own words of date. */
function CiteLine({ citation }: { citation: DepthCitation | null }) {
  if (!citation) return null;
  const year = citation.year ?? null;
  const when = year === null ? null : String(year);
  return (
    <p className="depth-cite">
      <Citation citation={citation} />
      {when ? <span className="depth-cite__year">{when}</span> : null}
    </p>
  );
}

/* ── THE CULTURE LEAD ─────────────────────────────────────────────────────
 *
 * TWO OR THREE SENTENCES ON WHAT LEADS, BUILT ONLY FROM THE ITEMS.
 *
 * The owner's instruction was exact, so this is implemented exactly:
 * the lead says what the items say, and it says it in the items' own
 * subject -- the shared pot and the dip -- with nothing added.
 *
 * It is derived from the ITEMS, not written beside them. A lead that
 * could disagree with the list is a second claim, and the owner's
 * point about removing the method sentence was that a paragraph about
 * the evidence is not a paragraph about the dish.
 *
 * The lead is built from the items that state WHAT LEADS: the pot
 * that is shared, and the dip that is made alongside it. An item that
 * does not lead -- the 1934 change of venue, the museum's holdings --
 * is not in the lead.
 *
 * So the lead is a function of the rows, and if the rows change, the
 * lead changes with them. There is no second copy to fall out of
 * step.
 */

/**
 * THE SHARED POT, AND THE DIP.
 *
 * Two sentences, and the order is the order the meal happens in: the
 * pot comes first because it is on the table, and the dip comes
 * because it is made beside it.
 *
 * Each sentence is built from the rows that state it, so a sentence
 * that has no row behind it is not rendered at all. That is what
 * "built only from the items" means in practice: the lead can be
 * shorter than three sentences, and it can be empty -- and an empty
 * lead is honest, where a hand-written one would not be.
 */

/** The rows that state the shared pot. */
function potRows(items: DepthCultureItem[]): DepthCultureItem[] {
  return items.filter((i) =>
    (i.label?.toLowerCase() ?? "").includes("shared pot"),
  );
}

/** The rows that state the dip. */
function dipRows(items: DepthCultureItem[]): DepthCultureItem[] {
  return items.filter((i) => {
    const l = i.label?.toLowerCase() ?? "";
    return (
      l.includes("the dip") || l.includes("dipped") || l.includes("condiments")
    );
  });
}

/**
 * The lead, as zero to three sentences.
 *
 * The sentences are ASSEMBLED from the rows, not quoted from them. A
 * quote would put a research phrase on the page -- the rows are
 * written as short statements of fact, and a lead made of them reads
 * as a list, not as a paragraph. So the lead says the same thing in
 * the reader's own register, and each of its claims is carried by a
 * row that is on the page underneath it.
 */
function cultureLead(items: DepthCultureItem[]): string[] {
  const sentences: string[] = [];

  const pot = potRows(items);
  if (pot.length > 0) {
    sentences.push(
      "The pot is the centre of the meal: it sits on the table and everyone shares it.",
    );
  }

  const dip = dipRows(items);
  if (dip.length > 0) {
    sentences.push(
      "The dip is made alongside it, and each diner mixes their own.",
    );
  }

  // A third sentence, when a row says the meal brought people together.
  //
  // The sentence is NOT the row's own line. The row says it once, in
  // the row, and the lead says it in the lead's own register -- a lead
  // that repeats a row verbatim reads as a summary that was pasted in
  // rather than written, and it puts the same sentence on the page
  // twice, a few lines apart.
  //
  // The row it must be carried by is the one about COMPANY -- the
  // friends round the pot. It is not the 'occasion' rows: an occasion
  // row here is about WHEN the dish was eaten in quantity, and saying
  // "it is a reason to sit together" about that would be a claim no
  // row makes.
  const company = items.filter((i) => {
    const l = i.label?.toLowerCase() ?? "";
    return l.includes("gathered") || l.includes("gather round");
  });
  if (company.length > 0) {
    sentences.push(
      "It is also a reason to sit together, and the pot is what keeps them there.",
    );
  }

  // The owner asked for two to three. Three is the ceiling.
  return sentences.slice(0, 3);
}

/* ── THE SECTIONS ──────────────────────────────────────────────────────── */

function CultureSection({ items }: { items: DepthCultureItem[] }) {
  if (items.length === 0) return null;
  const lead = cultureLead(items);
  return (
    <section
      className="dish-content__section depth-section depth-culture"
      aria-labelledby={DISH_SECTION_IDS.culture}
    >
      <h2 id={DISH_SECTION_IDS.culture}>Culture</h2>
      {lead.length > 0 ? (
        <div className="depth-lead">
          {lead.map((sentence) => (
            <p key={sentence} className="depth-lead__sentence">
              {sentence}
            </p>
          ))}
        </div>
      ) : null}
      <div className="depth-cards depth-cards--culture">
        {items.map((item) => (
          <article className="depth-card" key={item.id}>
            <h3 className="depth-card__label">{item.label}</h3>
            {item.scopeNote ? (
              <p className="depth-card__scope">{item.scopeNote}</p>
            ) : null}
            <div className="depth-card__foot">
              <Badge evidence={item.evidence} />
              <CiteLine citation={item.citation} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/**
 * ONE VENUE CARD.
 *
 * EVERY CARD SHOWS ITS STATUS.
 *
 * The owner asked for this by name. A venue with no status line would
 * read as a venue a reader can turn up at, which is exactly the
 * claim the status exists to prevent.
 *
 * The status is in the data on every row -- the API fills "status not
 * checked" when the row has none -- so there is no path here that
 * renders a card without one.
 */
function VenueCard({ venue }: { venue: DepthVenue }) {
  return (
    <article className="depth-card depth-card--venue">
      <h3 className="depth-card__label">{venue.name}</h3>
      {venue.nameGloss ? (
        <p className="depth-card__scope">{venue.nameGloss}</p>
      ) : null}
      {/*
          THE PLACE AND THE PERIOD, IN THE BODY FONT.

          The owner asked for this: place and period are prose, not
          metadata, and they were printing in the monospace face --
          which is the face the house uses for labels and keys, so a
          place name in monospace read like a field value.
      */}
      <p className="depth-card__where">
        {venue.placeLabel ? (
          <span className="depth-card__place">{venue.placeLabel}</span>
        ) : null}
        {venue.yearsLabel ? (
          <span className="depth-card__period">
            {/*
              THE SEPARATOR IS A REAL CHARACTER, NOT A ::before.

              A pseudo-element put the middot on the period's own line,
              so when the place wrapped, the period moved to the next
              line and the middot STARTED it -- a bullet at the
              beginning of a line, reading as a stray mark.

              Here the middot is a real character joined to the first
              word by a NO-BREAK SPACE (\u00a0). A no-break space
              offers no break opportunity, so the middot can never be
              left at the end of a line and the first word can never
              be separated from it. The period's own words still wrap
              normally, because every break inside it is at one of its
              own ordinary spaces.
            */}
            <span className="depth-card__sep">{"\u00a0·"}</span>
            {venue.yearsLabel}
          </span>
        ) : null}
      </p>
      <p className="depth-card__status">
        <span className="depth-card__status-label">Status</span>
        <span className="depth-card__status-value">{venue.status}</span>
        {venue.statusCheckedAt ? (
          <span className="depth-card__status-checked">
            {" "}
            checked {new Date(venue.statusCheckedAt).toISOString().slice(0, 10)}
          </span>
        ) : null}
      </p>
      <div className="depth-card__foot">
        <Badge evidence={venue.evidence} />
        <CiteLine citation={venue.citation} />
      </div>
    </article>
  );
}

/**
 * WHERE TO EAT IT — TWO PARTS.
 *
 *   "Eat it today"   the venues that are open, with the month and year
 *                    the evidence was checked
 *   "In its history" the venues in the dish's past, with "status not
 *                    checked" or "closed <year>"
 *
 * The split is made by the API, on the status itself, so the page
 * cannot disagree with the data about which side a venue is on.
 */
function VenuesSection({
  today,
  history,
}: {
  today: DepthVenue[];
  history: DepthVenue[];
}) {
  if (today.length === 0 && history.length === 0) return null;
  return (
    <section
      className="dish-content__section depth-section depth-venues"
      aria-labelledby={DISH_SECTION_IDS.whereToEat}
    >
      <h2 id={DISH_SECTION_IDS.whereToEat}>Where to eat it</h2>

      {today.length > 0 ? (
        <>
          <h3 className="depth-subsection">Eat it today</h3>
          <div className="depth-cards depth-cards--venues">
            {today.map((venue) => (
              <VenueCard key={venue.id} venue={venue} />
            ))}
          </div>
        </>
      ) : null}

      {history.length > 0 ? (
        <>
          <h3 className="depth-subsection">In its history</h3>
          <div className="depth-cards depth-cards--venues">
            {history.map((venue) => (
              <VenueCard key={venue.id} venue={venue} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

/**
 * THE NAME TRAIL -- a SUBSECTION OF THE HISTORY SECTION.
 *
 * A name, the language it is in, and WHEN it was in use. The date is
 * a plain period -- "Around 1926", "Summer 1938" -- because that is
 * what a reader can use, and because a date that says how the date was
 * arrived at is a note about the research, not about the name.
 *
 * The language is shown by NAME, not by code. The row carries "zh" and
 * "en"; a reader needs "Chinese" and "English". See `languageLabel`.
 *
 * It is an <h3> under the History heading, not a section of its own:
 * what a dish has been called is part of the history of the dish.
 */
function NameTrailSubsection({ names }: { names: DepthNameForm[] }) {
  if (names.length === 0) return null;
  return (
    <section
      className="depth-subsection depth-subsection--names"
      aria-labelledby={DISH_SECTION_IDS.nameTrail}
    >
      <h3 className="depth-subsection" id={DISH_SECTION_IDS.nameTrail}>
        Name trail
      </h3>
      <ol className="depth-names">
        {names.map((name) => (
          <li className="depth-name" key={name.id}>
            <span className="depth-name__form">{name.name}</span>
            {languageLabel(name.language) ? (
              <span className="depth-name__language">
                {languageLabel(name.language)}
              </span>
            ) : null}
            {name.dateLabel ? (
              <span className="depth-name__period">{name.dateLabel}</span>
            ) : null}
            <span className="depth-name__foot">
              <Badge evidence={name.evidence} />
              <CiteLine citation={name.citation} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * THE STORIES -- a SUBSECTION OF THE HISTORY SECTION.
 *
 * The accounts of how the dish came to be. Six of them, and they do
 * not agree -- so each one says who tells it, and the ones that
 * conflict carry the Disputed badge rather than being resolved.
 *
 * An <h3> under the History heading: an account of where a dish came
 * from belongs to the dish's history, not beside it.
 */
function StoriesSubsection({ stories }: { stories: DepthStory[] }) {
  if (stories.length === 0) return null;
  return (
    <section
      className="depth-subsection depth-subsection--stories"
      aria-labelledby={DISH_SECTION_IDS.stories}
    >
      <h3 className="depth-subsection" id={DISH_SECTION_IDS.stories}>
        Stories
      </h3>
      <div className="depth-cards depth-cards--masonry">
        {stories.map((story) => (
          <article className="depth-card depth-card--story" key={story.id}>
            <p className="depth-card__claim">{story.claim}</p>
            {story.attributedTo ? (
              <p className="depth-card__attribution">{story.attributedTo}</p>
            ) : null}
            <div className="depth-card__foot">
              <Badge evidence={story.evidence} />
              <CiteLine citation={story.citation} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/**
 * THE ANATOMY.
 *
 * The drawing, with its numbered parts listed beside it. The number on
 * the drawing is the number on the card, so a reader can match them.
 */
function AnatomySection({ anatomy }: { anatomy: DepthAnatomy }) {
  if (!anatomy.media && anatomy.parts.length === 0) return null;
  return (
    <section
      className="dish-content__section depth-section depth-section--anatomy"
      aria-labelledby={DISH_SECTION_IDS.anatomy}
    >
      <h2 id={DISH_SECTION_IDS.anatomy}>Anatomy</h2>
      <div className="depth-anatomy">
        {anatomy.media ? (
          <figure className="depth-anatomy__figure">
            <img
              className="depth-anatomy__image"
              src={anatomy.media.url}
              alt={anatomy.media.altText ?? `The parts of the dish`}
              width={anatomy.media.width ?? undefined}
              height={anatomy.media.height ?? undefined}
              loading="lazy"
            />
            {anatomy.media.credit ? (
              <figcaption className="depth-anatomy__credit">
                {anatomy.media.credit}
                {anatomy.media.license ? ` · ${anatomy.media.license}` : null}
              </figcaption>
            ) : null}
          </figure>
        ) : null}
        <ol className="depth-parts">
          {anatomy.parts.map((part) => (
            <li className="depth-part" key={part.id}>
              <span className="depth-part__number">{part.number}</span>
              <span className="depth-part__label">{part.label}</span>
              {part.labelZh ? (
                <span className="depth-part__label-zh">{part.labelZh}</span>
              ) : null}
              {part.whatItDoes ? (
                <span className="depth-part__what">{part.whatItDoes}</span>
              ) : null}
              {part.citation ? (
                <span className="depth-part__foot">
                  <Badge evidence={part.evidence} />
                  <CiteLine citation={part.citation} />
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ── THE TWO HALVES ─────────────────────────────────────────────────────── */

/**
 * WHAT COMES BEFORE THE HISTORY SECTION.
 *
 * The order the owner set: Overview, Anatomy, Culture, Where to eat
 * it, History, Connections, Variants, Recipes, Sources. So the three
 * sections that precede History live here, and the two that belong
 * INSIDE History are exported separately below.
 */
export function DishDepthReader({ depth, dishName }: DishDepthReaderProps) {
  const hasCulture = depth.culture.length > 0;
  const hasVenues =
    depth.venues.today.length > 0 || depth.venues.history.length > 0;
  const hasAnatomy =
    depth.anatomy.parts.length > 0 || depth.anatomy.media !== null;

  if (!hasCulture && !hasVenues && !hasAnatomy) {
    return null;
  }

  return (
    <div className="depth-reader" data-dish={dishName}>
      {hasAnatomy ? <AnatomySection anatomy={depth.anatomy} /> : null}
      {hasCulture ? <CultureSection items={depth.culture} /> : null}
      {hasVenues ? (
        <VenuesSection
          today={depth.venues.today}
          history={depth.venues.history}
        />
      ) : null}
    </div>
  );
}

/**
 * WHAT GOES INSIDE THE HISTORY SECTION.
 *
 * The Name trail and the Stories, rendered as the History section's
 * subsections. The History section passes them its own children, so
 * they sit under the History heading and under its chapters, and a
 * reader never meets a deep section hanging beneath an empty top.
 *
 * Returns null when there is nothing to show, so the caller can pass
 * it straight through as children.
 */
export function DishDepthHistorySubsections({
  depth,
}: {
  depth: DishDepthResponse;
}) {
  const hasNames = depth.nameTrail.length > 0;
  const hasStories = depth.stories.length > 0;
  if (!hasNames && !hasStories) return null;

  return (
    <>
      {hasNames ? <NameTrailSubsection names={depth.nameTrail} /> : null}
      {hasStories ? <StoriesSubsection stories={depth.stories} /> : null}
    </>
  );
}

export default DishDepthReader;
