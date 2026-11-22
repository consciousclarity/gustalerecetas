# The `0065` step for `ci.yml` — the owner's half of the main-red repair

## What this is

`main` has been red since `#281`, for two independent reasons. This file
covers the second one.

**Reason 1 — the Biome 2.6 config.** Fixed by PR #296
(`chore(biome): the 2.6 markdown and YAML formatters are off`). Biome 2.6
added a markdown formatter and a YAML formatter; neither existed in 2.5.15,
so all 143 markdown files and all 4 YAML files in the repo were reported as
formatting errors on the first run. Both formatters are now off.

**Reason 2 — the missing `0065` step.** This file.

`scripts/ci-migration-chain.sh` and `scripts/repro-ci-db.sh` both apply
`db/migrations/0065_recipe_layout_and_sentence_fields.sql`. `.github/workflows/ci.yml`
did not. The validator that compares the three lists said so, on every run:

```
CI migration chain MISMATCH:
  in scripts/ci-migration-chain.sh but NOT in .github/workflows/ci.yml:
    db/migrations/0065_recipe_layout_and_sentence_fields.sql
  in scripts/repro-ci-db.sh but NOT in .github/workflows/ci.yml:
    db/migrations/0065_recipe_layout_and_sentence_fields.sql
```

A migration that is not applied is a schema that does not exist, and the
route that reads it returns 500.

## Why it is a patch file and not a commit

The App (`gustale-bot`) has **no `workflows` scope**. A `.github/workflows/*`
change cannot be pushed by the agent — the REST API would need a token the
installation does not have. So the change ships as a patch file that the owner
applies.

## Why the previous patch did not apply

The earlier version of this patch was generated against a `ci.yml` whose
context lines still read:

```yaml
      # The PER-DISH backfill assertions. LAST, because...
```

`#283` replaced that comment with `- name: Assert the atlas backfill per
dish`. The patch's context no longer existed, so `git apply` failed with
"patch does not apply". The context was invalidated; the patch was not wrong
about what to do.

**The trap that made it look like something else:** `git checkout --detach
<ref>` does **not** revert an applied patch — staged and working-tree changes
survive the checkout. So a "does not apply" error on a dirty tree is usually
a dirty tree, not a bad patch. Use `git reset --hard <ref>` first.

The patch below is regenerated against the current `main` (`c8e8193`).

## How to apply it

```bash
cd <your clone of> gustale.com
git fetch origin
git checkout main && git pull --ff-only
git reset --hard origin/main          # see the trap above
git apply docs/ci-recipe-d4-0065-migration-chain.patch
```

Verify it applied and that the chain agrees:

```bash
python3 scripts/validate-ci-migration-chain.py
# CI migration chain OK (64 migrations, all three lists agree)
```

Push it (this needs the owner's credentials, not the App's):

```bash
git commit -m "ci: apply the 0065 D4 migration in the CI chain"
git push origin main
```

## What the patch does

Two steps, added to the `test` job of `.github/workflows/ci.yml`, between
`Apply the 0063 ledger row` and `Assert the atlas backfill per dish`:

1. **`Apply the D4 recipe content model`** — applies
   `db/migrations/0065_recipe_layout_and_sentence_fields.sql` and asserts the
   marker `D4_MIGRATION_PROOFS` appears in the log.

2. **`Assert the D4 constraint tests`** — applies
   `scripts/test_recipe_d4_schema.sql` and asserts the marker
   `D4_SCHEMA_TESTS` appears in the log.

The order is not arbitrary. `0065` has to run after `0063` and before the
per-dish backfill assertions, because the backfill gate reads the schema this
migration creates.

Both steps use `scripts/check-ci-markers.sh`, which treats a gate that did not
report as a gate that did not run — so a step cannot pass by being skipped.

## What was verified

**The validator agrees across all three lists** with the patch applied:

```
CI migration chain OK (64 migrations, all three lists agree)
```

**The patch applies cleanly to a pristine `main`** (`c8e8193`) and the result
is valid YAML:

```
git apply --check docs/ci-recipe-d4-0065-migration-chain.patch
# (exit 0)
```

**Both new steps were run against a real Postgres** — the CI-shaped database,
built by the chain script — and both markers were produced and accepted by
`check-ci-markers.sh`:

```
--- the recipe content model (D4)
psql:<stdin>:368: NOTICE:  D4_MIGRATION_PROOFS: 4 passed, 0 failed
--- the D4 constraint tests
psql:<stdin>:394: NOTICE:  D4_SCHEMA_TESTS: 27 passed, 0 failed

  the D4 recipe content model: the marker 'D4_MIGRATION_PROOFS' is present
  the D4 constraint tests: the marker 'D4_SCHEMA_TESTS' is present
```

**The full chain still passes end to end** with `0065` in it:

```
FULL_CI_CHAIN_OK=1
```

## Ordering, after this patch lands

The `0065` step is D4's. The next two migrations are separate PRs, and each
needs its own `ci.yml` step in the same order:

| # | Migration | PR |
|---|-----------|-----|
| 1 | `0065_recipe_layout_and_sentence_fields.sql` (D4) | this patch |
| 2 | `0066_c2_content_batch.sql` | PR B |
| 3 | `0067_relation_slug_normalisation.sql` (D21-7) | PR C |

The chain must be `0064` → `0065` (D4) → `0066` → `0067`, and no two
migrations may ever share a number.
