/**
 * THE FOUR CHAPTERS.
 *
 *   1. Essence & flavor         what it is and what it tastes like
 *   2. Craft & regional variants how it is made, and where that changes
 *   3. Chronicle & standing     what is dated, and what is inscribed
 *   4. At the table & kinship   how it is eaten, and what it is related to
 *
 * WHY THIS EXISTS. The page drew one section per database table. The tables
 * are right to be separate: search, filters and maps need them. A reader
 * does not. This module is the view between the two. It writes nothing and
 * invents nothing; it decides which chapter owns each record and drops the
 * second telling of a fact.
 *
 * THE OWNERSHIP ORDER
 *   an official register entry   -> the Chronicle's callout
 *   a dated event                -> the Chronicle's timeline
 *   what is in one region's bowl -> that region's row in the matrix
 *   how it is made everywhere    -> the technique summary
 *   everything else              -> the table
 */
import type {
  DepthCitation,
  DepthCultureItem,
  DepthPracticeNote,
  DepthVenue,
  DishDepthResponse,
} from "../dishDepth.ts";
import {
  type CitationInput,
  type Cited,
  type Evidence,
  type ExceptionBadge,
  exceptionBadge,
  isOralTradition,
  type LedgerEntry,
  SourceLedger,
} from "./citations.ts";
import { type CountrySupport, countrySupport } from "./countryStatus.ts";
import {
  coverage,
  keywords,
  registersIn,
  sameFact,
  sentences,
  yearsIn,
} from "./facts.ts";
import {
  displayCopy,
  isDisplayCopy,
  type OriginalExcerpt,
  originalExcerpt,
} from "./script.ts";
import {
  buildVariantMatrix,
  type MatrixRow,
  scopedToOneForm,
  type VariantInput,
} from "./variantMatrix.ts";

// ── What comes in ─────────────────────────────────────────────────────────

export interface ChapterBeat {
  id: string;
  title: string | null;
  label: string;
  placeName: string | null;
  dateLabel: string | null;
  yearApprox?: number | null;
  confidence: string | null;
  placeRole?: string | null;
  scopeNote?: string | null;
  locator?: string | null;
  source: {
    id?: string | null;
    title?: string | null;
    url?: string | null;
    year?: string | number | null;
    sourceClass?: string | null;
    citationText?: string | null;
  } | null;
}

export interface SensoryInput {
  flavorTags: string[];
  heatLevel: string | null;
  textureTags: string[];
  evidence: string;
  citation: DepthCitation | null;
}

export interface AccompanimentInput {
  id: string;
  evidence: string;
  citation: DepthCitation | null;
  label: string;
}

export interface ChapterInput<B extends ChapterBeat> {
  dishName: string;
  locale?: string;
  countryName: string | null;
  isoCode: string | null;
  /** The long description, "About this dish". */
  about?: string | null;
  summary: string | null;
  sensory: SensoryInput | null;
  serving?: { evidence: string; citation: DepthCitation | null } | null;
  accompaniments?: readonly AccompanimentInput[];
  /** The associated places, with the documents each one rests on. */
  places?: readonly {
    id: string;
    name: string;
    sources?: readonly CitationInput[];
  }[];
  variants: readonly VariantInput[];
  depth: DishDepthResponse | null;
  /** The beats a reader may see, already filtered. */
  beats: readonly B[];
  /** The dish's own sources, which open the ledger. */
  sources: readonly {
    sourceId?: string | null;
    title?: string | null;
    url?: string | null;
    year?: string | number | null;
    publisher?: string | null;
    sourceClass?: string | null;
    citationText?: string | null;
    location?: string | null;
  }[];
}

// ── What comes out ────────────────────────────────────────────────────────

export interface Statement extends Cited {
  id: string;
  anchor: string;
  /** Page copy in the page's locale. Null when only the original exists. */
  text: string | null;
  meta: string | null;
  original: OriginalExcerpt | null;
  badge: ExceptionBadge | null;
}

export interface RegisterEntry {
  key: string;
  name: string;
  year: number | null;
  statement: Statement | null;
}

/** A practice note as page copy. */
export interface NoteText {
  id: string;
  label: string;
  text: string;
  number: number | null;
  badge: ExceptionBadge | null;
}

export interface StandingNote extends Pick<NoteText, "number" | "badge"> {
  id: string;
  title: string;
  text: string;
  place: string | null;
  kind: string | null;
}

export interface EditorialVenue {
  id: string;
  name: string;
  /** The name in its own script, when the display name is a romanisation. */
  nativeName: string | null;
  /** What the record says about the place, beside its name. */
  note: string | null;
  place: string | null;
  years: string | null;
  role: string;
  original: OriginalExcerpt | null;
  number: number | null;
  badge: ExceptionBadge | null;
}

export interface DishChapters<B extends ChapterBeat> {
  essence: {
    /** The long description, without the events the timeline tells. */
    about: string[];
    /** Sourced sentences about the taste itself. */
    statements: Statement[];
    portrait: string | null;
    /** The portrait's source. */
    portraitCite: Pick<NoteText, "number" | "badge"> | null;
    /** What else the sources say about the taste, each with its source. */
    notes: NoteText[];
    sensory:
      | (SensoryInput & {
          number: number | null;
          badge: ExceptionBadge | null;
          varies: boolean;
        })
      | null;
  };
  craft: {
    /** Two or three sentences on what every form shares. */
    summary: NoteText[];
    /** Sourced food-science process mechanisms inside "The technique". */
    mechanisms: NoteText[];
    /** The rest, for the reader who asks. */
    more: NoteText[];
    lead: string | null;
    rows: (MatrixRow & { numbers: number[]; badge: ExceptionBadge | null })[];
    statements: Statement[];
    components: NoteText[];
  };
  chronicle: {
    beats: B[];
    originals: Record<string, OriginalExcerpt>;
    registers: RegisterEntry[];
    statements: Statement[];
    standing: StandingNote[];
  };
  table: {
    statements: Statement[];
    instructions: NoteText[];
    /** A recorded question is only shown with its answer. */
    questions: NoteText[];
    venues: EditorialVenue[];
  };
  country: CountrySupport | null;
  accompanimentNumbers: Record<string, number>;
  /** The source numbers of each associated place, by association id. */
  placeNumbers: Record<string, number[]>;
  servingNumber: number | null;
  sources: LedgerEntry[];
  /** True when a claim on the page rests on a source other than Wikipedia. */
  citesSources: boolean;
  /** The sources each chapter cites, for its drawer on a phone. */
  chapterSources: Record<
    "essence" | "craft" | "chronicle" | "table",
    LedgerEntry[]
  >;
  /** Source numbers by the document id the history chapters use. */
  numberBySourceId: Record<string, number>;
}

// ── The builder ───────────────────────────────────────────────────────────

const HISTORICAL_KINDS = new Set([
  "meaning",
  "naming",
  "the name",
  "community",
  "community_account",
]);

/**
 * When is a note told already? When ONE text on the page carries at least
 * this share of its words. Comparing it with a whole table, or in both
 * directions, dropped notes that said something new: "in pakki biryani the
 * meat is cooked first" shares most of its words with the kacchi note.
 */
const REPEAT = 0.8;

/**
 * Keep each text once. A later text that says everything an earlier one says,
 * and more, takes its place.
 */
function eachOnce<T extends { text: string }>(
  items: readonly T[],
  ignore?: ReadonlySet<string>,
): T[] {
  const out: T[] = [];
  for (const item of items) {
    if (out.some((o) => coverage(item.text, o.text, ignore) >= REPEAT))
      continue;
    const covered = out.findIndex(
      (o) => coverage(o.text, item.text, ignore) >= REPEAT,
    );
    if (covered >= 0) out[covered] = item;
    else out.push(item);
  }
  return out;
}

const evidenceOf = (value: string | null | undefined): Evidence =>
  value === "documented" || value === "likely" || value === "disputed"
    ? value
    : "unverified";

/**
 * Chronological order.
 *
 * When one record has no year we can read ("late 19th century"), the
 * editor's own sequence stands: a guessed position in a timeline is a
 * guessed date.
 */
export function chronological<
  B extends { yearApprox?: number | null; dateLabel?: string | null },
>(beats: readonly B[]): B[] {
  const dated = beats.map((beat, i) => ({
    beat,
    i,
    year: beat.yearApprox ?? yearsIn(beat.dateLabel)[0] ?? null,
  }));
  if (dated.some((d) => d.year === null)) return [...beats];
  return dated
    .sort((a, b) => (a.year as number) - (b.year as number) || a.i - b.i)
    .map(({ beat }) => beat);
}

/**
 * What a beat tells. Its scope note says the same event in more words, and a
 * locator in another script would only dilute the comparison.
 */
const beatText = (b: ChapterBeat) =>
  [
    b.title,
    b.label,
    b.placeName,
    b.dateLabel,
    b.scopeNote,
    displayCopy(b.locator),
  ]
    .filter(Boolean)
    .join(". ");

const unlessAssumed = (value: string | null, assumed: string | null) =>
  value && value.toLowerCase() === assumed?.toLowerCase() ? null : value;

/** The five tastes and heat, as the records name them. */
const TASTES = [
  /\bsour|\btart\b|\btang/i,
  /\bsweet/i,
  /\bsalt/i,
  /\bbitter/i,
  /\bumami|\bsavou?ry/i,
  /\bhot\b|\bspicy|\bpungent|\bchill?i\b/i,
];

/** A sentence that weighs three tastes describes the flavor, not the service. */
const describesFlavor = (text: string | null) =>
  text !== null &&
  /\b(balance|tastes?|flavou?rs?|palate)\b/i.test(text) &&
  TASTES.filter((re) => re.test(text)).length >= 3;

/** The part of a sentence about two registers that is about this one. */
function clauseFor(text: string, key: string): string | null {
  const found = text
    .split(/(?:,? and (?=it\b|the\b|was\b|is\b)|;\s|(?<=\.)\s)/)
    .find((part) => {
      const keys = registersIn(part).map((r) => r.key);
      return keys.length === 1 && keys[0] === key;
    });
  return found ? `${found.trim().replace(/[.,]$/, "")}.` : null;
}

export function buildDishChapters<B extends ChapterBeat>(
  input: ChapterInput<B>,
): DishChapters<B> {
  const locale = input.locale ?? "en";
  const ledger = new SourceLedger();
  const notes = (input.depth?.practice?.notes ?? []) as DepthPracticeNote[];
  const culture = input.depth?.culture ?? [];
  // The dish's own name is in every row, so it is never a sign of a repeat.
  const dishWords = keywords(input.dishName);

  for (const s of input.sources) {
    ledger.cite(
      { ...s, title: s.title ?? s.citationText },
      {
        locator:
          s.location && s.location !== "Lead paragraph" ? s.location : null,
      },
    );
  }

  const statement = (item: DepthCultureItem): Statement => {
    const anchor = `claim-${item.id.slice(0, 8)}`;
    const text = displayCopy(item.label, locale);
    const original =
      originalExcerpt(item.label, locale) ?? originalFromApi(item);
    // "Thailand · Today" under every line of a Thai dish says nothing. The
    // meta line is for a place or a time the reader would not assume.
    const place = unlessAssumed(
      displayCopy(item.placeLabel, locale),
      input.countryName,
    );
    const period = unlessAssumed(
      displayCopy(item.periodLabel, locale),
      "today",
    );
    const limit = displayCopy(item.scopeNote, locale);
    return {
      id: item.id,
      anchor,
      text,
      meta:
        [
          // An account is somebody's. A documented record's teller is its source.
          item.kind === "community_account"
            ? displayCopy(item.attributedTo, locale)
            : null,
          place,
          period,
        ]
          .filter(Boolean)
          .join(" · ") || null,
      original,
      evidence: evidenceOf(item.evidence),
      number: ledger.cite(item.citation, {
        note: {
          anchor,
          claim:
            text ??
            `Recorded in ${original?.language ?? "the original language"}`,
          limit,
          original,
        },
      }),
      badge: exceptionBadge({
        // The API derives `evidence` from the SOURCE's class, so an
        // editor's own "disputed" was lost and neither side of the
        // birthplace dispute carried its badge. The item's confidence
        // wins when it names a real label.
        evidence: item.confidence === "disputed" ? "disputed" : item.evidence,
        oral: isOralTradition(`${item.label} ${item.scopeNote ?? ""}`),
      }),
    };
  };

  /** The source and badge of a practice note, when the API sends them. */
  const noteCite = (
    note: DepthPracticeNote,
    anchor: string,
    claim: string,
  ) => ({
    number: ledger.cite(note.citation, {
      note: { anchor, claim, limit: displayCopy(note.scopeNote, locale) },
    }),
    // An older API sends no evidence. Silence is not "Unverified".
    badge: note.evidence ? exceptionBadge({ evidence: note.evidence }) : null,
  });

  // ── Registers first: they own their fact ────────────────────────────────
  const registers = new Map<string, { entry: RegisterEntry; text: string }>();
  const contexts = notes.filter(
    (n) => n.kind === "present_day" && n.difference?.trim(),
  );
  const registeredNotes = new Set<string>();
  const enter = (
    key: string,
    name: string,
    year: number | null,
    text: string,
    st: Statement | null,
  ) => {
    const found = registers.get(key);
    if (!found) {
      registers.set(key, { entry: { key, name, year, statement: st }, text });
      return;
    }
    // Same register: one card. The dated, sourced telling wins.
    const better =
      (year !== null && found.entry.year === null) ||
      (st?.number != null &&
        st.text !== null &&
        found.entry.statement?.number == null);
    if (better)
      registers.set(key, {
        entry: { key, name, year: year ?? found.entry.year, statement: st },
        text,
      });
  };
  const entryYear = (text: string) => {
    const years = yearsIn(text);
    // "On 3 December 2024 ... under the 2003 Convention": the entry is the
    // latest year; the older ones belong to the treaty or the register.
    return years.length > 0 ? Math.max(...years) : null;
  };

  const registeredBeats = new Set<string>();
  for (const beat of input.beats) {
    const found = registersIn(`${beat.title ?? ""}. ${beat.label}.`);
    for (const r of found) {
      registeredBeats.add(beat.id);
      const anchor = `register-${r.key}`;
      const text =
        displayCopy(beat.title, locale) ?? displayCopy(beat.label, locale);
      const original = originalExcerpt(beat.locator, locale);
      enter(
        r.key,
        r.name,
        beat.yearApprox ?? entryYear(beat.dateLabel ?? ""),
        beatText(beat),
        {
          id: beat.id,
          anchor,
          text: text ? `${text.replace(/\.$/, "")}.` : null,
          meta: displayCopy(beat.placeName, locale),
          original,
          evidence: evidenceOf(beat.confidence),
          number: beat.source
            ? ledger.cite(
                {
                  ...beat.source,
                  sourceId: beat.source.id,
                  title: beat.source.title ?? beat.source.citationText,
                },
                {
                  note: {
                    anchor,
                    claim: text ?? r.name,
                    limit: displayCopy(beat.scopeNote, locale),
                    original,
                  },
                },
              )
            : null,
          badge: exceptionBadge({ evidence: beat.confidence }),
        },
      );
    }
  }
  for (const note of contexts) {
    const full = `${note.label}. ${note.difference ?? ""}`;
    const found = registersIn(full);
    if (found.length === 0) continue;
    registeredNotes.add(note.id);
    const whole = displayCopy(note.difference, locale);
    for (const r of found) {
      // A note can name two registers in one sentence. Each row gets the
      // clause about its own register, never a bare name.
      const text = whole && found.length > 1 ? clauseFor(whole, r.key) : whole;
      const existing = registers.get(r.key);
      const year = entryYear(full);
      if (
        existing?.entry.statement &&
        text &&
        year !== null &&
        existing.entry.year === year
      ) {
        // The beat had the source, this note has the better sentence.
        if (text.length > (existing.entry.statement.text?.length ?? 0))
          existing.entry.statement.text = text;
        existing.text += ` ${full}`;
        continue;
      }
      enter(
        r.key,
        r.name,
        year,
        full,
        text
          ? {
              id: note.id,
              anchor: `register-${r.key}`,
              text,
              meta: null,
              original: null,
              evidence: evidenceOf(note.evidence),
              ...noteCite(note, `register-${r.key}`, r.name),
            }
          : null,
      );
    }
  }

  // ── The timeline ────────────────────────────────────────────────────────
  const spine = chronological(
    input.beats.filter((b) => !registeredBeats.has(b.id)),
  );
  const registerFacts = [...registers.values()].map(({ entry, text }) => ({
    text: `${entry.name}. ${text}`,
    year: entry.year,
  }));
  const originals: Record<string, OriginalExcerpt> = {};
  const numberBySourceId: Record<string, number> = {};
  spine.forEach((beat, i) => {
    const original =
      originalExcerpt(beat.locator, locale) ??
      originalExcerpt(beat.title, locale);
    if (original) originals[beat.id] = original;
    if (!beat.source) return;
    const claim =
      displayCopy(beat.title, locale) ??
      displayCopy(beat.label, locale) ??
      `Chapter ${i + 1}`;
    ledger.cite(
      {
        ...beat.source,
        sourceId: beat.source.id,
        title: beat.source.title ?? beat.source.citationText,
      },
      {
        // An English locator is a pointer into the source, so the ledger
        // prints it. One in another script is the excerpt.
        locator: displayCopy(beat.locator, locale),
        note: {
          anchor: `chapter-${i + 1}`,
          claim,
          limit: displayCopy(beat.scopeNote, locale),
          original,
        },
      },
    );
  });

  /** Is this already told by the timeline or a register card? */
  const told = (text: string, source: string | null) =>
    spine.some((b) =>
      sameFact(
        { text, source },
        { text: beatText(b), source: b.source?.title ?? null },
        dishWords,
      ),
    ) ||
    registerFacts.some(
      (r) =>
        (registersIn(text).length > 0 &&
          (r.year === null ||
            yearsIn(text).length === 0 ||
            yearsIn(text).includes(r.year))) ||
        sameFact({ text }, { text: r.text }, dishWords),
    );

  // ── The matrix ──────────────────────────────────────────────────────────
  const matrix = buildVariantMatrix({
    dishName: input.dishName,
    countryName: input.countryName,
    isoCode: input.isoCode,
    variants: input.variants,
    notes,
    culture: culture.filter(
      (c) => isDisplayCopy(c.label, locale) && yearsIn(c.label).length === 0,
    ),
  });

  // ── The sensory profile: whole dish, or one form? ───────────────────────
  const sensoryNotes = notes.filter(
    (n) => n.kind === "sensory" && n.sensoryText?.trim(),
  );
  let portrait: string | null = null;
  let portraitCite: Pick<NoteText, "number" | "badge"> | null = null;
  const tasteNotes: { note: DepthPracticeNote; text: string }[] = [];
  for (const note of sensoryNotes) {
    const text = displayCopy(note.sensoryText, locale);
    if (!text) continue;
    const form = scopedToOneForm(
      `${note.label} ${text}`,
      input.variants,
      input.dishName,
    );
    if (form) {
      // "Penang laksa is fish-rich and sour" is Penang's palate, not laksa's.
      const row = matrix.rows.find((r) => r.key === form.id);
      if (row) {
        const told = coverage(text, row.palate ?? "", dishWords) >= REPEAT;
        if (!row.palate) row.palate = text;
        else if (!told) row.more.push({ label: "On the palate", text });
        if (!told && note.citation)
          row.citations.push({
            citation: note.citation,
            evidence: evidenceOf(note.evidence),
          });
        continue;
      }
    }
    if (!portrait && !form && yearsIn(text).length === 0) {
      portrait = text;
      portraitCite = noteCite(note, "essence-flavor", note.label);
    } else tasteNotes.push({ note, text });
  }
  const essenceNotes: NoteText[] = eachOnce(tasteNotes, dishWords)
    .filter((t) => coverage(t.text, portrait ?? "", dishWords) < REPEAT)
    .map(({ note, text }) => ({
      id: note.id,
      label: note.label,
      text,
      ...noteCite(note, "essence-flavor", note.label),
    }));

  let sensory: DishChapters<B>["essence"]["sensory"] = null;
  if (input.sensory) {
    const cited = input.sensory.citation;
    const form = scopedToOneForm(
      cited?.title ?? cited?.label,
      input.variants,
      input.dishName,
    );
    const row = form ? matrix.rows.find((r) => r.key === form.id) : undefined;
    if (form && row && cited) {
      // The source describes one form, so it can only support that form.
      row.citations.push({
        citation: cited,
        evidence: evidenceOf(input.sensory.evidence),
      });
      sensory = {
        ...input.sensory,
        evidence: "unverified",
        citation: null,
        number: null,
        badge: "Unverified",
        varies: true,
      };
    } else {
      sensory = {
        ...input.sensory,
        number: ledger.cite(cited, {
          note: { anchor: "essence-flavor", claim: "Flavor and texture" },
        }),
        badge: exceptionBadge({ evidence: input.sensory.evidence }),
        varies: false,
      };
    }
  }

  // ── "About this dish" ───────────────────────────────────────────────────
  // The description often ends with the dish's history. The timeline owns
  // that, with its sources, so a sentence that tells one of its events is left
  // there. A shared year is not enough: two things can happen in 1960.
  const about = (displayCopy(input.about, locale) ?? "")
    .split(/\n{2,}/)
    .map((para) =>
      sentences(para)
        .filter((s) => yearsIn(s).length === 0 || !told(s, null))
        .join(" ")
        .trim(),
    )
    .filter(Boolean);

  const rows = matrix.rows.map((row, i) => ({
    ...row,
    numbers: [
      ...new Set(
        row.citations
          .map((c) =>
            ledger.cite(c.citation, {
              note: { anchor: `form-${i + 1}`, claim: row.name },
            }),
          )
          .filter((n): n is number => n !== null),
      ),
    ],
    badge: row.evidence ? exceptionBadge({ evidence: row.evidence }) : null,
  }));
  const rowTexts = rows.map((r) =>
    [
      r.name,
      r.differs,
      ...r.additions,
      r.base,
      r.carries,
      r.palate,
      ...r.more.map((m) => m.text),
    ]
      .filter(Boolean)
      .join(" "),
  );

  // ── Culture items, to the chapter that owns them ────────────────────────
  const craftStatements: Statement[] = [];
  const chronicleStatements: Statement[] = [];
  const tableStatements: Statement[] = [];
  const essenceStatements: Statement[] = [];
  for (const item of culture) {
    if (matrix.ownedCulture.has(item.id)) continue;
    // A dispute has two sides, and a page that shows one is wrong even
    // when the other side repeats a date the timeline already carries.
    // Never drop one side of a dispute as a repeat.
    const disputed = item.confidence === "disputed";
    if (
      !disputed &&
      told(
        `${item.label} ${item.periodLabel ?? ""} ${item.placeLabel ?? ""}`,
        item.citation?.title ?? null,
      )
    )
      continue;
    const kind = item.kind.trim().toLowerCase();
    const oral = isOralTradition(`${item.label} ${item.scopeNote ?? ""}`);
    const dated = yearsIn(`${item.label} ${item.periodLabel ?? ""}`).length > 0;
    if (!dated && !oral && describesFlavor(displayCopy(item.label, locale)))
      essenceStatements.push(statement(item));
    else if (HISTORICAL_KINDS.has(kind) || oral || dated)
      chronicleStatements.push(statement(item));
    else if (kind === "making") craftStatements.push(statement(item));
    else if (
      kind === "serving" &&
      /ingredient|broth|soup|paste|gravy|spice|season|เครื่องปรุง|น้ำซุป/i.test(
        item.label,
      )
    ) {
      craftStatements.push(statement(item));
    } else tableStatements.push(statement(item));
  }

  // ── The technique summary ───────────────────────────────────────────────
  const techniqueTexts: { note: DepthPracticeNote; text: string }[] = [];
  const byTechniqueFirst = [...matrix.shared].sort(
    (a, b) =>
      Number(b.dimension === "cooking_technique") -
        Number(a.dimension === "cooking_technique") || a.sequence - b.sequence,
  );
  for (const note of byTechniqueFirst) {
    const text = displayCopy(
      [note.whatChanges, note.howAchieved, note.whatIsPerceived]
        .filter(Boolean)
        .join(" "),
      locale,
    );
    if (!text || rowTexts.some((r) => coverage(text, r, dishWords) >= REPEAT))
      continue;
    if (yearsIn(text).length > 0 && told(text, null)) continue;
    techniqueTexts.push({ note, text });
  }
  const technique: NoteText[] = eachOnce(techniqueTexts, dishWords).map(
    ({ note, text }) => ({
      id: note.id,
      label: note.label,
      text,
      ...noteCite(note, "technique", note.label),
    }),
  );
  // Sourced process mechanisms ("how it works" physically/chemically) —
  // only included when the note carries both `mechanismText` and a citation.
  const mechanismTexts: { note: DepthPracticeNote; text: string }[] = [];
  for (const note of byTechniqueFirst) {
    if (!note.citation) continue;
    const text = displayCopy(note.mechanismText, locale);
    if (!text) continue;
    mechanismTexts.push({ note, text });
  }
  const mechanisms: NoteText[] = eachOnce(mechanismTexts, dishWords).map(
    ({ note, text }) => ({
      id: `${note.id}-mechanism`,
      label: note.label,
      text,
      ...noteCite(note, "technique", note.label),
    }),
  );
  const SUMMARY = 2;

  // ── Present-day contexts that say something new ─────────────────────────
  const standing: StandingNote[] = [];
  for (const note of contexts) {
    if (registeredNotes.has(note.id)) continue;
    const text = displayCopy(note.difference, locale);
    if (!text || told(`${note.label}. ${text}`, null)) continue;
    if (standing.some((s) => coverage(text, s.text, dishWords) >= REPEAT))
      continue;
    standing.push({
      id: note.id,
      title: note.label,
      text,
      place: [note.country, note.region].filter(Boolean).join(", ") || null,
      kind: note.contextKind,
      ...noteCite(note, "standing-today", note.label),
    });
  }

  // ── The table ───────────────────────────────────────────────────────────
  const instructions: NoteText[] = [];
  for (const note of notes) {
    const raw =
      note.kind === "at_the_table"
        ? note.instructionText
        : note.kind === "preparation" && note.dimension === "ordering_method"
          ? note.whatChanges
          : null;
    const text = displayCopy(raw, locale);
    if (
      !text ||
      instructions.some((t) => coverage(text, t.text, dishWords) >= REPEAT)
    )
      continue;
    if (yearsIn(text).length > 0 && told(text, null)) continue;
    instructions.push({
      id: note.id,
      label: note.label,
      text,
      ...noteCite(note, "at-the-table", note.label),
    });
  }

  // ── Questions, with their answers ───────────────────────────────────────
  // The answers were never on the page: it printed the questions alone, so a
  // reader could ask whether lime makes raw fish safe and not be told that it
  // does not. The answer is the sourced part. Without one there is no entry.
  const questions: NoteText[] = [];
  for (const note of notes) {
    if (note.kind !== "question") continue;
    const answer = displayCopy(note.answerText, locale);
    const question =
      displayCopy(note.questionText, locale) ?? displayCopy(note.label, locale);
    if (!answer || !question) continue;
    questions.push({
      id: note.id,
      label: question,
      text: answer,
      ...noteCite(note, `question-${note.id.slice(0, 8)}`, question),
    });
  }

  const venue = (v: DepthVenue): EditorialVenue => {
    const nameShown = displayCopy(v.name, locale);
    const gloss = displayCopy(v.nameGloss, locale);
    const name = nameShown ?? gloss ?? v.name;
    // The timeline owns "opened in 1963". The label goes only when every date
    // in it belongs to that one event.
    const dates = yearsIn(v.yearsLabel);
    const yearTold =
      dates.length > 0 &&
      spine.some((b) => {
        const known = [b.yearApprox, ...yearsIn(b.dateLabel)];
        return (
          dates.every((y) => known.includes(y)) &&
          sameFact(
            { text: `${name}. ${v.placeLabel ?? ""}. ${v.yearsLabel}` },
            { text: beatText(b) },
            dishWords,
          )
        );
      });
    const original =
      (v.original?.text ? originalExcerpt(v.original.text, locale) : null) ??
      originalExcerpt(
        [v.placeLabel, v.yearsLabel].filter(Boolean).join(" · "),
        locale,
      );
    return {
      id: v.id,
      name,
      nativeName: nameShown ? null : gloss ? v.name : null,
      note: nameShown && gloss && gloss !== nameShown ? gloss : null,
      place: displayCopy(v.placeLabel, locale),
      years: yearTold ? null : displayCopy(v.yearsLabel, locale),
      role: v.role,
      original,
      number: ledger.cite(v.citation, {
        note: { anchor: `venue-${v.id.slice(0, 8)}`, claim: name, original },
      }),
      badge: exceptionBadge({ evidence: v.evidence }),
    };
  };
  const venues = [
    ...(input.depth?.venues.today ?? []),
    ...(input.depth?.venues.history ?? []),
  ].map(venue);

  // Name forms and stories keep their own components and share the ledger.
  for (const n of input.depth?.nameTrail ?? []) ledger.cite(n.citation);
  for (const s of input.depth?.stories ?? []) ledger.cite(s.citation);
  const accompanimentNumbers: Record<string, number> = {};
  for (const a of input.accompaniments ?? []) {
    const n = ledger.cite(a.citation, {
      note: { anchor: "served-with", claim: a.label },
    });
    if (n !== null) accompanimentNumbers[a.id] = n;
  }
  const placeNumbers: Record<string, number[]> = {};
  for (const place of input.places ?? []) {
    const numbers = (place.sources ?? [])
      .map((s) =>
        ledger.cite(s, {
          note: {
            anchor: `place-${place.id.slice(0, 8)}`,
            claim: `Where it belongs: ${place.name}`,
          },
        }),
      )
      .filter((n): n is number => n !== null);
    if (numbers.length > 0) placeNumbers[place.id] = [...new Set(numbers)];
  }
  // Cited here, not in the return below: the source list is closed by then.
  const componentCites = new Map(
    matrix.components.map(
      (n) => [n.id, noteCite(n, "components", n.label)] as const,
    ),
  );
  const servingNumber = ledger.cite(input.serving?.citation);

  const sources = ledger.entries();
  for (const e of sources)
    if (e.sourceId) numberBySourceId[e.sourceId] = e.number;

  const listed = (numbers: readonly (number | null | undefined)[]) =>
    sources.filter((s) => numbers.includes(s.number));
  const chapterSources = {
    essence: listed([
      sensory?.number,
      portraitCite?.number,
      ...essenceNotes.map((s) => s.number),
      ...essenceStatements.map((s) => s.number),
    ]),
    craft: listed([
      ...craftStatements.map((s) => s.number),
      ...technique.map((t) => t.number),
      ...mechanisms.map((m) => m.number),
      ...[...componentCites.values()].map((c) => c.number),
      ...rows.flatMap((r) => r.numbers),
    ]),
    chronicle: listed([
      ...[...registers.values()].map((r) => r.entry.statement?.number),
      ...chronicleStatements.map((s) => s.number),
      ...standing.map((s) => s.number),
      ...spine.map((b) => numberBySourceId[b.source?.id ?? ""]),
    ]),
    table: listed([
      ...tableStatements.map((s) => s.number),
      ...instructions.map((i) => i.number),
      ...questions.map((q) => q.number),
      ...venues.map((v) => v.number),
      ...Object.values(accompanimentNumbers),
      ...Object.values(placeNumbers).flat(),
      servingNumber,
    ]),
  };

  return {
    chapterSources,
    essence: {
      about,
      portrait,
      portraitCite,
      notes: essenceNotes,
      sensory,
      statements: essenceStatements,
    },
    craft: {
      summary: technique.slice(0, SUMMARY),
      mechanisms,
      more: technique.slice(SUMMARY),
      lead: displayCopy(input.summary, locale),
      rows,
      statements: craftStatements,
      components: matrix.components
        .map((n) => ({
          id: n.id,
          label: n.label,
          text: displayCopy(n.whatChanges, locale) ?? "",
          ...(componentCites.get(n.id) ?? { number: null, badge: null }),
        }))
        .filter((c) => c.text),
    },
    chronicle: {
      beats: spine,
      originals,
      registers: [...registers.values()].map((r) => r.entry),
      statements: chronicleStatements,
      standing,
    },
    table: { statements: tableStatements, instructions, questions, venues },
    country: input.countryName
      ? countrySupport({
          isoCode: input.isoCode,
          name: input.countryName,
          depth: input.depth,
          beats: input.beats,
        })
      : null,
    accompanimentNumbers,
    placeNumbers,
    servingNumber,
    sources,
    citesSources: sources.some(
      (s) =>
        s.notes.length > 0 &&
        s.sourceClass !== "S6" &&
        s.sourceClass !== "S7" &&
        !/wiki(pedia|data)\.org/i.test(s.url ?? ""),
    ),
    numberBySourceId,
  };
}

/** The original words, when the API sends them beside a translation. */
function originalFromApi(item: DepthCultureItem): OriginalExcerpt | null {
  return item.original?.text ? originalExcerpt(item.original.text, "en") : null;
}
