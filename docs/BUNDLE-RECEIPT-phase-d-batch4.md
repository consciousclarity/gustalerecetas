# BUNDLE RECEIPT — phase-d-batch4: pizza-margherita, chicken-tikka-masala, ceviche-peruvian

**APPLIED TO LIVE AND VERIFIED.** This receipt records three Phase D depth
**bundles** — no SQL migration, no schema change, no existing row rewritten —
and the independent read-back verifying they are live across the API, the
public web pages, and Open Data v1.

## THE ARTEFACTS

| | pizza-margherita | chicken-tikka-masala | ceviche-peruvian |
|---|---|---|---|
| Artefact | `docs/bundles/pizza-margherita.depth.yaml` | `docs/bundles/chicken-tikka-masala.depth.yaml` | `docs/bundles/ceviche-peruvian.depth.yaml` |
| sha256 | `3f976af80644da10415267427e620c0c4460c723b2d2e94e80025e2739eece49` | `82236dde471cbcf2457e753908af57d62a4b4b0d8bf85109f80b6b16f8c07862` | `3b1778348d9833a3c519f8ae90c694467a3fa2d010d03e4cf3b80dc356652db0` |
| Source PR | #512 (`1c5b43b38507fcbebaacfe7962604d9bf7ef5469`) | #512 (`1c5b43b38507fcbebaacfe7962604d9bf7ef5469`) | #512 (`1c5b43b38507fcbebaacfe7962604d9bf7ef5469`) |
| Effect | `dish_practice_notes` **+18**, `sources` **+5** | `dish_practice_notes` **+17**, `sources` **+10** | `dish_practice_notes` **+20**, `sources` **+11** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

Every delta is an **insert**. Nothing was updated, nothing was deleted, and no
existing row was rewritten. Each bundle's sha256 on `main` matches both its
declared binding in `scripts/live-declared-changes.txt` and the digest emitted
by `scripts/gustale-import --apply`.

## THE APPLY'S OWN REPORT, ATTRIBUTED

The owner ran `scripts/gustale-import` in read-only dry-run mode on all three
bundles first (`0` duplication warnings against `100` published intros), then
ran `--apply` on each bundle on 2026-12-16:

| metric | before | after | delta |
|---|---:|---:|---:|
| `gus_bundles_applied` | 13 | **16** | **+3** |
| `dish_practice_notes` | 202 | **257** | **+55** |
| dishes carrying practice notes | 9 | **12** | **+3** |

All 12 live dishes carrying practice notes read back from the database after
the apply:

| dish | `dish_practice_notes` |
|---|---:|
| `bouillabaisse` | 30 |
| `ceviche-peruvian` | **20** |
| `chicken-tikka-masala` | **17** |
| `chongqing-hot-pot` | 32 |
| `laksa` | 29 |
| `moussaka-greek` | 9 |
| `nasi-goreng` | 19 |
| `pho-vietnamese` | 25 |
| `pizza-margherita` | **18** |
| `shakshuka` | 7 |
| `tagine-moroccan` | 30 |
| `tom-yum` | 21 |
| **total** | **257** |

## INDEPENDENT PUBLIC VERIFICATION

Every check below was measured independently over public HTTPS after the apply,
Open Data export, and static web rebuild completed.

### Live API (`/api/dishes/<slug>/depth` and `/api/content-version`)

| slug | HTTP | `practice.notes` | breakdown by `kind` | leaked research keys |
|---|---:|---:|---|---:|
| `pizza-margherita` | 200 | **18** | `at_the_table` 2, `preparation` 7, `present_day` 4, `question` 3, `sensory` 1, `study` 1 | **0** |
| `chicken-tikka-masala` | 200 | **17** | `at_the_table` 3, `preparation` 4, `present_day` 5, `question` 4, `sensory` 1 | **0** |
| `ceviche-peruvian` | 200 | **20** | `at_the_table` 2, `preparation` 9, `present_day` 4, `question` 3, `sensory` 1, `study` 1 | **0** |

Content version hashes moved cleanly on both watched tables:

| part | before | after |
|---|---|---|
| `practice_notes` | `e0be40348bbf2bfa7a3e4e7b005c30a2` | `c66a56eee532c1693594d75948f72fd0` |
| `sources` | `a65a5d433c63bfe8602bd17f0f0d02fd` | `e860fd75e48f6d8b1bd3aa9ba2f1b0f9` |

### Public HTML (`https://gustale.com`)

| page | HTTP | `field-guide-practice` hits |
|---|---:|---:|
| `https://gustale.com/dishes/pizza-margherita/` | 200 | **77** |
| `https://gustale.com/dishes/chicken-tikka-masala/` | 200 | **48** |
| `https://gustale.com/dishes/ceviche-peruvian/` | 200 | **97** |

`https://gustale.com/sitemap-en.xml` serves **233** URLs (**100** dish URLs).

### Open Data v1 (`https://gustale.com/open-data/v1/`)

| check | result |
|---|---|
| `buildId` | `eaa544ca5f87` |
| `generatedAt` | `2026-12-16T14:56:41.299309+00:00` |
| `counts.dishes` | **100** |
| `counts.media_attachments` | **100** |
| `counts.dish_practice_notes` | **257** |
| `counts.sources` | **239** |
| Pinned URL `https://gustale.com/open-data/v1/eaa544ca5f87/dataset.json` | HTTP **200**, `Cache-Control: public, max-age=31536000, immutable`, `Access-Control-Allow-Origin: *` |
| Unknown build `https://gustale.com/open-data/v1/000000000000/dataset.json` | HTTP **404** |

## THE 0-DELTA GUARANTEE

All three Batch 4 bundles are now removed from `NOT_PUBLISHED_BUNDLES` in
`scripts/test-bundle-practice-notes.py`. `NOT_PUBLISHED_BUNDLES` is empty
again: all **12** declared bundle files in the repository are live and held to
the 0-delta guarantee with no exception list.
