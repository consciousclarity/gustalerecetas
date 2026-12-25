/**
 * ONE ROW PER REGIONAL FORM.
 *
 * The record splits a regional form across tables: a divergence variant, two
 * or three "regional style" notes, a "cooking technique" note about the same
 * broth, a culture item about the same bowl. The page printed all of them, in
 * three blocks under one repeated heading.
 *
 * Here every note about a place folds into that place's row. A note that
 * only repeats what the row already says is dropped; one that adds something
 * is kept in the row, once.
 */
import type {
  DepthCitation,
  DepthCultureItem,
  DepthEvidence,
  DepthPracticeNote,
} from "../dishDepth.ts";
import { countryNames } from "./countryStatus.ts";
import { coverage, keywords } from "./facts.ts";

export interface MatrixCitation {
  citation: DepthCitation;
  evidence: DepthEvidence;
}

export interface MatrixRow {
  key: string;
  name: string;
  nameLocal: string | null;
  place: string | null;
  /** What sets this form apart. One statement. */
  differs: string | null;
  /** Facts the notes add that `differs` does not carry. */
  additions: string[];
  base: string | null;
  carries: string | null;
  palate: string | null;
  href: string | null;
  evidence: DepthEvidence | null;
  /** Recorded details with no column, behind a disclosure. Nothing is lost. */
  more: { label: string; text: string }[];
  /** The sources scoped to THIS form. */
  citations: MatrixCitation[];
}

export interface VariantInput {
  id: string;
  label: string;
  labelLocal: string | null;
  country: string | null;
  region: string | null;
  whatChanges: string | null;
  howAchieved: string | null;
  whatIsPerceived: string | null;
  targetDishSlug: string | null;
  evidence: string;
  axes: Record<string, string | null | undefined>;
  /** The document this form rests on, when the API sends it. */
  citation?: DepthCitation | null;
}

export interface MatrixInput {
  dishName: string;
  countryName: string | null;
  isoCode: string | null;
  variants: readonly VariantInput[];
  notes: readonly DepthPracticeNote[];
  culture: readonly DepthCultureItem[];
}

export interface MatrixResult {
  rows: MatrixRow[];
  /** Notes about how the dish is made everywhere. */
  shared: DepthPracticeNote[];
  /** `component_link` notes, and `component_dish` ones not about a region. */
  components: DepthPracticeNote[];
  /** Culture items a row now owns. */
  ownedCulture: Set<string>;
}

/** Dimensions that name a form of the dish, not a region. */
const FORM_DIMENSIONS: Record<string, string> = {
  related_use: "Related form",
  modern_adaptation: "Modern form",
};

const GENERIC = new Set(
  (
    "high upper lower middle inner outer north northern south southern east eastern west western central region regional state city province country coast island " +
    "peninsula style house old new san the and santa festival market christmas eve ministry museum street restaurant hotel chef unesco " +
    "monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december"
  ).split(" "),
);

/** The proper nouns of a text: capitalised words that do not open a sentence. */
export function properNouns(
  text: string,
  dishName: string,
  countryName: string | null,
): string[] {
  const dish = new Set(dishName.toLowerCase().split(/\s+/));
  // "Poland" and "Polish", "Thailand" and "Thai": the whole dish, not a region.
  const country = countryName?.toLowerCase().slice(0, 3) ?? "";
  const out: string[] = [];
  for (const m of text.matchAll(/\p{Lu}[\p{L}\p{M}]{2,}/gu)) {
    const word = m[0].toLowerCase();
    const before = text.slice(0, m.index).trimEnd();
    const possessive = /^['’]s/.test(text.slice((m.index ?? 0) + m[0].length));
    const opens = before === "" || /[.!?:—]$/.test(before);
    if (opens && !possessive) continue;
    if (dish.has(word) || GENERIC.has(word)) continue;
    if (country && word.startsWith(country)) continue;
    if (!out.includes(word)) out.push(word);
  }
  return out;
}

/**
 * The words that identify a row's place, and no other row's.
 *
 * A region that joins two places ("Singapore & Johor") owns the first. The
 * second gets a row of its own when the notes describe it: Johor's fish
 * broth is not a detail of Singapore's coconut one.
 */
function placeWords(
  v: VariantInput,
  all: readonly VariantInput[],
  dishName: string,
) {
  const words = (x: VariantInput) => {
    const [first = "", ...joined] = (x.region ?? "").split(
      /\s*(?:&|\/|\band\b)\s*/,
    );
    const mine = keywords(
      `${first} ${x.label} ${x.labelLocal ?? ""} ${x.country ?? ""}`,
      new Set([...dishName.toLowerCase().split(/\s+/), ...GENERIC]),
    );
    for (const w of keywords(joined.join(" "))) mine.delete(w);
    return mine;
  };
  const mine = words(v);
  for (const other of all) {
    if (other.id === v.id) continue;
    for (const w of words(other)) mine.delete(w);
  }
  return mine;
}

const hits = (text: string, words: ReadonlySet<string>) =>
  [...keywords(text)].filter((w) => words.has(w)).length;

const noteText = (n: DepthPracticeNote) =>
  [n.whatChanges, n.howAchieved, n.whatIsPerceived].filter(Boolean).join(" ");

const rowText = (r: MatrixRow) =>
  [
    r.name,
    r.nameLocal,
    r.place,
    r.differs,
    r.base,
    r.carries,
    ...r.more.map((m) => m.text),
    r.palate,
    ...r.additions,
  ]
    .filter(Boolean)
    .join(" ");

function asEvidence(value: string | null | undefined): DepthEvidence | null {
  return value === "documented" ||
    value === "likely" ||
    value === "disputed" ||
    value === "unverified"
    ? value
    : null;
}

/** Words that describe without adding a fact. */
export const WEAK: ReadonlySet<string> = new Set(
  "taste get tangy sour sweet broth soup version thick thicker thin fresh local traditional variant name dish asam assam serve served noodle juice paste rice".split(
    " ",
  ),
);

/**
 * Fold a statement into a row, unless the row already says it.
 *
 * "Penang assam laksa gets its tangy taste from tamarind" adds nothing to a
 * row that opens "sour-spicy mackerel and tamarind broth". A statement earns
 * its line with three words the row does not have. With one or two it goes
 * behind the disclosure: a small difference is still a recorded fact.
 */
function fold(row: MatrixRow, text: string | null, extra = "") {
  if (!text?.trim()) return false;
  const known = keywords(`${rowText(row)} ${extra}`);
  const added = [...keywords(text, WEAK)].filter((w) => !known.has(w));
  if (added.length === 0 || coverage(text, rowText(row)) >= 0.9) return false;
  if (added.length >= 3 && row.additions.length < 2)
    row.additions.push(text.trim());
  else row.more.push({ label: "Also recorded", text: text.trim() });
  return true;
}

/** The axes the table has no column for. */
const DETAILS: ReadonlyArray<[string, string]> = [
  ["cooking_method", "Method"],
  ["structure_assembly", "Put together"],
  ["fat_sweetener_acid", "Fat, acid and sweetness"],
];

function detailsOf(v: VariantInput): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  for (const [axis, label] of DETAILS) {
    const text = v.axes[axis]?.trim();
    if (text) out.push({ label, text });
  }
  const how = v.howAchieved?.trim();
  if (how) out.push({ label: "How it is made", text: how });
  return out;
}

export function buildVariantMatrix(input: MatrixInput): MatrixResult {
  const words = new Map<string, Set<string>>();
  const how = new Map(input.variants.map((v) => [v.id, v.howAchieved ?? ""]));
  const rows: MatrixRow[] = input.variants.map((v) => {
    words.set(v.id, placeWords(v, input.variants, input.dishName));
    const place =
      [v.region, v.country]
        .filter((p, i, a) => p && a.indexOf(p) === i)
        .join(" · ") || null;
    return {
      key: v.id,
      name: v.label.trim() || place || "",
      nameLocal: v.labelLocal && v.labelLocal !== v.label ? v.labelLocal : null,
      place,
      differs: v.whatChanges,
      additions: [],
      base: v.axes.base_thickener ?? null,
      carries: v.axes.protein_grain_nut ?? null,
      palate: v.whatIsPerceived,
      href: v.targetDishSlug ? `/dishes/${v.targetDishSlug}/` : null,
      evidence: asEvidence(v.evidence),
      more: detailsOf(v),
      citations: v.citation
        ? [
            {
              citation: v.citation,
              evidence: asEvidence(v.evidence) ?? "unverified",
            },
          ]
        : [],
    };
  });

  /** The row a text is about. The label counts double. */
  const rowFor = (label: string, text: string): MatrixRow | null => {
    let best: MatrixRow | null = null;
    let score = 0;
    let tie = false;
    for (const row of rows) {
      const w = words.get(row.key) ?? new Set<string>();
      const s = 2 * hits(label, w) + hits(text, w);
      if (s > score) {
        best = row;
        score = s;
        tie = false;
      } else if (s === score && s > 0) tie = true;
    }
    return tie ? null : best;
  };

  const foldedRows = new Set<string>();

  /** All three texts of a note, and its source when any of them is kept. */
  const foldNote = (row: MatrixRow, note: DepthPracticeNote) => {
    const known = how.get(row.key);
    const kept = [note.whatChanges, note.howAchieved, note.whatIsPerceived]
      .map((text) => fold(row, text, known))
      .some(Boolean);
    if (kept) {
      foldedRows.add(row.key);
      if (note.citation)
        row.citations.push({
          citation: note.citation,
          evidence: note.evidence ?? "unverified",
        });
    }
  };

  const shared: DepthPracticeNote[] = [];
  // A link to a related dish or a part of this one is its own kind of note.
  const components: DepthPracticeNote[] = input.notes.filter(
    (n) => n.kind === "component_link" && n.whatChanges?.trim(),
  );

  const preparations = input.notes
    .filter(
      (n) => n.kind === "preparation" && n.dimension !== "ordering_method",
    )
    // Regional notes first, so a place has its row before a technique note
    // about the same place looks for it.
    .sort(
      (a, b) =>
        Number(b.dimension === "regional_style") -
          Number(a.dimension === "regional_style") || a.sequence - b.sequence,
    );

  for (const note of preparations) {
    const text = noteText(note);
    if (!text) continue;
    // The divergence rollout copied some variants into the notes verbatim.
    // One whose text was edited since still has something to add.
    const twin = rows.find((r) => r.name === note.label);
    if (twin) {
      foldNote(twin, note);
      continue;
    }

    const target = rowFor(note.label, text);
    if (target && note.dimension !== null) {
      if (!target.name.trim() && target.key.startsWith("place:")) {
        const place = target.key.slice("place:".length);
        target.name = `${place[0]?.toUpperCase() ?? ""}${place.slice(1)}`;
      }
      foldNote(target, note);
      continue;
    }

    const form = FORM_DIMENSIONS[note.dimension ?? ""];
    const nouns =
      note.dimension === "regional_style"
        ? properNouns(
            `${note.label}. ${text}`,
            input.dishName,
            input.countryName,
          )
        : [];
    // Two notes share a row only when both LABELS name the place. A proper
    // noun in the text can be a person or a book.
    const place = nouns.find((n) => note.label.toLowerCase().includes(n));
    const namedForm =
      note.dimension === "regional_style" &&
      (nouns.length > 0 ||
        Boolean(note.labelLocal) ||
        note.label.toLowerCase().startsWith(input.dishName.toLowerCase()));
    if (form || namedForm) {
      const key = place && !form ? `place:${place}` : `note:${note.id}`;
      const placeFallback =
        note.region?.trim() ||
        (place ? `${place[0]?.toUpperCase() ?? ""}${place.slice(1)}` : "");
      rows.push({
        key,
        name: note.label.trim() || placeFallback,
        nameLocal: note.labelLocal,
        place: form ?? note.region ?? null,
        differs: note.whatChanges,
        additions: [],
        base: null,
        carries: null,
        palate: note.whatIsPerceived,
        href: null,
        evidence: note.evidence ?? null,
        more: note.howAchieved?.trim()
          ? [{ label: "How it is made", text: note.howAchieved.trim() }]
          : [],
        citations: note.citation
          ? [
              {
                citation: note.citation,
                evidence: note.evidence ?? "unverified",
              },
            ]
          : [],
      });
      words.set(key, new Set(place && !form ? [...keywords(place)] : []));
      continue;
    }
    if (note.dimension === "component_dish") components.push(note);
    else shared.push(note);
  }

  // A composition record about one place belongs to that place's row, and
  // its source is that form's source, not the whole dish's.
  const ownedCulture = new Set<string>();
  const whole = new Set(
    (input.isoCode
      ? countryNames(input.isoCode, input.countryName)
      : [input.countryName ?? ""]
    ).map((n) => n.toLowerCase()),
  );
  for (const item of input.culture) {
    // "Who taught whom" is history. Only what is in the bowl is a form.
    if (item.kind !== "serving") continue;
    if (!item.placeLabel) continue;
    // "Singapore" alone is the dish's own country unless a row claims it.
    const row = rowFor(item.placeLabel, "");
    if (
      !row ||
      (whole.has(item.placeLabel.toLowerCase()) && !input.variants.length)
    )
      continue;
    fold(row, item.label, how.get(row.key));
    row.citations.push({ citation: item.citation, evidence: item.evidence });
    if (!row.evidence) row.evidence = item.evidence;
    ownedCulture.add(item.id);
  }

  // One row compares nothing. Its note goes back to the shared technique —
  // unless additional notes were folded into it (otherwise their details and
  // citations would be dropped).
  if (
    rows.length === 1 &&
    input.variants.length === 0 &&
    ownedCulture.size === 0 &&
    !foldedRows.has(rows[0]?.key ?? "")
  ) {
    const only = preparations.find((n) => n.label === rows[0]?.name);
    if (only)
      return { rows: [], shared: [...shared, only], components, ownedCulture };
  }
  return { rows, shared, components, ownedCulture };
}

/** The one form a dish-wide text or source is really about, or null. */
export function scopedToOneForm(
  text: string | null | undefined,
  variants: readonly VariantInput[],
  dishName: string,
): VariantInput | null {
  if (!text || variants.length < 2) return null;
  const found = variants.filter(
    (v) => hits(text, placeWords(v, variants, dishName)) > 0,
  );
  return found.length === 1 ? (found[0] ?? null) : null;
}
