# The REVIEW SCREENSHOTS -- the Field Guide Showcase, Batch 1

These are the shots a reviewer should look at before merging, taken
against the LOCAL preview stack with the rehearsed database (a copy of
live with the three bundles applied). **Nothing here is a live page.**

Every shot has the Astro dev toolbar removed from the DOM -- not hidden
with CSS, so it cannot cast a shadow into the image -- and every shot
was checked to be in frame before it was taken. A screenshot of the
wrong section is worse than no screenshot, so the shots script FAILS
rather than saving a picture of somewhere else.

## `laksa`

| file | width | what it shows |
|---|---|---|
| `laksa-practice-1280.png` | 1280 | the comparisons: the cooking-technique axis (Penang broth, Johor broth, Sarawak broth) and the regional-style axis (Penang vs Singapore, Katong's noodles, Terengganu) |
| `laksa-practice-390.png` | 390 | the same at phone width |
| `laksa-contexts-1280.png` | 1280 | "Where it sits today" -- the present-day Penang, Singapore and Johor contexts, each with its kind and its place |
| `laksa-questions-1280.png` | 1280 | the DishFindIt conversation questions ("Which laksa is tangy?", "Does it use spaghetti?", "Can I eat it with a spoon?", "What comes with Sarawak laksa?") |
| `laksa-questions-390.png` | 390 | the same at phone width |

## `pho-vietnamese`

| file | width | what it shows |
|---|---|---|
| `pho-vietnamese-practice-1280.png` | 1280 | the comparisons: the cooking-technique axis (the two southern broth styles) and the regional-style axis (phở Bắc vs phở Nam) |
| `pho-vietnamese-practice-390.png` | 390 | the same at phone width |
| `pho-vietnamese-contexts-1280.png` | 1280 | "Where it sits today" -- the present-day Hanoi, Saigon and Đà Lạt contexts |
| `pho-vietnamese-questions-1280.png` | 1280 | the DishFindIt conversation questions |
| `pho-vietnamese-questions-390.png` | 390 | the same at phone width |

## `bouillabaisse`

| file | width | what it shows |
|---|---|---|
| `bouillabaisse-practice-1280.png` | 1280 | the comparisons: the regional-style axis (the Marseille fish minimum, the charter, the family tradition) and the cooking axis (Reboul's staged cook) |
| `bouillabaisse-practice-390.png` | 390 | the same at phone width |
| `bouillabaisse-contexts-1280.png` | 1280 | "Where it sits today" -- seven present-day Marseille contexts, each labelled `LOCAL TRADITION` or `ONE COOK'S READING` |
| `bouillabaisse-questions-1280.png` | 1280 | the DishFindIt conversation questions |
| `bouillabaisse-questions-390.png` | 390 | the same at phone width |
| `bouillabaisse-study-1280.png` | 1280 | the ordering guide: the soup first, then the rockfish, then the fish lifted at the table |
| `bouillabaisse-study-390.png` | 390 | the same at phone width |

## How they were taken

```
bash scripts/repro-ci-db.sh gustale_phase_d_rehearsal     # the DB
bash scripts/hermes/phase-d-preview-api.sh gustale_phase_d_rehearsal 8744
PUBLIC_API_BASE=http://127.0.0.1:8744 PUBLIC_DOMAIN=geo pnpm exec astro dev --port 4321
BASE_URL=http://127.0.0.1:4321 node scripts/hermes/practice-batch-shots.mjs
```

The gates that ran against the same stack, and their verdicts:

- the **axe gate**: 0 violations across 3 pages and 4 widths (320, 390, 768, 1280)
- the **practice gate**: 69 checks -- "THE PRACTICE MODULES ARE RIGHT"
- the **study gate**: 6 checks -- "THE PHASE D STUDY GATE PASSED"

## ONE THING NOT IN THESE SHOTS, AND WHY

The page-level section nav ("Where it belongs", "Culture", "Where to
eat") overflows at 390px with no scroll affordance, so its last label
is clipped mid-word. It is **pre-existing** -- it is on every dish page,
and it is not part of the Field Guide module -- so it is outside this
PR's scope. It is named here so nobody reads the clipped label as
something this PR introduced.
