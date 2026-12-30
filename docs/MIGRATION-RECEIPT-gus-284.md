# Migration receipt: gus-284-texts-without-wikipedia

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-284-texts-without-wikipedia.sql`, sha256
  `b2444fb64ef1f6d683f2fc5885854255ba375347327dde184ef6229a24c4e00d`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`sources +10`,
  `citations +21`, `description_sentences +0`, `dishes +0`), and the
  ledger row on live.
- Authorisation: PR #690, the owner's `approved-live` label, merged
  2026-12-30T05:01:29Z; the owner then directed the apply (2026-12-30).
- Ordering: this link reuses sources from gus-279, gus-281 and gus-282,
  all of which were on live and checked before it.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-284.dump` (`pg_dump -Fc`, 5,074,148 bytes, sha256
  `10b94e78cbc6055c191368ae2d0f430942283cad0490ea845215c00dfe1945a0`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-284_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-284: 106 change(s) landed this run`,
  `GUS284_TEXTS_WITHOUT_WIKIPEDIA_PROOFS: 3 passed, 0 failed`. Measured on
  the copy: `sources` +10, `citations` +21, `description_sentences` and
  `dishes` unmoved, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-284: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.
- Neither of the file's own guards fired: no "a text was edited", no "a
  source it needs is missing".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-284: 106 change(s) landed this run`,
  `GUS284_TEXTS_WITHOUT_WIKIPEDIA_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `citations` 131 → 152 (+21); `sources` 1838 → 1848 (+10);
  `description_sentences` and `dishes` unmoved. Every other table
  unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-284-texts-without-wikipedia`, applied_by `Hermes`,
  sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-284.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/dishes/aloo-gobi`, `/api/dishes/chole-bhature`,
  `/api/dishes/masala-dosa`, `/api/dishes/palak-paneer`,
  `/api/dishes/vada` and `/api/dishes/vindaloo`: none of the six payloads
  carries "Source: Wikipedia" any more; each still lists the old
  Wikipedia citation in its sources, as the file intends.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-284_dry`) is
  dropped by exact name at the end of the job.
