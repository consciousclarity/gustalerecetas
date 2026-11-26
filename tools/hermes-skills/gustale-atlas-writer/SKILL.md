---
name: gustale-atlas-writer
description: Research, write and verify one Gustale Atlas entity (a dish page, a food family or a lineage, with its connections) in Gustale's own house style "The Working Record", Atlas edition. Produces a source sheet, a validated JSON record and a verify report, then applies the evidence gate. Use for any Kanban card on the gustale-atlas board titled "research:", "write:" or "verify:", or whenever asked to write or revise Atlas prose, history chapters, connections, families or lineages.
version: 1.0.0
platforms: [linux]
metadata:
  hermes:
    tags: [gustale, atlas, writing, kanban, evidence]
    category: gustale
    requires_toolsets: [terminal]
---

# Gustale Atlas writer

Paths below were filled in when the skill was installed:

| What | Path |
|---|---|
| Atlas style; §7 is the writer prompt | `__SKILL_DIR__/references/ATLAS-STYLE.md` |
| Research sources: where the facts come from; §2–§6 govern research, §9 is the verify distance check | `__SKILL_DIR__/references/RESEARCH-SOURCES.md` |
| Research data: User-Agent, rate limits, cache, rights allow/ban lists, regional indexes, endpoints, UNESCO dataset ID (no secrets; keys are env var **names**) | `__SKILL_DIR__/config/research.yaml` |
| Source sheet template | `__SKILL_DIR__/templates/source-sheet-atlas.md` |
| Examples (shape only) | `__SKILL_DIR__/examples/{dish-moussaka-greek,family-dumpling,lineage-filled-dough}.json` |
| Checker | `python3 __SKILL_DIR__/scripts/check_atlas.py <record.json> --sources-dir sources/` |
| Checker for a **content batch** (SQL migration) | `python3 scripts/check-content-originality.py --db <database> --slug <slug> ... --source <id>=sources/<id>.txt ...` — in the **repo**, not this skill. See "A content batch is NOT an Atlas record" below. |
| Checker, **G6 only** (originality against the Wikipedia texts; nothing else runs) | `python3 __SKILL_DIR__/scripts/check_atlas.py <record.json> --reference-dir reference/` |
| Queue an entity (three cards) | `bash __SKILL_DIR__/scripts/new-atlas-card.sh <dish\|family\|lineage> <slug>` |

## Write paths

Every row the verifier touches has exactly one sanctioned writer. Use the named one. If a row you need has no
writer below, that is a gap — report it, do not improvise a direct `UPDATE`.

| What | The path | Notes |
|---|---|---|
| Statement status | `public.statement_set_status(p_statement_id uuid, p_to verification_state, p_session_token text)` | The only sanctioned status transition. The current signature is the one in `db/migrations/0047_publish_credential_session_binding.sql` (~L226) — it takes a **session token**, not a plain actor string. An earlier form took an actor; that was dropped. |
| Description sentences (the dish's prose) | `PATCH /api/dishes/:slug` writes the **column**; `python3 scripts/populate_description_sentences.py --apply` writes the **sentences** | **Corrected 2026-11-21.** The route does **not** write `description_sentences` — it writes `dishes.long_description` / `dishes.short_description` and inserts the `edit_history` row, in ONE transaction (`target_type` = `'dish'`, `action` = `'update'`, `diff` = the changed fields). The sentences come from `scripts/populate_description_sentences.py`, which reads the columns, splits them with `scripts/split_sentences.py` (the ONE splitter), asserts the concatenation equals the source byte-for-byte BEFORE writing, writes through a temporary table in one statement, and sets `dishes.sentence_managed = true`. After that, the `description_sentences_guard_short_description_trg` trigger **rejects a direct `short_description` write** that does not match the rendered sentences — so the column can no longer be edited freely. The script needs `--apply` and the live opt-in (`GUSTALE_LIVE_DB_ALLOW=1`). This is a **batch** path: it re-derives every published dish, not one. |
| New dish | `POST /api/dishes` (~L205) | |
| Publish a dish | `POST /api/dishes/:slug/publish` (~L438) | Refuses without a matching `edit_history` entry — a publish without one is refused by design. |
| Variants | `POST /api/dishes/:slug/variants` (~L542), `PATCH /api/dishes/:slug/variants/:variantId` (~L619), `DELETE` (~L696) | Each writes its own `edit_history` row. |
| Associations (places) | **none: review only** | **Corrected 2026-11-21.** The table had an "association write branch (~L338 onward)" in `dishes-write.ts`. **There is no such branch.** That file contains no reference to `dish_place_associations` at all, and nothing in `apps/api` writes that table. Report the proposed association rows in `diff.md` for Alejandro. (Never delete an association row wherever it is written — the write routes archive instead.) |
| Names (`dish_names`) | **none: review only** | **Corrected 2026-11-21.** The write-path table used to say `PATCH /api/dishes/:slug` — the names branch. **That route has no names branch.** `patchDishSchema` (`apps/api/src/routes/dishes-write.ts` ~L66) accepts `canonicalName`, `shortDescription`, `longDescription`, `status`, `origin`, `originDateEarliest`, `originDateLatest`, `categories`, `tagIds` and `comment` — and nothing else. Nothing in `apps/api` writes `dish_names`; only the data migrations (0024, 0033) do. A proposed name row therefore needs a **migration or an owner-applied statement**, not an API call. Report it in `diff.md`. `kind` is CHECK-constrained to `endonym\|exonym\|romanization`. |
| Identities (`dish_identities`) | **none: review only** | There is no API route that writes `dish_identities`, and no writer function in the migrations. Report the proposed identity rows in `diff.md` for Alejandro. |
| Relations (`dish_relations`) | **none: review only** | No write route and no writer function. `relation_types` is a vocabulary *table*, not a CHECK — a new slug needs a row, which is a migration. |
| Families (`dish_families`) | **none: review only** | The family is an approved editorial decision. Never rename or reclassify one. Propose in the report. |
| Lineages (`lineages`, `dish_lineages`) | **none: review only** | No write route and no writer function. |
| Journey chapters and beats | **none: review only** | `dish_journey_beats` / `dish_journey_movements` have no writer path. |
| English sentences → other locales | `python3 scripts/translate_sentences.py` | Reads `description_sentences` (the dish prose) — **not** `recipe_sentences`. This is the only translation pipeline, and it covers the Atlas dish prose. |

**Never delete a row.** The write routes archive (`dish_relations_archive` exists for this reason). Never
overwrite a published sentence outside the `PATCH /api/dishes/:slug` path, because that path is what keeps the
edit history.

## Before anything else

1. Call `kanban_show()`. The title is `research:`, `write:` or `verify:` followed by `<kind> <slug>`. Do only that
   stage.
2. Work only inside the card's workspace folder.
3. Read the card thread. A comment from Alejandro overrides anything here except the hard rules.
4. Finish each stage with `kanban_complete(summary=..., metadata={...})`. Never put secrets, source text or logs in
   the metadata.
5. Follow RULES.md and DATABASE-SAFETY.md for every database read and write.
6. Don't edit this skill, the style file, the schema or the checker on your own. Propose changes to Alejandro in
   the card summary.

## Stage 1 — `research:`

0. Read `references/RESEARCH-SOURCES.md` and follow its §2–§6: the rules G1–G5, the source lanes, access, the extra
   source-sheet fields and when research stops. Read `config/research.yaml` for the endpoints, the User-Agent, the
   rate limits and the cache. Keys and the contact address are **environment variable names**; never print, store
   or write a value (RULES.md rule 4). Scope: dishes, lineages and an ingredient's "How it travelled"; recipes keep
   RECIPE-STYLE.md.
1. Read the **live record** for the entity:
   - **Dish:** names, sentences, statements, associations, journey, relations, identities, family and dimensions.
   - **Family:** the `dish_families` row, its parent and its members.
   - **Lineage:** the `lineages` and `dish_lineages` rows.
   Save it as `live.json`.
2. Read the vocabularies you may use: families, techniques (`preparation_methods`), courses (the facts table's "Served as"), contexts, place relationship
   types, relation types and predicates. Save the values as `vocab.json`.
3. Find sources through the lanes of RESEARCH-SOURCES.md §3, searching the dish's own language first (G5), and give
   each source its tier from SOURCE-TIER-LIST.md. You need at least two independent S1–S5 sources for the core.
   S6 (reference, Wikipedia, Wikidata) is for discovery only (G2): follow Wikipedia's reference list to the real
   sources and read them yourself.
4. Fill `templates/source-sheet-atlas.md`, including the §5 fields, and save it as `source-sheet.md`. Write the facts
   as your own short notes (at most 25 words, never a translated sentence), with locators. Mark `in_wikipedia_refs`
   on **every** source, from the Wikipedia article in English and in the dish's own language, and mark each fact's
   `specific` flag by the definition in §1.
5. Save each source's own text as `sources/<source-id>.txt`, for the originality check only.
6. Stop by the §6 rules. If fewer than two independent S1–S5 sources exist, block this card with the reason and
   stop. If the lanes are exhausted but G3 (a source Wikipedia does not cite) or G4 (3 specifics, dish) is not met,
   finish the card anyway: the record **cannot be HIGH**, and the source sheet's Gaps say where you looked, for
   `agent.gaps`.
7. `kanban_complete(summary="<kind> <slug>: N sources (tiers …), M specifics, G3 yes/no", metadata={"source_sheet":
   "source-sheet.md", "live": "live.json", "independent_sources": N, "specifics": M})`.

## Stage 2 — `write:`

1. Read `references/ATLAS-STYLE.md` in full. §7 is your prompt; follow it exactly.
2. Write `<kind>-<slug>.json`: the complete proposed record, in English. Carry the source-sheet fields into each
   source (`language`, `title_original`, `title_gloss`, `lane`, `access`, `in_wikipedia_refs`, `rights`). Set
   `"specific": true` on each intro or About sentence, place and History chapter that carries a specific from the
   source sheet. The intro carries at least one.
3. Run `python3 __SKILL_DIR__/scripts/check_atlas.py <kind>-<slug>.json --sources-dir sources/`.
4. Fix every ERROR and run the checker again until it reports PASS. Copied wording is fixed by rewriting from the
   facts.
5. `kanban_complete(summary="<kind> <slug>: PASS, N warnings, proposed <confidence>", metadata={"record": "...",
   "confidence_proposed": "...", "gaps": N})`.

## Stage 3 — `verify:`

1. Check every fact, date, direction and locator against `source-sheet.md`, and against the source wherever the
   sheet is thin. Remove anything unsupported and turn it into a gap.
2. Run the checker again with `--sources-dir sources/`. It must report PASS. For a proposed HIGH it also enforces
   **G3** (an independent S1–S5 source with `in_wikipedia_refs: false`) and **G4** (a dish has at least 3 items
   marked `specific`, each backed by an S1–S5 source). Confirm every `specific` flag and every
   `in_wikipedia_refs` value against `source-sheet.md`: the checker proves the flags exist and are source-backed,
   not that they are true.
2a. **The Wikipedia distance check (G6),** RESEARCH-SOURCES.md §9, after the checker. Do not repeat §9 here; follow it.
   - Fetch the Wikipedia article, in English and in the dish's own language, into `reference/` (never into
     `sources/`, never shown to the writer, never cited).
   - Run `python3 __SKILL_DIR__/scripts/check_atlas.py <record.json> --reference-dir reference/`. It must report
     PASS. An empty or missing `reference/` is an ERROR, not a pass.
   - Do the three **fact comparisons by hand**: the intro has at least one fact not in the article's lead; the page
     (intro, About, History) has at least 3 specifics not in the article; the About section does not follow the
     article's order (definition, origin, etymology, variants). No script can do these.
   - Record in `verify-report.md`: the articles fetched (language and revision date), the `--reference-dir` result,
     and for each of the three comparisons pass or fail with the sentence keys that show it.
   - If any part fails, the record cannot be HIGH. If the source sheet holds specifics the writer did not use, send
     it back to write. Otherwise it goes to MEDIUM, with the failure in `verify-report.md`.
   - The word-run check is blind to scripts written without spaces (Japanese, Chinese, Thai) and cannot see a
     translated sentence. For a dish whose own-language article is in such a script, the verifier reads that article
     and says so in `verify-report.md`.
3. Compare the record with `live.json`. Write `diff.md`, listing what would be added, changed and kept. Flag any
   live claim that the record would remove or contradict.
4. Set `agent.confidence` by ATLAS-STYLE.md §6. HIGH needs, besides the existing gate, **G3, G4 and G6**
   (RESEARCH-SOURCES.md; A11). Write `verify-report.md`: what you checked, what you changed, the
   diff summary, and the confidence with the reason.
5. Delete the `sources/` folder — **but only once the record is actually applied.** If the record stops at
   review (MEDIUM, LOW, a removed or contradicted live claim, the first-five gate, or no write path), **keep**
   `sources/`: step 7 below asks you to re-run steps 2–4 if changes come back, and the originality check in
   step 2 needs the captured texts. The captures are never published; they go when the record is applied.
   *Corrected 2026-11-21 — see CHANGES.md. The pilot deleted the captures on a record that went to review, and
   the originality check could then no longer be re-run.*
6. **Write only through the existing write paths:**
   - statements through `statement_set_status()`
   - sentences through the path that keeps edit history
   - associations, beats, relations and lineage rows through their own routes or scripts.
   Never delete a row. Never overwrite a published sentence outside the history-keeping path.
7. Act on the confidence:
   - **HIGH (G3, G4 and G6 all passed) and no live claim removed or contradicted:** apply the changes through the existing publish gates,
     then queue the English sentences for the existing translation pipeline. Then complete the card. **Exception:**
     the first five records of each kind stop at review (style §9, A5).
   - **MEDIUM, or any live claim removed or contradicted:** request review on this card, with three lines for
     Alejandro: the entity, the confidence, and the main gaps or conflicts. If it comes back with "APPROVED" in
     Alejandro's words, apply the changes and complete it. If it comes back with changes, make them and re-verify.
   - **LOW:** block the card with the reason. Write nothing.

## A content batch is NOT an Atlas record — and it has its own gate

**The Atlas write path above covers ONE entity, as a JSON record, through the
API.** A content batch is a different thing: several dishes' prose rewritten
in a **SQL migration** (`db/migrations/NNNN_*_content_batch.sql`), with no
JSON record and no API call.

**0066 is what happens when the batch path has no gate.** It rewrote six
descriptions to remove status words — and while doing it it put a source's
wording on live:

- `knife-cut-noodles.long_description` was the Wikipedia paragraph **word for word**
- `ayam-pansuh.long_description` was Wikipedia's sentence **minus one word**
- `luwombo`, `biryani-hyderabadi` and `moussaka-greek` carried eight-word runs
- the biryani long text carried a `[Source: Wikipedia -- …]` citation line
  inside the dish's prose

That broke `ATLAS-STYLE.md` hard rule 3 (no run of 8+ words shared with a
source) and, separately, the **CC BY-SA** attribution the licence requires.
Wikipedia may say *which facts* to write down. It may never say *how* to
write them down.

### The mandatory gate for a content batch

**No content batch reaches a PR without the 8-word check, and the PR carries
its output.** The check is:

```bash
python3 scripts/check-content-originality.py \
  --db <the database the migration was applied to> \
  --slug <slug> --slug <slug> ... \
  --source <source-id>=sources/<source-id>.txt ...
```

Run it against the **database**, not against the proposal file. The proposal
and the database can disagree — a splitter that disagrees, a column that is
not rendered from the sentences, a sentence that was not replaced — and only
the database shows it.

**Every dish is checked against EVERY source**, not only against its own.
The batch is one batch precisely because the sources are the same family of
reference work.

**The PR body carries the output verbatim.** A check that was run but not
shown is a check the reviewer cannot verify.

### The check must be negative-tested

A green check from a checker that cannot fail proves nothing. Before
shipping a content batch, load the **old** text into a database and push it
back through the checker. It must report the violations the review found:

```bash
# a scratch database with the old text
docker exec -i gustale-test-postgres psql -U postgres -d <scratch> -f - < /tmp/old.sql
python3 scripts/check-content-originality.py --db <scratch> --slug ... --source ...
# must FAIL, naming the old runs
```

**The 8-word rule is not sufficient on its own.** `moussaka-greek`'s copied
run was **seven** words, so the check does not catch it. A content migration
therefore also carries **SQL assertions** on the result — the copied strings,
the citation line, the repetition — and those assertions are negative-tested
the same way.

### What a content migration must carry

| | |
|---|---|
| the rewritten text | short description, long description, **and the sentences** for a sentence-managed dish |
| the 8-word check output | in the PR body |
| the negative test | the old text, loaded and rejected |
| SQL assertions | on the result, not on the attempt |
| the column/sentence agreement | written with the ONE splitter (`scripts/split_sentences.py`) |
| the receipt | `docs/MIGRATION-RECEIPT-NNNN.md` |
| the ci.yml patch | `docs/ci-NNNN-migration-chain.patch` — the App has no workflow scope |

**A sentence-managed dish** (`sentence_managed = true`) has its
`short_description` column rendered from `description_sentences`, and the
guard trigger refuses a column write that does not match. Write the
**sentences first** and the column **second** — the trigger compares OLD
against NEW and only fires when the column changes. Clear **both** fields
before writing them back: the unique constraint is
`(dish_id, field, locale, position)`, so a sentence that still exists at a
position cannot be re-inserted.

**An applied migration is immutable (Rule 11).** A batch that put bad text on
live is fixed **forward** in a new migration, never by editing the old one.

### The stale-translation consequence

Rewriting an English sentence makes its translations **stale**. The nightly's
re-translate job clears them, and it needs the MiniMax token to reach the
VPS — a workflow that forwards a variable it never defined leaves the token
empty and the job dies with `No MiniMax OAuth token`. A content batch that
changes prose therefore depends on that job working.

**`appleboy/ssh-action`'s `envs:` is an ALLOW-LIST, not a definition.** A
name listed in `envs:` that no `env:` block defines is forwarded as an
**empty string** — not omitted, not an error. So the job needs a job-level
`env:` block that defines the names, exactly as `ci.yml`'s deploy job does:

```yaml
    env:
      GUSTALE_DB_PASSWORD: ${{ secrets.GUSTALE_DB_PASSWORD }}
      MINIMAX_OAUTH_MAX_TOKEN: ${{ secrets.MINIMAX_OAUTH_MAX_TOKEN }}
```

**And a token fallback on the VPS is not a substitute for the secret.**
`scripts/retranslate_stale.py`'s `load_token()` falls back to
`Path.home() / ".hermes" / ".env"`. The SSH user is `hermes`, and
`/home/hermes/.hermes/.env` has no `MINIMAX_OAUTH_MAX_TOKEN` — the working
token is in `/home/gustale/.hermes/.env`, which that user cannot read. So
the error message "set it in the environment or in ~/.hermes/.env" points
at the VPS, and on the VPS there is nowhere for it to come from. The token
has to come from a **repository secret**, named in an `env:` block.

**Check that the job ever calls the code path that needs the secret.**
`retranslate_stale.py` returns early when there is nothing to translate, so
`load_token()` is only reached once a batch has left stale rows. A job that
has never needed the secret looks healthy until the first batch.

## The detector: a regression must drop EVERY trigger that shadows the one under test

`scripts/verify-atlas-tests-detect-regression.sh` proves that the Atlas
suite fails when a constraint is removed. It does this by dropping a
constraint and checking that the suite reports a failure.

**A constraint can be enforced by more than one trigger.** The entity-kind
guard on `dish_place_associations` exists twice:

| Trigger | Function | Migration |
|---|---|---|
| `dpa_entity_guard_trg` | `dish_place_association_entity_guard()` | `0036_atlas_schema.sql` |
| `dish_place_associations_entity_guard` | `check_association_entity()` | `0050_association_review_ledger.sql` |

Both are `BEFORE INSERT OR UPDATE OF entity_kind, entity_id` on the same
table, and both refuse the same invalid write. A regression case that drops
only ONE of them leaves the other standing; the survivor refuses the invalid
write first, the suite still passes, and the detector concludes the suite
does not test the guard — **a false conclusion about the regression, not
about the suite.**

**When you write a regression case, find every trigger that enforces the
same thing and drop them all.** The other three cases in that script
already do this (the symmetric-pair unique index, the `regional_variant_of`
cycle trigger, the family parent cycle trigger each have a shadowing
twin); the entity-kind case was the only one missing its twin.

**A green detector proves nothing if the regression case is incomplete.**
Always run the detector against the OLD script to see it report
`NOT DETECTED`, and against the NEW script to see it report `DETECTED`,
on the same database. Both directions, or you have not proven the fix.

**The detector needs a PostGIS database.** The CI and Nightly services are
`postgis/postgis:16-3.4`; a plain `postgres:16-alpine` image fails at the
`geo` extension. A fresh container per run also avoids the drizzle
migrations' `CREATE TYPE`/`CREATE TABLE` failing on a second run — they are
not idempotent, and the types and tables live in the database, not
per-schema.

## Hard rules (all stages)

- Invent nothing. A gap is named, never filled.
- Wording follows the evidence label. Origin words only with an anchored origin statement.
- A family is a classification. Never rename or reclassify a family.
- Connections: resemblance carries no history; directional types carry a source and the true direction.
- Vocabulary is fixed. Propose new values, never create them.
- Wording is Gustale's own: never share 8 or more words with a source.
- A content batch ships only with the 8-word check **and its output** in the
  PR. See "A content batch is NOT an Atlas record" above.
- Never generate an image that looks like a historical record. Families and lineages reuse existing covers.
- Wikipedia, in any language edition, and Wikidata are never a source, a structure or a template (G2). Hermes's own
  knowledge suggests search terms; it never supplies a fact (G1).
- Environmental, trade and sensory statements need a cited S1–S5 source with a locator.
- Never translate a source's sentence and use it (§4). Never use shadow libraries or a paywall bypass.
- Archival scans only under the rights allowlist in `config/research.yaml`: Public Domain Mark 1.0, CC0 1.0,
  CC BY and CC BY-SA, any version. A BY-SA scan is shown **unmodified** — resizing and format conversion are
  allowed, cropping, retouching and overlays are not — and it carries its share-alike obligation.
  `scripts/check_atlas.py` enforces this; `scripts/test-check-atlas-rights.py` proves it.
- The four rights columns exist in `media` since migration 0070, so scans may be attached. Every scan stores
  `rights_statement` (the URI), `source_url`, the holding institution and a credit line, and the credit is shown
  next to the image with a link to the licence.
