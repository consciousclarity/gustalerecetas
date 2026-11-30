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
| `depth-anatomy-parts.json` | `dish_anatomy_parts` — 15 parts with positions, sources, locators and confidence, plus 7 gaps. |
| `depth-name-forms.json` | `dish_journey_name_forms` — 23 rows, plus 4 unsupported claims. |
| `depth-stories.json` | `dish_journey_stories` — 14 competing origin accounts, 11 `disputed` and 3 `told`, plus 5 unsupported claims. |
| `depth-anatomy-brief.md` | The anatomy brief: fifteen parts, each with what it is, what it does, what establishes it, and its confidence. Carries no quantity, temperature, timing or ordered instruction. |
| `depth-anatomy-vision-check.md` | What was compared in the drawing, what failed, what was fixed, and a PASS/FAIL per marker. |
| `media/chongqing-hot-pot-anatomy.svg` | The drawing. viewBox `0 0 1600 1000`, 15 numbered markers, one pot with one broth. |
| `chongqing-hot-pot-broth-base.json` | The **Recipes candidate** that now holds the broth formula, moved off the Atlas page. |
| `recipe-source-sheet.md` | The recipe's own provenance sheet. Separate from the dish-level `source-sheet.md`, which is untouched. |

## Why these are not in the database

The pilot's 19 sources live only as JSON in this repository. `dish_anatomy_parts.citation_id` is
a foreign key to `citations(id)`, and every depth row needs a live `source_id`. **Until the
pilot's sources are seeded, none of these rows can be written.** That is the one hard blocker,
and it is a seeding decision, not a data problem.

## Validation

```
cd /home/alex/projects/gustale.com
W=.work/atlas/dish-chongqing-hot-pot
python3 $W/validate_depth.py     # PASS: 0 error(s)
python3 $W/assemble_depth.py     # writes depth-rows.json
```

`validate_depth.py` reads `db/migrations/gus-243-dish-depth-tables.sql` for the real column
list, the real CHECK vocabularies and the real NOT NULL constraints — not a hand-copied
summary — so a change to that migration changes what it enforces.

The working set under `.work/atlas/dish-chongqing-hot-pot/` is git-excluded. These copies under
`docs/` are the ones to review; the two are the same files.
