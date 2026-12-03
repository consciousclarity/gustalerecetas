# `chongqing-hot-pot` — full-depth deliverables

**Status: review candidates. Nothing here is in the database.**

These are the depth artefacts for the Chongqing hot pot pilot, produced after the MEDIUM pilot
stopped at review. They are JSON row sets and documents, not inserts. The full review is in
`../chongqing-hot-pot-verify-report.md`.

## What is here

| File | What it is |
|---|---|
| `depth-rows.json` | **The one to read first.** All five `gus-243` tables assembled into one artifact, with per-table row counts, distinct source counts and unsupported-claim counts. |
| `depth-culture-rows.json` | `dish_culture_items` — 28 rows, plus 17 unsupported claims held separately. |
| `depth-venues.json` | `dish_venues` — 19 rows, plus 5 unsupported claims. |
| `depth-anatomy-parts.json` | `dish_anatomy_parts` — 15 parts with positions, sources, locators and confidence, plus 6 gaps. |
| `depth-name-forms.json` | `dish_journey_name_forms` — 23 rows, plus 4 unsupported claims. |
| `depth-stories.json` | `dish_journey_stories` — 14 competing origin accounts, 11 `disputed` and 3 `told`, plus 5 unsupported claims. |
| `depth-anatomy-brief.md` | The anatomy brief: fifteen parts, each with what it is, what it does, what establishes it, and its confidence. Carries no quantity, temperature, timing or ordered instruction. |
| `depth-anatomy-vision-check.md` | What was compared in the drawing, what failed, what was fixed, and a PASS/FAIL per marker. |
| `depth-culture.md` | The **culture research report** behind `depth-culture-rows.json`: how the pot is shared, the oil dish, occasions, who runs the shops, and the shop types. Every claim scoped to a place and a period, with the quoted source wording. Also records what was looked for and not found. |
| `depth-venues-names.md` | The **venues, name trail and stories research report** behind `depth-venues.json`, `depth-name-forms.json` and `depth-stories.json`: the historic venues, the attested name forms, and the competing origin accounts with their labels. |
| `depth-anatomy.md` | The **anatomy research report** behind `depth-anatomy-parts.json`: the pot, the broth, the ingredients by role, the oil dish and the table service — as a decomposition, with no quantities or steps. |
| `media/chongqing-hot-pot-anatomy.svg` | The drawing. viewBox `0 0 1600 1000`, 15 numbered markers, one pot with one broth. |
| `chongqing-hot-pot-broth-base.json` | The **Recipes candidate** that now holds the broth formula, moved off the Atlas page. |
| `recipe-source-sheet.md` | The recipe's own provenance sheet. Separate from the dish-level `source-sheet.md`, which is untouched. |

## A note on the source ids

The three research reports were produced by three agents that numbered their captures
independently, so the ids `s25`–`s63` were each claimed by up to two different files. A bare
`sNN` citation meant different things in different reports. The colliding captures have been
renumbered into `s69`–`s88` — **one id, one file** — and every bare citation in the reports has
been expanded to its full slug (`sNN-slug`), so each citation now names exactly one capture.
The pilot's own sources were not touched by the renumbering. Two of them were **added** later, at the anatomy stage: `s39-sdnews-jiugongge` (S5, 2017) and `s41-jiemian-jiugongge` (S6, 2018). They carry the nine-grid claim the anatomy depends on — that the cells share one broth through 漏眼相通 and differ in 受热面积和火候 — and the qualifier 底同火不同，汤通油不通. Neither is cited by either Wikipedia article, so both carry `in_wikipedia_refs: false`. The record now carries **21 sources**, and anatomy parts 4, 7, 13 and 14 cite these two directly at HIGH confidence.

## Why these are not in the database

The pilot's 21 sources live only as JSON in this repository. `dish_anatomy_parts.citation_id` is
a foreign key to `citations(id)`, and every depth row needs a live `source_id`. **Until the
pilot's sources are seeded, none of these rows can be written.** That is the one hard blocker,
and it is a seeding decision, not a data problem.

## Validation

```
cd /home/alex/projects/gustale.com
W=.work/atlas/dish-chongqing-hot-pot
python3 $W/validate_depth.py       # PASS: 0 error(s)
python3 $W/assemble_depth.py       # writes depth-rows.json
python3 $W/check_source_ids.py     # PASS: 0 error(s) — one id, one file
```

`validate_depth.py` reads `db/migrations/gus-243-dish-depth-tables.sql` for the real column
list, the real CHECK vocabularies and the real NOT NULL constraints — not a hand-copied
summary — so a change to that migration changes what it enforces.

`check_source_ids.py` guards the source-id scheme: it fails if two captures claim the same
id, if a report or row references a capture that does not exist, or if a row's `source_id`
points at nothing. Run it before adding a capture and before adding a source id to the pilot
record's source list.

The working set under `.work/atlas/dish-chongqing-hot-pot/` is git-excluded. These copies under
`docs/` are the ones to review; the two are the same files.
