# BUNDLE RECEIPT — phase-d-batch5: ramen-japanese, jollof-rice, paella-valenciana

**APPLIED TO LIVE AND VERIFIED.** This receipt records three Phase D depth
**bundles** — no SQL migration, no schema change, no existing row rewritten —
and the independent read-back verifying they are live across the API, the
public web pages, and Open Data v1.

## THE ARTEFACTS

| | ramen-japanese | jollof-rice | paella-valenciana |
|---|---|---|---|
| Artefact | `docs/bundles/ramen-japanese.depth.yaml` | `docs/bundles/jollof-rice.depth.yaml` | `docs/bundles/paella-valenciana.depth.yaml` |
| sha256 | `4d594c48b2e41ae6f5e2d283ddf87d53d330188cee19a6c833e2d6632355c0b2` | `8e7c16980b8593ffd3f2dc7e3079f1a2a26508e2b8501cca6d498adda5bf8505` | `da8346465cfc90ef62689aac87128bbd16a62433bd76ac975d1106580e2dde5d` |
| Source PR | #514 (`68b3d06`) | #514 (`68b3d06`) | #514 (`68b3d06`) |
| Effect | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+17**, `sources` **+4** | `dish_practice_notes` **+19**, `sources` **+4** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

Every delta is an **insert**. Nothing was updated, nothing was deleted, and no
existing row was rewritten. Each bundle's sha256 on `main` matches its
declared binding in `scripts/live-declared-changes.txt`.

## THE APPLY'S OWN REPORT, ATTRIBUTED

The applies were performed by the owner through the repository's sanctioned
bundle importer, one bundle at a time, on 2026-12-16. The ledger's
`applied_at` places the three writes within a second of each other:

| bundle | `applied_at` |
|---|---|
| `ramen-japanese.depth` | `2026-12-16 15:50:20.691712+00` |
| `jollof-rice.depth` | `2026-12-16 15:50:21.265789+00` |
| `paella-valenciana.depth` | `2026-12-16 15:50:21.776506+00` |

| metric | before | after | delta |
|---|---:|---:|---:|
| `gus_bundles_applied` | 16 | **19** | **+3** |
| `dish_practice_notes` | 257 | **311** | **+54** |
| dishes carrying practice notes | 12 | **15** | **+3** |

All 15 live dishes carrying practice notes, read back from the database
after the apply:

| dish | `dish_practice_notes` |
|---|---:|
| `bouillabaisse` | 30 |
| `ceviche-peruvian` | 20 |
| `chicken-tikka-masala` | 17 |
| `chongqing-hot-pot` | 32 |
| `jollof-rice` | **17** |
| `laksa` | 29 |
| `moussaka-greek` | 9 |
| `nasi-goreng` | 19 |
| `paella-valenciana` | **19** |
| `pho-vietnamese` | 25 |
| `pizza-margherita` | 18 |
| `ramen-japanese` | **18** |
| `shakshuka` | 7 |
| `tagine-moroccan` | 30 |
| `tom-yum` | 21 |
| **total** | **311** |

## INDEPENDENT PUBLIC VERIFICATION

Every check below was measured independently over public HTTPS after the
apply, the Open Data export, and the static web rebuild completed.

### Live API (`/api/dishes/<slug>/depth` and `/api/content-version`)

| slug | HTTP | `practice.notes` | breakdown by `kind` | leaked research keys |
|---|---:|---:|---|---:|
| `ramen-japanese` | 200 | **18** | `at_the_table` 3, `preparation` 7, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `jollof-rice` | 200 | **17** | `at_the_table` 3, `preparation` 6, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `paella-valenciana` | 200 | **19** | `at_the_table` 3, `preparation` 7, `present_day` 4, `question` 3, `sensory` 1, `study` 1 | **0** |

The leak scan runs over the whole payload with UUIDs masked first — a bare
scan of a UUID reads as a research key, because a UUID's hex segments
match the `a12-` shape. With the UUIDs masked, and again over the
reader-facing prose alone, there is nothing in either shape.

Content version hashes moved cleanly on both watched parts:

| part | before | after |
|---|---|---|
| `practice_notes` | `e0be40348bbf2bfa7a3e4e7b005c30a2` | `d26fe6c3a9f9ce9060bd099478e11d19` |
| `sources` | `a65a5d433c63bfe8602bd17f0f0d02fd` | `9465f4c7c46e9ef9a45d80d67dd38941` |

### Public HTML (`https://gustale.com`)

| page | HTTP | `field-guide-practice` hits |
|---|---:|---:|
| `https://gustale.com/dishes/ramen-japanese/` | 200 | **82** |
| `https://gustale.com/dishes/jollof-rice/` | 200 | **71** |
| `https://gustale.com/dishes/paella-valenciana/` | 200 | **81** |

`https://gustale.com/sitemap-en.xml` serves **233** URLs (**100** dish URLs).

The static rebuild published at `2026-12-16 15:50:29 UTC` and finished at
`15:52:51 UTC` with a successful result — eight seconds after the last of
the three writes, so the served pages carry these notes.

### Open Data v1 (`https://gustale.com/open-data/v1/`)

| check | result |
|---|---|
| `buildId` | `2108655b74ff` |
| `generatedAt` | `2026-12-16T15:50:27.372068+00:00` |
| `counts.dishes` | **100** |
| `counts.media_attachments` | **100** |
| `counts.dish_practice_notes` | **311** |
| `counts.sources` | **251** |
| Pinned URL `https://gustale.com/open-data/v1/2108655b74ff/dataset.json` | HTTP **200**, `Cache-Control: public, max-age=31536000, immutable`, `Access-Control-Allow-Origin: *` |
| Unknown build `https://gustale.com/open-data/v1/000000000000/dataset.json` | HTTP **404** |

The export's own live test passes: **ALL CHECKS PASS**. The exported
SQLite, opened `mode=ro`, holds **311** `dish_practice_notes` rows, and a
scan of every table and view in it — **53** tables and views, **24,843**
string cells — finds **0** e-mail addresses and **0** research-key shapes.

## THE 0-DELTA GUARANTEE

All three Batch 5 bundles are now removed from `NOT_PUBLISHED_BUNDLES` in
`scripts/test-bundle-practice-notes.py`. `NOT_PUBLISHED_BUNDLES` is empty
again: all **15** declared bundle files in the repository are live and held
to the 0-delta guarantee with no exception list.
