# BUNDLE RECEIPT — phase-d-batch14: bakso, banh-mi, boeuf-bourguignon

**NOT APPLIED TO LIVE.** This receipt records three Phase D depth bundles —
Batch 14 — authored, audited line by line against their verbatim captures,
validated against the bundle parser, locator checker, reader-leak guard, and
declaration suite, and bound in `scripts/live-declared-changes.txt`. **Live was
not written to.** The three bundles are listed in `NOT_PUBLISHED_BUNDLES` in
`scripts/test-bundle-practice-notes.py`, so they are bound but explicitly not
published, and the 0-delta guarantee continues to protect all published
bundles.

## THE ARTEFACTS

| | bakso | banh-mi | boeuf-bourguignon |
|---|---|---|---|
| Artefact | `docs/bundles/bakso.depth.yaml` | `docs/bundles/banh-mi.depth.yaml` | `docs/bundles/boeuf-bourguignon.depth.yaml` |
| sha256 | `5ff765c073d3e3305e835e35e345a82433f4593f7ea445661eadea7b45c7f2e6` | `0d705d2edb5bca29ad63b4c52844511a96d32540d211b6ecdbb448cdc1faf4f2` | `6c3248b8c7ab2c555aa3019492654850e190bcae303ffae83b070928c66a2321` |
| Effect | `dish_practice_notes` **+21**, `sources` **+4** | `dish_practice_notes` **+21**, `sources` **+4** | `dish_practice_notes` **+19**, `sources` **+4** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Notes by kind | 7 prep · 1 sensory · 3 table · 5 question · 4 present-day · 1 study | 6 prep · 1 sensory · 3 table · 6 question · 4 present-day · 1 study | 6 prep · 1 sensory · 2 table · 6 question · 3 present-day · 1 study |
| Captures | 4 | 4 | 4 |

Every delta is an **insert**. Nothing is updated, nothing is deleted, and no
existing row is rewritten.

## THE SOURCES

| bundle | sources | classes | languages |
|---|---|---|---|
| bakso | Radio Republik Indonesia (Jakarta), Radio Republik Indonesia (Surabaya), detikFood, Indonesia.travel | S3, S3, S5, S3 | en, id, id, id |
| banh-mi | Viet World Kitchen (Andrea Nguyen), KQED Bay Area Bites, Ho Chi Minh City Tourism Promotion Center (Visit HCMC), Migrationology | S5, S5, S3, S5 | en ×4 |
| boeuf-bourguignon | Le Cordon Bleu, Gambero Rosso International, Tasting History (quoting Marcel Butler 1885), Centre International d'Antibes | S3, S5, S5, S5 | en, en, en, fr |

**Zero Wikipedia (S6) or unverified (S7) sources.** Every declared source is
cited by at least one note, and every capture file in
`docs/research-pilot-phase5/<slug>-captures/` matches its declared source 1:1.

## LOCATOR, SCHEMA, AND FAITHFULNESS AUDIT

- **Locator verification (`scripts/check-bundle-locators.py`):**
  - `bakso.depth.yaml`: **21/21** locators resolve verbatim; zero reader-text leaks.
  - `banh-mi.depth.yaml`: **21/21** locators resolve verbatim; zero reader-text leaks.
  - `boeuf-bourguignon.depth.yaml`: **19/19** locators resolve verbatim; zero reader-text leaks.
- **Faithfulness pass:** Every note was audited so that no prose sentence
  asserts a detail outside its own quoted `locator:` (including splitting
  multi-source claims into single-source notes and tightening cross-paragraph
  references).
- **Live apply note:** Once merged and reviewed by the owner, `hostibot` can
  dry-run and apply these three bundles to live Postgres using
  `scripts/gustale-import`, then graduate them out of `NOT_PUBLISHED_BUNDLES`.
