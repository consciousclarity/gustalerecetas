# Migration receipt: gus-288-about-texts-with-a-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-288-about-texts-with-a-source.sql`, sha256
  `2381e2c06b7f1c89874ed7b482b3aef5adf2dd2fdc15338359c98c5e22c015ca`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`sources +7`,
  `citations +16`, `description_sentences +0`, `dishes +0`), and the
  ledger row on live.
- Authorisation: PR #705, the owner's `approved-live` label, merged
  2026-12-30T11:26:32Z; the owner's standing rule of 2026-12-30 says that a
  merged, green-deploy `approved-live` pull request is applied by the agent
  without a further message, and the deploy for this merge commit
  (`6b521f2b`) concluded `success` before the apply began.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-288.dump` (`pg_dump -Fc`, 5,173,778 bytes, sha256
  `1a34a151cbbacbb6e30d255eb7c673d892d007da0853750339281239e95ec9ec`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-288_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-288: 46 change(s) landed this run`,
  `GUS288_ABOUT_TEXTS_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed` — the
  notices the pull request states. Measured on the copy: `sources` +7,
  `citations` +16, `description_sentences` and `dishes` unmoved, every
  other table unmoved.
- Run 2 (idempotence, same copy): `gus-288: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.
- None of the file's guards fired: no "a text was edited", no "a source it
  needs is missing".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-288: 46 change(s) landed this run`,
  `GUS288_ABOUT_TEXTS_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `citations` 196 → 212 (+16); `sources` 1936 → 1943 (+7);
  `description_sentences` and `dishes` unmoved. Every other table
  unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-288-about-texts-with-a-source`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-288.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check (two parts: the API now, the public page after the rebuild)

1. The API, right after the apply. `GET https://api.gustale.com/api/dishes/<slug>`
   reads live and already showed the new texts: butter-chicken ("Butter
   chicken is also called murgh makhani…"), bouillabaisse ("The name comes
   from Provençal…"), american-fried-rice ("…the novelist Sureepan
   Manewat…"), fried-rice ("The best-known kind carries the name of a city,
   Yangzhou…"), ikan-bakar ("…the state cookbook Mustikarasa of 1967…"),
   bubur-ayam ("Bubur ayam is rice porridge with shredded chicken…"),
   sogan-dolma ("Sogan is the Turkish word for onion…") and es-doger ("…The
   website Good News From Indonesia…"). Each payload lists its sources.
   The reader-text leak gate on live (loopback, read-only): clean,
   `GUS_READER_TEXT_LEAK_PROOFS: 1 passed, 0 failed`.
2. The public pages, after the rebuild tick. The rebuild timer
   (`gustale-rebuild-web.timer`) fired at 2026-12-30 19:57:10 WITA and the
   unit ended `Result=success`, `ExecMainStatus=0`; the state file moved to
   `lastRunAt=2026-12-30T11:59:54Z` with `buildSha=6b521f2b`. The served
   pages were re-read AFTER that tick and now carry the new text:
   `https://gustale.com/dishes/sogan-dolma` contains "Turkish word for
   onion" and `https://gustale.com/dishes/butter-chicken` contains "no
   onion paste"; their `Last-Modified` is 2026-12-30 11:58:37 GMT. Before
   the tick the same pages still served the build of 11:36:54 GMT — the
   deploy of the merge commit, with the old text — which is why this
   section is written after the tick and not before.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-288_dry`) was
  dropped by its exact name once the job was applied and checked on live
  (2026-12-30 19:57 WITA): the name was confirmed and the port asserted on
  the SAME connection as the drop, and the instance was left holding only
  `postgres`, `template0` and `template1`. Nothing else was dropped.
