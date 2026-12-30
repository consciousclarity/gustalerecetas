# Migration receipt: gus-285-history-with-a-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-285-history-with-a-source.sql`, sha256
  `b11409ec68c87b699fd58bf6fac3378740fdc70c6b61ddcdb85a816c5310f187`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`sources +2`,
  `citations +6`, `description_sentences +0`, `dishes +0`), and the ledger
  row on live.
- Authorisation: PR #690, the owner's `approved-live` label, merged
  2026-12-30T05:01:29Z; the owner then directed the apply (2026-12-30).
- Ordering: this link reuses sources from gus-276 and gus-282, both of
  which were on live and checked before it.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-285.dump` (`pg_dump -Fc`, 5,071,423 bytes, sha256
  `e4f7bf2d19bcdbf74804ea867af5b572b74797beb886b31373b84b6811156261`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-285_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-285: 18 change(s) landed this run`,
  `GUS285_HISTORY_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`. Measured on
  the copy: `sources` +2, `citations` +6, `description_sentences` and
  `dishes` unmoved, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-285: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.
- Neither of the file's own guards fired: no "a text was edited", no "a
  source it needs is missing".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-285: 18 change(s) landed this run`,
  `GUS285_HISTORY_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `citations` 152 → 158 (+6); `sources` 1848 → 1850 (+2);
  `description_sentences` and `dishes` unmoved. Every other table
  unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-285-history-with-a-source`, applied_by `Hermes`,
  sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-285.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/dishes/menemen`: the long text now says that nobody has shown
  the dish is named after the town and names the Turkish columnist Murat
  Bardakçı, who searched for years and found no answer.
- `GET /api/dishes/biryani-hyderabadi`: the history now says the Qutb
  Shahis ruled until 1687, that one tale has the dish begin when the
  emperor Aurangzeb sent Nizam-ul-Mulk, and that the oldest recipe read
  here is in a book of 1832.
- `GET /api/dishes/gado-gado`: the oldest mention read here is from
  Batavia, today Jakarta, in 1873.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-285_dry`) is
  dropped by exact name at the end of the job.
