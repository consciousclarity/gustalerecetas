# BUNDLE RECEIPT — the depth bundles applied to live on 2026-12-30

**APPLIED TO LIVE.** Six Phase D depth bundles — ayam-pansuh, baba-ganoush,
babi-guling, bakso, banh-mi and boeuf-bourguignon — were applied to live on
2026-12-30, in that order, each one measured against a fresh copy of live and
checked before the next was started. The migration `gus-278`, which adopts two
of bakso's notes, was applied between babi-guling and bakso, and has its own
receipt (`docs/MIGRATION-RECEIPT-gus-278.md`).

The earlier receipts for batches 13 and 14
(`docs/BUNDLE-RECEIPT-phase-d-batch13.md`,
`docs/BUNDLE-RECEIPT-phase-d-batch14.md`) say **NOT APPLIED TO LIVE**, and
said so correctly when they were written. This receipt is the record of the
apply that has since happened; those two files were not edited.

## THE ARTEFACTS

| bundle | sha256 | declared binding | measured on live | applied at (UTC) |
|---|---|---|---|---|
| ayam-pansuh | `3c00dc77b7ec1e6cc37af044d30838554e5e7a46cd4264dc48c7da600f2ae928` | notes +21, sources +3 / 1 updated | `dish_practice_notes +21 ~0 -0, sources +3 ~1 -0` (25) | 2026-12-30 06:36:20 |
| baba-ganoush | `db4aa1690445a4533626ddbe78d68bf2f1fb9dbd9a85a3e12e84a96a001ba23f` | notes +19, sources 2 updated | `dish_practice_notes +19 ~0 -0, sources +0 ~2 -0` (21) | 2026-12-30 06:36:58 |
| babi-guling | `8df127926166f27490e2534f381dd4059b191f493562997c21150d1b7eafd88e` | notes +21, sources +3 / 2 updated | `dish_practice_notes +21 ~0 -0, sources +3 ~2 -0` (26) | 2026-12-30 06:37:33 |
| bakso | `2019cdb283927a097d9c15c73e2235d79de66d3a16d8acb26dde16b52431bf0c` | notes +19 / 2 updated, sources +4 | `dish_practice_notes +19 ~2 -0, sources +4 ~0 -0` (25) | 2026-12-30 06:38:46 |
| banh-mi | `0d705d2edb5bca29ad63b4c52844511a96d32540d211b6ecdbb448cdc1faf4f2` | notes +21, sources +4 | `dish_practice_notes +21 ~0 -0, sources +4 ~0 -0` (25) | 2026-12-30 06:39:16 |
| boeuf-bourguignon | `6c3248b8c7ab2c555aa3019492654850e190bcae303ffae83b070928c66a2321` | notes +19, sources +4 | `dish_practice_notes +19 ~0 -0, sources +4 ~0 -0` (23) | 2026-12-30 06:39:45 |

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

The duplication check ran against a catalogue of the whole published corpus —
the builder wrote 100 pages and the importer reported `0 claim(s) against 100
published intros` — so the check was not vacuous.

**The gate has teeth.** On a disposable copy a research key (`s01`) was
injected into one note's reader-facing column: the gate then failed, named
the key (`a research key ('s01')`) and reported `0 passed, 1 failed`. The
injection was removed and the gate was clean again (`1 passed, 0 failed`).

## THE APPLIES

- Applier: Hermes, with `scripts/gustale-import`, the importer's own
  transaction, the least-privilege `gustale` writer role, and the importer's
  own live gate (`GUSTALE_LIVE_DB_ALLOW`, `GUSTALE_LIVE_PURPOSE` naming
  `scripts/gustale-import`, and the script on the allowed-writers list). No
  superuser was used.
- Live counts, all 120 public base tables, before and after the batch:
  `dish_practice_notes` 737 → 857 (+120), `sources` 1851 → 1869 (+18),
  `edit_history` 1846 → 1852 (+6, the importer's own row per bundle) and
  `gus_bundles_applied` 44 → 50 (+6, one ledger row per bundle). Every other
  table unmoved.
- The second apply of each bundle against live reported `diff: no changes
  (0 change(s))` and `NO-OP: the database already holds this bundle's
  state, so nothing was written -- no rows, no edit_history row and no
  ledger row`. The ledger holds exactly one row per bundle sha, and the
  leak gate on live (loopback, read-only) is clean.
- The backup service's last run before the batch: `Result=success`,
  `ExecMainStatus=0`, 2026-12-30 09:10:01 → 09:18:52 WITA. Each link also
  took its own rollback dump (`backup-pre-<bundle>.dump`, `pg_dump -Fc`).

## THE READ-BACK (live API over public HTTPS)

`GET /api/dishes/<slug>/depth` returns the practice notes of each dish:
ayam-pansuh 21, baba-ganoush 19, babi-guling 21, bakso 21, banh-mi 21,
boeuf-bourguignon 19 — each equal to its declaration (bakso's 21 are the
bundle's 19 on top of the two that `gus-278` adopted). babi-guling's notes
name *Streptococcus suis*, in the answer to "Is red lawar safe to eat?".

## WHAT DID NOT RUN

- The static rebuild is owner-side and had not run when this receipt was
  written, so the served pages still describe the state before the batch.
- The graduation — removing these six names from `NOT_PUBLISHED_BUNDLES` in
  `scripts/test-bundle-practice-notes.py` — is a tracked-file change that
  this job was not asked to make, so it was not made. The suite still
  passes (132 checks) and still names the six as bound-but-not-published.
