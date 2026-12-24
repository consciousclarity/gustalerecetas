# CHANGES — gustale-atlas-writer

Reconciliation against the repository at `origin/main` (`6e851eb`), 2026-11-20.

Rule 6 of the work order: facts about the repo may be fixed (vocabulary values, table names, write
paths, script bugs). **Voice, evidence rules, originality rules and budgets are unchanged.**

---

## 2026-11-20 — Reconciliation with the repo and with live

### 1. New file: `references/vocabulary-snapshot.md`

The work order asks for a dated snapshot of every value the writer may use, and for the schema
enums, the checker sets and ATLAS-STYLE.md to match it. The snapshot records, with file and line
for each:

- the 11 seeded predicates, split into the four statement-anchored ones and the seven dimension ones
- the 17 live `relation_types` slugs, with direction and group
- the `dish_place_associations.relationship_type` values
- the `dish_names.kind` values
- the `dish_identities.identity_kind` values
- the `dish_families` listed set, with class and parent
- techniques (`preparation_methods`), courses, contexts and `dish_traditions`
- the `citations.target_type` values usable for families and lineages

### 2. The relation-type vocabulary was wrong in the schema — five slugs missing

**The bug.** The schema enum (`scripts/atlas-record.schema.json`) listed **12** connection types.
The live vocabulary is **17**. The five missing slugs were:

`shared_ingredient`, `similar-serving`, `similar_serving`, `regional-cousin`, `shared-method`

**How it was found.** Three independent sources in the repo were compared:

1. the `relation_types` table rows (`0036` L380 + `gus-224` L54),
2. the renderer's grammar map (`apps/web/src/lib/relationship-grammar.ts` L57),
3. the public-kind module (`apps/web/src/lib/public-relationship.ts` L88).

Their union is 17 slugs; the schema enum was a strict subset of it. Nothing in the schema was
*extra* — the enum was simply missing five.

**The fix.** All five slugs added to the schema enum. The enum now matches the live set exactly.

### 3. The checker's `RESEMBLANCE` set was missing the same five

`scripts/check_atlas.py` L61 had the same 5-item gap. Fixed, and the comment now records the
hyphen/underscore spelling rule with a pointer to `relationship-grammar.ts`, which is where the
repo already explains it.

### 4. ATLAS-STYLE.md §4 — the Resembles row listed 4 of the 9 undirected types

The row named `similar_form`, `similar_technique`, `often_compared_with`, `shared-ingredient`.
The live undirected set is nine. The row now names all nine, and a paragraph below the table states
the spelling rule: **the vocabulary spells itself two ways and the live data uses both.** Do not
normalise — an earlier renderer that used only the underscore spelling silently dropped the
hyphenated edges from the legend and the map.

### 5. ATLAS-STYLE.md — the predicate list was wrong

The style said *"the predicates are … `created_by`, `named_after`, `originated_at`, `originated_in`"*,
presented as the complete vocabulary. The repo seeds **11** predicates:

- statement-anchored (4): `originated_in`, `originated_at`, `created_by`, `named_after`
- dimension (7): `is_a`, `belongs_to_cuisine`, `served_as_course`, `cooked_by`,
  `contains_ingredient`, `part_of_tradition`, `eaten_in_context`

The four are an origin-style **subset**, not the whole set. Corrected to say so, and to name the
seven dimension predicates and where they live.

The schema's `predicate` description repeated the same incomplete list; corrected there too.

### 6. New section: "Write paths" in `SKILL.md`

For every table the verifier writes, the exact function, route or script. Where no history-keeping
path exists, the entry says **"none: review only"** — the English-sentence translation path is one
of these (`scripts/translate_sentences.py` reads `description_sentences`, not `recipe_sentences`).

### 7. Checked and left alone

- `dish_names.kind` = `('endonym','exonym','romanization')` — the schema already matched. ✓
- `dish_identities.identity_kind` = `('shared_dish','regional_variant','historically_related')` —
  the schema already matched. ✓
- "Served as" = the course facet (`served_as_course`) — confirmed correct, left as is. ✓
- `citations.target_type` is **unconstrained free text** — no CHECK, no seeded rows. The snapshot
  records it as such rather than inventing a list. ✓

### 8. Proposed, NOT applied — needs Alejandro's approval

**The checker does not fire on "named after" wording.** `check_atlas.py` L59 defines `ORIGIN_WORDS`
and L60 defines `ORIGIN_PREDICATES = {"originated_in", "originated_at", "created_by"}`. The regex
matches origin / naming / creator / date wording, but a sentence that names a dish after something
will only be anchored if the record uses one of those three predicates.

`named_after` **is** a live predicate and ATLAS-STYLE says it needs a statement, but the checker
cannot tell that a sentence is a naming claim. Closing the gap means **widening the wording
regex**, which changes what the writer is asked to anchor — that is an evidence-rule change, and
rule 6 puts it behind Alejandro's approval. **Left open, not fixed.**

### 9. Self-tests

All three bundled examples still pass with 0 errors after every change above:

```
dish-moussaka-greek.json   PASS: 0 error(s), 5 warning(s)
family-dumpling.json       PASS: 0 error(s), 2 warning(s)
lineage-filled-dough.json  PASS: 0 error(s), 3 warning(s)
```

(The warnings are the expected "originality: run with --sources-dir" notice, plus the
confidence-is-proposed warning. The examples ship without their sources folder.)

---

## Round 3 — the pilot entities (2026-11-21)

### The lineage slug `fried-rice` collided with the family slug

Nasi goreng's family is **`fried-rice`** (class `FORM`, migration 0051 L231) and there is no
`nasi-goreng` family row. The Atlas trio for nasi goreng is therefore the dish `nasi-goreng`, the
family `fried-rice`, and a lineage.

The lineage was first queued as **`fried-rice`** too. That is a **different entity kind** — the
`lineages` table has its own `slug` column, unique within `lineages`, so there is no database
collision — but a family and a lineage that share a slug read as the same thing on two pages,
and the style file is explicit that a lineage "names the idea, not a nation" while a family is
"a classification". Two different things, one slug, is a trap for the next writer.

Re-queued as **`fried-rice-spread`** (cards `t_6aceaef2` / `t_693bf002` / `t_44df13d5`); the
first trio was archived.

### The vocabulary snapshot gained a lineage section

The snapshot had no section for the lineage record's own vocabularies — `confidence_level`,
`historical_forces`, `members[].role` and `changedElement`. It now has **§12**, which records
all four, plus the `family_class` values.

These are enforced by the skill's schema, not by the database: the `lineages` and `dish_lineages`
tables have **no writer path** ("none: review only"), so there was no database vocabulary to read
and nothing to reconcile against. The section exists so the next writer knows the values are
fixed and cannot be invented.

### The write-path table was wrong about `dish_names`

The table said `PATCH /api/dishes/:slug` — the names branch. **There is no names branch.**
`patchDishSchema` (`apps/api/src/routes/dishes-write.ts` ~L66) accepts `canonicalName`,
`shortDescription`, `longDescription`, `status`, `origin`, `originDateEarliest`,
`originDateLatest`, `categories`, `tagIds` and `comment`, and nothing else. Nothing in
`apps/api` writes `dish_names` — only the data migrations (0024, 0033) do.

Found by the pilot's write stage, and confirmed by reading the route myself. The row now
says **none: review only**, like the identities and relations rows beside it. A proposed name
row needs a migration or an owner-applied statement, not an API call.

### A repo-level contradiction the pilot surfaced — NOT changed here

Migration 0023 (ADR-003 layer 2) defines the name kinds:

```
'endonym'       - the name in the language it belongs to
'exonym'       - the name in another language
```

Migration 0033 (`0033_gus239_english_names.sql`) then inserts, for **every** dish with a
`canonical_name`, a row with `kind = 'endonym'` — and its own comment says why:

> The `kind` is 'endonym' for a name that is the dish's own name in English, and 'exonym' is
> deliberately NOT used: an exonym is a name a language gives to something from elsewhere, and
> this is the dish's name in the language the catalogue is written in.

For an English dish the two agree. For a **Greek** dish they do not: the English "Moussaka" is
a name in another language, which 0023 calls an exonym, and 0033 calls an endonym. The pilot's
dish record follows 0023 and marks it an exonym; the live row says endonym.

**This is an owner decision and it is not a skill bug.** The vocabulary snapshot records the
0023 definition because that is the definition of the CHECK-constrained values, and the pilot
followed it. Changing the skill to match 0033 instead would flip every non-English dish's
name kind. Both readings are recorded; the conflict is raised, not resolved.

The same mismatch is why the pilot records all 12 of the dish's other-language names as
exonyms and corrects the Arabic-script `مسقعة` from `ar`/`endonym`/primary to
`tr`/`exonym`: the form is Ottoman Turkish, and a Turkish-language name cannot be the primary
name for a Greek dish.

### Two more write-path rows were wrong — the same class of error

The pilot's verify stage checked the write-path table against the repo and the live server and
found it wrong for **three** rows, not one. I checked each one myself.

**`description_sentences`.** The table said `PATCH /api/dishes/:slug` writes the sentences "and
inserts the `edit_history` row, in ONE transaction. That is the history-keeping path."

The route writes the **`dishes.long_description` / `dishes.short_description` columns** and the
`edit_history` row. It contains **no reference to `description_sentences`**, and nothing in
`apps/api` inserts that table — only the API's own tests do.

The sentences are written by a **different path**: `scripts/populate_description_sentences.py`.
It reads the columns, splits them with `scripts/split_sentences.py` (the ONE splitter), asserts
the concatenation equals the source byte-for-byte **before** writing, writes through a temporary
table in a single statement, and sets `dishes.sentence_managed = true`. After that the
`description_sentences_guard_short_description_trg` trigger **rejects** a direct
`short_description` write that does not match the rendered sentences, so the column can no
longer be edited freely. It needs `--apply` and the live opt-in.

It is a **batch** path: it re-derives every published dish, not one. The row now says so.

**`dish_place_associations`.** The table named "the association write branch (~L338 onward)" in
`dishes-write.ts`. There is no such branch: that file contains no reference to the table, and
nothing in `apps/api` writes it. The row now says **none: review only**.

**The rows that are RIGHT, checked the same way.** `statement_set_status` — the signature in
migration 0047 is `(p_statement_id uuid, p_to verification_state, p_session_token text)`, the
session-token form the row claims. `POST /api/dishes` at L205, `PATCH` at L292, `publish` at
L438, the three variant routes at L542 / L619 / L696 — every line reference in the table matches
the file. `scripts/translate_sentences.py` exists.

**What this means for the pilot.** The dish record could not be applied even with approval:
there is no path to write the prose, the names or the associations. That is an API change, not a
skill fix, so it is raised for Alejandro and not fixed here.

### The admin route file is in the repo but not in the deployed image

The pilot's verify stage reported that `/api/admin/dishes/:slug/sources` returns **404** on the
live server. I checked it, and checked it a second way.

Both routes from `apps/api/src/routes/admin-dishes.ts` return 404 on the live server:

```
GET /api/admin/lookups                      -> 404
GET /api/admin/dishes/:slug/sources        -> 404
GET /api/dishes                             -> 200
```

A 404 here is **not** an auth outcome. `requireRole` (`apps/api/src/plugins/auth-context.ts`
L129) throws **401 if anonymous and 403 if the role is too low** — it never returns 404. So the
route file is absent from the deployed image, not gated.

And it is present in the source: `registerAdminDishRoutes(app)` is called at
`apps/api/src/server.ts` L115, and the file declares all eight admin routes. So this is a
**deployment lag** — the deployed API image predates the file — and not a code defect.

This matters for the write paths. `POST /api/admin/dishes/:slug/sources` (L498) is the one route
in the repo that writes `sources` + `citations` + `edit_history` in one transaction, and it is
the natural path for a record's citations. It is not deployed, so the citations in the pilot
record have no route to live either.

**Not fixed here.** Deploying the API is the owner's call and outside this job's scope. Recorded
so the next writer does not plan around a route that is not there.

### The skill deleted the evidence it needed to re-verify the record

Stage 3 step 5 said, unconditionally: **"Delete the `sources/` folder."** But step 7 asks the worker
to **re-run steps 2–4** if changes come back from review — and step 2 is the checker run with
`--sources-dir sources/`, which is the **originality check**. Deleting the captures therefore made
the record impossible to re-verify, by the skill's own rules.

The pilot paid this immediately. The lineage record `layered-baked-casserole` went to review at
MEDIUM, and the `sources/` folder was deleted with it. `.work/` is git-excluded, so there is no
second copy. Re-running the checker now reports:

```
WARN  originality: no .txt source texts in sources/; originality not checked
PASS: 0 error(s), 1 warning(s), lineage 'layered-baked-casserole', confidence proposed MEDIUM
```

The PASS is **weaker than it looks**: the originality check did not run. The record's wording was
corrected once before the folder went (the verify stage fixed an originality violation in
`cultural_practice_note`, which had copied "moussaka or pastitsio is usually called a brick" from
Grigoriadou), but nothing can now re-prove it.

**Fixed.** Step 5 now reads: delete `sources/` **only once the record is actually applied**. If the
record stops at review — MEDIUM, LOW, a removed or contradicted live claim, the first-five gate, or
no write path — keep the captures, because the skill's own step 7 needs them. The captures are never
published; they go when the record is applied.

### The snapshot listed 28 families and gave no class and no parent — the real set is 123

**Found:** 2026-11-21, when a late background subagent's vocabulary extraction was read
against the shipped snapshot.

`references/vocabulary-snapshot.md` §6 claimed **"28 slugs"** for the listed families, with
**no `class` and no `parent`** for any of them. Both halves were wrong.

- **The count.** The 28 were not the listed families. They are the 28 *pre-1f root* families
  named in `db/migrations/0018_gus242_vocab_1f.sql` L19 — "(restore the 28 families'
  parent_id to NULL)". The real set the writer may use is the **123 families that carry a
  published dish** (`docs/FAMILY-TAXONOMY-REVIEW.md` L125-256, approved by Alejandro on
  2026-11-06).
- **The missing columns.** `family_class` has been a real column since `0051` L73, enforced by
  `CHECK (family_class IN ('FORM','COURSE','CUISINE','CONTENT TYPE'))` (L86, L113), and filled in
  for all 306 families. `parent_id` has been a real column since `gus-242-schema-prep.sql` L84.
  Both were reported as if they did not exist.

**The 123 are now listed in full with class, parent and dish count**, sourced from the
approved review document and cross-checked against the `0051` ledger. The class split parsed
from that document is **FORM 83 · COURSE 21 · CUISINE 4 · CONTENT TYPE 15** — exactly the
split the document itself prints, which is the independent check that the parse is right.

Three sets are now named explicitly, because they are easy to confuse and the writer needs the
middle one:

| Set | Count | Use |
|---|---:|---|
| Families in the database | 306 | — |
| **Carry a published dish** | **123** | **what the writer uses** |
| `listed = true` | 162 | FORM **and** has a description — what the API prefers as a dish's primary family |

**Why this mattered.** A family record's `family_class` is the thing that decides whether it is
a classification (FORM) or a course (COURSE). Getting that wrong puts a family in the wrong
bucket of the whole taxonomy, and the snapshot was the file a writer was told to trust
absolutely ("The Atlas writer may use only these values").

**Also fixed in the same pass:** `citations.target_type` was documented, but the mechanism
that *is* constrained — **`claim_citations`** (`0027` L333-367), the statement-keyed evidence
link with `stance` ENUM `supports | refutes | context` — was missing. It is now documented, with
the note that `context` counts as **neither** support nor refutation.

No voice, evidence, originality or budget rule changed, so this needed no approval. All three
Atlas examples still pass, and all six pilot records still pass with 0 errors.

---

## Round 4 — research sources (2026-11-23, branch `feature/atlas-research-sources`)

Work order: `HERMES_TASK_RESEARCH_SOURCES.md`, Phase 1. **The owner approved exactly the style changes in §12 of
RESEARCH-SOURCES.md; nothing else about the voice, evidence rules, originality thresholds, budgets or publish gates
changed.** No migration, no live-database access, no secret, no change to `.github/workflows/` or `docs/RULES.md`.

### 1. New file: `references/RESEARCH-SOURCES.md`

The owner's spec, copied **verbatim** (`cmp` against `.work/inbox/ATLAS_RESEARCH_SOURCES.md` is empty). Not
reworded, not reformatted, typos left alone. It defines G1–G6, the source lanes A–E, access, the extra source-sheet
fields, when research stops, maps and scans, keys and cache, and the Wikipedia distance check.

### 2. `docs/ATLAS-STYLE.md` and `references/ATLAS-STYLE.md` — §12 applied, both copies

Only §5, §6, §7 and §9 changed, as §12 authorises:

- §5 Images: the archival-scan bullet.
- §6 Gate, HIGH: "…and the G3, G4 and G6 checks in RESEARCH-SOURCES.md pass."
- §7 Writer prompt, hard rule 1: environmental, trade and sensory statements need a cited S1–S5 source; the intro
  carries at least one specific.
- §9 Decisions: A6–A12 appended.

The two copies are **byte-identical** before and after (`diff -q` empty).

### 3. `scripts/atlas-record.schema.json` — optional fields only

`$defs.source` has `additionalProperties: false`, so G3 could not be recorded. Added, all **optional**, so the
three examples validate unchanged: `language`, `title_original`, `title_gloss`, `lane` (A–E), `access`
(`full_text` / `page_image` / `abstract_only` / `reported`), `in_wikipedia_refs` (boolean) and `rights` (object:
`statement`, `source_url`, `institution`, `credit`, each optional).

For G4, an optional boolean `specific` on the three prose-bearing shapes that already exist: `$defs.sentence`
(intro and About), dish `places[]` and `history.chapters[]`. No new top-level structure. The record's
`statements` already carry `citations[].locator`; the spec's per-fact `type` and `note` stay on the source sheet
only, because the record has no per-fact structure for them.

### 4. `scripts/check_atlas.py`

- **G3** (HIGH, dish and lineage): at least one independent S1–S5 source with `in_wikipedia_refs: false`. A source
  with no value never counts, so an unmarked sheet fails closed.
- **G4** (HIGH, dish only): at least 3 items marked `specific`, each backed by an S1–S5 source. A `specific` item
  with no S1–S5 source is an ERROR at any confidence. WARN when no intro sentence is marked specific.
- **G6**: new `--reference-dir DIR`. It runs **only** the originality check, through the existing
  `check_originality()` (same 8-word ERROR, 6-word WARN), against the Wikipedia texts. An empty or missing folder is
  an ERROR, not a pass. It cannot be combined with `--sources-dir`. A HIGH dish or lineage also gets a WARN that G6
  still needs its fact comparisons by hand.
- Families are not in scope of G3/G4 (A12 names dishes, lineages and ingredient "How it travelled").

### 5. `SKILL.md`

Research stage loads RESEARCH-SOURCES.md and follows §2–§6; verify stage adds the distance check (§9) with what
`verify-report.md` must record; the HIGH gate adds G3, G4 and G6; the template, config and `--reference-dir` rows
added to the path table; hard rules extended with G1, G2, §4 and the scan rule.

### 6. `templates/source-sheet-atlas.md`

The §5 per-source and per-fact fields, the definition of a specific, and a specifics count line. (The Atlas
template, not `source-sheet.md`, which belongs to the recipe skill.)

### 7. New file: `config/research.yaml`

No secrets: env var **names** only. User-Agent, rate limits, cache lifetimes, key table, service → endpoint map,
rights allowlist and banlist, regional index table, historical spellings.

**UNESCO dataset ID resolved: `ich001`** ("Intangible Heritage List", 849 records; `…/datasets/ich` is HTTP 404).
The title field is **`title_en`**: the spec's `search(title,"…")` query is rejected (HTTP 400, "Unknown field:
title"). The pinned query uses `title_en`.

### 8. Self-tests

- The three examples still pass (0 errors); the moussaka example gains one WARN (no intro sentence marked specific).
- `--reference-dir`: an 8-word run planted in a reference text → ERROR, exit 1; a 6-word run → WARN; clean text →
  PASS; empty and missing folders → ERROR.
- G3/G4: a HIGH dish with no `in_wikipedia_refs` and no specifics → 2 ERRORs; all independent sources in Wikipedia
  → ERROR; 2 specifics → ERROR; a specific backed only by S6 → ERROR; 3 specifics and one source outside
  Wikipedia → PASS.

---

## Round 5 — the source register (2026-12-24)

Owner's request, 2026-12-24: more sources of truth for dishes and drinks.

- `config/research.yaml`: new top-level key `source_register`, 65 sources in five groups, plus the sources that refuse
  automated requests. Additive: no existing key changed.
- `references/RESEARCH-SOURCES.md` §3: points to the register and says how to use it. §10: a **Drink** entry.
- Voice, evidence labels, budgets and publish gates are unchanged.
- KB newspapers answer without a key at `jsru.kb.nl`. A quoted phrase combined with a date range returned 0 records where
  the same words joined with AND returned hits, so use AND and confirm the phrase in the OCR.
