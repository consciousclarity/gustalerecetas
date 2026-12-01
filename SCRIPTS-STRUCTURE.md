# SCRIPTS-STRUCTURE.md — structural map of `scripts/`

Orientation for a second agent. Read-only survey, 2026-11-24. Source of
authority for the safety rules: `docs/RULES.md` (12 standing rules) and
`CLAUDE.md`. 161 files, ~59k lines (py / sh / sql / mjs / cjs / txt / json),
plus three subdirectories: `hermes/` (69 files), `lib/` (2), `smoke/` (3).

## 1. Grouping by purpose

| group | naming pattern | ~files | what it is |
|---|---|---|---|
| CI gates & content guards | `check_*`, `check-*`, `guard_*`, `validate-*` | ~20 | Fail CI (exit 1) when a rule is broken. Content style gates, migration-safety gates, domain-rule gates, live-approval gate. |
| Tests of the gates | `test-*`, `test_*.sql`, `test_*.py` | ~40 | Every guard has a mirror test that proves the guard can fail. `test_*.sql` files are assertion fixtures applied to CI throwaway DBs and checked with `check-ci-markers.sh`. |
| Migration & DB lifecycle | `ci-*`, `*migration*`, `dryrun-*`, `apply-*`, `drop-*`, `delete-*`, `mark_*.sql` | ~12 | Build/verify the migration chain on throwaway DBs; the (gated) live apply path; cluster hygiene. |
| Content & Atlas pipelines | `fetch_*` → `curate_*`/`build_*` → `emit_*`/`generate_*` → `load_*`/`import_*`/`populate_*`/`apply_*` | ~40 | Wikidata/FoodOn sourcing, Pool A dish import, description rewriting, sentence splitting + translation, vocabulary SQL generation, cover images, retailer price extraction. |
| Sitemap, deploy & live verification | `generate_sitemaps.mjs`, `deploy-*`, `verify-*`, `refresh-*`, `inject-*` | ~15 | Sitemap generation, staging deploy, post-deploy live checks (redirects, sitemaps, admin). |
| Browser / axe / smoke / audit | `a11y_audit.mjs`, `site_audit.py`, `*-screenshots.mjs`, `smoke/` | ~10 | Playwright/axe/Lighthouse checks against the live site; screenshot evidence collectors. |
| Test-suite runners | `run-api-tests*.sh`, `repro-ci-db.sh`, `seed-family-dimension-for-tests.sh` | ~5 | Run the API integration suite against throwaway/test-container DBs. |
| Board & backlog tooling | `build_kanban.py`, `update_board.py`, `add_atlas_cards.py`, `rebuild-board.sh`, `*-backlog*` | ~6 | `.hermes/BACKLOG.yaml` is state; `KANBAN.md` is a generated view. Generators + validators. |
| `scripts/hermes/` | mixed, `gh*`, `pr3-*`…`wp-*`, `gus-014-*` | 69 | The other agent's (Hermes') ops toolbox: GitHub App auth, VPS rebuild, screenshot evidence, per-ticket audits. |
| `scripts/lib/` | — | 2 | Shared library layer (see §4). |
| `scripts/smoke/` | — | 3 | Headless-Chromium smoke runner for the live site. |

Loose data fixtures in the root: `*.txt` allowlists (`sourcing-market-name-aliases.txt`,
`sourcing-not-a-market.txt`, `live-expected-counts.txt`), `content_gate_baseline.json`,
`d21-13-native-name-worklist.json`. `staging-deploy` (no extension) is a doc file
pointing at the staging entry point.

## 2. Naming conventions

The rule that actually holds:

- **Prefix carries the semantics, extension carries the runtime.** `check_*`/`check-*`
  = a gate that exits non-zero (CI fails). `test-*`/`test_*` = a test *of a gate*
  (proves the gate can fail) or a SQL assertion fixture. `apply-*` = mutating,
  gated, live-facing. `verify-*` = read-only post-deploy assertions (curl/psql
  SELECTs only). `fetch_*` = read from an external source (Wikidata, Commons,
  retailers), write `/tmp` artifacts. `curate_*`/`build_*` = transform fetched data
  into a reviewed set. `emit_*_sql.py`/`generate_*` = emit SQL from the curated set
  (generated, never hand-written, so SQL and source cannot drift). `load_*`/
  `import_*`/`populate_*`/`seed_*` = write rows to a database. `run-*`/`run_*` =
  orchestrate a suite or batch.
- **Python is usually `snake_case.py`; shell and node are usually `kebab-case`.
  Exceptions are common:** several `.py` files are kebab-case (`check-backlog-yaml.py`,
  `extract-retailer-price.py`, `fetch-retailer-page.py`, `count-sourcing-rows.py`),
  and `scripts/hermes/` uses kebab-case for everything including Python.
  **`hermes/gh-app.sh` is Python despite the `.sh` suffix** (`app_api.py` loads it
  via SourceFileLoader) — the most misleading name in the tree.
- **Ticket-scoped one-offs:** `gus-NNNN-*` (e.g. `gus-238-ledger-rows-bc.sql`,
  `hermes/gus-014-*`), `prN-*` / `wp-*` (PR/work-package evidence collectors in
  `hermes/`). These are historical artifacts, not reusable tools.
- `.mjs` = node (ESM); `.cjs` = node (CommonJS, Playwright screenshot scripts in
  `hermes/`). `.sql` files are either CI fixtures (`test_*`, `ci-migration-role.sql`,
  `mark_disposable_db.sql`) or one-off live ledger inserts (`gus-*-ledger-rows*.sql`)
  or staging-only (`staging-*.sql`).

## 3. Entry points

- **Run by a person:** `Makefile` targets are thin wrappers (`db-migrate` /
  `db-reset` → `scripts/ci-migration-chain.sh`). `run-api-tests.sh <db>`,
  `run-api-tests-local.sh`, `run-api-tests-on-throwaway-db.sh` (integration
  tests; refuse live). `smoke/run-smoke.sh` (live-site smoke). `deploy-staging.sh`
  (branch → staging; explicitly cannot touch prod). `verify-*.sh` (post-deploy
  checks). `run_pool_a_batches.sh <from> <to>` (content batches). `dbq.sh`
  (one sanctioned psql path — see §6).
- **Run by CI** (`.github/workflows/ci.yml`, `nightly.yml`, `live-approval.yml`):
  all `check-*`/`check_*` gates, `validate-ci-migration-chain.py`,
  `ci-migration-chain.sh` (Nightly, against `gustale_nightly`),
  `check-ci-markers.sh` wrapping every `test_*.sql` fixture,
  `populate_description_sentences.py --apply --db gustale_ci`,
  `verify-atlas-tests-detect-regression.sh`, `check-live-approval.sh` +
  `test-live-approval-gate.sh` (the merge gate for live-DB-touching PRs),
  `hermes/build-web-live.sh` (deploy job builds web images on the VPS),
  `check-live-sitemaps.sh` (post-deploy), `retranslate_stale.py` (Nightly).
- **Called by other scripts:** `lib/db_guard.py` (imported by ~15 Python scripts),
  `lib/test_pg.sh` (sourced by test runners), `split_sentences.py` (the ONE
  splitter, imported by populator + gates), `hermes/gh_app_auth.py` (the ONE token
  minter, imported by `open-pr.py`, `attach-to-pr.py`, `push-with-app.py`,
  `push_sha_as_app.py`, `gh-app.sh`), `check-ci-markers.sh` (invoked by CI after
  every SQL fixture), `dbq.sh` (invoked by `apply_pool_a_descriptions.py`,
  `translate_sentences.py`, `retranslate_stale.py` for all SQL).

## 4. Shared library layer

- **`scripts/lib/db_guard.py`** — the single chokepoint that decides whether a
  Python script may reach the live database. `resolve("gustale")` always raises
  `LiveDatabaseRefused` (by NAME, unconditionally). Live access requires all three:
  the caller listed in the hard-coded `ALLOWED_LIVE_WRITERS`/`ALLOWED_LIVE_READERS`
  dicts, `GUSTALE_LIVE_DB_ALLOW=1` per-invocation, and a matching
  `GUSTALE_LIVE_PURPOSE`. Scripts default to scratch DB `gustale_dev`.
- **`scripts/lib/test_pg.sh`** — the dedicated throwaway Postgres container
  (`gustale-test-postgres`, port 5434). Born from the 2026-11-06 incident where the
  live DB was dropped; throwaway DBs are structurally forbidden on the prod cluster.
- **`scripts/hermes/`** — Hermes' toolbox, loosely coupled: its own API client
  (`gustale_client.py`, credentials read from a private `.env` at runtime — the
  file references secrets by name only), its own GitHub App auth module, systemd
  units for the VPS rebuild timer, and per-PR evidence scripts. It shares
  `lib/db_guard.py` (its live readers are allowlisted there) but otherwise stands
  alone. Overall coupling is **loose**: most scripts are standalone CLI tools; the
  only real hubs are `db_guard.py`, `dbq.sh`, `split_sentences.py`,
  `gh_app_auth.py`, and `check-ci-markers.sh`.

## 5. Pipelines

- **Pool A content publication:** `fetch_pool_a.py` / `fetch_pool_a_leads.py`
  (Wikidata → `data/pool_a*.json`) → `import_pool_a.py` (batches of 100, gated) →
  `classify_pool_a_cuisines.py` / `classify_pool_a_families.py` + `cite_pool_a.py`
  (gated writes) → `rewrite_pool_a_descriptions.py` (proposals) →
  `apply_pool_a_descriptions.py` (publish, per-batch all-or-nothing) — the last two
  driven together by `run_pool_a_batches.sh`. `backfill_pool_a_sample.py` =
  the 10% review sample.
- **Description sentences & i18n (ADR-002/003):** `split_sentences.py` (the
  splitter) → `populate_description_sentences.py --apply` → `translate_sentences.py`
  → (upkeep, Nightly) `retranslate_stale.py`. Guarded by `check_sentence_split.py`,
  `check_fixture_grounding.py`, `check_content_gate.py`,
  `check_description_similarity.py`.
- **GUS-242 vocabulary:** `fetch_demonyms.py` / `fetch_traditions_1e.py` /
  `fetch_foodon_materials.py` / `fetch_vocab_labels.py` → `curate_traditions_1e.py`
  / `curate_ingredients_1f.py` / `build_cuisines.py` / `build_vocab_1f.py` /
  `map_ingredients_foodon.py` / `resolve_vocab_qids.py` → `emit_traditions_1e_sql.py`
  / `emit_ingredients_1f_sql.py` / `emit_vocab_1f_sql.py` (SQL generators) →
  migration files in `db/migrations/`.
- **Migration chain verification:** `find_migration_order.py` computes the order;
  `ci-migration-chain.sh` applies the full chain to a throwaway DB (also `make
  db-migrate`); `repro-ci-db.sh` reproduces the CI job's DB exactly;
  `validate-ci-migration-chain.py` asserts CI uses the same order;
  `check-migrations-are-transactional.py` + `guard_data_migrations.py` (check-only
  since Rule 11) enforce file-level rules. Live path: backup →
  `dryrun-migration.sh` (exact copy on test Postgres) → `apply-migration-live.sh`
  (snapshot → count assertions → apply → verify → auto-rollback).
- **Sitemap & deploy:** `apps/web/scripts/post-build.mjs` generates sitemaps during
  the web build (root `generate_sitemaps.mjs` is the per-locale generator); CI
  deploy → `hermes/build-web-live.sh` rebuilds web images on the VPS with live API
  data → `check-live-sitemaps.sh` (vs `live-expected-counts.txt`) +
  `verify-live-redirects.sh` + `smoke/run-smoke.sh`.
- **Board:** `.hermes/BACKLOG.yaml` (state, private repo) → `validate-backlog.py` /
  `check-backlog-yaml.py` → `build_kanban.py` → `KANBAN.md` (view);
  `rebuild-board.sh` runs the generator inside the private repo.

## 6. Live-database hazard (Rule 1: no live writes without explicit per-op approval)

**Do not run any of the following without Alejandro's explicit go.** The live DB
is named `gustale`; the prod cluster is shared with other projects.

Destructive / mutating against live (shell):
- `apply-migration-live.sh` — applies a migration to live (gated: backup → dry-run
  → assertions → apply → verify → rollback).
- `delete-test-account.sh` — HARD DELETE of user rows from live.
- `drop-stray-role.sh` — drops a Postgres ROLE; cluster-scoped, affects all DBs.
- `apply-admin-unblock.sh` — mutates the live Caddy vhost (not the DB, but live).
- `gus-0059-0058-ledger-rows.sql`, `gus-238-ledger-rows-bc.sql` — one-off ledger
  INSERTs already applied to live; rerunning duplicates rows.

Writers gated through `lib/db_guard.py` (`ALLOWED_LIVE_WRITERS`): `import_pool_a.py`,
`cite_pool_a.py`, `classify_pool_a_cuisines.py`, `classify_pool_a_families.py`,
`populate_description_sentences.py`, `backfill_pool_a_sample.py`,
`find_source_candidates.py`. `seed_statements_from_dish_content.py` is allowlisted
for reads only and refuses live `--apply` itself.

**The sharpest edge — unguarded-by-default writers:** `dbq.sh` defaults
`GUSTALE_DB_NAME` to `gustale` (live) and only *warns* when
`GUSTALE_LIVE_DB_ALLOW=1` is unset — it is the sanctioned live path and does not
refuse. Everything that shells out to `dbq.sh` therefore targets **live by
default**: `apply_pool_a_descriptions.py`, `translate_sentences.py`,
`retranslate_stale.py`, `resplit_description_sentences.py`. None of these import
`db_guard`. To run them safely you must explicitly point them elsewhere
(`GUSTALE_DB_NAME=gustale_dev` …). `upload_cover_images.py` additionally
`docker exec`s into the live `gustale-api` container for its env and writes to
live MinIO + `media` rows (Rule 3 territory: docker use is restricted).

Additive vs destructive: the gated Python writers and ledger SQL are additive
inserts; `delete-test-account.sh` and `drop-stray-role.sh` are destructive and
irreversible without a backup; `apply-migration-live.sh` is destructive-capable
(rollback built in). Applied migration files are immutable (Rule 11) — fixes go in
a new numbered migration, never an edit.

Read-only-but-live (inspect, don't run casually): `check-live-ledger.py`,
`check-live-sitemaps.sh`, `verify-live-redirects.sh`, `verify-admin.sh`,
`check-live-approval.sh`, `hermes/record-live-counts.py`, the `hermes/gus-014-*`
readers, `refresh-ss-mock.mjs` (GETs the live API), `smoke/gustale-smoke.mjs`
(GETs only).

CI-only DB targets: `ci-migration-role.sql`, `mark_disposable_db.sql`, all
`test_*.sql` fixtures, `staging-*.sql` (staging only) — safe to read, applied only
to ephemeral CI DBs or staging.
