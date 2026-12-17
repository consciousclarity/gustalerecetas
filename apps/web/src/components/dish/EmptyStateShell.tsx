/**
 * EmptyState — the only empty pattern on the site (docs/design/
 * COMPONENTS.md).
 *
 * WHAT IT IS
 * ----------
 *
 * One sentence, an optional gap line, and an optional "Add it →" link.
 * The WORDS come from the caller: DISH-PAGE.md §5 lists the verbatim
 * empty line for every dish section, and those lines live in
 * `lib/dishStrings.ts` as interface strings.
 *
 * A FAILED FETCH IS NOT EMPTY
 * ----------------------------
 *
 * `failed` says so in its own words: "‹Section› couldn't be loaded for
 * this version of the page." An empty section and a section that could
 * not load are different things to a reader -- one says the site does
 * not have it, the other says the site could not show it -- and
 * collapsing them would turn a transient failure into a permanent
 * statement about the record.
 */
export interface EmptyStateProps {
  /** The empty line. */
  text?: string;
  /** The gap line: what is not known yet. */
  gap?: string;
  /** The "Add it →" link's target. */
  addHref?: string;
  /** The "Add it →" link's words. */
  addLabel?: string;
  /** The name of the section that could not be loaded. */
  failed?: string;
}

export default function EmptyStateShell({
  text,
  gap,
  addHref,
  addLabel = "Add it →",
  failed,
}: EmptyStateProps) {
  return (
    <div className="dp-empty" role={failed ? "status" : undefined}>
      {failed ? (
        <p className="dp-empty__text">
          {failed} couldn't be loaded for this version of the page.
        </p>
      ) : (
        <p className="dp-empty__text">
          {text}
          {addHref && (
            <>
              {" "}
              <a className="dp-empty__add" href={addHref}>
                {addLabel}
              </a>
            </>
          )}
        </p>
      )}
      {!failed && gap && <p className="dp-empty__gap">{gap}</p>}
    </div>
  );
}
