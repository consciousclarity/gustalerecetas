# PHASE D — THE FINAL PHASE OF THE DISH FIELD GUIDE

Status: design, 2026-12-06. Base: `main` at `d90c996` (Phase C merged).

## WHAT PHASE D IS

Phases A–C built the Field Guide's **spine**: the hero, the numbered anatomy
with a real MiniMax illustration, the dated journey maps, the linked
lineage, and "Find the dish. Start a conversation."

Phase D adds what the reference pack calls *preparation and practice*:

- a **keyboard-accessible comparison** of the dish's named forms — regional
  style, cooking technique, vessel, ordering method, modern adaptation,
  component dish, related use;
- **"At the table"** — the sensory portrait and the practical instructions
  (mixing, dipping, tearing injera, seasoning gradually);
- **conversation questions** wired into `DishFindIt`'s "Start a conversation";
- **present-day contexts** by country or region, distinguishing local
  tradition from adoption, documented reception and one cook's reading;
- an **optional interactive study**, rendered ONLY when it is authored and
  genuinely instructive.

And it proves the whole thing is repeatable: **all eight reference forms**
rendered through the shared components, plus **one previously unmodeled
Atlas dish** authored through the documented workflow with **no page
component edits and no slug-specific branches**.

## THE DATA MODEL — ONE TABLE, SEVEN KINDS

Phase D's content is heterogeneous but has one shape: *a named thing, what
it changes, how it is achieved, what the diner perceives, and where it is
evidenced*. That is true of a regional style, of a vessel, of an ordering
method and of a present-day context.

So it is **one table, `dish_practice_notes`, with a `kind` discriminator**
— the same pattern `dish_journey_beats` already uses for its editorial
vocabularies.

### Why not seven tables?

Seven tables means seven importers, seven diffs, seven ledger lines and
seven places for the reader-path to go wrong. One table with a constrained
`kind` means:

- the **comparison** is a query, not a join across seven tables;
- the **at-the-table** block is a query, not a join;
- adding a kind later is a `CHECK` change, not a migration.

### Why not `dish_culture_items`?

`dish_culture_items` already carries "how the dish is eaten and served"
and is rendered by the existing Culture section. Phase D's material is
**different in kind**: it is *comparative and attributed* — "this form
differs from that form **on this named dimension**, and here is the
source" — whereas a culture item is a single attributed statement about
the dish. Overloading it would blur a distinction the reader can see, and
would change the existing Culture section's meaning.

### The table

```sql
CREATE TABLE public.dish_practice_notes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id uuid NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,

  -- WHICH KIND OF NOTE THIS IS.
  kind text NOT NULL,

  -- THE ORDER AMONG NOTES OF THE SAME KIND.
  sequence integer NOT NULL DEFAULT 1,

  -- THE COMPARISON DIMENSION: the axis on which this form differs.
  -- 'regional_style' | 'cooking_technique' | 'vessel' | 'ordering_method'
  -- | 'modern_adaptation' | 'component_dish' | 'related_use'
  -- NULL for the kinds that are not comparisons.
  dimension text,

  -- THE NOTE'S OWN NAME, in the language it is written.
  label text NOT NULL,
  -- The name as the local language writes it, when it differs.
  label_local text,

  -- WHAT CHANGES: the concrete difference, in the reader's terms.
  what_changes text,
  -- HOW THE COOK ACHIEVES IT: the technique.
  how_achieved text,
  -- WHAT THE DINER PERCEIVES: the difference in the mouth or the eye.
  what_is_perceived text,

  -- THE SENSORY PORTRAIT (kind='sensory').
  sensory_text text,
  -- THE "AT THE TABLE" INSTRUCTIONS (kind='at_the_table').
  instruction_text text,
  -- A PRACTICAL QUESTION FOR A KITCHEN (kind='question').
  question_text text,
  -- The question's answer or the thing it establishes.
  answer_text text,

  -- PRESENT-DAY CONTEXT (kind='present_day').
  country text,
  region text,
  -- 'local_tradition' | 'adoption' | 'documented_reception' | 'individual_interpretation'
  context_kind text,
  -- What actually differs, for THIS context.
  difference text,

  -- AN OPTIONAL INTERACTIVE STUDY (kind='study').
  -- 'before_after_preservation' | 'first_bite_chooser' | 'ordering_guide'
  study_kind text,
  -- The study's own JSON payload: the options, the steps, the answers.
  study_payload jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- THE OPTIONAL IMAGE FOR THIS NOTE, with its own scope and provenance.
  media_id uuid REFERENCES public.media(id) ON DELETE SET NULL,
  scope_caption text,
  alt_text text,

  -- THE EVIDENCE.
  source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  locator text,
  scope_note text,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

### The constraints

- `kind` IN ('preparation', 'sensory', 'at_the_table', 'question',
  'present_day', 'study', 'component_link')
- `dimension` IN (the seven) OR NULL
- `context_kind` IN ('local_tradition', 'adoption', 'documented_reception',
  'individual_interpretation') OR NULL
- `study_kind` IN ('before_after_preservation', 'first_bite_chooser',
  'ordering_guide') OR NULL
- **A comparison has a dimension.** `dimension IS NOT NULL` when
  `kind = 'preparation'`.
- **A present-day context has a kind and a place.**
  `context_kind IS NOT NULL` and (`country` or `region`) when
  `kind = 'present_day'`.
- **A study has a kind and a payload.**
  `study_kind IS NOT NULL` when `kind = 'study'`.
- UNIQUE `(dish_id, kind, sequence)`.

### Why a `CHECK` and not a `type`

The repo already constrains its editorial vocabularies with `CHECK`s
(`dish_journey_beats.changed_element_check` and its four siblings), on the
explicit reasoning that *"a typo in an import can never write a value the
UI cannot render."* Phase D follows that rule exactly: the reader path
never has to defend against a value it cannot draw.

## THE COMPARISON, AND THE RULE THAT MAKES IT HONEST

The comparison is the centre of Phase D, and it is easy to get wrong in a
way that is invisible: **two tabs that differ in nothing** look fine.

The blueprint's own rule (§8) is the one to enforce:

> a comparison earns its place if at least two documented examples differ
> on a named dimension.

So the comparison module renders only when:

1. there are **at least two** notes of kind `preparation`;
2. they share **one dimension** — the reader compares like with like;
3. each of them states **what changes** (`what_changes` is not null).

If any of those fails, the module renders the **simpler list** — the
reference pack's *"a clean simpler list for a single example"* — and if
there is only one note, it renders **nothing** and the section anchor is
not emitted at all.

This is a **content** rule, not a cosmetic one, and it is testable: the
component takes the notes and returns what it would render.

### The eight reference vocabularies

The dimensions are not invented. They are the eight references' own
vocabularies, and the coverage table in `docs/DISH-FIELD-GUIDE-MAPPING.md`
maps each to the dimension it exercises:

| Reference | The dimensions it needs |
|---|---|
| Bibimbap | `vessel` (dolsot), `regional_style` (Jeonju, Jinju, Tongyeong) |
| Moussaka | `cooking_method` (Greek baked), `regional_style` (Afyon), `modern_adaptation` (lentil) |
| Chongqing hot pot | `vessel` (red / split / nine-grid) |
| Century egg & tofu | `related_use` (pepper, congee), `component_dish` (pídàn) |
| Beyaynetu | `component_dish` (the accompaniments) |
| Ramen | `cooking_technique` (shoyu / shio / miso / tonkotsu) |
| Nasi Padang | `ordering_method` (hidang / pesan / bungkus) |
| Tacos al pastor | `cooking_technique` (al pastor / carnitas / pescado / guisado) |

That is the vocabulary the whole phase is accountable to.

## THE READER PATH

### The depth route

`GET /api/dishes/:slug/depth` gains one section, `practice`:

```ts
practice: {
  preparations: DepthPracticeNote[],   // kind='preparation'
  sensory:     DepthPracticeNote | null,
  atTheTable:  DepthPracticeNote[],
  questions:   DepthPracticeNote[],
  contexts:    DepthPracticeNote[],
  study:       DepthPracticeNote | null,
}
```

**The conditional-schema probe.** Phase C's lesson applies: the route must
not name a column that may not exist. Phase D's table is new, so the
route probes `information_schema` for `dish_practice_notes` and returns the
section as empty when the table is absent — **exactly** the pattern
`hasAnatomyWordColumns()` and `hasIllustrationColumns()` already use. The
route therefore ships safely BEFORE the migration is applied, which is what
makes a rollback safe.

### The web components

| Component | Renders |
|---|---|
| `DishPracticeTabs.tsx` | the comparison — a real ARIA tablist |
| `DishAtTheTable.tsx` | the sensory portrait + the instructions |
| `DishPracticeQuestions.tsx` | the kitchen questions |
| `DishPresentDay.tsx` | the contexts by country/region |
| `DishStudy.tsx` | the optional interactive study |

The comparison's tabs are a **real tablist**: `role="tablist"`, arrow-key
navigation, `aria-selected`, and a polite live region announcing the
selected form. Switching tabs **never relabels the main dish
illustration** — the illustration is outside the tab panel, and the panel
carries its own optional image with its own scope and provenance.

## THE OPTIONAL STUDY

*"Use the optional interactive study only if a reader can learn something by
operating it."*

So the study is a **separate authored payload**, not a flag. The three
kinds the reference pack names:

| `study_kind` | What the reader does | What they learn |
|---|---|---|
| `before_after_preservation` | compares the before and the after | why a century egg is not a fresh egg |
| `first_bite_chooser` | picks a first bite by taste | which accompaniment suits which palate |
| `ordering_guide` | walks the ordering steps | how hidang / pesan / bungkus differ |

**A study with an empty payload does not render.** And a study renders only
when it is `kind='study'`, has a `study_kind`, and its payload has the
shape that kind needs. The component refuses to guess.

## THE BUNDLE AND THE IMPORTER

Phase D adds one optional section to the bundle:

```yaml
practice_notes:
  - key: p-dolsot
    kind: preparation
    dimension: vessel
    sequence: 1
    label: Dolsot bibimbap
    label_local: 돌솥비빔밥
    what_changes: "..."
    how_achieved: "..."
    what_is_perceived: "..."
    source_id: s01-...
```

The bundle's `format_version` **stays at 1**. A version bump would force
every existing bundle to be rewritten, and a bundle's bytes are bound by
sha256 in `scripts/live-declared-changes.txt` — so a bump would invalidate
a review that was already given. The new section is **optional and
defaults to empty**, exactly as `journey_beats` and `journey_movements`
were added.

### The 0-delta guarantee

**Every existing bundle stays 0-delta idempotent.** The mechanism:

- the bundle section is `practice_notes: []` by default;
- the importer's diff is **keyed** — a note is identified by its `key`,
  and the diff compares the keyed row against the current row;
- a bundle with no `practice_notes` produces **no diff** for the table,
  because the diff is computed from the bundle's own keys.

The importer grows a `_write_practice_notes` beside `_write_journey_beats`,
and a `_practice_notes` step in the plan. The **ledger's declared deltas**
for a bundle without practice notes do not change, so the existing
`live-declared-changes.txt` entries stay valid — **no rewrite of any
already-reviewed bundle**.

## THE REUSE ACCEPTANCE TEST

§9.6: *"choose one previously unmodeled dish from the actual Atlas … Have
an editor add that dish using the documented workflow without editing page
components or adding a slug-specific branch."*

The chosen dish is **shakshuka** — a dish the Atlas already has, that no
Field Guide has modelled, and that exercises the phases honestly: it has
no journey history worth a map, but it has a real **preparation axis**
(the eggs set in the sauce vs. the eggs alongside it; the shakshuka of
Tangier vs. the Egyptian version) and a real **at-the-table** story
(how you eat it with bread).

The test asserts:

1. the dish is authored **through the bundle** — a YAML file and nothing
   else;
2. **no page component is edited** — the diff for `apps/web/src/components`
   and `apps/web/src/pages` is empty for the authoring commit;
3. **no slug-specific branch** — no source file mentions the slug;
4. the rendered page carries the new modules.

The preview fixtures are **strictly stripped from production** — the same
`dist/preview/` strip Phase A established — and the nine fixture dishes
never enter the live database.

## THE PR SPLIT

| PR | Contents | Why separate |
|---|---|---|
| **D-1** | `0075_dish_practice_notes.sql`, the Drizzle schema, the MANIFEST entry, the declared-changes binding, the CI chain proof | a small, strictly additive DDL migration, 0 existing rows touched, so `approved-live` review is trivial |
| **D-2** | the bundle section, the importer, the depth route, the web components, the fixtures, the tests, the coverage table | the application work |

D-2 probes `information_schema` for its table, exactly as Phase C's route
does, so **D-2 can be merged and deployed before D-1 is applied** and a
rollback stays safe. That is the Phase C pattern, kept.

## THE GATES

| Gate | What it proves |
|---|---|
| `phase-d-anatomy-layout.mjs` | the anatomy legend is level with the drawing |
| `phase-d-pin-shape.mjs` | every admin pin is a circle |
| `phase-d-comparison.test.ts` | the comparison renders only with two like-for-like documented differences |
| `phase-d-study.test.ts` | a study with an empty payload renders nothing |
| `phase-d-reuse.test.ts` | the reuse dish needs no component edit and no slug branch |
| the repo axe gate | 0 violations at every width |
| the importer's own tests | every existing bundle is still 0-delta |
