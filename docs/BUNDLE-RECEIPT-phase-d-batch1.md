# BUNDLE RECEIPT — phase-d-batch1: laksa, bouillabaisse, pho-vietnamese

Applied to **live** production on 2026-12-08 under the owner's explicit
authorisation, after PR #440 merged to `main`.

## THE ARTEFACTS

Three dish depth bundles, applied in sequence, each in its own transaction.

| | laksa | bouillabaisse | pho-vietnamese |
|---|---|---|---|
| Bundle | `docs/bundles/laksa.depth.yaml` | `docs/bundles/bouillabaisse.depth.yaml` | `docs/bundles/pho-vietnamese.depth.yaml` |
| sha256 | `cb3ae075772f9420d595fa6e6f40858dd7311a0682cb3a87618007720cfadc5a` | `0d994c1708bea5484faf38cf48f723826bfb4f4a5287a5a5aca3d0e90a259241` | `555706e9da84612ea370c4b65ccfb06172532472cfba14b45bb1ccfc5d1ce8a1` |
| Applied at | `2026-12-08T05:25:59Z` | `2026-12-08T05:26:04Z` | `2026-12-08T05:26:10Z` |
| `dish_practice_notes` | **+29** ~0 −0 | **+30** ~0 −0 | **+25** ~0 −0 |
| `sources` | **+3** ~0 −0 | **+3** ~0 −0 | **+2** ~0 −0 |
| Total changes | 32 | 33 | 27 |
| Supersedes | `7c533055d650` | `6b163c66c1f7` | `3b90f8015300` |

**Every delta is `+N ~0 −0`: no update, no delete.** These bundles only ADD
rows — new practice notes, and the new sources those notes cite. Nothing
already published was rewritten or removed.

Each sha256 above is the digest of the bundle file as merged, and it is the
same digest that appears in the declaration in `scripts/live-declared-changes.txt`
and in the ledger row on live. The importer refuses any delta the declaration
does not name, so the declared table set is the whole of what was permitted.

### The declaration, as it stood

```
cb3ae075772f9420d595fa6e6f40858dd7311a0682cb3a87618007720cfadc5a  dish_dish_ingredient_categories +8
cb3ae075772f9420d595fa6e6f40858dd7311a0682cb3a87618007720cfadc5a  sources +3
cb3ae075772f9420d595fa6e6f40858dd7311a0682cb3a87618007720cfadc5a  dish_practice_notes +29
0d994c1708bea5484faf38cf48f723826bfb4f4a5287a5a5aca3d0e90a259241  dish_dish_ingredient_categories +20
0d994c1708bea5484faf38cf48f723826bfb4f4a5287a5a5aca3d0e90a259241  sources +3
0d994c1708bea5484faf38cf48f723826bfb4f4a5287a5a5aca3d0e90a259241  dish_practice_notes +30
555706e9da84612ea370c4b65ccfb06172532472cfba14b45bb1ccfc5d1ce8a1  dish_dish_ingredient_categories +16
555706e9da84612ea370c4b65ccfb06172532472cfba14b45bb1ccfc5d1ce8a1  sources +2
555706e9da84612ea370c4b65ccfb06172532472cfba14b45bb1ccfc5d1ce8a1  dish_practice_notes +25
```

**Zero deletes, zero undeclared changes, and the exact `+N` on
`dish_practice_notes` for all three.** The `~0 −0` on every line means no
existing row was updated and no row was deleted.

### Before the writes

| | |
|---|---|
| Backup | encrypted offsite dump, `Result=success` (`ExecMainStatus=0`) |
| Verified at | `2026-12-08T01:13:50Z` |

The backup was verified **before** the first write, not after it.

### Idempotence

Each bundle was re-run after its apply, and the re-run reported **0 changes**.
That is the strongest form of the claim: the apply left the database in a state
where the same bundle has nothing left to do. A second apply could not have
duplicated a row.

## THE GATE

Three independent signals, all of which had to be present for the live
database to be reached at all:

1. `scripts/gustale-import` is on the guard's allowlist — on the READERS list
   (the dry run) and on the WRITERS list (the `--apply`).
2. `GUSTALE_LIVE_DB_ALLOW=1` was set for the invocation.
3. `GUSTALE_LIVE_PURPOSE` named the operation exactly: `scripts/gustale-import`.

The live database name is refused **by name, unconditionally**, for every
other script and for every other purpose. The purpose string is matched
exactly, not fuzzily, so a stale approval for one operation cannot be reused
for another. Behind all three stands the owner's `approved-live` label on
PR #440.

## THE INDEPENDENT VERIFICATION

Everything below was read back **after** the apply, on a separate connection,
read-only. No privileged command, no write of any kind.

### The API serves the notes

`GET https://api.gustale.com/api/dishes/{slug}/depth` — HTTP 200 on all three.

| dish | HTTP | `practice.notes` | expected | |
|---|---|---|---|---|
| laksa | 200 | **29** | 29 | match |
| bouillabaisse | 200 | **30** | 30 | match |
| pho-vietnamese | 200 | **25** | 25 | match |

Broken down by kind, as the API exposes them:

| dish | at_the_table | component_link | preparation | present_day | question | sensory | study | total |
|---|---|---|---|---|---|---|---|---|
| laksa | 2 | 2 | 15 | 3 | 4 | 3 | – | 29 |
| bouillabaisse | 4 | 3 | 8 | 7 | 4 | 3 | 1 | 30 |
| pho-vietnamese | 5 | 3 | 6 | 4 | 4 | 3 | – | 25 |

### No research key reached the reader

The depth payload of all three dishes was scanned for a research capture key
on the **shape** of one — `[a-z]{1,3}[0-9]{1,3}-…` — not against a list of
known strings, so a key under a different identifier would also have been
caught.

| | laksa | bouillabaisse | pho-vietnamese |
|---|---|---|---|
| capture keys in the whole depth payload | **0** | **0** | **0** |

**Zero.** No capture key is served on any of the three dishes, in a practice
note or anywhere else in the payload.

### The Open Data export carries them

`GET https://gustale.com/open-data/v1/dataset.json` — HTTP 200.

| | |
|---|---|
| `buildId` | **`c4d0957b9795`** |
| `sourceFingerprint` | `c4d0957b9795f73626dfa911b201df97ee26a241d21962619c6217ff529c4a98` |
| `generatedAt` | `2026-12-08T05:26:33.861456+00:00` |
| `dishes` | 1438 |
| `dish_practice_notes` | **84** |

**84 = 30 + 29 + 25**, exactly the three bundles' totals. The export's
`coverage.depthTables` lists `dish_practice_notes` among the depth tables it
publishes, and the manifest ships `tables/dish_practice_notes.parquet` with
**84 rows**.

The pinned tier serves the same build immutably:

```
GET https://gustale.com/open-data/v1/c4d0957b9795/dataset.json
  HTTP 200
  Cache-Control: public, max-age=31536000, immutable
  buildId: c4d0957b9795
```

The stable tier serves the same bytes with a short TTL, so a client that
wants a fixed build must take the pinned path — which is the point of
publishing both.

### The published SQLite agrees

The read-only Open Data SQLite was queried with `mode=ro`.

| | |
|---|---|
| `dish_practice_notes` rows | **84** |
| ...on bouillabaisse | 30 |
| ...on laksa | 29 |
| ...on pho-vietnamese | 25 |
| dangling `source_id` references | **0** |
| distinct `source_id` used by practice notes | 30 |
| capture keys in `dish_practice_notes` | **0** |
| capture keys in `sources` | **0** |

**Every `source_id` on a practice note resolves to an exported source**, and
the live export test says the same thing from the other direction —
`sqlite: every exported source_id resolves to an exported source`.

### The live export test passes

```
bash scripts/test-export-open-data-live.sh <the published export directory>
```

```
manifest: 1.0.0, build c4d0957b9795
fingerprint: c4d0957b9795f73626dfa911b201df97ee26a241d21962619c6217ff529c4a98
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 1438 distinct dish slugs
sqlite: 3 place associations, all evidenced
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

**ALL CHECKS PASS**, including the foreign-key and source-resolution checks.
The suite scanned all 184 published files for forbidden values and found
none. One check was **skipped**: the published-versus-live-database
comparison, because no live DSN was supplied to that run. The live
comparison for this receipt is the independent read-back recorded above
instead.

## TWO THINGS THAT ARE NOT CLEAN

The receipt is only worth writing if it says what is still wrong. Two
things are.

### ONE. The served HTML does NOT show the practice notes yet

```
GET https://gustale.com/dishes/laksa/            HTTP 200
GET https://gustale.com/dishes/bouillabaisse/     HTTP 200
GET https://gustale.com/dishes/pho-vietnamese/   HTTP 200
```

All three pages serve 200 and all three are the current build — but **none
of them renders the practice section.** The component's own markup is absent
from all three: no `field-guide-practice` element, no practice heading, and
**not one** of the 84 practice note texts appears anywhere in the served
HTML.

This is not a rendering bug. The served build predates the apply: the
rebuild timer's state file records its last run at `2026-12-08T00:29:35Z`,
hours before the bundles landed at `05:25Z`. The static site is built from
a snapshot, so it still holds the pre-apply rows.

**And the rebuild timer will not notice on its own.** The content version is
a hash over a fixed list of watched tables, and `dish_practice_notes` **is
not on that list** — the route watches `dishes`, `categories`,
`dish_anatomy_parts`, `dish_journey_beats`, `dish_journey_continues`,
`dish_journey_gaps`, `dish_journey_movements`, `dish_journey_name_forms`,
`dish_journey_quotes`, `dish_journey_stories`, `dish_lineages`,
`dish_names`, `dish_place_associations`, `dish_relations`,
`dish_relations_public`, `dish_ingredients`, `dish_culture_items`,
`dish_culture_item_translations`, `dish_venues`, `dish_venue_translations`,
`dish_translations_archived` — and no practice-notes table. The live content
version is currently **identical** to the one in the rebuild state file, so
the timer reads "nothing changed" and skips the rebuild.

**A manual static rebuild is needed** for the practice notes to reach the
served pages. Until then the API serves all 84 notes and the public pages
serve none of them.

The durable fix is to put `dish_practice_notes` on the content version's
watched list, so the next practice-notes write moves the version and the
timer rebuilds by itself. The component itself is already shipped — it is
present in `main` and renders wherever a dish has notes.

### TWO. The published source count is 1520, not 1569

The post-apply database read-back reports `sources = 1569`, and the eight
new sources from this batch are inside that. The **published** export
reports `sources = 1520`, and the published SQLite holds 1520 `sources` rows.

**49 sources are on live and not in the export.** The export publishes only
the sources behind published claims — its own coverage block says
`dishesWithSources: 129` and it ships 1317 claim citations and 129
citations — so sources with no exported claim behind them are left out on
purpose. That is the export's documented exclusion, not a loss: no practice
note points at a source that is missing, and the export test's
source-resolution check passes.

**This is not a discrepancy caused by this batch.** It is worth stating
plainly rather than quietly, because "1569 versus 1520" reads like a bug
until you know the export is a filtered projection. No note is affected.

## THE LEDGER ROW

The live ledger holds **7 rows: 4 current, 3 superseded.** The three
superseded rows are the previous generations of these same three dishes —
`7c533055d650`, `6b163c66c1f7` and `3b90f8015300` — which is what
"supersedes" means in the receipt table above.

## THE PRODUCTION CHECK

```
bash scripts/hermes/ops-health-check.sh
```

**0 FAIL, 0 WARN.** The disk check, the deploy drift check, the Open Data
timer, all four public Open Data URLs — including the pinned build
`c4d0957b9795` returning 200 with the immutable cache header — the backup,
the hindsight bind and the web port all pass.

One number in that check moved for a reason that has nothing to do with this
batch: the backup it reports as "finished 4h ago" is the same
`2026-12-08T01:13:50Z` backup this receipt records as verified **before**
the writes.

## WHAT IS STILL TO COME

1. **A manual static rebuild is required** for the practice notes to appear
   on the three public dish pages. The served build predates the apply, and
   the rebuild timer will not trigger on its own because the content version
   does not watch `dish_practice_notes`.
2. **`dish_practice_notes` should be added to the content version's watched
   tables**, so a practice-notes write moves the version and the timer
   rebuilds by itself. Without that, every future practice-notes batch needs
   the same manual nudge.
3. The `sources` gap between live (1569) and published (1520) is the
   export's deliberate filter and needs no action — but it should be
   mentioned wherever the source count is quoted, so it is not mistaken for
   a loss.
