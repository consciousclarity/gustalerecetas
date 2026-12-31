/**
 * The rules behind the four chapters.
 *
 * Each case is a page that was wrong, reduced to the record that made it
 * wrong. The dish names are examples; no rule names a dish.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DishDepthResponse } from "../dishDepth.ts";
import { buildDishChapters, type ChapterBeat } from "./chapters.ts";
import { exceptionBadge, SourceLedger } from "./citations.ts";
import { countrySupport } from "./countryStatus.ts";
import { registersIn, sameFact, sentences, yearsIn } from "./facts.ts";
import { buildMadeWith } from "./madeWith.ts";
import {
  componentNativeName,
  displayCopy,
  foreignScriptRatio,
  isDisplayCopy,
  originalExcerpt,
} from "./script.ts";
import { displayTechnique, techniqueConflict } from "./technique.ts";

// ── Small records ─────────────────────────────────────────────────────────

const cite = (title: string) => ({
  label: title,
  title,
  href: null,
  publisher: null,
  year: null,
});

const culture = (over: Record<string, unknown>) => ({
  id: `c-${over.label}`,
  kind: "serving",
  placeLabel: "Thailand",
  periodLabel: null,
  scopeNote: null,
  confidence: "documented",
  attributedTo: null,
  evidence: "documented",
  citation: cite("A source"),
  ...over,
});

const note = (over: Record<string, unknown>) => ({
  id: `n-${over.label}`,
  sequence: 1,
  dimension: null,
  labelLocal: null,
  whatChanges: null,
  howAchieved: null,
  whatIsPerceived: null,
  sensoryText: null,
  instructionText: null,
  questionText: null,
  answerText: null,
  country: null,
  region: null,
  contextKind: null,
  difference: null,
  studyKind: null,
  studyPayload: {},
  scopeCaption: null,
  altText: null,
  scopeNote: null,
  ...over,
});

const beat = (over: Partial<ChapterBeat>): ChapterBeat => ({
  id: `b-${over.title}`,
  title: null,
  label: "",
  placeName: "Bangkok, Thailand",
  dateLabel: null,
  yearApprox: null,
  confidence: "documented",
  source: { id: "s-beat", title: "The beat's source" },
  ...over,
});

const form = (
  id: string,
  label: string,
  region: string,
  over: Record<string, unknown> = {},
) => ({
  id,
  label,
  labelLocal: null,
  country: "Malaysia",
  region,
  whatChanges: `What ${label} changes.`,
  howAchieved: null,
  whatIsPerceived: null,
  targetDishSlug: null,
  evidence: "documented",
  axes: {},
  ...over,
});

function build(over: Record<string, unknown> = {}) {
  const {
    cultureItems = [],
    notes = [],
    venues = [],
    ...rest
  } = over as {
    cultureItems?: unknown[];
    notes?: unknown[];
    venues?: unknown[];
  };
  return buildDishChapters({
    dishName: "Tom Yum",
    countryName: "Thailand",
    isoCode: "TH",
    summary: null,
    sensory: null,
    variants: [],
    beats: [],
    sources: [],
    depth: {
      culture: cultureItems,
      practice: { notes },
      venues: { today: [], history: venues },
      nameTrail: [],
      stories: [],
      anatomy: { media: null, parts: [] },
    } as unknown as DishDepthResponse,
    ...rest,
  } as never);
}

// ── 1. One owner per fact ─────────────────────────────────────────────────

describe("fact ownership", () => {
  const inscribed = {
    title: "The soup enters the Representative List",
    label:
      "The committee inscribed the soup on UNESCO's Representative List of the Intangible Cultural Heritage of Humanity.",
    dateLabel: "3 December 2024",
    yearApprox: 2024,
  };

  it("an inscription recorded three times makes one register card", () => {
    const c = build({
      beats: [beat(inscribed)],
      cultureItems: [
        culture({
          kind: "occasion",
          label:
            "UNESCO inscribed the soup on its Representative List in 2024.",
        }),
      ],
      notes: [
        note({
          kind: "present_day",
          label: "Inscribed by UNESCO",
          difference:
            "On 3 December 2024 the committee inscribed the soup on the Representative List.",
          contextKind: "documented_reception",
        }),
      ],
    });
    assert.equal(c.chronicle.registers.length, 1);
    assert.equal(c.chronicle.registers[0]?.year, 2024);
    assert.equal(
      c.chronicle.beats.length,
      0,
      "it is a card, not also a timeline row",
    );
    assert.equal(c.chronicle.statements.length, 0);
    assert.equal(c.chronicle.standing.length, 0);
    assert.equal(c.table.statements.length, 0);
  });

  it("a bid, a dossier and a promise are not an entry", () => {
    for (const text of [
      "The province is preparing a UNESCO dossier for the Representative List.",
      "The minister agreed to gazette the dish as national heritage.",
      "The dish was nominated for the UNESCO Representative List.",
    ]) {
      assert.deepEqual(registersIn(text), [], text);
    }
  });

  it("a dated event on the timeline is not told again as culture", () => {
    const c = build({
      beats: [
        beat({
          title: "A cookbook prints prawn soup",
          label: "A royal cookbook prints a recipe for prawn soup.",
          yearApprox: 1964,
          dateLabel: "1964",
        }),
      ],
      cultureItems: [
        culture({
          kind: "meaning",
          label: "A royal cookbook of 1964 prints a recipe for prawn soup.",
        }),
      ],
    });
    assert.equal(c.chronicle.beats.length, 1);
    assert.equal(c.chronicle.statements.length, 0);
  });

  it("an undated record of the timeline's own source is not told again", () => {
    const c = build({
      beats: [
        beat({
          title: "The oldest cookbooks record only fish tom yum",
          label: "The oldest cookbooks give only fish tom yum",
          dateLabel: "Reign of Rama V (1868–1910)",
          locator: "ตำรากับข้าวที่เก่าแก่ที่สุดสมัยรัชกาลที่ 5 ระบุไว้แต่ต้มยำปลา",
          source: { id: "s", title: "A department" },
        }),
      ],
      cultureItems: [
        culture({
          label:
            "The oldest cookbooks, from the reign of Rama V, list only fish tom yum, made with climbing perch.",
          citation: cite("A department"),
        }),
      ],
    });
    assert.equal(c.table.statements.length, 0);
    assert.equal(c.chronicle.beats.length, 1);
  });

  it("a sentence about two registers gives each row its own clause", () => {
    const c = build({
      notes: [
        note({
          kind: "present_day",
          label: "Inscribed and listed",
          contextKind: "documented_reception",
          difference:
            "The soup is registered as a national intangible cultural heritage, and it is inscribed on UNESCO's Representative List of the Intangible Cultural Heritage of Humanity.",
        }),
      ],
    });
    const texts = c.chronicle.registers.map((r) => r.statement?.text);
    assert.equal(texts.length, 2);
    assert.ok(texts.every(Boolean), "no register is a bare name");
    assert.notEqual(texts[0], texts[1]);
  });

  it("a sentence that weighs the tastes is about flavor, not service", () => {
    const c = build({
      cultureItems: [
        culture({
          label: "The guide describes a balance of sour, sweet, hot and salty.",
        }),
        culture({
          label: "It is eaten with rice.",
          placeLabel: "Bangkok",
          periodLabel: "Today",
        }),
      ],
    });
    assert.equal(c.essence.statements.length, 1);
    assert.equal(c.table.statements.length, 1);
    assert.equal(c.table.statements[0]?.meta, "Bangkok", "today is assumed");
  });

  it("two events in one year are two facts", () => {
    assert.equal(
      sameFact(
        { text: "In 2024 the committee inscribed the soup in Asunción." },
        { text: "In 2024 a street cook denied she would close her stall." },
      ),
      false,
    );
  });

  it("the long description leaves the timeline's events to the timeline", () => {
    const c = build({
      about:
        "Rice is tossed in hot oil. By 1960 an American cookbook printed the dish. In 2018 the state named it a national dish.",
      beats: [
        beat({
          title: "An American cookbook",
          yearApprox: 1960,
          dateLabel: "1960",
        }),
      ],
    });
    assert.deepEqual(c.essence.about, [
      "Rice is tossed in hot oil. In 2018 the state named it a national dish.",
    ]);
  });

  it("keeps another event of the same year in the description", () => {
    const c = build({
      about: "In 1960 the harbour market moved across the river.",
      beats: [
        beat({
          title: "An American cookbook prints a recipe",
          yearApprox: 1960,
        }),
      ],
    });
    assert.equal(c.essence.about.length, 1);
  });

  it("keeps every recorded detail of a form", () => {
    const c = build({
      variants: [
        form("v1", "Gianyar style", "Gianyar", {
          howAchieved: "Buried under rice husks.",
          axes: {
            fat_sweetener_acid: "coconut oil, shrimp paste",
            structure_assembly: "whole bird in banana leaf",
          },
        }),
        form("v2", "Gilimanuk style", "Gilimanuk"),
      ],
    });
    assert.deepEqual(
      c.craft.rows[0]?.more.map((m) => m.text),
      [
        "whole bird in banana leaf",
        "coconut oil, shrimp paste",
        "Buried under rice husks.",
      ],
    );
  });

  it("answers every recorded question, and asks none it cannot answer", () => {
    const c = build({
      notes: [
        note({
          label: "Is it safe?",
          kind: "question",
          questionText: "Does the lime juice kill the parasites?",
          answerText: "No. Marinating does not destroy them.",
          citation: cite("A health authority"),
          evidence: "documented",
        }),
        note({
          label: "Who knows?",
          kind: "question",
          questionText: "Who made it first?",
        }),
      ],
    });
    assert.deepEqual(
      c.table.questions.map((q) => [q.label, q.text, q.number]),
      [
        [
          "Does the lime juice kill the parasites?",
          "No. Marinating does not destroy them.",
          1,
        ],
      ],
    );
    assert.equal(c.chapterSources.table[0]?.title, "A health authority");
    assert.equal(c.citesSources, true);
  });

  it("keeps two methods that share most of their words", () => {
    const method = (label: string, whatChanges: string) =>
      note({
        label,
        kind: "preparation",
        dimension: "cooking_technique",
        whatChanges,
      });
    const c = build({
      notes: [
        method(
          "Raw",
          "Raw marinated meat and partly cooked rice are layered together and cooked in one sealed pot.",
        ),
        method(
          "Cooked",
          "The meat and rice are cooked separately before being layered and combined.",
        ),
        method("Cooked again", "Meat and rice are cooked separately."),
      ],
    });
    assert.deepEqual(
      c.craft.summary.map((t) => t.label),
      ["Raw", "Cooked"],
    );
  });

  it("keeps every tasting note, a dated one too, and links to other dishes", () => {
    const c = build({
      notes: [
        note({ label: "A", kind: "sensory", sensoryText: "Sour and hot." }),
        note({
          label: "B",
          kind: "sensory",
          sensoryText: "A 2001 entry calls it a mild dish in a creamy sauce.",
        }),
        note({
          label: "C",
          kind: "component_link",
          whatChanges: "A dry form is sold beside it.",
        }),
      ],
    });
    assert.equal(c.essence.portrait, "Sour and hot.");
    assert.deepEqual(
      c.essence.notes.map((n) => n.label),
      ["B"],
    );
    assert.deepEqual(
      c.craft.components.map((n) => n.label),
      ["C"],
    );
  });

  it("numbers the documents a place rests on", () => {
    const c = build({
      places: [
        {
          id: "assoc-0001-x",
          name: "West Sumatra",
          sources: [cite("A food journal"), cite("A heritage page")],
        },
        { id: "assoc-0002-x", name: "Indonesia", sources: [] },
      ],
    });
    assert.deepEqual(c.placeNumbers, { "assoc-0001-x": [1, 2] });
    assert.deepEqual(
      c.chapterSources.table.map((s) => s.title),
      ["A food journal", "A heritage page"],
    );
    assert.equal(
      c.sources[0]?.notes[0]?.claim,
      "Where it belongs: West Sumatra",
    );
  });

  it("does not count Wikipedia as a source the page cites", () => {
    const c = build({
      notes: [
        note({
          label: "A",
          kind: "at_the_table",
          instructionText: "Eat it hot.",
          citation: {
            ...cite("Tom yum"),
            href: "https://en.wikipedia.org/wiki/Tom_yum",
          },
        }),
      ],
    });
    assert.equal(c.citesSources, false);
  });

  it("keeps a venue's explanation and its other dates", () => {
    const c = build({
      beats: [
        beat({ title: "A stall opens", yearApprox: 1956, dateLabel: "1956" }),
      ],
      venues: [
        {
          id: "venue-0001",
          name: "The museum",
          nameGloss: "No recent source confirms that it is open.",
          placeLabel: "Jiulongpo",
          role: "long_standing",
          yearsLabel: "1956, moved in 1988",
          evidence: "likely",
          citation: cite("S"),
        },
      ],
    });
    const [museum] = c.table.venues;
    assert.equal(museum?.note, "No recent source confirms that it is open.");
    assert.equal(museum?.years, "1956, moved in 1988");
  });

  it("does not end a sentence at an abbreviation", () => {
    assert.equal(
      sentences("It opened in St. Louis c. 1900. It closed later.").length,
      2,
    );
  });

  it("reads Buddhist-era years", () => {
    assert.deepEqual(yearsIn("พ.ศ. 2567"), [2024]);
  });

  it("surfaces sourced process mechanisms in craft.mechanisms and excludes unsourced ones", () => {
    const c = build({
      notes: [
        note({
          id: "n-sourced",
          kind: "preparation",
          dimension: "cooking_technique",
          label: "Salting aubergine",
          whatChanges: "Draws moisture before frying.",
          mechanismText:
            "Osmotic water draw collapses spongy parenchyma air pockets, reducing oil uptake.",
          citation: cite("Food Chemistry Reference"),
        }),
        note({
          id: "n-unsourced",
          kind: "preparation",
          dimension: "cooking_technique",
          label: "Unsourced claim",
          whatChanges: "Rest before slicing.",
          mechanismText: "Unsourced explanation that must be withheld.",
          citation: null,
        }),
      ],
    });
    assert.equal(c.craft.mechanisms.length, 1);
    assert.equal(c.craft.mechanisms[0]?.label, "Salting aubergine");
    assert.ok(c.craft.mechanisms[0]?.number !== null);
    assert.ok(
      c.chapterSources.craft.some(
        (s) => s.title === "Food Chemistry Reference",
      ),
    );
  });
});

// ── 2. Citations ──────────────────────────────────────────────────────────

describe("citations", () => {
  it("one document has one number, however it is cited", () => {
    const ledger = new SourceLedger();
    const a = ledger.cite({
      title: "Laksa",
      url: "https://www.example.sg/laksa/",
    });
    const b = ledger.cite({
      label: "Laksa (Infopedia)",
      href: "http://example.sg/laksa#top",
    });
    assert.equal(a, b);
    assert.equal(ledger.entries().length, 1);
  });

  it("two articles behind one path are two documents", () => {
    const ledger = new SourceLedger();
    const url = "https://www.korea.net/NewsFocus/Culture/view?articleId=";
    const one = ledger.cite({ title: "One", url: `${url}130922` });
    assert.notEqual(one, ledger.cite({ title: "Two", url: `${url}156901` }));
    assert.equal(
      one,
      ledger.cite({ title: "One", url: `${url}130922&utm_source=x` }),
      "a tracking parameter is not another document",
    );
  });

  it("lists every claim a source supports, also under one anchor", () => {
    const ledger = new SourceLedger();
    for (const claim of ["Lime first", "Lime last"])
      ledger.cite({ title: "S" }, { note: { anchor: "at-the-table", claim } });
    assert.equal(ledger.entries()[0]?.notes.length, 2);
  });

  it("only exceptions carry a badge", () => {
    assert.equal(exceptionBadge({ evidence: "documented" }), null);
    assert.equal(exceptionBadge({ evidence: "likely" }), null);
    assert.equal(exceptionBadge({ evidence: "disputed" }), "Disputed");
    assert.equal(
      exceptionBadge({ evidence: "documented", oral: true }),
      "Oral tradition",
    );
    assert.equal(exceptionBadge({ evidence: null }), "Unverified");
  });

  it("a source about one form cannot document the whole dish's flavor", () => {
    const c = build({
      dishName: "Laksa",
      countryName: "Singapore",
      isoCode: "SG",
      variants: [
        form("v1", "Katong Laksa", "Katong"),
        form("v2", "Penang Asam Laksa", "Penang"),
        form("v3", "Sarawak Laksa", "Sarawak"),
      ],
      sensory: {
        flavorTags: ["rich"],
        heatLevel: "hot",
        textureTags: ["creamy"],
        evidence: "documented",
        citation: cite("JKKN — LAKSA PENANG"),
      },
    });
    assert.equal(c.essence.sensory?.number, null);
    assert.equal(c.essence.sensory?.badge, "Unverified");
    const penang = c.craft.rows.find((r) => r.key === "v2");
    assert.equal(
      penang?.numbers.length,
      1,
      "the source moved to the form it describes",
    );
    for (const r of c.craft.rows)
      if (r.key !== "v2") assert.equal(r.numbers.length, 0);
  });
});

describe("the country's status", () => {
  const support = (over: Record<string, unknown>) =>
    countrySupport({
      isoCode: "TH",
      name: "Thailand",
      depth: null,
      beats: [],
      ...over,
    } as never);

  it("is documented when a documented record places the dish there", () => {
    const s = support({
      depth: {
        culture: [
          culture({ label: "x", placeLabel: "กรุงเทพมหานคร ประเทศไทย" }),
        ],
        practice: null,
      },
    });
    assert.equal(
      s.documented,
      true,
      "the country is recognised in the record's own language",
    );
  });

  it("is not documented by a record that the dish arrived there", () => {
    const s = countrySupport({
      isoCode: "IL",
      name: "Israel",
      depth: null,
      beats: [
        {
          id: "b",
          placeName: "Tel Aviv, Israel",
          confidence: "documented",
          placeRole: "adaptation",
          source: { title: "s" },
        },
      ],
    });
    assert.equal(s.documented, false);
  });

  it("is not documented by a register note without a qualifying source", () => {
    const withEvidence = (evidence: string | undefined) =>
      support({
        depth: {
          culture: [],
          practice: {
            notes: [
              note({
                kind: "present_day",
                label: "Listed",
                country: "Thailand",
                contextKind: "documented_reception",
                difference: "Inscribed on the UNESCO Representative List.",
                evidence,
              }),
            ],
          },
        },
      }).documented;
    assert.equal(withEvidence("documented"), true);
    assert.equal(withEvidence("unverified"), false);
    assert.equal(withEvidence(undefined), false);
  });

  it("is not documented by an unverified record", () => {
    const s = support({
      depth: {
        culture: [culture({ label: "x", evidence: "unverified" })],
        practice: null,
      },
    });
    assert.equal(s.documented, false);
  });
});

// ── 3. Locale ─────────────────────────────────────────────────────────────

describe("locale isolation", () => {
  const thai = "ต้มยำกุ้งแบ่งเป็นสองประเภท คือต้มยำกุ้งน้ำใส";

  it("allows a native term inside a sentence, and not a native sentence", () => {
    assert.ok(
      isDisplayCopy(
        "The clear kind, called ต้มยำ in the capital, takes no coconut milk at all.",
      ),
    );
    assert.equal(displayCopy(thai), null);
    assert.ok(foreignScriptRatio(thai) > 0.9);
    assert.ok(
      isDisplayCopy("トムヤムクン", "ja"),
      "a Japanese page is written in Japanese",
    );
  });

  it("an untranslated record becomes an excerpt, never page copy", () => {
    assert.equal(originalExcerpt(thai)?.language, "Thai");
    const c = build({
      cultureItems: [culture({ label: thai, placeLabel: "กรุงเทพมหานคร" })],
    });
    const all = [
      ...c.table.statements,
      ...c.craft.statements,
      ...c.chronicle.statements,
    ];
    assert.equal(all.length, 1);
    assert.equal(all[0]?.text, null);
    assert.equal(all[0]?.meta, null);
    assert.equal(all[0]?.original?.text, thai);
  });
});

// ── 4. Made with, and the technique ───────────────────────────────────────

describe("made with", () => {
  const ingredients = [
    {
      name: "Coconut Milk",
      slug: "coconut-milk",
      category: "cream-and-cream-products",
    },
    {
      name: "Tamarind",
      slug: "tamarind",
      preparationNote: "Used in the Penang form",
    },
    { name: "Garlic", slug: "garlic" },
    { name: "Peanuts", slug: "peanuts", isOptional: true },
  ];
  const parts = [
    "Coconut milk broth",
    "Rice noodles",
    "Prawns",
    "Laksa leaf",
    "Serving bowl",
  ].map((label) => ({
    label,
    componentRef: label.toLowerCase().replaceAll(" ", "-"),
  }));
  const variants = [
    form("v1", "Katong Laksa", "Katong"),
    form("v2", "Penang Asam Laksa", "Penang"),
  ];

  it("joins the plate and the list, without repeats, vessels or one form's item", () => {
    const { pills, variantOnly } = buildMadeWith({
      dishName: "Laksa",
      ingredients,
      parts,
      variants,
    });
    assert.deepEqual(pills.map((p) => p.name).sort(), [
      "Coconut Milk",
      "Garlic",
      "Laksa leaf",
      "Prawns",
      "Rice noodles",
    ]);
    assert.deepEqual(
      variantOnly.map((p) => p.name),
      ["Tamarind"],
    );
  });

  it("keeps the potatoes when the saffron is listed, and the drawing comes first", () => {
    const { pills } = buildMadeWith({
      dishName: "Bouillabaisse",
      ingredients: ["Saffron", "Olive oil", "Garlic", "Onion", "Tomato"].map(
        (name) => ({ name, slug: name.toLowerCase().replace(" ", "-") }),
      ),
      parts: [
        "Poached Rockfish",
        "Langoustine",
        "Mussels",
        "Saffron Potatoes",
        "Fennel Fronds",
        "Toasted Bread",
        "Saffron Broth",
      ].map((label) => ({ label, componentRef: label })),
    });
    const names = pills.map((p) => p.name);
    assert.equal(names.length, 8);
    for (const seen of ["Saffron Potatoes", "Fennel Fronds", "Toasted Bread"]) {
      assert.ok(names.includes(seen), seen);
    }
    assert.ok(names.includes("Saffron"), "the broth is its saffron");
    assert.ok(!names.includes("Saffron Broth"));
  });

  it("does not link a chip to another ingredient's page", () => {
    const { pills } = buildMadeWith({
      dishName: "X",
      ingredients: [],
      parts: [
        { label: "Fennel Fronds", componentRef: "parsley" },
        { label: "Tiger Prawns", componentRef: "shrimp" },
      ],
    });
    assert.deepEqual(pills.map((p) => p.slug).sort(), [
      "fennel-fronds",
      "shrimp",
    ]);
  });

  it("salt does not push out the potato", () => {
    const { pills } = buildMadeWith({
      dishName: "Moussaka",
      ingredients: [
        "Tomato",
        "Béchamel sauce",
        "Eggplant",
        "Lamb",
        "Potato",
        "Onion",
        "Garlic",
        "Cinnamon",
        "Salt",
        "Black pepper",
      ].map((name) => ({ name, slug: name.toLowerCase() })),
      parts: [],
    });
    const names = pills.map((p) => p.name);
    assert.ok(names.includes("Potato"));
    assert.ok(!names.includes("Salt"));
    assert.equal(names.length, 8);
  });

  it("does not take a chicken broth for the chicken", () => {
    const { pills } = buildMadeWith({
      dishName: "X",
      ingredients: [{ name: "Chicken", slug: "chicken" }],
      parts: [{ label: "Chicken broth", componentRef: "chicken-broth" }],
    });
    assert.equal(pills.length, 2);
  });

  it("invents nothing for a dish with no records", () => {
    assert.deepEqual(
      buildMadeWith({ dishName: "X", ingredients: [], parts: [] }).pills,
      [],
    );
  });
});

describe("technique", () => {
  const t = (slug: string) => [{ slug, isPrimary: true }];

  it("a soup is never braised", () => {
    const r = displayTechnique({ family: "soup", techniques: t("braising") });
    assert.equal(r.label, "Simmering");
    assert.equal(r.rejected.length, 1);
  });

  it("a stew still is", () => {
    assert.equal(
      displayTechnique({ family: "stew", techniques: t("braising") }).label,
      "Braising",
    );
  });

  it("a cold dessert is not baked, and a tart is", () => {
    const why = (d: string) =>
      techniqueConflict("baking", null, ["dessert"], d);
    assert.ok(why("A shaved-ice dessert with beans and jellies."));
    assert.equal(why("An upside-down tart of caramelised apples."), null);
  });

  it("a dish with no technique recorded keeps its gap", () => {
    assert.equal(
      displayTechnique({ family: "soup", techniques: [] }).label,
      null,
    );
  });

  it("a value outside the list is not shown", () => {
    assert.ok(techniqueConflict("magic", null));
  });
});

// ── 5. Component names ────────────────────────────────────────────────────

describe("a component's native name", () => {
  it("never falls back to the dish's name", () => {
    const part = { label: "Coconut milk broth", labelZh: "لاكسا" };
    assert.equal(componentNativeName(part, ["Laksa", "لاكسا"], "SG"), null);
  });

  it("must be in a script the country uses", () => {
    const part = { label: "Broth", labelZh: "مرق" };
    assert.equal(componentNativeName(part, ["Laksa"], "SG"), null);
    assert.equal(componentNativeName(part, ["Harira"], "MA"), "مرق");
    assert.equal(
      componentNativeName(
        { label: "Lime leaf", labelZh: "ใบมะกรูด" },
        ["Tom Yum"],
        "TH",
      ),
      "ใบมะกรูด",
    );
  });
});

// ── A dispute has two sides ──────────────────────────────────────────────

describe("a dispute", () => {
  // The Tokyo account repeats a year and a shop the timeline already
  // carries, so the repeat filter dropped it and the page showed one side
  // of a dispute as though it were settled.
  const rairaiken = {
    title: "A shop opens in Asakusa",
    label:
      "In 1910 a Yokohama customs agent named Ozaki left government service to open Rairaiken in Tokyo's Shitamachi district.",
    dateLabel: "1910",
    yearApprox: 1910,
  };

  const yokohama = culture({
    kind: "meaning",
    placeLabel: "Yokohama",
    label: "The museum's Yokohama page calls the city the birthplace of ramen.",
    confidence: "disputed",
    evidence: "likely",
  });

  const tokyo = culture({
    kind: "meaning",
    placeLabel: "Tokyo",
    label:
      "遠山佳治 writes that ramen was born in 1910 at Rairaiken in Asakusa, Tokyo, as Shina soba.",
    confidence: "disputed",
    evidence: "documented",
  });

  const texts = (c: ReturnType<typeof build>) =>
    c.chronicle.statements.map((s) => s.text ?? "");

  it("shows both accounts, and neither is dropped as a repeat", () => {
    const c = build({
      beats: [beat(rairaiken)],
      cultureItems: [yokohama, tokyo],
    });
    assert.ok(
      texts(c).some((t) => t.includes("Yokohama")),
      "the Yokohama account shows",
    );
    assert.ok(
      texts(c).some((t) => t.includes("遠山佳治")),
      "the Tokyo account shows beside it",
    );
  });

  it("gives both accounts the Disputed badge", () => {
    const c = build({
      beats: [beat(rairaiken)],
      cultureItems: [yokohama, tokyo],
    });
    const badges = c.chronicle.statements.map((s) => s.badge);
    assert.equal(badges.length, 2);
    for (const badge of badges) assert.equal(badge, "Disputed");
  });

  it("still drops an account that is NOT disputed and only repeats", () => {
    const c = build({
      beats: [beat(rairaiken)],
      cultureItems: [
        culture({
          kind: "meaning",
          placeLabel: "Tokyo",
          label: "In 1910 a shop called Rairaiken opened in Asakusa, Tokyo.",
          confidence: "documented",
          evidence: "documented",
        }),
      ],
    });
    assert.equal(
      c.chronicle.statements.length,
      0,
      "the repeat filter still does its job",
    );
  });
});

// ── 6. Form names are never invented ──────────────────────────────────────

describe("form names", () => {
  it("keeps the recorded name when a second note folds into the same place", () => {
    const c = build({
      dishName: "Pizza Margherita",
      countryName: "Italy",
      isoCode: "IT",
      notes: [
        note({
          id: "n-roman-1",
          sequence: 1,
          kind: "preparation",
          dimension: "regional_style",
          label: "The Roman pie, often without tomato",
          whatChanges:
            "In Rome, flatbreads are often baked thin without tomato.",
        }),
        note({
          id: "n-roman-2",
          sequence: 2,
          kind: "preparation",
          dimension: "cooking_technique",
          label: "Roman dough",
          whatChanges:
            "Roman bakers roll the dough thin and crisp in an electric deck oven.",
        }),
        note({
          id: "n-naples",
          sequence: 3,
          kind: "preparation",
          dimension: "regional_style",
          label: "The Neapolitan cheese and tomato",
          whatChanges: "In Naples, the crust is soft with a raised cornicione.",
        }),
      ],
    });
    const roman = c.craft.rows.find((r) => r.key === "place:roman");
    assert.ok(roman, "Roman row exists");
    assert.equal(roman.name, "The Roman pie, often without tomato");
    assert.notEqual(roman.name, "Roman pizza margherita");
  });

  it("shows the place alone when a form has no recorded name", () => {
    const c = build({
      dishName: "Pizza Margherita",
      countryName: "Italy",
      isoCode: "IT",
      variants: [
        form("v1", "", "Naples", { country: "Italy" }),
        form("v2", "   ", "Rome", { country: "Italy" }),
      ],
    });
    assert.deepEqual(
      c.craft.rows.map((r) => r.name),
      ["Naples · Italy", "Rome · Italy"],
    );
  });

  it("keeps a single row when a second note folded details into it", () => {
    const c = build({
      dishName: "Pizza Margherita",
      countryName: "Italy",
      isoCode: "IT",
      notes: [
        note({
          id: "n-roman-1",
          sequence: 1,
          kind: "preparation",
          dimension: "regional_style",
          label: "The Roman pie, often without tomato",
          whatChanges:
            "In Rome, flatbreads are often baked thin without tomato.",
        }),
        note({
          id: "n-roman-2",
          sequence: 2,
          kind: "preparation",
          dimension: "cooking_technique",
          label: "Roman dough",
          whatChanges:
            "Roman bakers roll the dough thin and crisp in an electric deck oven.",
          citation: cite("A Roman bakery manual"),
          evidence: "documented",
        }),
      ],
    });
    assert.equal(c.craft.rows.length, 1);
    assert.equal(c.craft.rows[0]?.name, "The Roman pie, often without tomato");
    assert.equal(c.craft.rows[0]?.additions.length, 1);
    assert.equal(c.craft.rows[0]?.citations.length, 1);
  });
});
