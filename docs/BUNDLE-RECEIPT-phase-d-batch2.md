# BUNDLE RECEIPT — phase-d-batch2: tom-yum, gus-253, chongqing-hot-pot

Applied to **live** production on 2026-12-08 under the owner's explicit
authorisation, after PR #446 merged to `main`.

Batch 2 is **three artefacts in a strict order**: one migration and two
dish depth bundles. The order is not a convention — it is enforced, and
this receipt records the enforcement.

## THE ARTEFACTS

| | gus-253 | tom-yum | chongqing-hot-pot |
|---|---|---|---|
| Artefact | `db/migrations/gus-253-chongqing-verbatim-source-locators.sql` | `docs/bundles/tom-yum.depth.yaml` | `docs/bundles/chongqing-hot-pot.depth.yaml` |
| sha256 | `6fbe609ff05f01b81ae91c33163e322be825bfa9e8e733c2113b648ab11df2a6` | `0ef059eb821c01c2058fa83305fab5bf992562ddb6d3070d169bd539311f4d3f` | `ee9f173d76d2f72da6b40fb24c1d507c455ce466cc259c45a8a7170c318556c8` |
| Applied at | `2026-12-08 23:19:28 UTC` | `2026-12-08 15:52:24 UTC` | `2026-12-08 23:19:41 UTC` |
| Effect | **11 locators rewritten in place**, +0 rows | **`dish_practice_notes` +21** ~0 −0 | **`dish_practice_notes` +32** ~0 −0 |
| Ledger | `gus_migrations_applied` row #71 | `gus_bundles_applied` row | `gus_bundles_applied` row |

Every sha256 above is the digest of the artefact as merged, and it is the
same digest that appears in the ledger row on live.

**The tom-yum bundle was applied first, on its own**, before the migration
existed on this host — see "THE ORDER, AND WHY IT IS ENFORCED" below. The
chongqing bundle was applied **13 seconds after** the migration.

## THE ORDER, AND WHY IT IS ENFORCED

The migration is not cosmetic. `gus-253` rewrites the `source_locator` of
**11 rows** — 7 in `dish_culture_items` and 4 in `dish_venues`, all on
`chongqing-hot-pot` — so that the locator holds the **verbatim passage**
rather than a description of it.

The importer's diff is **keyed**, and `source_locator` is part of the
natural key of both tables. So a bundle carrying the verbatim passage,
applied while live still holds the descriptive locator, reads as a
**DELETE plus an INSERT** — and the importer refuses deletes absolutely:

```
REFUSED: this bundle would DELETE 7 row(s) from dish_culture_items.
The importer does not delete rows. ...
```

**That refusal is the ordering constraint working.** It is not a failure of
the chongqing bundle; it is the proof that the migration had not been
applied yet. The migration rewrites the locators **in place, +0 rows**,
so after it, the bundle's keyed diff matches the existing rows instead of
disagreeing with them, and the bundle's `+32` practice notes land with
zero deletes and zero updates.

The tom-yum bundle has no locator-bearing rows of its own, so it was
independent of the migration and was applied on its own earlier in the day.

## THE MIGRATION

**`gus-253-chongqing-verbatim-source-locators.sql`**, applied through the
repository's sanctioned live-migration path.

| | |
|---|---|
| Result marker | `LIVE_MIGRATION_OK=1` |
| Schema tests | **47/47 pass** |
| Locators rewritten | **11** |
| `dish_culture_items` row count | **+0** |
| `dish_venues` row count | **+0** |
| Idempotence | re-run rewrote **0** locators |
| Ledger check | `check-live-ledger.py` **PASSED** |

A migration that rewrites text in place declares `+0` on the tables it
touches, because the **row count must not move** — and it did not.

### The 11 locators, before and after

Before, the locator described the passage. After, it carries the passage
itself. Read back off live:

```
role 'chongqing-hot-pot' -- dish_culture_items (7 rows) + dish_venues (4 rows)
  locator now begins:
  抗战时期，国府西迁，火锅迎来了第一个黄金时段，泥炉依然，只是将分格铁盆换成了赤铜小锅，卤汁、蘸汁，也改由食客自行配合，以求干净而适合重庆人的口味...
```

**11 rows, 0 inserts, 0 deletes, 0 updates** — the text moved inside the
rows that were already there.

## THE BUNDLES

Both bundles are **ADD-ONLY**. Their declared deltas, read from the
declaration file on `main`:

```
<tom-yum digest>  dish_practice_notes +21 +0 +0   (every other table +0 +0 +0)
<chongqing digest> dish_practice_notes +32 +0 +0  (every other table +0 +0 +0)
```

The importer refuses any delta the declaration does not name, so the
declared table set is the whole of what was permitted. `+N ~0 −0` means no
existing row was updated and no row was deleted.

### Idempotence

Each bundle was re-run after its apply, and each re-run reported **0
changes**. That is the strongest form of the claim: the apply left the
database in a state where the same bundle has nothing left to do, so a
second apply could not have duplicated a row.

### The ledger

Both bundles are in `gus_bundles_applied`, and the migration is in
`gus_migrations_applied`. Each digest in the ledger is the digest of the
file as merged.

| dish | digest | applied at | applied by | superseded |
|---|---|---|---|---|
| tom-yum | `0ef059eb821c` | `2026-12-08 15:52:24 UTC` | `gustale-import` | — |
| tom-yum (earlier generation) | `d5a9873c12d7` | `2026-12-03 10:33:30 UTC` | `gustale-import` | superseded by the row above |
| chongqing-hot-pot | `ee9f173d76d2` | `2026-12-08 23:19:41 UTC` | `gustale-import` | — |

## THE INDEPENDENT VERIFICATION

Everything below was read back **after** the applies, read-only, on a
separate connection. Nothing below is transcribed from the applies' own
reports.

### The live table

| dish | `dish_practice_notes` |
|---|---|
| bouillabaisse | 30 |
| laksa | 29 |
| pho-vietnamese | 25 |
| tom-yum | **21** |
| chongqing-hot-pot | **32** |
| **total** | **137** |

**137 = 84 + 21 + 32.** The pre-Batch-2 total was 84, from the Batch 1
bundles; Batch 2 added 21 and 32, and nothing else moved.

### The API serves the notes

`GET https://api.gustale.com/api/dishes/{slug}/depth` — HTTP 200 on both.

| dish | HTTP | `practice.notes` | expected | |
|---|---|---|---|---|
| tom-yum | 200 | **21** | 21 | match |
| chongqing-hot-pot | 200 | **32** | 32 | match |

Broken down by kind, as the API exposes them:

| dish | at_the_table | preparation | present_day | question | sensory | study | total |
|---|---|---|---|---|---|---|---|
| tom-yum | 3 | 8 | 4 | 2 | 3 | 1 | **21** |
| chongqing-hot-pot | 4 | 13 | 8 | 4 | 2 | 1 | **32** |

### No research key reached the reader

The depth payload of both dishes was scanned for a research capture key
on the **shape** of one — `[a-z]{1,3}[0-9]{1,3}-…` — not against a list of
known strings, so a key under a different identifier would also have been
caught.

| | tom-yum | chongqing-hot-pot |
|---|---|---|
| capture keys in the whole depth payload | **0** | **0** |

**Zero.** No capture key is served on either dish, in a practice note or
anywhere else in the payload.

### The Open Data export carries them

`GET https://gustale.com/open-data/v1/dataset.json` — HTTP 200.

| | |
|---|---|
| `buildId` | **`552fcf9dce0a`** |
| `sourceFingerprint` | `552fcf9dce0a647e819dd20a044e32aa882089a68bae4a97e93db84a33434119` |
| `generatedAt` | `2026-12-08T23:19:50.857443+00:00` |
| `dishes` | 1438 |
| `dish_practice_notes` | **137** |
| warnings | **0** |

**137 = 30 + 29 + 25 + 21 + 32**, exactly the five dishes' totals. The
export's `coverage.depthTables` lists `dish_practice_notes` among the depth
tables it publishes, and the manifest ships
`tables/dish_practice_notes.parquet` with **137 rows**.

The pinned tier serves the same build immutably:

```
GET https://gustale.com/open-data/v1/552fcf9dce0a/dataset.json
  HTTP 200
```

And the acceptance pass over the public URLs is clean: the stable tier
sends `max-age=300`, the pinned tier sends `max-age=31536000, immutable`,
both send `Access-Control-Allow-Origin: *`, an unknown build id is a
`404`, and neither `/open-data/v2/` nor `/open-data/` exists.

### The published SQLite agrees

The read-only Open Data SQLite was queried with `mode=ro`.

| | |
|---|---|
| `dish_practice_notes` rows | **137** |
| dangling `source_id` references | **0** |
| distinct `source_id` used by practice notes | 45 |

**Every `source_id` on a practice note resolves to an exported source**, and
the live export test says the same thing from the other direction —
`sqlite: every exported source_id resolves to an exported source`.

### The live export test passes

```
bash scripts/test-export-open-data-live.sh <the published export directory> <dsn>
```

```
manifest: 1.0.0, build 552fcf9dce0a
fingerprint: 552fcf9dce0a647e819dd20a044e32aa882089a68bae4a97e93db84a33434119
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 1438 distinct dish slugs
live: 1438 published, 37 not published; exported set matches exactly
sqlite: 3 place associations, all evidenced
fts: 'shakshouka' -> 2 hit(s)
fts: 'nasi goreng' -> 2 hit(s)
fts: 'tomato' -> 68 hit(s)
fts: 'chongqing' -> 2 hit(s)
sqlite: v_dish_sources has 1317 row(s)
sqlite: v_dish_lineage has 50 row(s)
sqlite: v_dish_cuisine has 1434 row(s)
sqlite: v_dish_media has 1314 row(s)
jsonld: 1438 nodes
jsonld: every @id is on https://gustale.com/
jsonld: no forbidden column name is a key
manifest: 3 media credit(s) contain an email address
sqlite: every exported source_id resolves to an exported source

ALL CHECKS PASS
```

**ALL CHECKS PASS**, including the live published-versus-database
comparison — `1438 published, 37 not published; exported set matches
exactly` — which was **not** skipped on this run.

## THE SERVED PAGES

The static site is a build of a live API snapshot, so a database write
reaches the reader only when the rebuild runs and its container is
replaced. Batch 1's receipt recorded that the practice notes were **not**
in the served pages, because the rebuild timer's content version does not
watch `dish_practice_notes` and so skipped the rebuild.

**This time the rebuild ran and published.** The rebuild service started at
`2026-12-09 07:21:29 WITA` and exited at `07:35:55 WITA`, and the served
pages now carry the notes:

| page | HTTP | `field-guide-practice` section | practice panels |
|---|---|---|---|
| `/dishes/tom-yum/` | 200 | **1** | 9 |
| `/dishes/chongqing-hot-pot/` | 200 | **1** | 17 |

The practice section was **absent** from both pages before this rebuild
and is present on both now.

### The note texts themselves

The section's presence is not the same as the notes being there. Every
note's reader-facing text was taken from the API payload and searched for
in the served HTML:

| dish | notes | with a reader-facing text | text present in the served HTML |
|---|---|---|---|
| tom-yum | 21 | 17 | **17** |
| chongqing-hot-pot | 32 | 24 | **24** |

**Every one is present.** Two of the tom-yum texts first appeared to be
missing and were not: the served HTML escapes the apostrophe in *chef
Akkee's* as `&#39;`, so a raw substring search misses them. With the
escape applied, all 17 and all 24 match.

The panel counts are **not** the note counts, and should not be read as a
shortfall. The component renders each note into a slot chosen by its
`kind`: the preparation notes are grouped into **comparison tabs** (one
tab per regional axis, each tab holding the notes for that axis), only the
**first** sensory portrait is used, only the **first operable** study is
used, and the at-the-table, question and present-day notes are rendered as
their own lists. A page showing 9 panels for 21 notes is that contract
working.

### The rebuild was triggered by hand

`dish_practice_notes` is still **not** on the content version's watched
list, so a practice-notes write on its own leaves the content version
**byte-identical** and the timer will skip. This rebuild was triggered
manually for that reason.

**The durable fix is still open**: put `dish_practice_notes` on the
content version's watched list, so the next practice-notes write moves the
version and the timer rebuilds by itself. Until then, a practice-notes
apply needs a manual rebuild.

## WHAT IS LEFT

1. **Put `dish_practice_notes` on the content version's watched list.** As
   written above, the timer cannot see a practice-notes write on its own.
2. **The rebuild's own duration is now the reader's wait.** This rebuild
   took 14 minutes and 26 seconds from start to the new image being
   published. A manual rebuild is a long operation to depend on after
   every practice-notes apply.
3. **The three media credits that contain an email address.** The export's
   own test reports them: `manifest: 3 media credit(s) contain an email
   address`. They are in the published export today, and they are not
   part of Batch 2's scope, but they are published.
