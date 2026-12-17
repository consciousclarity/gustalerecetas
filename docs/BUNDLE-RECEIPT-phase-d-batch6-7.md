# BUNDLE RECEIPT — phase-d-batch6-7: bibimbap, tacos-al-pastor, biryani-hyderabadi, doro-wat, goulash-hungarian, falafel

**APPLIED TO LIVE AND VERIFIED.** This receipt records six Phase D depth
**bundles** — Batch 6 and Batch 7, with no SQL migration, no schema change,
and no existing row rewritten — and the independent read-back verifying
they are live across the API, the public web pages, and Open Data v1.

## THE ARTEFACTS

### Batch 6 (PR #518, `f66616e`)

| | bibimbap | tacos-al-pastor | biryani-hyderabadi |
|---|---|---|---|
| Artefact | `docs/bundles/bibimbap.depth.yaml` | `docs/bundles/tacos-al-pastor.depth.yaml` | `docs/bundles/biryani-hyderabadi.depth.yaml` |
| sha256 | `96255166c86f8af0090beeb76319ed92221347ce2a18a8dcc08576f9e2ab0c13` | `87546d535900205a111428095be3451b4cf5ddfd1c64dcc20df72a8208bc2974` | `d2f197a7018200e977f5284218e29d3682a7ee9943175864fd6ab7829dd07aac` |
| Effect | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+20**, `sources` **+4** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

### Batch 7 (PR #519, `622e80d`)

| | doro-wat | goulash-hungarian | falafel |
|---|---|---|---|
| Artefact | `docs/bundles/doro-wat.depth.yaml` | `docs/bundles/goulash-hungarian.depth.yaml` | `docs/bundles/falafel.depth.yaml` |
| sha256 | `03b94b58bd543790f497e5d2b761f863586da045fe25d90d6f54518cff0242e7` | `dd356d54c05119306ea9ab3f664c42dc9d0279e4d62343547bd87f5ae4c05459` | `74630de093fe272e372f8b2c11e2499ba38dcd198c829b39bc770665a44d4c51` |
| Effect | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+19**, `sources` **+4** | `dish_practice_notes` **+18**, `sources` **+4** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

Every delta is an **insert**. Nothing was updated, nothing was deleted, and no
existing row was rewritten. Each bundle's sha256 on `main` matches both its
declared binding in `scripts/live-declared-changes.txt` and the digest emitted
by `scripts/gustale-import --apply`.

## THE APPLY'S OWN REPORT, ATTRIBUTED

Before any write, the owner verified the scheduled backup (`Result=success`,
`ExecMainStatus=0`), captured an independent custom-format `pg_dump` rollback
archive (`4.6M`, `sha256` `8ea99b92061c9713ec185116a7ed88ae458bcc98d86735e14d2d3c5a5c729246`),
and ran `scripts/gustale-import` in read-only dry-run mode on all six bundles
(`0` duplication hits against `100` published intros).

The applies were performed by the owner through the repository's sanctioned
bundle importer, one bundle at a time, on 2026-12-17:

| bundle | `applied_at` |
|---|---|
| `bibimbap.depth` | `2026-12-17 04:36:24.450048+00` |
| `tacos-al-pastor.depth` | `2026-12-17 04:36:24.988637+00` |
| `biryani-hyderabadi.depth` | `2026-12-17 04:36:25.509258+00` |
| `doro-wat.depth` | `2026-12-17 04:36:26.031506+00` |
| `goulash-hungarian.depth` | `2026-12-17 04:36:26.548232+00` |
| `falafel.depth` | `2026-12-17 04:36:26.999579+00` |

| metric | before | after | delta |
|---|---:|---:|---:|
| `gus_bundles_applied` | 19 | **25** | **+6** |
| `dish_practice_notes` | 311 | **422** | **+111** |
| dishes carrying practice notes | 15 | **21** | **+6** |

All 21 live dishes carrying practice notes, read back from the database
after the apply:

| dish | `dish_practice_notes` |
|---|---:|
| `bibimbap` | **18** |
| `biryani-hyderabadi` | **20** |
| `bouillabaisse` | 30 |
| `ceviche-peruvian` | 20 |
| `chicken-tikka-masala` | 17 |
| `chongqing-hot-pot` | 32 |
| `doro-wat` | **18** |
| `falafel` | **18** |
| `goulash-hungarian` | **19** |
| `jollof-rice` | 17 |
| `laksa` | 29 |
| `moussaka-greek` | 9 |
| `nasi-goreng` | 19 |
| `paella-valenciana` | 19 |
| `pho-vietnamese` | 25 |
| `pizza-margherita` | 18 |
| `ramen-japanese` | 18 |
| `shakshuka` | 7 |
| `tacos-al-pastor` | **18** |
| `tagine-moroccan` | 30 |
| `tom-yum` | 21 |
| **total** | **422** |

## INDEPENDENT PUBLIC VERIFICATION

Every check below was measured independently over public HTTPS after the
apply, the Open Data export (`Result=success`, `ExecMainStatus=0`), and the
static web rebuild completed.

### Live API (`/api/dishes/<slug>/depth` and `/api/content-version`)

| slug | HTTP | `practice.notes` | breakdown by `kind` | leaked research keys |
|---|---:|---:|---|---:|
| `bibimbap` | 200 | **18** | `at_the_table` 3, `preparation` 7, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `tacos-al-pastor` | 200 | **18** | `at_the_table` 3, `preparation` 7, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `biryani-hyderabadi` | 200 | **20** | `at_the_table` 3, `preparation` 9, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `doro-wat` | 200 | **18** | `at_the_table` 3, `preparation` 7, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `goulash-hungarian` | 200 | **19** | `at_the_table` 3, `preparation` 8, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `falafel` | 200 | **18** | `at_the_table` 3, `preparation` 7, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |

The leak scan masks UUIDs first so hex segments cannot trigger false hits,
then checks for research-key and internal-ID patterns; all six payloads
report **0** matches.

Content version hashes moved cleanly on both watched parts:

| part | before | after |
|---|---|---|
| `practice_notes` | `d26fe6c3a9f9ce9060bd099478e11d19` | `ab76a2d71c0c3a588b2d26c70c36eddb` |
| `sources` | `9465f4c7c46e9ef9a45d80d67dd38941` | `db4a0c5d140ba68a8471ec03c561300e` |

### Public HTML (`https://gustale.com`)

| page | HTTP | `field-guide-practice` hits |
|---|---:|---:|
| `https://gustale.com/dishes/bibimbap/` | 200 | **82** |
| `https://gustale.com/dishes/tacos-al-pastor/` | 200 | **82** |
| `https://gustale.com/dishes/biryani-hyderabadi/` | 200 | **98** |
| `https://gustale.com/dishes/doro-wat/` | 200 | **82** |
| `https://gustale.com/dishes/goulash-hungarian/` | 200 | **93** |
| `https://gustale.com/dishes/falafel/` | 200 | **82** |

`https://gustale.com/sitemap-en.xml` serves **233** URLs.

### Open Data v1 (`https://gustale.com/open-data/v1/`)

| check | result |
|---|---|
| `buildId` | `665b1dc9d61b` |
| `generatedAt` | `2026-12-17T04:37:24.626242+00:00` |
| `counts.dishes` | **100** |
| `counts.media_attachments` | **100** |
| `counts.dish_practice_notes` | **422** |
| `counts.sources` | **275** |
| Pinned URL `https://gustale.com/open-data/v1/665b1dc9d61b/dataset.json` | HTTP **200**, `Cache-Control: public, max-age=31536000, immutable`, `Access-Control-Allow-Origin: *` |
| Unknown build `https://gustale.com/open-data/v1/000000000000/dataset.json` | HTTP **404** |

## THE 0-DELTA GUARANTEE

All six Batch 6 and Batch 7 bundles are now removed from
`NOT_PUBLISHED_BUNDLES` in `scripts/test-bundle-practice-notes.py`.
`NOT_PUBLISHED_BUNDLES` is empty again: all **21** declared bundle files in
the repository are live and held to the 0-delta guarantee with no exception
list.
