# MIGRATION RECEIPT — 0075_dish_practice_notes

Applied to **live** production on 2026-12-07 under the owner's explicit
authorisation, after PR #423 merged to `main`.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/0075_dish_practice_notes.sql` |
| sha256 | `6e91f0b96fdd667eea281928a9a2c766571b1bb11ae7ce3b6dd9b4ad8fb97821` |
| `main` at apply time | `44edd8324c0fdb61117e1620350a834417da5b42` |
| Command | `bash scripts/apply-migration-live.sh db/migrations/0075_dish_practice_notes.sql` |
| Result | `LIVE_MIGRATION_OK=1` |

The sha256 was verified against the file on `main` before the apply, and
again after it.

The declared change was bound to that exact sha256 in
`scripts/live-declared-changes.txt`:

```
6e91f0b96fdd667eea281928a9a2c766571b1bb11ae7ce3b6dd9b4ad8fb97821  dish_practice_notes +0
```

**The declared delta is `+0`.** The migration is strictly additive: it
creates ONE table and touches **no existing row** of **no other table**.

## WHAT THE GATE DID

`scripts/apply-migration-live.sh` ran its full sequence, in order:

1. **The snapshot** — the row counts before the write.
2. **The fixture check** — the preview fixtures must not be on live.
3. **The dry run** — a restore of live onto the dedicated test Postgres, with
   the migration and the count check run there. A failure here stops
   everything and live is never touched.
4. **The apply** — the migration AND the count check in **one transaction**, so
   a failed check rolls the migration back.
5. **Independent verification** — the counts read back on a separate
   connection and compared against the declared deltas.

The gate's own report:

```
--- the diff against the snapshot ---
IDENTICAL: every table count except the declared ones is unchanged
  declared: dish_practice_notes +0

--- the fixture check, again, AFTER the apply ---
  still no fixture row — correct

LIVE_MIGRATION_OK=1
```

## THE INDEPENDENT VERIFICATION

Read back on a **separate connection**, after the apply:

```
dish_anatomy_parts|8
dish_culture_items|47
dish_journey_beats|72
dish_venues|23
dishes|1475
media|1340
sources|1561
```

**Every count is identical to the before-snapshot.** Nothing else moved.

The table itself:

| | |
|---|---|
| `dish_practice_notes` | 28 columns, **0 rows** |
| triggers | **0** |
| row-level security | **0** |

Its constraints, read from `pg_constraint`:

```
dish_practice_notes_pkey                        PRIMARY KEY (id)
dish_practice_notes_dish_id_fkey                FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
dish_practice_notes_media_id_fkey               FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE SET NULL
dish_practice_notes_source_id_fkey              FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE SET NULL
dish_practice_notes_dish_kind_dimension_sequence_key
                                               UNIQUE (dish_id, kind, dimension, sequence)
dish_practice_notes_kind_check                  CHECK (kind = ANY (...7 kinds...))
dish_practice_notes_sequence_positive_check     CHECK (sequence >= 1)
dish_practice_notes_preparation_needs_change_check
dish_practice_notes_preparation_needs_dimension_check
dish_practice_notes_present_day_needs_kind_check
dish_practice_notes_present_day_needs_place_check
dish_practice_notes_question_needs_text_check
dish_practice_notes_study_needs_kind_check
dish_practice_notes_study_kind_check
```

## THE SHAKSHUKA BUNDLE WAS NOT PUBLISHED

This was checked on live, after the apply:

```
SELECT bundle_path FROM gus_bundles_applied;
  docs/bundles/bouillabaisse.depth.yaml
  docs/bundles/laksa.depth.yaml
  docs/bundles/pho-vietnamese.depth.yaml
  docs/bundles/tom-yum.depth.yaml

SELECT count(*) FROM public.dish_practice_notes;
  0
```

**Four bundles, the same four as before. `dish_practice_notes` holds zero
rows.** The Phase D bundle is bound in the repository but is not on live, and
no preview fixture was published.

## THE LEDGER ROW

Rule 1a: *the apply procedure writes the ledger row; the migration never
does.*

The ledger row was written, with the real sha256 of the file as applied:

```
0075_dish_practice_notes | 6e91f0b96fdd667eea281928a9a2c766571b1bb11ae7ce3b6dd9b4ad8fb97821
```

`scripts/check-live-ledger.py --container`, run on the VPS against live:

```
  OK    number 0074 names exactly one migration
  OK    number 0075 names exactly one migration

PASSED -- every migration file has exactly one ledger row with the same
number and checksum, and every ledger row has exactly one migration file.
```

**A GAP WAS CLOSED HERE, AND IT WAS NOT NEW.** The check reported TWO
findings before the ledger rows were written:

```
  * the migration file 0074_anatomy_illustration_jobs.sql has NO ledger row on this database
  * the migration file 0075_dish_practice_notes.sql has NO ledger row on this database
```

**0074 had the same gap.** It was applied on 2026-12-06 and its ledger row
was never written either — `scripts/apply-migration-live.sh` does not write
the ledger, so the row has to be written by whoever performs the apply. Both
rows were written together, each with the sha256 of its own file, and the
check now passes.

## THE PRODUCTION CHECK

The site is not a database. After the apply:

| check | result |
|---|---|
| `https://api.gustale.com/health` | 200, `{"status":"ok"}` |
| `https://gustale.com/dishes/bakso/` | 200, the page carries its live data |
| `https://gustale.com/explore/` | 200 — the a2ui Stage 2 live map |
| `https://gustale.com/preview/` | **404** — no preview fixture leaked |
| `gustale-api` container | `gustale-api:44edd8324c0fdb61117e1620350a834417da5b42` |
| `gustale-web-geo` container | `gustale-web-geo:live-data-44edd83-geo` |

The API's `build.sha` matches the deployed SHA, so the running API is the
build this deploy shipped.

## WHAT IS STILL TO COME

The table is **empty on purpose**. The rows come from the depth bundles, and
the shakshuka bundle is authored and rehearsed but **not published**. That is
a separate decision, and it is not part of this receipt.
