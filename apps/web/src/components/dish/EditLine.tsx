/**
 * The EDIT LINE (docs/design/DISH-PAGE.md §4.11).
 *
 * §4.11: "Edit line (mono 12 px `--sub`, full width): "Edited by
 * Alejandro · ‹n› edits · last updated ‹YYYY-MM-DD›" and "Suggest a
 * correction or a source →". Below 600 px the date wraps to its own
 * line."
 *
 * WHY IT IS ABOVE THE SOURCES
 * ---------------------------
 *
 * Because that is where the reader is when they ask "can I trust
 * this?". They have just read the claims and they are about to look
 * for what backs them -- and the line that says who last touched the
 * page belongs in that moment, not in the footer where nobody looks.
 *
 * NO EDITS, NO COUNT
 * -----------------
 *
 * "Edited by Alejandro · 0 edits" contradicts itself. A page nobody has
 * edited says who curated it. The count appears from the first edit on.
 *
 * WHAT IT MAY SAY
 * ---------------
 *
 * The editor's name, the edit count and the date -- and ONLY those.
 * A line that said "Edited by an unknown editor" would be a false
 * claim, and an entry that has never been edited is not "edited by"
 * anyone. So a missing part is OMITTED, not guessed.
 *
 * THE DATE WRAPS BELOW 600 px
 * ---------------------------
 *
 * On a phone the whole line does not fit, and a date cut in half is
 * worse than a date on its own line. So below 600 px the date wraps
 * out, and the line reads as two lines: who and how many, then when.
 */
export interface EditLineProps {
  /** Who last touched the page. */
  editedBy: string | null;
  /** How many edits it has had. */
  editCount: number | null;
  /** The date, already formatted. */
  updatedOn: string | null;
  /** The suggestion link's text. */
  suggestText: string;
  /** The suggestion link's href. */
  suggestHref: string;
}

export default function EditLine({
  editedBy,
  editCount,
  updatedOn,
  suggestText,
  suggestHref,
}: EditLineProps) {
  const edits = editCount !== null && editCount >= 1 ? editCount : null;
  const hasAny = Boolean(editedBy) || edits !== null || Boolean(updatedOn);

  return (
    <p className="dp-edit-line">
      {hasAny ? (
        <span className="dp-edit-line__facts">
          {editedBy ? (
            <span className="dp-edit-line__editor">
              {edits === null ? "Curated by" : "Edited by"} {editedBy}
            </span>
          ) : null}
          {editedBy && edits !== null ? (
            <span className="dp-edit-line__sep" aria-hidden="true">
              {" · "}
            </span>
          ) : null}
          {edits !== null ? (
            <span className="dp-edit-line__count">
              {edits} {edits === 1 ? "edit" : "edits"}
            </span>
          ) : null}
          {(editedBy || edits !== null) && updatedOn ? (
            <span className="dp-edit-line__sep" aria-hidden="true">
              {" · "}
            </span>
          ) : null}
          {updatedOn ? (
            <span className="dp-edit-line__date">last updated {updatedOn}</span>
          ) : null}
        </span>
      ) : null}

      {/*
          THE SUGGESTION.

          It is ALWAYS there, whether or not the page has been edited.
          A page nobody has edited yet is exactly the page that most
          needs someone to suggest something.
      */}
      <a className="dp-edit-line__suggest" href={suggestHref}>
        {suggestText}
      </a>
    </p>
  );
}
