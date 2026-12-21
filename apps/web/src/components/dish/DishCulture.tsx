/**
 * DISHCULTURE — the Culture section (DISH-PAGE.md §4.3).
 *
 *     Published when ≥ 2 items and ≥ 1 from a source in the dish's own
 *     language (`publishable`).
 *     Grid `repeat(auto-fill, minmax(22rem,1fr))`; one column below
 *     900 px. Item order: occasion, serving, at the table, who makes
 *     it, meaning, the name, community account.
 *     **Item:** 1px ink top rule · meta row `‹KIND› · ‹place› ·
 *     ‹period›` · label (≤ 40 words) · scope note (`--sub`) · footer:
 *     evidence label, evidence-kind tag, source "‹Author›, ‹Title›
 *     (‹year›), ‹locator›".
 *     **Community account:** full width, 2px accent rule on the
 *     inline-start side, Instrument Serif italic 24 px, no quotation
 *     marks (it is a paraphrase), then "— ‹attributed to›, ‹source›".
 *     Phone: show the first 2 items and the community account, then
 *     "All ‹n› culture records →".
 *
 * WHY A NEW COMPONENT, AND NOT THE EXISTING ONE.
 *
 * `DishDepthReader.tsx` already renders a Culture section, and it is
 * the right DATA. But it renders it in the old way: boxed cards on a
 * `--card` ground, a two-column grid, a `depth-lead` of sentences
 * above them.
 *
 * §4.3 asks for something else: the items are NOT boxes. COMPONENTS.md
 * says so in one line -- "ListItem (claims): Not boxed: 1px top rule
 * (`--ink` for culture items, `--line-strong` for venues), then the
 * content." A culture item is a CLAIM, and a claim on this site is
 * read as a claim: a rule above it, the claim, and its evidence under
 * it. A card around it says "this is a thing with a boundary", which
 * is a different claim.
 *
 * So this component renders the SAME rows in the design lane's shape.
 * It is not a fork of the data: it takes the same `DepthCultureItem[]`.
 *
 * THE ORDER IS FIXED, AND IT IS THE SPEC'S.
 *
 * occasion, serving, at the table, who makes it, meaning, the name,
 * community account. `CULTURE_KIND_ORDER` below is that order, and
 * an item whose kind is not in the list comes LAST rather than being
 * dropped: an unknown kind is still a record, and dropping it would
 * lose a claim without saying so.
 */
import type { DepthCitation, DepthCultureItem } from "../../lib/dishDepth";
import { Badge, Citation } from "../depthCitation";

/*
   THE ORDER, AND THE UNKNOWN KIND.

   The seven kinds in the spec's order. A row whose kind is not one of
   these is a row the spec does not name -- and it goes LAST, not
   away. Dropping it would remove a claim from the page without a
   word about it; putting it last says "this one is outside the
   usual order", which is true and is not a claim about the dish.
*/
const CULTURE_KIND_ORDER = [
  "occasion",
  "serving",
  "at the table",
  "who makes it",
  "meaning",
  "the name",
] as const;

/** The community account is not a kind -- it is a shape. */
const COMMUNITY_KIND = "community";

function kindRank(item: DepthCultureItem): number {
  const kind = (item.kind ?? "").trim().toLowerCase();
  const index = (CULTURE_KIND_ORDER as readonly string[]).indexOf(kind);
  if (index >= 0) return index;
  if (kind === COMMUNITY_KIND) return CULTURE_KIND_ORDER.length;
  return CULTURE_KIND_ORDER.length + 1;
}

export interface DishCultureProps {
  /** The culture rows, in any order. This component sorts them. */
  items: DepthCultureItem[];
  /** The dish's name, for the "All ‹n› culture records" link. */
  dishName?: string;
  /** Where "All ‹n› culture records →" goes. */
  allHref?: string;
}

/*
   THE META ROW.

   `‹KIND› · ‹place› · ‹period›` -- the parts that exist, joined with
   " · ". A missing place is not an empty segment: it is ABSENT, so
   the row reads "Eating · Edo period" and never "Eating ·  · Edo
   period", which is what joining three strings with a separator
   would give.

   The kind is CAPS in mono, per COMPONENTS.md's kicker/meta-row
   pattern: mono, `--fs-meta`, caps, `--tracking-caps`, `--sub`.
*/
function MetaRow({ item }: { item: DepthCultureItem }) {
  const parts: string[] = [];
  const kind = (item.kind ?? "").trim();
  if (kind) parts.push(kind);
  if (item.placeLabel) parts.push(item.placeLabel);
  if (item.periodLabel) parts.push(item.periodLabel);
  if (parts.length === 0) return null;
  return (
    <p className="dp-culture__meta">
      {parts.map((part, i) => (
        <span key={`${part}-${i}`}>
          {i > 0 ? " · " : ""}
          {part}
        </span>
      ))}
    </p>
  );
}

/*
   THE ITEM.

   A rule above it (1px, `--ink` -- the culture rule is the INK one,
   not the venue's `--line-strong`, because a culture item is a claim
   and a claim carries weight), then the meta, then the label, then the
   scope note, then the foot.

   THE SCOPE NOTE IS THE LINE UNDER THE CLAIM, not a footnote. It says
   what the row does NOT establish, and it is `--sub` so it reads as
   the qualifier it is.
*/
function CultureItem({ item }: { item: DepthCultureItem }) {
  const isCommunity = (item.kind ?? "").trim().toLowerCase() === COMMUNITY_KIND;
  return (
    <article
      className={`dp-culture__item${isCommunity ? " dp-culture__item--community" : ""}`}
    >
      <MetaRow item={item} />
      <p className="dp-culture__label">{item.label}</p>
      {/*
          THE ATTRIBUTION.

          §4.3: the community account ends "— ‹attributed to›, ‹source›".

          The account is ONE person's telling. A paraphrase of it with
          no name on it is an unattributed claim, and an unattributed
          claim is the thing this whole section exists to avoid.

          So the account carries WHO TELLS IT, and the source line
          below carries where it is recorded. The em dash is the
          spec's: it sets the attribution off from the account.

          AND IT IS ONLY ON THE COMMUNITY ACCOUNT.

          The other rows are about the dish; they are not somebody's
          telling of it, and they have no teller to name.
      */}
      {isCommunity && item.attributedTo ? (
        <p className="dp-culture__attribution">— {item.attributedTo}</p>
      ) : null}
      {item.scopeNote ? (
        <p className="dp-culture__scope">{item.scopeNote}</p>
      ) : null}
      <div className="dp-culture__foot">
        <Badge evidence={item.evidence} />
        <CiteLine citation={item.citation} />
      </div>
    </article>
  );
}

/*
   THE SOURCE.

   "‹Author›, ‹Title› (‹year›), ‹locator›" -- the spec's shape. The
   existing `Citation` component prints the publisher and the title,
   and it links to the source, which is what a source line must do.

   The community account's "— ‹attributed to›, ‹source›" is the same
   citation with the attribution in front of it, and it is rendered
   as its own line so the account's PARAPHRASE (no quotation marks --
   it is not a quote) is not confused with the source it rests on.
*/
function CiteLine({ citation }: { citation: DepthCitation | null }) {
  if (!citation) return null;
  return (
    <p className="dp-culture__source">
      <Citation citation={citation} />
    </p>
  );
}

export function DishCulture({ items, allHref }: DishCultureProps) {
  if (items.length === 0) return null;

  const sorted = [...items].sort((a, b) => kindRank(a) - kindRank(b));
  const community = sorted.filter(
    (item) => (item.kind ?? "").trim().toLowerCase() === COMMUNITY_KIND,
  );
  const ordinary = sorted.filter(
    (item) => (item.kind ?? "").trim().toLowerCase() !== COMMUNITY_KIND,
  );

  /*
     THE PHONE CUT.

     "Phone: show the first 2 items and the community account, then
     'All ‹n› culture records →'."

     The cut is CSS, not JavaScript: the items are all in the DOM and
     the first two are shown, with the REST hidden below 900 px. The
     link is always there, so a reader on a phone can reach the rest
     -- and a reader with JavaScript off is not left with a section
     that stops at two items with no way onward.

     The count in the link is the TOTAL, not the number hidden. "All 7
     culture records" is what the reader is being offered; "5 more" is
     a number about the page rather than about the offer.
  */
  const total = sorted.length;

  /*
     THE GRID IS THE SECTION'S GRID.

     The items, the community account and the "All n culture records"
     link are all children of ONE grid, so the community account can
     span the whole width with `grid-column: 1 / -1`.

     The ITEMS are a list, though -- an `<ol>`, because the order is
     the spec's and a list says so. So the `<ol>` is the grid's first
     child and it is the grid item that holds the columns, and the
     community account is the grid's second child.

     That means the grid lives on the `<ol>`'s parent AND the `<ol>`
     itself is a grid. So the `<ol>` carries `display: contents`,
     which makes ITS children the grid's children -- and the items
     then become the grid's cells directly.

     `display: contents` on a list is the right tool here: the list
     keeps its semantics for a screen reader (it is still a list of
     the section's items, in order) while its cells become the grid's
     cells. The one thing to remember is that `display: contents`
     removes the `<ol>`'s own box, so anything styled on the `<ol>`
     itself has to move to the grid.
  */
  return (
    <div className="dp-culture">
      <figure className="dp-culture__spot" aria-hidden="true">
        <img
          className="dp-culture__spot-img"
          src="/assets/spot-culture.webp"
          alt=""
          width="360"
          height="270"
          loading="lazy"
          decoding="async"
        />
      </figure>

      <ol className="dp-culture__list">
        {ordinary.map((item) => (
          <li key={item.id} className="dp-culture__cell">
            <CultureItem item={item} />
          </li>
        ))}
      </ol>

      {community.length > 0 ? (
        <div className="dp-culture__community">
          {community.map((item) => (
            <CultureItem key={item.id} item={item} />
          ))}
        </div>
      ) : null}

      {allHref ? (
        <p className="dp-culture__more">
          <a className="dp-culture__more-link" href={allHref}>
            All {total} culture records →
          </a>
        </p>
      ) : null}
    </div>
  );
}

export default DishCulture;
