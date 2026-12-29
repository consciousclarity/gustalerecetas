/** The admin's list of wanted dishes: its shape and its plain-text form. */

export interface DemandRow {
  term: string;
  searches: number;
  requests: number;
  days: number;
  lastDay: string;
  locales: string[];
  outcome: "good" | "weak" | "none";
  dishSlug: string | null;
  dishStatus: string | null;
}

/** What the reader got, in words. */
export function outcomeText(row: DemandRow): string {
  if (row.dishSlug && row.dishStatus === "published") {
    // Not found on that day, published since.
    return row.outcome === "good" ? "Found it" : "We have it now";
  }
  if (row.dishSlug) return "A draft exists";
  if (row.outcome === "good") return "Found something that fits";
  return row.outcome === "weak" ? "Only similar names" : "Nothing";
}

/** One line per word, ready to paste into the research queue. */
export function demandAsText(rows: readonly DemandRow[]): string {
  return rows
    .map((r) => {
      const known = r.dishSlug ? `, ${r.dishStatus}: ${r.dishSlug}` : "";
      return `${r.term} (asked ${r.requests}, searched ${r.searches}, ${r.locales.join("/")}${known})`;
    })
    .join("\n");
}
