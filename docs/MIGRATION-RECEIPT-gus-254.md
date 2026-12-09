# MIGRATION RECEIPT — gus-254-clean-media-credit-emails

Applied to **live** production on 2026-12-09 under the owner's explicit
authorisation, after PR #461 merged to `main`.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/gus-254-clean-media-credit-emails.sql` |
| sha256 | `c22c1e1415f2f441f5e2051725333407b1ca1d25f907e62bdf9194bfc1322156` |
| PR | #461 (merged, `main` at apply time `3d36dd6e24d50c16840844acbaae0910a56325a4`) |
| Ledger row | `gus-254-clean-media-credit-emails` |
| Applied at | `2026-12-09 12:19:33.426554+00` |

The migration rewrites the **text of three rows that already exist**. It
adds no row, deletes no row and moves no row, so every table's row count
is unchanged by design.

## THE DEFECT

Three rows in the `media` table carried a Wikimedia Commons credit line
that included the **uploader's own contact address** in the body of the
credit. The Open Data export's own privacy scan counted them, and the
count was published in the manifest of every build:

```
manifest: 3 media credit(s) contain an email address
```

The credit **is** the attribution. A Creative Commons attribution has to
be complete: the author's name, what the work is, where it came from, and
under what licence. So the fix was neither to delete the credit nor to
blank the column.

## WHAT THE FIX REMOVES, AND WHAT IT KEEPS

The boilerplate that carried the contact address also carried two more
things that are not attribution and that are actively wrong once the
credit is published:

- a request to be notified, which is the author's wish about **who
  contacts them**, not a statement about the work;
- a link to a **generic template file** — a globe icon, a mail icon, a
  screenshots app icon — which is the Commons site's own interface
  furniture, not the work being credited. A reader who followed it would
  leave the work for an icon.

The **last** attribution clause in each credit is the one carrying the
author's own requested attribution: the name they asked to be credited
as, and the exact file the work is at. **That clause is kept verbatim.**
The author's requested attribution is theirs; it is not this migration's
to paraphrase.

The licence was already recorded, verbatim, in each row's own licence
column — which the export ships — so it is not duplicated into the credit
as a second, divergent copy.

## INDEPENDENT VERIFICATION

Read back from live on a **read-only session** (`default_transaction_read_only=on`
asserted), **not** from the apply's own report.

### The live API serves the clean credit

| dish | credit | email in credit | licence |
|---|---|---|---|
| `bubble-and-squeak` | author name + work reference, verbatim | **0** | `CC BY-SA 4.0` |
| `polvoron` | author name + work reference, verbatim | **0** | `CC BY-SA 4.0` |
| `torta-900` | author name + work reference, verbatim | **0** | `CC BY-SA 4.0` |

Each of the three full API payloads was scanned for an email address
anywhere in the document: **0 matches**. The same scan for HTML or
template markers: **0 matches**.

### The export ships no email in any credit

The export was read from its published location, opened in SQLite
**read-only** (`mode=ro`), and scanned across every table and view:

| probe | result |
|---|---|
| `media` rows | 1312 |
| `media` rows whose **credit** contains an email address | **0** |
| `v_dish_media` rows | 1311 |
| `v_dish_media` rows whose **credit** contains an email address | **0** |
| email matches anywhere in the manifest | **0** |
| email matches in any Parquet artefact | **0** |
| `manifest.privacyNotes.mediaCreditsContainingAnEmailAddress` | **0** |

### The export's own verifier passes

`scripts/test-export-open-data-live.sh` was run against the published
export directory with the live database connection, so the comparison
against the live published set was **not** skipped:

```
manifest: 1.0.0, build c03ff1324d17
verified 45 file checksums
live: 1435 published, 40 not published; exported set matches exactly
sqlite: v_dish_media has 1311 row(s)
manifest: 0 media credit(s) contain an email address

ALL CHECKS PASS
```

### The content version moved

`/api/content-version` reports the `dish_media` digest as
**`1c7bcbdb95bd2688d1a1765f9913b8d2`**, moved from the previous
`a966c10b7d9e0a015b4d3cc08395cee3`. The version string is built from the
**content** of the tables the pages render, so a cell whose text was
rewritten moves the digest even though the row count did not.

### The public export tiers

| check | result |
|---|---|
| `https://gustale.com/open-data/v1/dataset.json` | **200** |
| `https://gustale.com/open-data/v1/c03ff1324d17/dataset.json` | **200** |
| pinned build id in the manifest | `c03ff1324d17` |
| `dishes` | **1435** |
| `v_dish_media` | **1311** |

## THE LEDGER ROW

```
name       | gus-254-clean-media-credit-emails
applied_at | 2026-12-09 12:19:33.426554+00
note       | Applied live via apply-migration-live.sh (PR #461)
```

The ledger holds **73 rows**, and this is the one this apply added.

## THE PRODUCTION CHECK

| check | result |
|---|---|
| `https://api.gustale.com/health` | 200, `{"status":"ok"}` |
| `https://gustale.com/open-data/v1/dataset.json` | 200 |
| `https://gustale.com/dishes/bubble-and-squeak/` | 200 |
| `https://gustale.com/dishes/polvoron/` | 200 |
| `https://gustale.com/dishes/torta-900/` | 200 |

`scripts/hermes/ops-health-check.sh` was run against production: **0 FAIL,
1 WARN**. The WARN is the disk-usage check at its threshold, and it is
unrelated to this migration.

The API's `build.sha` matches the deployed commit, so the running API is
the build this deploy shipped.

## THE STATIC PAGES

**The three dish pages now carry the clean credit.** This is measured
twice, before and after, and the "before" is recorded here because it is
part of the story.

The static site is a **baked** artefact: the pages embed the dish data
as it was when the build ran. The build that was live when this
migration was applied had been produced **before** the apply, so it
still carried the old text, and the three pages were measured carrying
it. The API was clean and the export was clean while the baked pages
were not.

The rebuild that fixes it is the site's own periodic web rebuild, and it
ran on its own schedule. Its state file had recorded the content
version it last built — the **previous** `dish_media` digest — and the
digest had moved, so the rebuild had a change to detect, re-fetched the
affected dishes and re-baked the pages.

**Nothing was done to force it.** The rebuild was left to run on its
own; this receipt records what the measurement found, before and after.

After the rebuild, all three pages were read back from the public URL:

| page | email addresses in the page | embedded credit |
|---|---|---|
| `/dishes/bubble-and-squeak/` | **0** | author name + work reference, verbatim |
| `/dishes/polvoron/` | **0** | author name + work reference, verbatim |
| `/dishes/torta-900/` | **0** | author name + work reference, verbatim |

The rebuild's own state file now records the **new** `dish_media` digest
and the deployed commit, so the change is recorded, not just visible.

## WHAT IS STILL TO COME

One thing, and it is outside this receipt:

**Two rows still carry an email address in their `alt_text`**, on two
*different* dishes. This migration did not touch `alt_text`, and the
export's privacy scan counts **credits**, not alt text — so those rows
are outside its scope by design. The live API serves the same strings
for the same images, so the export reproduces what the site already
publishes.
