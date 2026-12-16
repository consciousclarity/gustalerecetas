# MIGRATION RECEIPT — phase-d-batch-3: the last four bundles

**APPLIED TO LIVE AND VERIFIED.** This receipt records four depth
**bundles** — no SQL migration, no schema change, no row rewritten — and
the independent read-back that establishes they are live. The applies were
performed by the owner through the repository's sanctioned bundle importer;
every number below was measured afterwards, read-only, on a separate
connection.

## THE ARTEFACTS

| | shakshuka | moussaka-greek | nasi-goreng | tagine-moroccan |
|---|---|---|---|---|
| Artefact | `docs/bundles/shakshuka.depth.yaml` | `docs/bundles/moussaka-greek.depth.yaml` | `docs/bundles/nasi-goreng.depth.yaml` | `docs/bundles/tagine-moroccan.depth.yaml` |
| sha256 | `c95c7e94e7af7a3ef52ccc0774be7522d1e8e16fcb885c52d2706609867216a8` | `9efd4e948db57b4cc37a1c34b29b2b11b0d6d9756b24221a637810e1a06bc311` | `74b770aba626c9f5ce17732c02f94e10d85ff7428d39cb20bac4bb856e25a237` | `b2b82b8280a873e3bc5780e938a74049f852665d89a893fb99a00173e08e79d9` |
| Applied at | `2026-12-16 02:03:06 UTC` | `2026-12-16 02:03:07 UTC` | `2026-12-16 02:03:07 UTC` | `2026-12-16 02:03:08 UTC` |
| Effect | `dish_practice_notes` **+7**, `sources` **+1**, `dish_culture_items` **+1** | `dish_practice_notes` **+9**, `sources` **+4** | `dish_practice_notes` **+19**, `sources` **+5** | `dish_practice_notes` **+30**, `sources` **+9** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

Every one of the four was applied inside a second of the others, and every
delta is an **insert**. Nothing was updated, nothing was deleted, and no
existing row was rewritten.

### The digests agree in three places

Each sha256 above is the digest of the bundle **as merged on `main`**, and
it was verified against the ledger row on live:

| where | value |
|---|---|
| the file on `main` | `9efd4e948db57b4…` (and the other three) |
| the ledger row on live | `9efd4e948db57b4…` (and the other three) |
| the declaration binding | `9efd4e948db57b4…` (and the other three) |

The binding names the bytes that were reviewed. A bundle whose bytes
changed after the review would be refused by the importer rather than
applied, which is why the digest is in three places and not one.

## WHAT THE CHANGE DID

Four dishes that carried **no practice note at all** now carry one. A
practice note is the reader-facing depth of a dish: how its preparation
differs from one region's to another, what it tastes like, what happens at
the table, what to ask a kitchen, where it sits today, and — where the
sources support one — a study a reader can operate.

Nothing else moved. The dishes' existing depth — their culture items,
venues, journey beats, lineages and ingredients — was already on live and
is untouched by this batch. The shakshuka bundle is the one exception: it
brought its single culture item with it, which is why it is the only one
of the four with a third table in its effect line.

**The reader-facing rules these notes were written to**, and which the
verification below re-establishes:

- only the **first** `sensory` note renders — a dish has one taste;
- only the **first** operable `study` renders;
- a **comparison** appears only when two notes share one axis *and* each
  says what changes; a lone preparation renders as a plain list entry;
- every `at_the_table`, `question` and `present_day` note renders.

## THE INDEPENDENT VERIFICATION

Everything below was read back **after** the applies, read-only. Nothing
here is transcribed from the applies' own reports.

### The live table

| dish | `dish_practice_notes` | distinct sources cited |
|---|---:|---:|
| shakshuka | **7** | 1 |
| moussaka-greek | **9** | 4 |
| nasi-goreng | **19** | 5 |
| tagine-moroccan | **30** | 9 |
| **this batch** | **65** | **19** |

And the totals, before → after:

| | before | after | delta |
|---|---:|---:|---:|
| `dish_practice_notes` | 137 | **202** | **+65** |
| dishes carrying notes | 5 | **9** | +4 |
| `sources` | 1569 | **1588** | **+19** |
| `gus_bundles_applied` | 9 | **13** | +4 |

**65 = 7 + 9 + 19 + 30**, and **19 = 1 + 4 + 5 + 9** — the batch added
exactly what it declared and nothing else. The `sources` delta of 19
includes the shakshuka bundle's single source, which is easy to forget
because the other three declare theirs as new rows too.

### The nine dishes that carry notes

| dish | notes | at_the_table | preparation | present_day | question | sensory | study |
|---|---:|---:|---:|---:|---:|---:|---:|
| chongqing-hot-pot | 32 | 4 | 13 | 8 | 4 | 2 | 1 |
| bouillabaisse | 30 | 4 | 8 | 7 | 4 | 3 | 1 |
| **tagine-moroccan** | **30** | 5 | 15 | 6 | 2 | 1 | 1 |
| laksa | 29 | 2 | 15 | 3 | 4 | 3 | — |
| pho-vietnamese | 25 | 5 | 6 | 4 | 4 | 3 | — |
| tom-yum | 21 | 3 | 8 | 4 | 2 | 3 | 1 |
| **nasi-goreng** | **19** | 1 | 12 | 2 | 2 | 1 | 1 |
| **moussaka-greek** | **9** | 1 | 3 | 1 | 2 | 1 | 1 |
| **shakshuka** | **7** | 1 | 2 | 2 | 1 | 1 | — |
| **total** | **202** | 26 | 82 | 37 | 25 | 18 | 6 |

The four this batch brought are the bold ones. Note that the counts of the
other five did not move: a batch that adds notes to four dishes and
changes nothing about the other five is the shape of the change, and the
table is how that is shown.

### The API serves them

`GET /api/dishes/<slug>/depth` — HTTP 200 on all four:

| dish | HTTP | `practice.notes` | expected | |
|---|---|---:|---:|---|
| shakshuka | 200 | **7** | 7 | match |
| moussaka-greek | 200 | **9** | 9 | match |
| nasi-goreng | 200 | **19** | 19 | match |
| tagine-moroccan | 200 | **30** | 30 | match |

Broken down by kind, exactly as the API returns them:

| dish | at_the_table | preparation | present_day | question | sensory | study | total |
|---|---|---|---|---|---|---|---|
| shakshuka | 1 | 2 | 2 | 1 | 1 | — | 7 |
| moussaka-greek | 1 | 3 | 1 | 2 | 1 | 1 | 9 |
| nasi-goreng | 1 | 12 | 2 | 2 | 1 | 1 | 19 |
| tagine-moroccan | 5 | 15 | 6 | 2 | 1 | 1 | 30 |

### No research key reached the reader

The reader-facing fields of all **202** notes — `label`, `what_changes`,
`sensory_text`, `instruction_text`, `question_text`, `answer_text`,
`difference` — were read back and tested against the internal research-key
shape (one to three lower-case letters, one to three digits, a dash):

| | rows | rows carrying a key-shaped token |
|---|---:|---:|
| reader-facing prose | 202 | **0** |

A note's prose is written for somebody with no capture directory, so it
must not carry the apparatus of research. The four rows that match the
shape anywhere in the database are in `locator` — the quoted passage
itself — and all four are fragments of a URL in the laksa bundle, which
predates this batch and is not one of its dishes.

### The public pages render them

The four pages were fetched after the rebuild completed, and the practice
module is present on each:

| page | HTTP | `field-guide-practice` elements | section headings |
|---|---:|---:|---:|
| `/dishes/shakshuka/` | 200 | 44 | 4 |
| `/dishes/moussaka-greek/` | 200 | 38 | 6 |
| `/dishes/nasi-goreng/` | 200 | 94 | 7 |
| `/dishes/tagine-moroccan/` | 200 | 142 | 9 |

The headings are the reader modules — what it tastes like, at the table,
the comparison, the present-day contexts, the study — and each page
carries the ones its notes earn.

### The ledger, verified in both directions

| | |
|---|---|
| ledger rows | **13** |
| the four rows of this batch | `shakshuka.depth`, `moussaka-greek.depth`, `nasi-goreng.depth`, `tagine-moroccan.depth`, applied 2026-12-16 02:03:06–08 UTC |
| rows before this batch | 9 |
| `applied_by` | `gustale-import` |

Each bundle's row carries the `row_deltas` of the apply that wrote it, and
those deltas are the ones in the table at the top of this receipt: `+7`,
`+9`, `+19`, `+30` notes, `+1`, `+4`, `+5`, `+9` sources, `+1` culture
item, and zero updates and zero deletes on every table.

## THE OPEN DATA EXPORT

The export was refreshed after the applies and the live test was run
against it, with the live comparison on. The export lives in the Open Data
directory the exporter writes; its path is elided here.

The test's own output, with the export directory's path elided:

```
=== verifying the export directory ===
scanning 552 files for forbidden values
manifest: 1.0.0, build af175aea3dca
fingerprint: af175aea3dca96def058125948b6a2fd50abef8085ea1c2c8b6e48fbcb81c225
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 100 distinct dish slugs
live: 100 published, 1375 not published; exported set matches exactly
sqlite: 3 place associations, all evidenced
fts: 'shakshouka' -> 1 hit(s)
fts: 'nasi goreng' -> 2 hit(s)
fts: 'tomato' -> 16 hit(s)
fts: 'chongqing' -> 1 hit(s)
manifest: 0 media credit(s) contain an email address
sqlite: every exported source_id resolves to an exported source

ALL CHECKS PASS
```

The export's own database, opened **read-only** (`mode=ro`), was then
checked directly for this batch's content:

| | |
|---|---|
| `dish_practice_notes` rows | **202** |
| notes whose `source_id` does not resolve to an exported source | **0** |
| notes with a null `source_id` | **0** |
| distinct sources cited | 64 |
| reader-facing rows carrying a key-shaped token | **0** |
| email-shaped strings in the practice notes | **0** |
| email-shaped strings in the sources | **0** |
| email-shaped strings across every data file of the build | **0** |

The export carries the notes, every one of them points at a source the
export also carries, and nothing in the build is an address.

## THE WEB REBUILD

The rebuild was triggered after the applies and completed:

| | |
|---|---|
| started | 2026-12-16 10:03:12 |
| finished | 2026-12-16 10:06:07 |
| exit status | **0** (`status=0/SUCCESS`) |

The public pages were read **after** that finish, so the HTML above is the
rebuilt HTML and not a stale snapshot.

## THE 0-DELTA GUARANTEE, NOW COMPLETE

`scripts/test-bundle-practice-notes.py` keeps a list of bundles that are
**bound but not published** — bound because the importer refuses a bundle
whose bytes are not bound, and not published because their first live
apply had not happened. A bundle on that list is exempt from the
0-delta guarantee ("a published bundle gained no rows after its review"),
and the list makes the exemption deliberate: a bundle that was merely
forgotten is caught by the test's own check.

**That list is now empty.** Every bundle file in the repository has been
applied to live — the Phase D batch 1 bundles, the batch 2 bundles, the
shakshuka bundle and these four, which is **nine** bundle files — so
there is nothing left to exempt, and the guarantee applies to **every**
declared bundle with no exception at all.

The ledger holds **thirteen** rows rather than nine because four of the
bundles were applied twice: the depth-only generation in early December,
and the practice-notes generation after it, with the earlier row marked
superseded. Those four are `bouillabaisse`, `laksa`, `pho-vietnamese` and
`tom-yum`; the other five were applied once.

## THE HEALTH CHECK

```
healthy — 0 FAIL, 0 WARN
```

Run after the applies and after the rebuild, across the live services, the
public Open Data URLs, the pinned build, the backup and the port
bindings.

## HYGIENE

This receipt contains no hostname, no IP address, no internal filesystem
path, no credential, no token and no email address. The endpoints are
given as paths, because a path is what a reader needs to check them and a
host is not.
