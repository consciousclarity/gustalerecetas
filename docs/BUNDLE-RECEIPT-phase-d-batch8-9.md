# BUNDLE RECEIPT — phase-d-batch8-9: adobo-filipino, doner-kebab, pierogi, kimchi-jjigae, poutine, rendang

**APPLIED TO LIVE AND VERIFIED.** This receipt records six Phase D depth
**bundles** — Batch 8 and Batch 9, with no SQL migration, no schema change,
and no existing row rewritten — and the independent read-back verifying
they are live across the API, the public web pages, and Open Data v1.

## THE ARTEFACTS

### Batch 8 (PR #522, `7d22ad1`)

| | adobo-filipino | doner-kebab | pierogi |
|---|---|---|---|
| Artefact | `docs/bundles/adobo-filipino.depth.yaml` | `docs/bundles/doner-kebab.depth.yaml` | `docs/bundles/pierogi.depth.yaml` |
| sha256 | `badc1be15a765a213784449af01ee6f99662a347b3e673099ebad4c386d70e5f` | `13230975fcc938f0577c9fc27646fef409f4390a93015ef9695d97e93ed6db6f` | `892ae1b0272b77202b367c2853a7a4faddd137a6febe94d3dda16a0327edefb5` |
| Effect | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+19**, `sources` **+4** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

### Batch 9 (PR #524, `4d187aa`)

| | kimchi-jjigae | poutine | rendang |
|---|---|---|---|
| Artefact | `docs/bundles/kimchi-jjigae.depth.yaml` | `docs/bundles/poutine.depth.yaml` | `docs/bundles/rendang.depth.yaml` |
| sha256 | `00ba3e857e18146c7645d95a5896fe0409aaec5efb884d198b00dc741a47f371` | `e4ed17890f3d7f5828d5f9a6ca33c66adf31a9e2ca4573e9d25a6822963455e9` | `20cd76d5c69427f7cdb9009872e82369b38bf3680c1417fdba1dc3921a94ff2c` |
| Effect | `dish_practice_notes` **+11**, `sources` **+3** | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+20**, `sources` **+4** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

Every delta is an **insert**. Nothing was updated, nothing was deleted, and no
existing row was rewritten. Each bundle's sha256 on `main` matches both its
declared binding in `scripts/live-declared-changes.txt` and the digest the
ledger recorded at apply time.

## THE APPLY'S OWN REPORT, ATTRIBUTED

Before the owner's write, the importer was re-run in read-only dry-run mode
against a disposable copy of live built from a read-only dump. All six
bundles passed, with `0` duplication claims against the `100` published
intros, and each dry run reported `DRY RUN: nothing was written`:

| bundle | notes the dry run would insert | sources the dry run would insert |
|---|---:|---:|
| `adobo-filipino.depth` | 18 | 4 |
| `doner-kebab.depth` | 18 | 4 |
| `pierogi.depth` | 19 | 4 |
| `kimchi-jjigae.depth` | 11 | 3 |
| `poutine.depth` | 18 | 4 |
| `rendang.depth` | 20 | 4 |
| **total** | **104** | **23** |

The applies were performed by the owner through the repository's sanctioned
bundle importer, one bundle at a time, on 2026-12-18. The ledger's
`applied_at` places the six writes within three seconds of each other:

| bundle | `applied_at` |
|---|---|
| `adobo-filipino.depth` | `2026-12-18 01:01:58.120778+00` |
| `doner-kebab.depth` | `2026-12-18 01:01:58.629329+00` |
| `pierogi.depth` | `2026-12-18 01:01:59.083007+00` |
| `kimchi-jjigae.depth` | `2026-12-18 01:01:59.522403+00` |
| `poutine.depth` | `2026-12-18 01:01:59.985813+00` |
| `rendang.depth` | `2026-12-18 01:02:00.901437+00` |

| metric | before | after | delta |
|---|---:|---:|---:|
| `gus_bundles_applied` | 25 | **31** | **+6** |
| `dish_practice_notes` | 422 | **526** | **+104** |
| dishes carrying practice notes | 21 | **27** | **+6** |

All 27 live dishes carrying practice notes, read back from the database
after the apply:

| dish | `dish_practice_notes` |
|---|---:|
| `chongqing-hot-pot` | 32 |
| `bouillabaisse` | 30 |
| `tagine-moroccan` | 30 |
| `laksa` | 29 |
| `pho-vietnamese` | 25 |
| `tom-yum` | 21 |
| `biryani-hyderabadi` | 20 |
| `ceviche-peruvian` | 20 |
| `rendang` | **20** |
| `goulash-hungarian` | 19 |
| `nasi-goreng` | 19 |
| `paella-valenciana` | 19 |
| `pierogi` | **19** |
| `adobo-filipino` | **18** |
| `bibimbap` | 18 |
| `doner-kebab` | **18** |
| `doro-wat` | 18 |
| `falafel` | 18 |
| `pizza-margherita` | 18 |
| `poutine` | **18** |
| `ramen-japanese` | 18 |
| `tacos-al-pastor` | 18 |
| `chicken-tikka-masala` | 17 |
| `jollof-rice` | 17 |
| `kimchi-jjigae` | **11** |
| `moussaka-greek` | 9 |
| `shakshuka` | 7 |
| **total** | **526** |

The static rebuild ran after the last write — it started at
`2026-12-18 01:03:06 UTC` and finished at `01:06:32 UTC` with
`Result=success` and `ExecMainStatus=0` — so the served pages carry these
notes.

## INDEPENDENT PUBLIC VERIFICATION

Every check below was measured independently over public HTTPS after the
apply, the Open Data export, and the static web rebuild completed.

### Live API (`/api/dishes/<slug>/depth` and `/api/content-version`)

| slug | HTTP | `practice.notes` | breakdown by `kind` | leaked research keys |
|---|---:|---:|---|---:|
| `adobo-filipino` | 200 | **18** | `at_the_table` 3, `preparation` 7, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `doner-kebab` | 200 | **18** | `at_the_table` 3, `preparation` 7, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `pierogi` | 200 | **19** | `at_the_table` 3, `preparation` 8, `present_day` 3, `question` 3, `sensory` 1, `study` 1 | **0** |
| `kimchi-jjigae` | 200 | **11** | `at_the_table` 1, `preparation` 3, `present_day` 5, `sensory` 1, `study` 1 | **0** |
| `poutine` | 200 | **18** | `preparation` 8, `present_day` 2, `question` 6, `sensory` 1, `study` 1 | **0** |
| `rendang` | 200 | **20** | `preparation` 8, `present_day` 1, `question` 9, `sensory` 1, `study` 1 | **0** |

The leak scan runs over the whole payload with UUIDs masked first — a bare
scan of a UUID reads as a research key, because a UUID's hex segments
match the `a12-` shape. With the UUIDs masked, and again over the
reader-facing prose alone, there is nothing in either shape.

Content version hashes moved cleanly on both watched parts:

| part | before | after |
|---|---|---|
| `practice_notes` | `ab76a2d71c0c3a588b2d26c70c36eddb` | `cd9f7aa2ab754a45eb6a2914cf9a0fef` |
| `sources` | `db4a0c5d140ba68a8471ec03c561300e` | `984f5406d87f0029f525b69ad713b9b9` |

### Public HTML (`https://gustale.com`)

| page | HTTP | `field-guide-practice` hits |
|---|---:|---:|
| `https://gustale.com/dishes/adobo-filipino/` | 200 | **82** |
| `https://gustale.com/dishes/doner-kebab/` | 200 | **82** |
| `https://gustale.com/dishes/pierogi/` | 200 | **87** |
| `https://gustale.com/dishes/kimchi-jjigae/` | 200 | **58** |
| `https://gustale.com/dishes/poutine/` | 200 | **65** |
| `https://gustale.com/dishes/rendang/` | 200 | **72** |

`https://gustale.com/sitemap-en.xml` serves **233** URLs.

### Open Data v1 (`https://gustale.com/open-data/v1/`)

| check | result |
|---|---|
| `buildId` | `aab079ace6b5` |
| `generatedAt` | `2026-12-18T01:03:05.530972+00:00` |
| `counts.dishes` | **100** |
| `counts.media_attachments` | **100** |
| `counts.dish_practice_notes` | **526** |
| `counts.sources` | **298** |
| Pinned URL `https://gustale.com/open-data/v1/aab079ace6b5/dataset.json` | HTTP **200** |
| Unknown build `https://gustale.com/open-data/v1/000000000000/dataset.json` | HTTP **404** |

The export's own live test passes against the published build: **ALL CHECKS
PASS**. It verifies the checksum of all 45 published files, scans every table
and view in the exported SQLite (**53** tables and views), checks the FTS5
index answers the searches a reader actually makes, confirms no exported
source id dangles, and — with the live database attached — proves the
exported dish set is **exactly** the live published set (`100` published,
`1375` not published, sets identical).

The exported SQLite, opened `mode=ro`, holds **526** `dish_practice_notes`
rows and **298** `sources` rows, and a scan of every string cell in it —
**53** tables and views, **27,169** string cells — finds **0** e-mail
addresses and **0** research-key shapes. The one table excluded from the
string scan is the FTS5 index's own binary blob storage, whose bytes the
export's byte-level leak scan covers instead.

## THE 0-DELTA GUARANTEE

All six Batch 8 and Batch 9 bundles are now removed from
`NOT_PUBLISHED_BUNDLES` in `scripts/test-bundle-practice-notes.py`.
`NOT_PUBLISHED_BUNDLES` is empty again: all **27** declared bundle files in
the repository are live and held to the 0-delta guarantee with no exception
list.
