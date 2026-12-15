# MIGRATION RECEIPT — gus-258-fish-sauce-category

**APPLIED TO LIVE AND VERIFIED.** This receipt records the artefact, the
apply and the read-back verification. The apply was performed through the
same gated path as its predecessors, and every number below was measured on
live afterwards with read-only queries.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/gus-258-fish-sauce-category.sql` |
| sha256 | `8c345e9ea3e1756cbbcbe7b710e8139b1c3e6d7a6bd9066fd13637dc84f07641` |
| Ledger row | `gus-258-fish-sauce-category` — applied 2026-12-15 10:48:28 UTC |
| Ledger note | `Applied live via apply-migration-live.sh (PR #494)` |
| PR | #494, merged as `dd75d8605e57903576272edcad29b1c761a7cb86` |

The sha256 was verified in three places, and all three agree:

| where | value |
|---|---|
| the file on `main` | `8c345e9ea3e1756cbbcbe7b710e8139b1c3e6d7a6bd9066fd13637dc84f07641` |
| the ledger row on live | `8c345e9ea3e1756cbbcbe7b710e8139b1c3e6d7a6bd9066fd13637dc84f07641` |
| the declaration binding | `8c345e9ea3e1756cbbcbe7b710e8139b1c3e6d7a6bd9066fd13637dc84f07641` |

The declared delta is bound to that digest:

```
8c345e9ea3e1756cbbcbe7b710e8139b1c3e6d7a6bd9066fd13637dc84f07641  ingredients +0
```

`ingredients +0` is the honest shape of the change: the row is rewritten in
place, so the count must not move.

## WHAT THE CHANGE DID

The `fish-sauce` ingredient carried `category = 'fish'` — a raw fish protein
category — instead of `category = 'savoury-sauces'`, which is the seasoning
and sauces category in the ingredient vocabulary.

The category is not a label a reader reads for its own sake. It decides two
things that are rendered on every dish page:

* **which anatomy layer the ingredient lands in** — the component stack maps
  the raw fish categories to the core-protein layer and `savoury-sauces` to
  the base layer;
* **whether the ingredient is a prepared component rather than a raw one** —
  a sauce is a component of the dish, not an ingredient the cook adds at the
  end.

So the reader was told that the fish sauce in a laksa was a raw protein in
the core layer, when it is a seasoning in the base.

**Nothing was deleted and no row was added.** The migration is one UPDATE, in
one transaction, on one row, and it moves one column and the row's
`updated_at`. The row count on `public.ingredients` is 45 before and 45
after.

## THE APPLY'S OWN REPORT, ATTRIBUTED

This is the owner's account of the gate's output, transcribed from the
apply's log:

```
LIVE_MIGRATION_OK=1
GUS258_FISH_SAUCE_CATEGORY_PROOFS: 3 passed, 0 failed
47/47 schema tests
declared delta: ingredients +0
ledger row 77 written
```

It is quoted as the gate's report. It is **not** the evidence this receipt
rests on — the section below is, and it was measured independently on a
separate read-only connection.

## THE INDEPENDENT VERIFICATION

Every query below was run on a **separate connection** with the session's
read-only mode asserted at the server and printed back:

```
read_only_proof | gustale | postgres | on
```

The server refuses every write in that session, including a typo'd `UPDATE`.

### The reclassification is on live

| | before | after |
|---|---|---|
| `fish-sauce` category | `fish` | **`savoury-sauces`** |
| `fish-sauce` `updated_at` | 2026-11-11 01:31:55.735982+00 | 2026-12-15 10:48:27.09366+00 |
| `fish-sauce` status | `draft` | `draft` (unchanged) |

The row itself, read back verbatim from live:

```
fish-sauce | savoury-sauces | draft | 2026-12-15 10:48:27.09366+00
```

### The counts did not move

| | rows |
|---|---|
| `public.ingredients` — **total** | **45** |
| `public.ingredients` — `draft` | 40 |
| `public.ingredients` — `published` | 5 |

45 before, 45 after. The declared `+0` is what live shows.

### The old category is gone from the catalogue

| check | result |
|---|---|
| ingredients still carrying `category = 'fish'` | **0** |
| ingredients carrying `category = 'savoury-sauces'` | **3** |
| dish rows that link `fish-sauce` | 3 |

No ingredient is left in the raw-fish category, and the three dishes that
use fish sauce still link to the same row.

### The ledger, verified in both directions

The ledger is keyed by the migration's name, so "row 77" is established by
the ledger's own chronology — the seventy-seventh row ordered by apply time
— and not by an assumption.

| | |
|---|---|
| ledger rows | **77** |
| row 77 | `gus-258-fish-sauce-category` |
| row 77 sha256 | `8c345e9ea3e1756cbbcbe7b710e8139b1c3e6d7a6bd9066fd13637dc84f07641` |
| row 76 | `gus-257-vanguard-100-catalogue` |
| row 75 | `gus-256-dish-duplicate-merges-phase2` |

* one file → one row: exactly **1** ledger row carries the name
  `gus-258-fish-sauce-category`;
* one row → one file: exactly **1** ledger row anywhere in the ledger carries
  the sha256 `8c345e9e…7641`;
* and the row's sha256 **is** the migration file's sha256.

The repository's own ledger checker was run against live — the same checker
the CI runs — and it **PASSED**:

```
OK    gus-257-vanguard-100-catalogue  44f98cad7d0b4d94...
OK    gus-258-fish-sauce-category  8c345e9ea3e1756c...
...
PASSED -- every migration file has exactly one ledger row with the same
number and checksum, and every ledger row has exactly one migration file.
```

### The content version watches the ingredient catalogue

This is the part that makes the write reach the reader, and it was the
reason the change was invisible until it was fixed.

The dish page renders its ingredients' categories, so a reclassification is a
content write. But an in-place rewrite moves **neither** the row count **nor**
the dish's `updated_at`, so a version that watched only counts and dish
timestamps never moved. The rebuild timer read "nothing changed" and
skipped, and the snapshot cache — stamped on the dish's `updatedAt` — served
the dish with the old category.

The catalogue is now hashed over its reader-visible columns. Read back from
live:

| | |
|---|---|
| `/api/content-version` `parts.ingredients` | `8e88922f29a5e6077aed00d55f4d9d26` |
| the rebuild's recorded content version | **identical**, part for part |

The live content version and the version the last successful build recorded
are the same string. That equality is the rebuild's own evidence that it
**consumed** this change rather than skipping it.

## THE READER SEES IT

### The served dish page

| | |
|---|---|
| `https://gustale.com/dishes/laksa/` | **200** |
| the ingredient's category in the served data | **`savoury-sauces`** |

The Component Stack now reads:

```
01 | Base & Medium
   | The liquid, the fat and the dairy the dish is built in.
   |   Coconut milk
   |   Fish sauce            optional
   |   Tomato paste          optional
02 | Aromatics & Seasoning
   | The things that season it: the heat, the acid, the salt.
   |   Tamarind
```

Fish sauce is in the **base layer** now, as an optional component of the
broth it is part of, rather than in the core-protein layer it never belonged
to. The layer that would have held it — the core layer — is absent and the
page says why: *"Layer 03 is not shown: everything that would have gone in
it is optional."*

It also moved **out of the first-screen ingredient strip** and into the
**prepared components** list, which is the second thing the category decides:

```
Prepared components
  Fish sauce
```

The first-screen strip still links the three ingredients that have their own
pages — `/ingredients/coconut-milk/`, `/ingredients/tamarind/`,
`/ingredients/tomato-paste/` — and every one of them is a link, because
every one of them has a page.

### The ingredient's own page

| | |
|---|---|
| `https://gustale.com/ingredients/fish-sauce/` | **200** |
| the rendered category | **`savoury-sauces`** |

### The API

| request | result |
|---|---|
| `GET /api/dishes/laksa` | **`fish-sauce` → `savoury-sauces`** |

The API, the served page and the database agree, which are three different
surfaces and each proves something the others do not.

### The sitemap

The served sitemap carries **233** URLs, of which **100** are dish URLs, and
includes both `laksa` and `kimchi-jjigae`.

## THE REBUILD RAN AND PUBLISHED

| | |
|---|---|
| the rebuild service's last run | **exit 0**, 2026-12-15 18:51 local |
| the build it published | the API's own commit, `7a6429c6` |

The rebuild is the second half of the chain, and both halves are now in
place: the content version moves when an ingredient is reclassified, and the
timer's dish pagination stops where the API's data stops rather than
treating the end of the list as a failure. The served pages above were read
after that run, so they are the rebuild's output and not the previous
build's.

## THE COVERS ARE COMPLETE

The published catalogue carries a cover on every dish.

| check | result |
|---|---|
| published dishes on live | **100** |
| published dishes **with** a cover | **100** |
| published dishes **without** a cover | **0** |
| published dishes whose cover row has no object | **0** |

100 of 100, with nothing outstanding. The census is parent-side: it counts
published **dishes**, not attachments.

The last cover to arrive was `kimchi-jjigae`, sourced from Wikimedia
Commons and vetted before upload:

| | |
|---|---|
| the file | `File:Korean_stew-Kimchi_jjigae-01.jpg` |
| licence | **CC BY-SA 2.0** |
| credit | `miyagawa — Own work via Wikimedia Commons (https://commons.wikimedia.org/wiki/File:Korean_stew-Kimchi_jjigae-01.jpg)` |
| alt text | `Kimchi-jjigae: Korean kimchi-jjigae served in a black stone bowl with kimchi, tofu, and scallions` |

The credit is clean: it names the author, states the licence, and carries no
email address. Across **all** media rows on live — not only this one — the
credit scan is:

| check | result |
|---|---|
| media rows whose credit contains an email address | **0** |
| media rows whose rights credit contains an email address | **0** |

## THE EXPORT

The Open Data v1 export was re-verified against live with the live database
and the repository's own verifier, so the published-set comparison actually
ran rather than being skipped:

```
manifest: 1.0.0, build 0066417b3430
fingerprint: 0066417b3430152f524c656134bf1fe110d4dc435c9b5ab59c9d3803ea82b8e5
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 100 distinct dish slugs
live: 100 published, 1375 not published; exported set matches exactly
sqlite: 3 place associations, all evidenced
sqlite: v_dish_media has 100 row(s)
jsonld: 100 nodes
jsonld: every @id is on https://gustale.com/
jsonld: no forbidden column name is a key
manifest: 0 media credit(s) contain an email address
sqlite: every exported source_id resolves to an exported source

ALL CHECKS PASS
```

`v_dish_media` has **100** rows — one per published dish — and the export
carries the hundred and nothing else, its published set matching live's
published set **exactly**.

A separate scan of the export's own bytes, over every table and view in the
SQLite file, found **0** email-shaped strings in the whole 53-table
artefact. Every one of the 100 exported covers carries a licence and a
non-empty credit, and `kimchi-jjigae`'s exported row is the Commons credit
above, with `CC BY-SA 2.0` as both its raw and its normalised licence.

## THE HOST IS HEALTHY

The production health check reports **healthy — 0 FAIL, 0 WARN**:

| check | result |
|---|---|
| disk usage | PASS, 38% full |
| deploy drift | PASS, **5 artefacts in sync** |
| the Open Data export timer | PASS, armed, last run exited 0 |
| the public Open Data URLs | PASS, including the pinned build `0066417b3430` |
| the backup | PASS, last SUCCESS 9h ago |
| the hindsight bind | PASS, loopback only |
| the web port | PASS, loopback only |

The deploy-drift check confirms the rebuild timer runs a copy of the
repository's scripts and that copy matches its source, so the pagination fix
is the copy the timer actually runs.

## THE REHEARSAL

Before the apply, the migration was rehearsed against a **restored copy of
live**, on a disposable cluster on its own port, with zero touches to live.
Four runs:

| run | shape | result |
|---|---|---|
| 1 | the full live shape | **1 row reclassified**, 3 proofs passed |
| 2 | the same shape again | **0 rows reclassified**, 3 proofs passed — the idempotence claim |
| 3 | the target row absent | **skipped cleanly**, nothing written |
| 4 | a broken premise | **refused**, nothing written, the transaction rolled back |

The third run is the conditional case: the migration is guarded on
`fish-sauce` being present, so a database that does not have it is left
alone rather than failing. The fourth is the proof that the guard has teeth —
with the target category missing, the write was refused by the category's
foreign key and the rollback left the row carrying its original category.

## WHAT THE RECEIPT DOES NOT CLAIM

* **The apply's own report is the owner's account of the apply.** The
  ledger row, the sha, the counts and the rendered pages above were read
  back from live independently, on a separate read-only connection.
* **The reclassification is a single row's change, and the receipt says so.**
  The vocabulary's other 44 rows were not touched, and their counts did not
  move.
* **The cover census counts published dishes, not attachments.** It answers
  "does every published dish have a cover", and it is 100 of 100.
