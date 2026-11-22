/**
 * THE ATLAS FILTER RAIL — the left column of the atlas.
 *
 * WHAT IT IS
 * ----------
 *
 * The mockup shows a rail headed "Find a place or dish" with:
 *
 *   - a text input;
 *   - three dropdowns;
 *   - a "Show on map" group of checkboxes;
 *   - a "Reset filters" link.
 *
 * THE THREE DROPDOWNS
 * -------------------
 *
 * The mockup labels them "Family", "Ingredient" and "Period". Two of
 * those three are not dropdowns the data can support, and shipping a
 * dropdown that filters nothing is worse than not shipping it:
 *
 *   FAMILY     92 of the 121 dishes on the map carry one. Real.
 *   TECHNIQUE  117 of the 121 carry one. This is the mockup's
 *              "Ingredient" slot, filled with the dish's technique —
 *              what it is made WITH, which is what the ingredient
 *              dropdown was reaching for.
 *   COURSE     116 of the 121 carry one. This is the mockup's
 *              "Period" slot, filled with the dish's course. There
 *              is no period vocabulary: a dish carries an origin DATE
 *              RANGE, and only 8 published dishes have one.
 *
 * The options come from the API's `facets` map, so the rail offers
 * exactly the values that are in use — a facet no dish carries is not
 * offered at all.
 *
 * THE CHECKBOXES ARE THE CONNECTION KINDS
 * ----------------------------------------
 *
 * The mockup's checkboxes are "Associated places", "Documented
 * influence", "Resemblance", "Only claims with a source". The first
 * three are the three groups of the relationship grammar, in the
 * mockup's own words:
 *
 *   Associated places    → migration
 *   Documented influence → descent
 *   Resemblance          → likeness
 *
 * The map draws connections by KIND, so the rail's checkboxes are the
 * kind filter, labelled in the reader's language rather than the
 * grammar's.
 *
 * `family` IS NOT ONE OF THEM.
 *
 * The blueprint says "Stop drawing relation type `family`", and on the
 * live data `family` is 47 of the 82 connections — nearly three fifths
 * of every edge. It is not on the rail as a checkbox, but a reader who
 * wants it can still ask for it: the kind filter is carried in the
 * URL, so `?kinds=family` works.
 */

import type { FacetOption, MapDish } from "../lib/api";
import { drawingGroupsForKind } from "../lib/atlas-connection-kinds";
import type { AtlasFilterState } from "../lib/atlas-filters";
import type { PublicRelationshipKind } from "../lib/public-relationship";

export interface AtlasFiltersProps {
  filters: AtlasFilterState;
  /** The dishes that survived the query — used for the counts. */
  dishes: MapDish[];
  /** The dropdown vocabulary, from the API. */
  facets: {
    family: FacetOption[];
    technique: FacetOption[];
    course: FacetOption[];
  };
  /** How many connections the current filter leaves on the map. */
  connectionCount: number;
  onChange: (patch: Partial<AtlasFilterState>) => void;
  /**
   * Switch a connection KIND on or off.
   *
   * The kind is a PUBLIC kind — the same three the legend teaches.
   * The island maps it to the drawing groups it covers, so one
   * checkbox switches every group the kind is made of.
   */
  onToggleKind: (kind: PublicRelationshipKind) => void;
  onReset: () => void;
  /** Set when the connections could not be loaded. */
  connectionError: string | null;
}

/**
 * The rail's checkbox for each connection kind.
 *
 * These are the SAME THREE kinds the map's legend teaches and the same
 * three the home page teaches — Associated with, Resembles, Influenced
 * — because a reader who has read one key must not meet a second
 * vocabulary on the same page.
 *
 * The rail used to offer the mockup's four words — "Associated
 * places", "Documented influence", "Resemblance" — which mapped to
 * the drawing groups, and the map's legend taught four others. Two
 * vocabularies for one set of edges is a reader trap.
 *
 * The rail's checkbox is now a PUBLIC kind, and the map owns the
 * mapping from a public kind to the drawing groups it covers. So one
 * checkbox here switches every group the kind is made of, and the
 * checkbox's state always matches what the map is drawing.
 */
const KIND_CHECKBOXES: {
  kind: PublicRelationshipKind;
  label: string;
  hint: string;
  /**
   * Whether the atlas's map draws this kind.
   *
   * "Associated with" is the family's public name, and the atlas does
   * NOT draw family edges: the blueprint dropped them, and the map's
   * filter refuses to draw them whatever the URL asks for.
   *
   * So the checkbox is shown — a reader may still want to know the
   * connection exists — but it says so, rather than offering a switch
   * that silently does nothing.
   */
  drawn: boolean;
}[] = [
  {
    kind: "associated",
    label: "Associated with",
    hint: "Two dishes are part of food life together — the same tradition or the same food world. The atlas does not draw these as lines.",
    drawn: false,
  },
  {
    kind: "resembles",
    label: "Resembles",
    hint: "Two dishes look or taste alike — same form, technique, serving or ingredient.",
    drawn: true,
  },
  {
    kind: "influenced",
    label: "Influenced",
    hint: "One dish influenced the other. The direction is part of the claim.",
    drawn: true,
  },
];

/**
 * One dropdown.
 *
 * The option's COUNT is how many of the map's dishes carry it — so a
 * reader can see, before choosing, how much the filter would leave.
 */
function FacetSelect({
  id,
  label,
  hint,
  options,
  value,
  dishes,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  options: FacetOption[];
  value: string;
  dishes: MapDish[];
  onChange: (value: string) => void;
}) {
  // The count of the dishes carrying each option. Recomputed from the
  // dishes the map is showing, so the number matches what the reader
  // sees rather than what the database once held.
  const counts = new Map<string, number>();
  for (const d of dishes) {
    const facets = d.facets;
    if (!facets) continue;
    const slug = options.find((o) =>
      (facets as unknown as Record<string, string[]>)[id]?.includes(o.value),
    )?.value;
    if (slug) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }

  return (
    <div className="atlas-filters__field">
      <label className="atlas-filters__label" htmlFor={id} title={hint}>
        {label}
      </label>
      <select
        id={id}
        className="atlas-filters__select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Any {label.toLowerCase()}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
            {counts.get(o.value) ? ` (${counts.get(o.value)})` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

export function AtlasFilters({
  filters,
  dishes,
  facets,
  connectionCount,
  onChange,
  onToggleKind,
  onReset,
  connectionError,
}: AtlasFiltersProps) {
  const isDirty =
    filters.q !== "" ||
    filters.family !== "" ||
    filters.technique !== "" ||
    filters.course !== "";

  return (
    <div className="atlas-filters">
      <h2 className="atlas-filters__title">Find a place or dish</h2>

      <div className="atlas-filters__field">
        <label className="atlas-filters__label" htmlFor="atlas-q">
          Search
        </label>
        <input
          id="atlas-q"
          type="search"
          className="atlas-filters__input"
          placeholder="A place or a dish"
          value={filters.q}
          onChange={(e) => onChange({ q: e.target.value })}
        />
      </div>

      <FacetSelect
        id="family"
        label="Family"
        hint="The dish's food family — the group of dishes it belongs to."
        options={facets.family}
        value={filters.family}
        dishes={dishes}
        onChange={(v) => onChange({ family: v })}
      />

      <FacetSelect
        id="technique"
        label="Technique"
        hint="What the dish is made with — fried, grilled, steamed, fermented."
        options={facets.technique}
        value={filters.technique}
        dishes={dishes}
        onChange={(v) => onChange({ technique: v })}
      />

      <FacetSelect
        id="course"
        label="Course"
        hint="Where the dish sits in a meal — starter, main, dessert, snack."
        options={facets.course}
        value={filters.course}
        dishes={dishes}
        onChange={(v) => onChange({ course: v })}
      />

      <fieldset className="atlas-filters__group">
        <legend className="atlas-filters__legend">Show on map</legend>

        {KIND_CHECKBOXES.map(({ kind, label, hint, drawn }) => {
          const id = `atlas-kind-${kind}`;
          // The filter's `kinds` set holds the DRAWING groups; the
          // checkbox is a PUBLIC kind. A kind is on when at least one
          // of the groups it covers is on — which is exactly what the
          // legend's "is this kind on" test does, so the rail and the
          // legend can never disagree.
          const groups = drawingGroupsForKind(kind);
          const on = groups.length
            ? groups.some((g) => filters.kinds.has(g))
            : false;
          return (
            <div className="atlas-filters__check" key={kind}>
              <input
                id={id}
                type="checkbox"
                checked={on}
                onChange={() => onToggleKind(kind)}
              />
              <label htmlFor={id} title={hint}>
                {label}
                {!drawn && (
                  <span className="atlas-filters__notdrawn">
                    {" "}
                    (not drawn as lines)
                  </span>
                )}
              </label>
            </div>
          );
        })}

        <p className="atlas-filters__count">
          {connectionError
            ? "The connections could not be loaded."
            : `${connectionCount} connection${connectionCount === 1 ? "" : "s"} on the map`}
        </p>
      </fieldset>

      {/* ── Only claims with a source ──────────────────────────────────
       *
       * A connection without a source is an editor's assertion that has
       * no published evidence behind it yet. That is a normal state, not
       * a wrong one, so the switch is OFF by default: the atlas shows
       * everything it has, and the reader narrows it.
       *
       * WHAT "WITH A SOURCE" ACTUALLY MEANS — READ THIS BEFORE TRUSTING
       * THE LABEL
       *
       * The relation table cannot carry a source. It has no source
       * column, and a claim cannot be attached to a relation either:
       * `statements.subject_type` is CHECK-constrained to dish, place
       * and recipe, so a relation is not a thing a citation can point
       * at.
       *
       * So the API answers "does a source back this connection?" by
       * looking at the two DISHES the connection joins: a connection
       * counts as sourced when at least one of its two dishes has
       * published evidence — a cited claim, or a journey chapter that
       * names a source.
       *
       * That is NOT the same as a source stating THIS transmission. On
       * the live data 11 of the 12 sourced connections have the source
       * on ONE side only. The source backs the dish; the link between
       * the two dishes is still the site's own assertion.
       *
       * So the label says "with a source", not "evidenced". The hint
       * says which dish the source is on, so a reader who wants the
       * difference can get it — and a reader who does not is not told
       * something the data does not support.
       */}
      <fieldset className="atlas-filters__group">
        <legend className="atlas-filters__legend">Evidence</legend>

        <div className="atlas-filters__check">
          <input
            id="atlas-source-only"
            type="checkbox"
            checked={filters.sourceOnly}
            onChange={(e) => onChange({ sourceOnly: e.target.checked })}
          />
          <label
            htmlFor="atlas-source-only"
            title="Show only the connections where at least one of the two dishes has a published source behind it. The source backs the dish, not necessarily the link between the two."
          >
            Only claims with a source
          </label>
        </div>

        <p className="atlas-filters__hint">
          Shows the connections where at least one of the two dishes has a
          published source. The source backs the dish — it does not necessarily
          state the link between them.
        </p>
      </fieldset>

      {/* The reset is ALWAYS visible.
       *
       * It used to appear only once a filter was set, which meant a
       * reader who wanted to start over had to find a hidden control.
       * A reset you cannot see is a reset you do not use. It is
       * disabled when there is nothing to reset, so it never looks
       * broken — it looks ready.
       */}
      <button
        type="button"
        className="atlas-filters__reset"
        onClick={onReset}
        disabled={!isDirty}
      >
        Reset filters
      </button>
    </div>
  );
}
