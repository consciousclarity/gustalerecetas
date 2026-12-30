# Migration receipt: gus-289-eight-more-about-texts

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-289-eight-more-about-texts.sql`, sha256
  `66c48872d56dd1fa366098ea380d342f3b68d32e9a17823b32dd86b9d7c14298`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`sources +24`,
  `citations +26`, `description_sentences +0`, `dishes +0`), and the
  ledger row on live.
- Authorisation: PR #710, the owner's `approved-live` label, merged
  2026-12-30T12:22:38Z; the owner's standing rule of 2026-12-30 says that a
  merged, green-deploy `approved-live` pull request is applied by the agent
  without a further message, and the CI run for this merge commit
  (`1c16e0a6`) concluded `success` before the apply began.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.
- This is link 1 of the two-link chain in PR #710; it was applied first,
  as the pull request orders them.

## Backup

- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-289.dump` (`pg_dump -Fc`, 5,173,617 bytes, sha256
  `cd2929f3a648ba1cb7f3e70ca7406213be77435d3c31059efb2b81a833d42220`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-289_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-289: 59 change(s) landed this run`,
  `GUS289_EIGHT_MORE_ABOUT_TEXTS_PROOFS: 3 passed, 0 failed` — the
  notices the pull request states. Measured on the copy: `sources` +24,
  `citations` +26, `description_sentences` and `dishes` unmoved, every
  other table unmoved.
- Run 2 (idempotence, same copy): `gus-289: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-289: 59 change(s) landed this run`,
  `GUS289_EIGHT_MORE_ABOUT_TEXTS_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `citations` 212 → 238 (+26); `sources` 1943 → 1967 (+24);
  `description_sentences` and `dishes` unmoved. Every other table
  unmoved. Measured == declared.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-289-eight-more-about-texts`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-289.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- API, immediately after the apply: `GET /api/dishes/buttermilk-koldskal`
  carries the new first lines — "A sweet, cold Danish summer dish of
  buttermilk, eggs, sugar and vanilla … eaten with a spoon" (the page was
  called a drink before; this migration rewrote its first lines).
- Public pages after the rebuild tick: the timer ticked at
  2026-12-30 21:00:01 WITA (`ActiveState=activating` observed at 21:02),
  the unit went inactive at 21:03:00 with `Result=success`,
  `ExecMainStatus=0` — a new run, distinguished from the previous one by
  its start timestamp (the previous run started 20:30:01, so its build
  snapshot predates this apply's write at 20:41 WITA). After the tick, the served page
  `https://gustale.com/dishes/buttermilk-koldskal` carries "eaten with a
  spoon" (2 matches), read over public HTTPS.

## Teardown

- This job's own rehearsal copy `gus-289_dry` on 127.0.0.1:5544 was
  dropped by its exact name after the apply was verified (port asserted
  on the same connection: 5544). The post-drop database list shows only
  `postgres`, `template0`, `template1` (plus the second link's copy,
  dropped after its own apply). Nothing else was dropped.
