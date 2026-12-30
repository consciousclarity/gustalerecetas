# Migration receipt: gus-286-texts-about-the-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-286-texts-about-the-source.sql`, sha256
  `7e00a196041ccbad93aa2d1348d2a28f4e49357d14aaa6d5bbb9ff2d9c4dd58e`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`sources +1`,
  `citations +6`, `description_sentences +0`, `dishes +0`), and the
  ledger row on live.
- Authorisation: PR #690, the owner's `approved-live` label, merged
  2026-12-30T05:01:29Z; the owner then directed the apply (2026-12-30).
- Ordering: this link reuses a source from gus-282, which was on live and
  checked before it.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-286.dump` (`pg_dump -Fc`, 5,071,898 bytes, sha256
  `8b34829d8116da9dfc260f873054bdd5d4b88f2ae525383f289edc84c42f2166`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-286_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-286: 19 change(s) landed this run`,
  `GUS286_TEXTS_ABOUT_THE_SOURCE_PROOFS: 3 passed, 0 failed`. Measured on
  the copy: `sources` +1, `citations` +6, `description_sentences` and
  `dishes` unmoved, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-286: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.
- Neither of the file's own guards fired: no "a text was edited", no "a
  source it needs is missing".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-286: 19 change(s) landed this run`,
  `GUS286_TEXTS_ABOUT_THE_SOURCE_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `citations` 158 → 164 (+6); `sources` 1850 → 1851 (+1);
  `description_sentences` and `dishes` unmoved. Every other table
  unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-286-texts-about-the-source`, applied_by `Hermes`,
  sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-286.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/dishes/babi-guling`: the long text no longer says "The cited
  source page is brief" or "not in the cited article", and it no longer
  says the pig is butterflied; it now says the pig is stuffed with spices
  and leaves and roasted whole on a turning spit, and names the 1937 book
  and the 1967 state cookbook.
- `GET /api/dishes/bakso`, `/api/dishes/pempek` and
  `/api/dishes/nasi-padang`: none of the three payloads carries "the
  cited source" any more; each now names the 1967 state cookbook
  Mustikarasa.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-286_dry`) is
  dropped by exact name at the end of the job.
