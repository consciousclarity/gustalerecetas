# `scripts/` — Active Scripts Index

Operational, CI, build, verification, and content-pipeline scripts for `gustale.com`.

Historical one-off migration, pilot, backfill, and PR-screenshot scripts that are no longer referenced by CI, timers, `package.json`, `docs/`, or `tools/` have been moved to [`scripts/archive/`](./archive/) via `git mv` to preserve git history.

---

## Directory Layout

| Directory | Purpose |
|---|---|
| `scripts/` (root) | CI gates, migration/ledger checkers, lint wrapper, open-data export, content/translation utilities, and their unit/regression tests. |
| `scripts/ci/` | Ephemeral schema apply, deploy verification, and CI script self-tests invoked by `.github/workflows/ci.yml`. |
| `scripts/design/` | Design-token generator (`build-tokens.mjs`) and raw-CSS value guard (`check-design-css.mjs`, `test-design-css-guard.mjs`). |
| `scripts/fixture-build/` | Helpers for building deterministic preview/test fixtures. |
| `scripts/generators/` | Code/data generators. |
| `scripts/hermes/` | Live web rebuild/deploy scripts, accessibility & smoke checks, systemd timer/service units, and their regression tests. |
| `scripts/lib/` | Shared Python/shell helper libraries (`db_guard.py`, `live_declared_changes.py`, `test_pg.sh`, `bundle_reader_text.py`, etc.). |
| `scripts/nearby/` | Local OSM/Geofabrik eateries data build pipeline (`.github/workflows/nearby-data.yml`). |
| `scripts/smoke/` | Post-deploy smoke verification scripts. |
| `scripts/archive/` | Retired one-off PR-capture, pilot, and backfill scripts (unreferenced; kept for historical provenance). |

---

## `package.json` Entrypoints

| Command | Script | Purpose |
|---|---|---|
| `pnpm lint` | `scripts/run-lint.mjs` | Biome check wrapper asserting non-zero file count. |
| `pnpm verify:pr` | `scripts/verify-pr.sh` | Local PR verification gate. |
| `pnpm db:chain` | `scripts/ci-migration-chain.sh` | Applies the committed SQL migration chain to a disposable test DB. |
| `pnpm smoke:map` | `scripts/hermes/smoke-map-pages.mjs` | Map-page browser smoke check. |
| `pnpm a11y:gate` | `scripts/hermes/axe-accessibility-gate.mjs` | Axe accessibility gate. |
| `pnpm --filter @gustale/web typecheck` | `scripts/check-web-typecheck-baseline.py` | Enforces the web typecheck baseline (`scripts/web_typecheck_baseline.json`). |

---

## CI Gates & Safety Checkers (`.github/workflows/`)

- **Migration & DB safety:** `ci-migration-chain.sh`, `repro-ci-db.sh`, `ci/apply-ephemeral-schema.sh`, `check-migrations-are-transactional.py`, `check-migrations-do-not-write-the-ledger.py`, `check-live-ledger.py`, `check-no-live-db-defaults.py`, `check-no-production-db-drops.py`, `read-migration-manifest.py`, `validate-migration-manifest.py`, `mark_disposable_db.sql`.
- **Live-approval & workflow gates:** `check-ci-gate.py`, `check-ci-markers.sh`, `check-declared-changes-bind-to-files.py`, `check-live-approval.sh`, `check-live-approval-merge-group.sh`, `check-no-private-state.py`, `check-workflow-value-length.py`, `validate-backlog.py`.
- **Content, domain & reader-text guards:** `check-no-legacy-recipes-domain.py`, `check-reader-text-leaks.py`, `check_description_similarity.py`, `check-content-originality.py`, `gustale-import`, `populate_description_sentences.py`, `retranslate_stale.py`, `export-open-data.py`.
- **Design & font build:** `design/check-design-css.mjs`, `design/build-tokens.mjs`, `fetch_noto_fonts.mjs`.
- **Deploy, ops & timers:** `ci/real-verify-deploy.sh`, `hermes/build-web-live.sh`, `hermes/rebuild-web-live.sh`, `hermes/ops-health-check.sh`, `hermes/install-rebuild-timer.sh`, `hermes/install-orphan-media-sweeper-timer.sh`, `sweep-orphan-media.sh`, `delete-test-account.sh`, `deploy-staging.sh`, `verify-redirect-rules.sh`, `verify-dish-redirects.sh`, `dbq.sh`.
- **Nearby eateries pipeline:** `nearby/build_eateries.py`, `nearby/geofabrik_regions.py`, `nearby/shard_regions.py`, `nearby/test_build_eateries.py`.

Every CI gate has a paired `test-*.py` / `test-*.sh` / `test-*.mjs` / `test_*.sql` regression test under `scripts/` or `scripts/hermes/` verifying that the gate fails on the defect it guards against.
