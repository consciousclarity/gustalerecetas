# BUNDLE RECEIPT — the four draft-family depth bundles applied on 2026-12-30

**APPLIED TO LIVE.** Four Phase D depth bundles — kurume-ramen, pizza, soto
and paella — were applied to live on 2026-12-30, each one measured against a
fresh copy of live and checked before the next was started. They are the
depth of the four approved pages that the migrations of the same chain
(gus-267, gus-269, gus-270, gus-271) wrote as DRAFTS; each migration has
its own receipt (`docs/MIGRATION-RECEIPT-gus-267.md`,
`docs/MIGRATION-RECEIPT-gus-269.md`, `docs/MIGRATION-RECEIPT-gus-270.md`,
`docs/MIGRATION-RECEIPT-gus-271.md`).

**Nothing was published.** The four dishes kurume-ramen, pizza, soto and
paella stay drafts.

## THE ARTEFACTS

| bundle | sha256 | declared binding | measured on live | applied at (UTC) |
|---|---|---|---|---|
| kurume-ramen | `0113059aac9cc3373a6056992b8df6f5662eaed616f03b8b81a069be84f769bb` | sources +7, beats +4, movements +1, culture items +12, notes +2 | `dish_culture_items +12 ~0 -0, dish_journey_beats +4 ~0 -0, dish_journey_movements +1 ~0 -0, dish_practice_notes +2 ~0 -0, sources +7 ~0 -0` (26) | 2026-12-30 09:30:46 |
| pizza | `ab25d76e70b5b42d0962a11837b59b9eb88e87d4d8e72c6f21d03cb5fa33e1b2` | sources +13, beats +9, culture items +11, notes +9 | `dish_culture_items +11 ~0 -0, dish_journey_beats +9 ~0 -0, dish_practice_notes +9 ~0 -0, sources +13 ~0 -0` (42) | 2026-12-30 09:31:53 |
| soto | `2ceda5492610d731f258bd9a899dd4987dfabe5820c8740ef55ed03b1adca9a7` | sources +17, beats +8, culture items +12, notes +12 | `dish_culture_items +12 ~0 -0, dish_journey_beats +8 ~0 -0, dish_practice_notes +12 ~0 -0, sources +17 ~0 -0` (49) | 2026-12-30 09:32:59 |
| paella | `c545f974ea7615cfcf826652b5d5c8c2f079d9fed4ba61421f70b21d9072d38c` | sources +10, beats +8, culture items +12, notes +9 | `dish_culture_items +12 ~0 -0, dish_journey_beats +8 ~0 -0, dish_practice_notes +9 ~0 -0, sources +10 ~0 -0` (39) | 2026-12-30 09:34:06 |

Every measured delta equals its declared binding, per table and per action.
Two independent instruments agree: the importer refuses any delta its binding
does not declare, and the comparison in code against
`scripts/live-declared-changes.txt` was checked separately for every bundle.

## THE REHEARSAL (throwaway Postgres 127.0.0.1:5544, one fresh copy per bundle)

For each bundle: a fresh copy of live was restored (zero restore errors),
120 of 120 public base tables with identical row counts; the importer's dry
run reported the diff above; the apply against the copy produced the same
diff; and the importer's second dry run reported `diff: no changes (0
change(s))` with `DRY RUN: nothing was written`. The reader-text leak gate
(`scripts/check-reader-text-leaks.py`) was clean on every copy.

The duplication check ran against a catalogue of the whole published corpus
— the builder wrote 100 pages and the importer reported `21`, `29` and `28`
claims against `100 published intros` — so the check was not vacuous.

## THE APPLIES

- Applier: Hermes, with `scripts/gustale-import`, the importer's own
  transaction, the least-privilege `gustale` writer role, and the importer's
  own live gate (`GUSTALE_LIVE_DB_ALLOW`, `GUSTALE_LIVE_PURPOSE` naming
  `scripts/gustale-import`, and the script on the allowed-writers list). No
  superuser was used.
- Live counts, all 120 public base tables, before and after the batch:
  `dish_culture_items` 57 → 104 (+47), `dish_journey_beats` 82 → 111
  (+29), `dish_journey_movements` 10 → 11 (+1), `dish_practice_notes` 857
  → 889 (+32), `sources` 1879 → 1936 (+57), `edit_history` 1852 → 1856
  (+4, the importer's own row per bundle) and `gus_bundles_applied` 50 → 54
  (+4, one ledger row per bundle). Every other table unmoved.
- The second apply of each bundle against live reported `diff: no changes
  (0 change(s))` and `NO-OP: the database already holds this bundle's
  state, so nothing was written -- no rows, no edit_history row and no
  ledger row`. The ledger holds exactly one row per bundle sha, and the
  leak gate on live (loopback, read-only) is clean.
- The backup service's last run before the batch: `Result=success`,
  `ExecMainStatus=0`, 2026-12-30 09:10:01 → 09:18:52 WITA. Each link also
  took its own rollback dump (`backup-pre-<bundle>.dump`, `pg_dump -Fc`).

## THE READ-BACK (live API over public HTTPS)

- The four new dishes stay drafts: `GET /api/dishes/kurume-ramen`,
  `/api/dishes/pizza` and `/api/dishes/soto` answer **404**;
  `/api/dishes/paella` answers **301**, the redirect to
  `/dishes/paella-valenciana`. In `public.dishes` all four carry
  `status = draft`.
- The three published pages the families stand on now carry their
  ingredient lists: `pizza-margherita` **12**, `soto-ayam` **17**,
  `paella-valenciana` **15** — each the count the migration declared.

## WHAT DID NOT RUN

- The static rebuild is owner-side and had not run when this receipt was
  written, so the served pages still describe the state before the batch.
- The graduation — removing these four names from `NOT_PUBLISHED_BUNDLES` in
  `scripts/test-bundle-practice-notes.py` — is a tracked-file change that
  this job was not asked to make, so it was not made.
