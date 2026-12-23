#!/usr/bin/env -S node --experimental-strip-types
/**
 * AUDIT EVERY DISH PAGE.
 *
 * Reads what a reader gets (the rendered HTML) and what the database holds
 * (the public API), and counts eleven kinds of defect with the slugs that have
 * them. It only reads. Run it before and after a change to the dish page, the
 * depth tables or the import scripts.
 *
 *   node --experimental-strip-types scripts/audit_dish_quality.ts
 *       audits https://gustale.com against https://api.gustale.com
 *   ... --site http://127.0.0.1:4321 --api http://127.0.0.1:4010
 *       audits a local build
 *   ... --html DIR --data DIR      saved <slug>.html and <slug>.json
 *   ... --slug laksa --slug tom-yum     only these
 *   ... --json FILE                write the full result
 *
 * TWO COLUMNS, ON PURPOSE. "Page" is what a reader can see. "Records" is what
 * the database still says. A page that withholds a wrong record is
 * SUPPRESSED, not fixed, and the second column is where that stays visible.
 *
 * EXIT CODE. 1 when a critical check fails on a page, 2 when a page or a
 * record could not be read, otherwise 0. A dish that could not be read is
 * never counted as clean.
 *
 * The rules are imported from apps/web/src/lib/editorial, so the audit and
 * the page cannot disagree about what a rule is.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DishDepthResponse } from "../apps/web/src/lib/dishDepth.ts";
import { countrySupport } from "../apps/web/src/lib/editorial/countryStatus.ts";
import {
  coverage,
  keywords,
  registersIn,
  sameFact,
  sentences,
  yearsIn,
} from "../apps/web/src/lib/editorial/facts.ts";
import {
  isStorageClaim,
  STORAGE_SAFETY,
} from "../apps/web/src/lib/editorial/foodSafety.ts";
import {
  isCompoundDish,
  MADE_WITH_MIN,
} from "../apps/web/src/lib/editorial/madeWith.ts";
import {
  foreignScriptRatio,
  isDisplayCopy,
  LEAKAGE_THRESHOLD,
  nativeNameProblem,
} from "../apps/web/src/lib/editorial/script.ts";
import {
  TECHNIQUES,
  techniqueConflict,
} from "../apps/web/src/lib/editorial/technique.ts";
import { WEAK } from "../apps/web/src/lib/editorial/variantMatrix.ts";
import {
  all,
  type El,
  parseHtml,
  sectionsOf,
  textOf,
} from "./lib/tiny-html.ts";

// ── The eleven checks ─────────────────────────────────────────────────────

const CHECKS = {
  repeats: "Repeated or empty headings, repeated dates and register cards",
  locale: "Source-language prose on an English page",
  country: "Country shown Unverified against a documented record",
  madeWith: `Fewer than ${MADE_WITH_MIN} "Made with" items on a compound dish`,
  technique: "Technique contradicts the dish's form",
  nativeName: "Component carries the dish's name or a foreign script",
  internal: "Internal strings and zero-edit lines",
  untold: "Recorded note the page does not tell, or a question left unanswered",
  unchecked: '"Not checked against a source" on a page that cites sources',
  storage: "Claim that food keeps without a refrigerator, with no safety line",
  deadLinks: "Link to a Gustale page that does not exist",
} as const;
type Check = keyof typeof CHECKS;

/** A sparse strip needs research, not a code fix, so it does not fail a run. */
const ADVISORY: ReadonlySet<Check> = new Set(["madeWith"]);

/** `\b` so that "10 edits" is not "0 edits". */
const INTERNAL = /nano-banana|antigravity|\bhermes\b|\b0 edits\b/i;

/** Fewer foreign letters than this is a name or a term, not prose. */
const PROSE_LETTERS = 12;

/** The share of a note's words one text must carry. The page's own rule. */
const TOLD = 0.8;

type Finding = Record<Check, string[]>;
const empty = (): Finding => ({
  repeats: [],
  locale: [],
  country: [],
  madeWith: [],
  technique: [],
  nativeName: [],
  internal: [],
  untold: [],
  unchecked: [],
  storage: [],
  deadLinks: [],
});

// ── The page ──────────────────────────────────────────────────────────────

/** Places where the source's own words, or a second copy, are expected. */
function isApparatus(el: El): boolean {
  const cls = el.attrs.class ?? "";
  return (
    el.attrs["aria-hidden"] === "true" ||
    (el.attrs.lang !== undefined && !el.attrs.lang.startsWith("en")) ||
    ["blockquote", "cite", "template", "noscript"].includes(el.tag) ||
    /\b(dp-original|dp-drawer|dp-sidenote|dp-journey__summary|dp-kicker)\b/.test(
      cls,
    )
  );
}

function factValue(main: El, label: RegExp): string | null {
  const row = all(main, (el) => el.tag === "tr").find((tr) =>
    all(tr, (el) => el.tag === "th").some((th) => label.test(textOf(th))),
  );
  const cell = row && all(row, (el) => el.tag === "td")[0];
  return cell ? textOf(cell) : null;
}

const LEAVES = new Set([
  "p",
  "li",
  "dt",
  "dd",
  "td",
  "th",
  "h2",
  "h3",
  "h4",
  "h5",
  "figcaption",
  "summary",
  "span",
  "a",
  "em",
  "strong",
  "small",
  "cite",
  "div",
]);

/** The elements whose own text nodes carry prose. */
function proseBlocks(main: El): string[] {
  return all(main, (el) => LEAVES.has(el.tag), isApparatus)
    .map((el) =>
      el.children
        .filter((c) => typeof c === "string")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

/** The site's own pages a page links to, without the query and the anchor. */
export function internalLinks(html: string): string[] {
  const main = all(parseHtml(html), (el) => el.tag === "main")[0];
  if (!main) return [];
  return [
    ...new Set(
      all(main, (el) => el.tag === "a")
        .map((el) => (el.attrs.href ?? "").split(/[?#]/)[0] ?? "")
        .filter((href) => /^\/(?!\/)/.test(href)),
    ),
  ];
}

export function auditPage(html: string, r: DishRecord): Finding {
  const out = empty();
  const root = parseHtml(html);
  const main = all(root, (el) => el.tag === "main")[0] ?? root;

  // 1. Repeats. The ledger repeats every claim by design, so it is left out.
  const sections = sectionsOf(main, isApparatus).filter(
    (s) => !/^sources\b/i.test(s.chapter),
  );
  const headings = new Map<string, number>();
  for (const s of sections) {
    const key = s.heading.toLowerCase();
    headings.set(key, (headings.get(key) ?? 0) + 1);
  }
  for (const [heading, n] of headings) {
    if (n > 1) out.repeats.push(`heading ×${n}: "${heading}"`);
  }
  // A heading over nothing promises something the page does not have.
  sections.forEach((s, i) => {
    const parent = Number(sections[i + 1]?.level ?? 0) > s.level;
    if (s.level === 3 && s.id && !s.text && !parent && !s.hasMedia) {
      out.repeats.push(`empty heading: "${s.heading}"`);
    }
  });

  // A date is repeated when another block tells the SAME EVENT. The year
  // alone is not enough: a dish can have two events in 2024.
  const beats = (r.journey.beats ?? []).filter(
    (b) => b.confidence !== "legacy_unverified" && b.yearApprox >= 1000,
  );
  const told = new Map<string, Set<string>>();
  for (const beat of beats) {
    const text = `${beat.title ?? ""}. ${beat.label}. ${beat.yearApprox}`;
    const own = (s: { heading: string; text: string }) =>
      beat.title
        ? s.heading === beat.title || s.text.includes(beat.title)
        : false;
    const timeline = (s: { block: string }) =>
      /^(timeline|history)$/i.test(s.block.split(" / ")[1] ?? "");
    // An inscription lives in the register callout, not on the timeline. That
    // is its first telling, and a second callout is counted below.
    const onTimeline = sections.some(
      (s) =>
        own(s) ||
        (timeline(s) && s.text.includes(String(beat.label).slice(0, 40))),
    );
    if (!onTimeline && registersIn(text).length > 0) continue;
    for (const s of sections) {
      if (own(s) || timeline(s)) continue;
      const again = [s.heading, ...sentences(s.text)].some(
        (line) =>
          yearsIn(line).includes(beat.yearApprox) &&
          sameFact({ text: line }, { text }, r.dishWords),
      );
      if (again)
        told.set(
          String(beat.yearApprox),
          (told.get(String(beat.yearApprox)) ?? new Set()).add(s.block),
        );
    }
  }
  for (const [year, blocks] of told) {
    out.repeats.push(
      `date ${year} told again under: ${[...blocks].join("; ")}`,
    );
  }
  const registers = new Map<string, number>();
  for (const s of sections) {
    for (const reg of registersIn(`${s.heading}. ${s.text}`)) {
      registers.set(reg.name, (registers.get(reg.name) ?? 0) + 1);
    }
  }
  for (const [name, n] of registers) {
    if (n > 1) out.repeats.push(`register ×${n}: ${name}`);
  }

  // 2. Locale.
  for (const block of new Set(proseBlocks(main))) {
    let text = block;
    for (const own of r.ownLanguage) text = text.replaceAll(own, " ");
    const foreign = Math.round(
      foreignScriptRatio(text) * (text.match(/\p{L}/gu)?.length ?? 0),
    );
    if (
      foreign >= PROSE_LETTERS &&
      foreignScriptRatio(text) > LEAKAGE_THRESHOLD
    ) {
      out.locale.push(block.slice(0, 80));
    }
  }

  // 3. Country.
  const country = factValue(main, /associated with/i);
  if (country && /unverified/i.test(country) && r.documentedCountry) {
    out.country.push(
      `"${country}" with ${r.documentedCountry} documented records`,
    );
  }

  // 4. Made with.
  const strip = all(main, (el) =>
    /\bdish-first__ing-list\b/.test(el.attrs.class ?? ""),
  )[0];
  const pills = strip ? all(strip, (el) => el.tag === "li").length : 0;
  if (isCompoundDish(r.family) && pills < MADE_WITH_MIN) {
    out.madeWith.push(`${pills} shown, ${r.ingredientRows} recorded`);
  }

  // 5. Technique.
  const shown = factValue(main, /^technique/i);
  for (const [slug, label] of Object.entries(TECHNIQUES)) {
    if (!shown || !new RegExp(`\\b${label}\\b`, "i").test(shown)) continue;
    const why = techniqueConflict(slug, r.family, r.methods, r.description);
    if (why) out.technique.push(`${label} on ${r.family ?? "a dish"}: ${why}`);
  }

  // 6. Component names. Only the diagram and the ingredient list are read:
  // the dish's own name belongs in the header.
  const anatomy = all(main, (el) =>
    /\b(anatomy|dish-anatomy|field-guide|dp-made)/.test(el.attrs.class ?? ""),
  );
  const printed = new Set(
    anatomy.flatMap((el) =>
      all(el, () => true).map((e) =>
        e.children
          .filter((c) => typeof c === "string")
          .join("")
          .trim(),
      ),
    ),
  );
  for (const part of r.badNativeNames) {
    if (printed.has(part.native))
      out.nativeName.push(`${part.label}: ${part.native}`);
  }

  // 7. Internal strings, in the source too: island props are public.
  const hit = html.match(new RegExp(INTERNAL, "gi"));
  if (hit)
    out.internal.push([...new Set(hit.map((h) => h.toLowerCase()))].join(", "));

  // 8. Notes. One text on the page has to carry the note: its words spread
  // over the whole page prove nothing.
  const texts = all(main, (el) =>
    ["p", "li", "dd", "td", "tr"].includes(el.tag),
  ).map((el) => textOf(el));
  const ignore = new Set([...r.dishWords, ...WEAK]);
  for (const n of r.notes) {
    // An inscription is told by the register callout, in its own words.
    const inRegister = registersIn(n.text);
    if (
      inRegister.length > 0 &&
      inRegister.every((reg) => registers.has(reg.name))
    )
      continue;
    if (!texts.some((t) => coverage(n.text, t, ignore) >= TOLD))
      out.untold.push(`${n.kind}: ${n.label}`);
  }

  // 9. The notice at the top against the sources further down.
  if (
    r.citedSources > 0 &&
    /has not been checked against a source/i.test(textOf(main))
  )
    out.unchecked.push(`${r.citedSources} sources cited`);

  // 10. The safety line has to stand in the same block as the claim.
  for (const n of r.notes) {
    if (!isStorageClaim(n.text)) continue;
    const alone = texts.some(
      (t) => t.includes(n.text) && !t.includes(STORAGE_SAFETY.text),
    );
    if (alone) out.storage.push(`${n.kind}: ${n.label}`);
  }
  return out;
}

// ── The records ───────────────────────────────────────────────────────────

// biome-ignore lint/suspicious/noExplicitAny: the API's JSON, read defensively.
type Json = any;

interface DishRecord {
  /** The practice notes with English text, one entry per note. */
  notes: { kind: string; label: string; text: string }[];
  /** Independent documents (not Wikipedia) the depth records cite. */
  citedSources: number;
  journey: { beats?: Json[] };
  family: string | null;
  methods: string[];
  description: string | null;
  dishWords: ReadonlySet<string>;
  documentedCountry: number;
  ingredientRows: number;
  badNativeNames: { label: string; native: string }[];
  /**
   * Names and source titles, longest first. A name in its own script and a
   * document cited by its own title are right on an English page.
   */
  ownLanguage: string[];
  findings: Finding;
}

export function auditRecord(raw: Json): DishRecord {
  const { detail, journey } = raw;
  const depth = raw.depth as DishDepthResponse;
  const findings = empty();
  const dims: Json[] = detail.dimensions ?? [];
  const family = dims.find((d) => d.vocabulary === "family")?.slug ?? null;
  const methods = (detail.preparations ?? []).map((p: Json) => p.methodSlug);
  const beats: Json[] = journey.beats ?? [];
  const field = (what: string, text: string | null | undefined) => {
    if (text?.trim() && !isDisplayCopy(text)) findings.locale.push(what);
  };

  for (const [i, c] of (depth.culture ?? []).entries()) {
    field(`culture ${i + 1} text`, c.label);
    field(`culture ${i + 1} place`, c.placeLabel);
    field(`culture ${i + 1} period`, c.periodLabel);
    field(`culture ${i + 1} note`, c.scopeNote);
  }
  for (const [i, v] of (depth.venues?.history ?? []).entries()) {
    field(`venue ${i + 1} place`, v.placeLabel);
    field(`venue ${i + 1} years`, v.yearsLabel);
  }
  for (const [i, b] of beats.entries()) {
    field(`beat ${i + 1} title`, b.title);
    field(`beat ${i + 1} place`, b.placeName);
    field(`beat ${i + 1} date`, b.dateLabel);
  }

  const support = detail.origin
    ? countrySupport({
        isoCode: detail.origin.isoCode,
        name: detail.origin.name,
        depth,
        beats: beats.filter((b) => b.confidence !== "legacy_unverified"),
      })
    : { documented: false, count: 0, claimIds: [] };
  const places: Json[] = raw.atlas?.placesAndTraditions ?? [];
  if (
    support.documented &&
    places.some(
      (p) =>
        p.isoCode === detail.origin.isoCode &&
        p.evidence?.status !== "documented",
    )
  ) {
    findings.country.push(
      `${detail.origin.name}: ${support.count} documented records`,
    );
  }

  const ingredientRows = (detail.ingredients ?? []).length;
  if (isCompoundDish(family) && ingredientRows < MADE_WITH_MIN) {
    findings.madeWith.push(`${ingredientRows} ingredient rows`);
  }
  for (const d of dims.filter((x) => x.vocabulary === "technique")) {
    const why = techniqueConflict(
      d.slug,
      family,
      methods,
      detail.dish.shortDescription,
    );
    if (why) findings.technique.push(`${d.slug}: ${why}`);
  }

  const dishNames = [
    detail.dish.name,
    detail.dish.canonicalName,
    ...(detail.names ?? []).map((n: Json) => n.name),
  ].filter(Boolean);
  const badNativeNames = (depth.anatomy?.parts ?? [])
    .filter((p) =>
      nativeNameProblem(p.labelZh, dishNames, detail.origin?.isoCode),
    )
    .map((p) => ({ label: p.label, native: (p.labelZh as string).trim() }));
  findings.nativeName.push(
    ...badNativeNames.map((p) => `${p.label}: ${p.native}`),
  );

  const ownLanguage = new Set<string>(dishNames);
  const collect = (value: Json, key = ""): void => {
    if (typeof value === "string") {
      if (
        /^(name|nameGloss|nativeName|labelLocal|title|publisher|citationText|canonicalName)$/.test(
          key,
        )
      )
        ownLanguage.add(value.trim());
      return;
    }
    if (value === null || typeof value !== "object") return;
    for (const [k, v] of Object.entries(value)) {
      // A citation's label is its title. A beat's title is page copy.
      if (key === "citation" && k === "label" && typeof v === "string")
        ownLanguage.add(v.trim());
      else if (k !== "beats") collect(v, Array.isArray(value) ? key : k);
    }
  };
  collect(raw);
  for (const b of beats) collect(b.source, "source");

  const hit = JSON.stringify(raw).match(new RegExp(INTERNAL, "gi"));
  if (hit)
    findings.internal.push(
      [...new Set(hit.map((h) => h.toLowerCase()))].join(", "),
    );

  // One entry per TEXT: a note can carry what changes, how it is done and
  // what the diner notices, and the page may place them apart.
  const notes = (depth.practice?.notes ?? []).flatMap((n) =>
    [
      n.whatChanges,
      n.howAchieved,
      n.whatIsPerceived,
      n.sensoryText,
      n.instructionText,
      n.answerText,
      n.difference,
    ]
      .filter((text): text is string => Boolean(text && isDisplayCopy(text)))
      .map((text) => ({ kind: n.kind, label: n.label, text })),
  );
  const cited = [
    ...(depth.practice?.notes ?? []),
    ...(depth.culture ?? []),
  ].flatMap((n) => n.citation?.href ?? n.citation?.title ?? []);

  return {
    journey,
    notes,
    citedSources: new Set(cited.filter((c) => !/wiki(pedia|data)/i.test(c)))
      .size,
    family,
    methods,
    description: detail.dish.shortDescription ?? null,
    dishWords: keywords(detail.dish.name),
    documentedCountry: support.documented ? support.count : 0,
    ingredientRows,
    badNativeNames,
    ownLanguage: [...ownLanguage]
      .filter((t) => !isDisplayCopy(t) && t)
      .sort((a, b) => b.length - a.length),
    findings,
  };
}

// ── Reading ───────────────────────────────────────────────────────────────

function args(name: string): string[] {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === `--${name}` && process.argv[i + 1])
      out.push(process.argv[i + 1] as string);
  });
  return out;
}

async function get(url: string): Promise<Response> {
  let last: unknown;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": "gustale-audit" },
      });
      if (res.ok || (res.status < 500 && res.status !== 429)) return res;
      last = `HTTP ${res.status}`;
    } catch (err) {
      last = err;
    }
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
  throw new Error(`${url}: ${last}`);
}

async function json(url: string): Promise<Json> {
  const res = await get(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function listSlugs(api: string): Promise<string[]> {
  const slugs = new Set<string>();
  for (;;) {
    const page = await json(`${api}/api/dishes?limit=100&offset=${slugs.size}`);
    const rows: Json[] =
      page.items ??
      page.dishes ??
      Object.values(page).find(Array.isArray) ??
      [];
    const before = slugs.size;
    for (const row of rows) slugs.add(row.slug);
    if (slugs.size === before) return [...slugs].sort();
  }
}

async function main() {
  const [dataDir] = args("data");
  const [htmlDir] = args("html");
  const api = args("api")[0] ?? "https://api.gustale.com";
  const site = args("site")[0] ?? "https://gustale.com";
  const only = args("slug");
  const slugs =
    only.length > 0
      ? only
      : dataDir
        ? readdirSync(dataDir)
            .filter((f) => /^[a-z0-9].*\.json$/.test(f))
            .map((f) => f.slice(0, -5))
            .sort()
        : await listSlugs(api);

  const pages: Record<string, Finding> = {};
  const records: Record<string, Finding> = {};
  const unread: string[] = [];

  // Most links are on every page, so each address is asked for once.
  const answers = new Map<string, Promise<boolean>>();
  const exists = (href: string) => {
    const known = answers.get(href) ?? get(`${site}${href}`).then((r) => r.ok);
    answers.set(href, known);
    return known;
  };

  const one = async (slug: string) => {
    try {
      const raw = dataDir
        ? JSON.parse(readFileSync(join(dataDir, `${slug}.json`), "utf8"))
        : {
            detail: await json(`${api}/api/dishes/${slug}`),
            depth: await json(`${api}/api/dishes/${slug}/depth`),
            atlas: await json(`${api}/api/dishes/${slug}/atlas`),
            journey: await json(`${api}/api/dishes/${slug}/journey`),
          };
      const record = auditRecord(raw);
      let html: string;
      if (htmlDir) {
        const file = [
          join(htmlDir, `${slug}.html`),
          join(htmlDir, "dishes", slug, "index.html"),
          join(htmlDir, "dishes", `${slug}.html`),
        ].find(existsSync);
        if (!file) throw new Error(`no HTML for ${slug} in ${htmlDir}`);
        html = readFileSync(file, "utf8");
      } else {
        const res = await get(`${site}/dishes/${slug}`);
        if (!res.ok) throw new Error(`${slug}: HTTP ${res.status}`);
        html = await res.text();
      }
      if (!html.includes("dp-header"))
        throw new Error(`${slug}: not a dish page`);
      records[slug] = record.findings;
      const finding = auditPage(html, record);
      // 11. Links. Only a served site can answer, so saved HTML is skipped.
      if (!htmlDir) {
        for (const href of internalLinks(html)) {
          if (!(await exists(href))) finding.deadLinks.push(href);
        }
      }
      pages[slug] = finding;
    } catch (err) {
      unread.push(`${slug}: ${err instanceof Error ? err.message : err}`);
    }
  };
  const queue = [...slugs];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let s = queue.shift(); s; s = queue.shift()) await one(s);
    }),
  );

  // ── The report ──────────────────────────────────────────────────────────
  const verbose = process.argv.includes("--verbose");
  let failed = false;
  console.log(
    `${Object.keys(pages).length} of ${slugs.length} dishes audited\n`,
  );
  console.log("Page  Records  Check");
  for (const check of Object.keys(CHECKS) as Check[]) {
    const onPage = Object.keys(pages)
      .filter((s) => pages[s]?.[check].length)
      .sort();
    const inRecords = Object.keys(records)
      .filter((s) => records[s]?.[check].length)
      .sort();
    if (onPage.length > 0 && !ADVISORY.has(check)) failed = true;
    // Repeats are a property of the page. The tables may overlap.
    const stored = check === "repeats" ? "-" : String(inRecords.length);
    console.log(
      `${String(onPage.length).padStart(4)}  ${stored.padStart(7)}  ${CHECKS[check]}${ADVISORY.has(check) ? " (advisory)" : ""}`,
    );
    if (onPage.length > 0)
      console.log(`      on the page: ${onPage.join(", ")}`);
    if (inRecords.length > 0 && inRecords.join() !== onPage.join()) {
      console.log(`      in records:  ${inRecords.join(", ")}`);
    }
    if (verbose) {
      for (const s of onPage)
        for (const line of pages[s]?.[check] ?? [])
          console.log(`        ${s}: ${line}`);
    }
  }
  const [out] = args("json");
  if (out)
    writeFileSync(
      out,
      `${JSON.stringify({ audited: Object.keys(pages).length, pages, records, unread }, null, 2)}\n`,
    );
  if (unread.length > 0) {
    console.log(`\nNOT AUDITED (${unread.length}):\n  ${unread.join("\n  ")}`);
    process.exitCode = 2;
  } else {
    process.exitCode = failed ? 1 : 0;
    console.log(
      failed
        ? "\nFAIL: a critical check found a defect on a page."
        : "\nPASS: no critical defect on any page.",
    );
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith("audit_dish_quality.ts"))
  await main();
