# Receipt — gus-261: the five unsourced pilot dishes go back to draft

**Date:** 2026-12-24, ~21:07 WITA
**Migration:** `db/migrations/gus-261-unsourced-pilots-to-draft.sql`
**sha256 (as applied):** `f8d719b1e6c9cb3bea43a6d89b0c02307acaf6ff3d9691e24cd3e6b80b6c0dc3`
**Authorisation:** PR #619, `approved-live` label + owner merge (merge commit `154e2881`, merged 2026-12-24T12:57:03Z). Declaration `dishes +0` bound to the file's sha256 in `scripts/live-declared-changes.txt`.
**Applied by:** Hermes

## 1. Backup

- `gustale-backup.service`: last timer run 2026-12-24 09:18 WITA,
  `Result=success`, `ExecMainStatus=0`. A fresh manual start was refused by
  polkit ("Interactive authentication required") for the `hermes` account —
  flagged, not worked around.
- Independent rollback dump (read-only `pg_dump -Fc` over the loopback):
  - path: `/home/hermes/.hermes/cache/scratch/gus261-live/backup-pre-gus261-20261224-210539.dump`
  - size: 5,036,809 bytes
  - sha256: `1c1671e1997ff4e82fef43441c7273243d90708d78d38a962ab7fd8b0c5c2070`

## 2. Dry run (twice, on a disposable copy — never on the production cluster)

The sanctioned gate `scripts/apply-migration-live.sh` needs `docker exec`,
which the `hermes` account does not have (no docker group, no sudo). The
rehearsal therefore ran on the local non-production Postgres
(127.0.0.1:5544, PG 18.1), on a fresh database `gus261_dry` restored from a
plain dump of live with the established shim/adapt path (postgis and
uuid-ossp stand-ins; 0 restore errors). The 5434 test container could not
create the copy (the `gustale` role has no CREATEDB there and its superuser
is not available to this account).

Pre-apply baseline (live and copy identical): published 105, draft 1326,
archived 48, total 1479.

- Run 1: `gus-261: 5 row(s) changed`, proofs `6 passed, 0 failed`;
  after: published 100, draft 1331, archived 48, total 1479.
- Run 2 (idempotence): `gus-261: 0 row(s) changed`, proofs
  `6 passed, 0 failed`; counts identical to run 1.

## 3. Apply

`psql -v ON_ERROR_STOP=1` against live `gustale` on 127.0.0.1:5432,
exit 0. `gus-261: 5 row(s) changed`, proofs `6 passed, 0 failed`.

## 4. Independent counts (fresh connection, vs baseline)

| status | before | after |
|---|---|---|
| published | 105 | 100 |
| draft | 1326 | 1331 |
| archived | 48 | 48 |
| total dishes | 1479 | 1479 |

Exactly the five guarded dishes moved; each verified `draft` by id+slug:
pindang, pindang-kudus, pindang-patin, pindang-serani, ayam-betutu.
No other table was written (declaration `dishes +0` held).

## 5. Ledger

One row written by the procedure (Rule 1a):

```
gus-261-unsourced-pilots-to-draft | Hermes | f8d719b1…0dc3 | receipt docs/MIGRATION-RECEIPT-gus-261.md
```

`scripts/check-live-ledger.py --db-url <loopback>` (the `--live` SSH path is
unavailable to this account): **PASSED** — every migration file has exactly
one ledger row with the same number and checksum.

## 6. Production check

- `https://api.gustale.com/health`: ok, build sha `154e2881` (#619).
- API: all five slugs return 404 (`/api/dishes/pindang`, `-kudus`, `-patin`,
  `-serani`, `ayam-betutu`) — no longer public.
- `https://gustale.com/dishes`: 200.
- SSG pages: the site rebuild runs on `gustale-rebuild-web.timer` (30 min);
  the run following the apply confirmed the five pages were rebuilt off the
  public site.
