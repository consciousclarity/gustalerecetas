# BUNDLE RECEIPT — phase-d-batch13: ayam-pansuh, baba-ganoush, babi-guling

**NOT APPLIED TO LIVE.** This receipt records three Phase D depth bundles —
Batch 13 — authored, adversarially reviewed, measured against a disposable
copy of live, and bound in `scripts/live-declared-changes.txt`. **Live was
not written to.** The three bundles are listed in `NOT_PUBLISHED_BUNDLES` in
`scripts/test-bundle-practice-notes.py`, so they are bound but explicitly not
published, and the 0-delta guarantee still covers all **36** published
bundles with no exception list.

**Changed on 2026-12-30, before any apply: `babi-guling`.** Two notes went out:
lawar with raw pork blood as the "purest" version, and clear juice as the proof
that a pig is cooked. One came in, on *Streptococcus suis* from raw pork blood,
with a sixth source (Aryasa et al., Medical Journal of Indonesia, 2020). New
sha256 `8df127926166f27490e2534f381dd4059b191f493562997c21150d1b7eafd88e`,
`dish_practice_notes` **+21**, `sources` **+3**, 2 updated. The table below is
the state of the first version.

**The source counts of all three changed too.** Migration 0079 and gus-272 have
written some of these source rows to live since, those of 0079 without address
and citation. Against such a database the importer reports: `ayam-pansuh` +3
and 1 updated, `baba-ganoush` 0 and 2 updated, `babi-guling` +3 and 2 updated.

## THE ARTEFACTS

| | ayam-pansuh | baba-ganoush | babi-guling |
|---|---|---|---|
| Artefact | `docs/bundles/ayam-pansuh.depth.yaml` | `docs/bundles/baba-ganoush.depth.yaml` | `docs/bundles/babi-guling.depth.yaml` |
| sha256 | `3c00dc77b7ec1e6cc37af044d30838554e5e7a46cd4264dc48c7da600f2ae928` | `db4aa1690445a4533626ddbe78d68bf2f1fb9dbd9a85a3e12e84a96a001ba23f` | `edf022d1a24a2f1fa6688040ca0e9920f3e81e0b72bfad6ca080afb4d66d3b90` |
| Effect | `dish_practice_notes` **+21**, `sources` **+4** | `dish_practice_notes` **+19**, `sources` **+3** | `dish_practice_notes` **+22**, `sources` **+5** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Notes by kind | 6 prep · 1 sensory · 3 table · 6 question · 4 present-day · 1 study | 4 prep · 1 sensory · 3 table · 7 question · 3 present-day · 1 study | 4 prep · 1 sensory · 2 table · 9 question · 5 present-day · 1 study |
| Captures | 4 | 3 | 5 |

Every delta is an **insert**. Nothing is updated, nothing is deleted, and no
existing row is rewritten.

## THE SOURCES, AND ONE THAT WAS DROPPED

| bundle | sources | classes |
|---|---|---|
| ayam-pansuh | Malay Mail (Bernama), Utusan Malaysia, Malaysia Truly Asia, Southeastern Philippines Journal | S5, S5, S3, S2 |
| baba-ganoush | Grammarphobia, Cooks Without Borders, Stream of Flavors | S5, S5, S5 |
| babi-guling | Bali.com, Baliblog, Santai Indonesia, Michael Tenzer, Gourmet Traveller | S5 ×5 |

**No source is Wikipedia or a mirror of it** — measured, not assumed: all 36
published bundles declare zero Wikipedia sources, and S6 may corroborate but
never carry a claim alone.

A **fourth capture was fetched, read and then dropped**: a spice retailer's
promotional post whose content was class S7 (unverified). Every factual
sentence in it was already carried by the Grammarphobia and Stream of
Flavors captures, and the rest was advertising, so it carried no claim of its
own. It was deleted from the capture directory along with its source, because
the house rule is **one capture per declared source**.

Every declared source is cited by at least one note, and every capture file
matches a declared source one to one.

## THE ADVERSARIAL REVIEW, AND WHAT IT CHANGED

The reviews were run by the Claude Code CLI, read-only, with the briefs and
the reports kept on disk. Nothing was edited by a reviewer; every finding was
applied by hand and then re-reviewed.

### The broad pass — 51 findings

| bundle | findings |
|---|---|
| ayam-pansuh | 21 |
| baba-ganoush | 16 |
| babi-guling | 14 |

The broad pass found, among others: prose that asserted more than its
locator carried ("only during Ramadan", "stalls", "a Kuala Lumpur version",
"more than eight hours" rendered as "eight hours"); a study payload whose
`before`/`after` halves did not describe a before and an after at all; two
notes that were the same technique compared against each other; a note filed
under `ordering_method` that described a naming convention; a question whose
answer never stated the names it asked for; a header that claimed things the
notes did not deliver; four unrelated news headlines left in the Utusan
capture; and a Wikipedia-sourced note in each bundle.

### The narrow passes — six rounds, 27 reports

The narrow pass asks one question of every edited line: **does this prose
assert anything its own locator does not carry?** It found 27 more findings
across six rounds (12, 5, 4, 3, 2, 1), and every round's edits were re-fed
through the next round. 26 were applied. The last round found **one**
finding, and it was not applied:

> `ctx-the-grandmothers-caviar` carries `country: United States`, and neither
> its locator nor its capture names a country.

**Rejected, with the measurement that decides it.** 49 of the **139**
published present-day notes that carry a country or region name a place that
appears nowhere in that note's prose, its locator or its capture — the
field is the context's place, metadata the reader sees, not a claim the
prose makes. The reviewer of that note agreed: "the prose itself is fully
carried". The capture's own frame is "those of us who dwell in the Americas",
and the other `country`-bearing note in the same bundle carries its place
("San Francisco Bay Area") in its locator.

The narrow passes ran to **ten rounds** in the end, because each round's
edits were fed into the next; the last rounds returned **one minor finding
each for ayam-pansuh and baba-ganoush and none for babi-guling**. Two
findings were raised repeatedly and **rejected**, each on a measurement:

- the `country: United States` field on `ctx-the-grandmothers-caviar` — 49
  of the 139 published present-day notes name a place that appears nowhere
  in their own prose, locator or capture; the field is the context's place,
  and every reviewer agreed the note's prose makes no such claim;
- the pronoun "she" in `t-the-first-time-guest` — the passage supplies it
  ("said she loved the dish..."), so repeating it is faithful rather than
  editorial.

The findings that were applied included: "how it is served" where the
passage said how the dish is *prepared*; "do not know it" where the Malay
said "not very familiar with it"; "main task" where the Malay said "main
challenge"; "almost no background" where the passage said "not much
background"; a recipe card that read as if the oil and the pine nuts were
roasted with the sesame seeds (only the seeds are roasted); an answer that
attached the daughter's recipe to the father; a header that split one
author's account into two; a header that presented two different cuts and
methods as a disagreement between sources; a label that narrowed "iron
cookware" to a pot; and a locator whose "this option" pointed at a sentence
the locator skipped over.

### The whole-diff pass — 5 findings

A final review audited the **whole change** — the three bundles, the twelve
captures, the declaration blocks, the unpublished list and this receipt — and
found five defects, two of them blocking:

- **Two notes quoted the same sentence from two different captures.** The
  Bali.com and Baliblog recipe pages publish near-identical serving text, so
  the carving note's locator and the "what it goes with" note's locator were
  each byte-identical in two captures: correct in their own source, but
  unable to point at one. The two notes were **merged into one** at-the-table
  note whose locator is the serving paragraph as Baliblog publishes it
  (`...then top with meat and skin`, where Bali.com has `and then top...`),
  which is unique to that capture. The reader now gets one serving sequence
  — carve, plate, eat with — instead of the same two facts twice.
- **A capture carried site furniture.** The Cooks Without Borders capture
  opened with the recipe's category-tag strip (`Classics, Easy, Great for
  entertaining, Healthy, ...`); it is removed and the capture's own `NOTE:`
  now says so.
- **A capture carried image-embed debris.** The Michael Tenzer capture held
  21 leftover fragments of image links (`!.jpg)` and bare `!`); they are
  stripped and the `NOTE:` says so.
- **A comment had gone false.** The note above `NOT_PUBLISHED_BUNDLES` still
  said "THE LIST IS EMPTY NOW" while the list held three entries; it now
  explains what the list is for.

All five were applied. A check over all three bundles now reports **0
ambiguous locators**: no note's locator appears in any capture but its own.

### A further review, after the PR opened: three blockers, all applied

A review of the opened PR found three blocking defects, and all three were
fixed before the PR moved:

- **A fake comparison on `vessel`.** Two notes shared the vessel dimension
  while describing no rival: one said the dish needs freshly cut bamboo, the
  other that the chicken goes into a bamboo tube which is then sealed and
  cooked over a fire or in an oven. Two facts about one vessel are not a
  comparison, so the axis now holds **one** note — the fresh culm — which
  renders as a list, and the sealed-tube fact became what it is, a
  question: *How is the bamboo closed?* The header's account of the two
  accounts' bamboo now names the two facts the notes actually carry.
- **A locator that clipped the claim it was cited for.** The
  free-range-chicken question's answer asserted "recommended for a better
  taste" while its locator began after "for a better taste,". The locator
  now quotes the whole sentence.
- **Two notes quoting one sentence and making one claim.** In baba ganoush,
  `t-the-reveal-at-the-end` and `ctx-the-bay-area-family` both carried
  "It wasn't until the meal was over that we revealed it was made from
  eggplants." The table note is gone — it was a family anecdote, not a
  table-service instruction — and the context note keeps its own sentence.

Two smaller blemishes were polished at the same time: a first-person bleed
in the supermarket note ("to those of us who dwell in the Americas", "it has
read recipes") and a singular noun with a plural verb in the sensory note
("the baba ... were" → "the babas ... were").

A **second whole-diff pass** then found three more minor defects, all
applied:

- a comment I had rewritten claimed "thirty-six ledger rows" where the line
  it replaced said forty; the original figure is back, because nothing in this
  change moves a ledger row;
- the Malay Mail capture's `NOTE:` said its run started at the article's
  byline and ended at the last quotation, while the file starts at a
  "First Published" timestamp and ends with a narrative sentence and the
  Bernama credit; the `NOTE:` now describes the file's actual span;
- one babi-guling note quoted a paragraph that sits immediately after an
  "According to Wikipedia:" list in the Santai Indonesia capture, so the
  passage could plausibly be Wikipedia-derived and an S5 source may not
  carry such a claim alone. The note now quotes Santai's **own** key points
  instead, and the Wikipedia-adjacent passage is not used.

## THE REHEARSAL, AND THE MEASUREMENT

The rehearsal copy was built from a **fresh read-only `pg_dump` of live** and
restored into a throwaway PostgreSQL 18.1 cluster with **0 restore errors**.
The copy matched live exactly on every table the importer touches:

| table | copy | live |
|---|---:|---:|
| `dishes` | 1475 | 1475 |
| `dish_practice_notes` | 699 | 699 |
| `sources` | 1712 | 1712 |
| `citations` | 129 | 129 |

The three dishes exist in live and carry **zero** practice notes; all twelve
derived source UUIDs are absent from live.

Each bundle was then dry-run against the copy with the repository's own
importer, which writes nothing and rolls back. The importer's **own** diff
produced the counts, and the importer's own refusal is where the numbers
come from:

```
ayam-pansuh:   diff: dish_practice_notes +21 ~0 -0, sources +4 ~0 -0  (25 change(s))
baba-ganoush:  diff: dish_practice_notes +19 ~0 -0, sources +3 ~0 -0  (22 change(s))
babi-guling:   diff: dish_practice_notes +22 ~0 -0, sources +5 ~0 -0  (27 change(s))
```

The counts in `scripts/live-declared-changes.txt` are exactly those, and the
dry run passes with them bound. The editorial-sameness check ran against the
live corpus — 100 published pages, a catalogue built from the live public
API and matching the 100 published dishes in the database exactly — and
reported **0 claims** checked against those intros for each bundle.

After the measurement the copy was re-counted and was **unchanged**
(1475 / 699 / 1712 / 129): the dry runs rolled back, as they must.

## THE GATES, ALL GREEN

| gate | result |
|---|---|
| `scripts/test-bundle-parser.py` | ALL PASS |
| `scripts/test-bundle-practice-reader.py` | 22 checks passed |
| `scripts/check-bundle-locators.py` (each bundle, its own captures) | 3/3 resolve |
| `strict_verbatim_locators.py` (skill-side) | 3 bundles, 0 problems |
| `scripts/test-bundle-declarations.py` | ALL PASS (366 checks) |
| `scripts/test-bundle-practice-notes.py` | 120 checks passed |
| capture hygiene (12 files) | 0 problems |
| custom structural lint | 0 problems |

## WHAT IS NOT DONE

- **Live was not written to.** No `--apply` was run against live, and live's
  row counts are the counts it had before this work.
- **No `approved-live` label.** The live-approval gate is the owner's act.
- The bundles stay in `NOT_PUBLISHED_BUNDLES` until they are applied.
