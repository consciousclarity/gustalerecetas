# Claude review of the migration-manifest DESIGN (PR #382)

Requested by Alejandro as an independent second opinion before the PR is
approved. Read-only review; no changes were made by the reviewer.

---

**Verdict:** the shape is half right. The manifest fixes the schema and data phases, which are 29 of the 79 migrations. The other 50, the `chain` phase, are still written out in the three consumers. A new migration can therefore be added to the manifest, pass the validator, and never be applied. That is the 0064 bug again.

## What the branch actually does

- **`ci.yml`:** it reads the manifest only for `--phase schema` and `--phase data` (lines 1147 and 1263). Every chain migration is still a hardcoded `-f db/migrations/00NN_...` step.
- **`ci-migration-chain.sh`:** it has about 40 `MIGRATION_00NN=` variables and matching `run_pg` lines, for example 0064 at lines 329 and 1270.
- **`repro-ci-db.sh`:** it hardcodes every chain path as well.
- **The count:** the chain list now exists four times, in the manifest and in each consumer, so the drift surface grew rather than shrank.
- **The header comment is wrong:** the manifest claims all three consumers read it, which is only true for two of the phases.

## 1. Architecture

**The validator cannot catch the 0064 bug for the chain phase.**
- `check_against_chain` compares the manifest only against the intersection with what the chain script applies (`common = [p for p in manifest_order if p in chain_set]`). A manifest entry the script never applies is ignored.
- It only scans the chain script. It does not look at `repro-ci-db.sh` or `ci.yml`, whose `-f db/migrations/...` form the regex doesn't match anyway.
- If `ci-migration-chain.sh` is missing, or the regex finds no matches (`if not order: return`), check 5 silently passes. Those skips should exist only in the tests, not in the real run.
- **Failure scenario:** someone adds `0073_x.sql` with `phase = "chain"`. The validator prints "OK". CI, the nightly and the local script never run it. Case 1 of your adversarial test does not cover this, because it only proves file-on-disk implies entry-in-manifest.

**What I would build instead:** one driver that applies the manifest, not a validator that polices three copies.
- Make the manifest an ordered list of steps. Each step has a `kind` of `migration`, `seed`, `proof` or `script`, plus optional `marker` and `expect` fields. That absorbs `seed-moussaka`, `populate_description_sentences.py`, `test_atlas_schema.sql`, `check-ci-markers.sh` and the rest. Those are the other half of the sequence, and they are also written out per consumer today. The seed ordering bugs described in the script comments, such as the seed running before `provenance` exists, are the same drift problem.
- Write one `scripts/apply-chain.sh --mode ci|container`. The only real difference between your three consumers is how psql is invoked, and `run_pg` already abstracts that. CI uses tee and `check-ci-markers`, while repro uses grep. Both are the same "run the step, check the marker" idea.
- The driver logs `APPLIED <path>` for each file. A final step asserts that the applied set equals `git ls-files 'db/migrations/*.sql'`, in manifest order. This is what would have caught 0064: it verifies what was applied, not what was listed.
- If that refactor is too big for now, the fallback is for the validator to parse all three consumers and require every manifest entry to appear in each, in order. That brings back the old three-way comparison, but anchored to a complete list.

## 2. Phases

- **What `phase` really stands for:** "position relative to the seed". It exists because the seed isn't in the list. Making the seed a step removes the field.
- **The wrong-phase failure is mostly benign today.** An appended `schema` or `data` entry trips the contiguity check, and an appended `chain` entry is correct.
- **The silent case:** a new `schema` entry inserted inside the schema block passes the validator and runs before the seed. On the fixture DB it may then no-op rather than fail, as gus-245 to 249 deliberately do.
- **Cheap fix if you keep phases:** freeze `schema` and `data` as closed. Fail if their counts, or their entries compared with `main`'s manifest, change. Everything new is `chain`.

## 3. TOML and the hand-rolled parser

- **Risk of a silent mis-parse:** low. The parser is strict and most malformed input raises.
  - Inline comments, `[migration]`, multi-line strings and a bad table name are all rejected.
  - A malformed `file` value hits the exists check.
- **What slips through:** unknown keys. `enabled = "false"` or `skip = "true"` is accepted and ignored. An author would expect it to do something.
- **A related gap:** `file` is never checked to be under `db/migrations/`.
- **The stated rationale is unsupported.** "CI runs on a mix of Python versions" has no backing, because the workflows have no `setup-python` or version pins, so they use the runner's system Python. Check this against the nightly and the local Python.
- **My recommendation:** use `tomllib` and require Python 3.11 or later, or drop TOML for a plain `phase<TAB>path` file. The manifest has two string fields, so TOML adds nothing. If you keep your parser, reject unknown keys.

## 4. What the validator is missing

1. **Consumer coverage**, as above. This is the one that matters.
2. **Frozen history (Rule 11).** Compare against `git show main:db/migrations/MANIFEST.toml` and `git diff --name-status main...HEAD -- db/migrations`.
   - Fail on any removal, reorder, rename or modification of an entry already on `main`. New entries can only be appended.
   - Today a future agent could "fix" the apparent typo of 0059 before 0058 and nothing would object. Only a comment protects that order. If an exception to numeric order is real, encode it as `after = ["0059..."]` and validate it.
3. **Number hygiene:** unique numeric prefix, no gaps, and monotone numbering for new files. The repo's own comments describe two migrations sharing a number more than once.
4. **New entries must be `chain`.**
5. **A cross-check against `gus_migrations_applied`.** `check-live-ledger.py` exists; wire the manifest into it. Today nothing ties the manifest to what live has actually applied.
6. **The validator's own inputs:**
   - `migrations_on_disk` globs only `db/migrations/*.sql`. A file in a subdirectory, or named `.SQL` or `.psql`, is invisible to it.
   - It reads the disk, including untracked files, not `git ls-files`.

   `ci-migration-chain.sh` also sorts the drizzle files with plain `sort`, while `repro-ci-db.sh` uses `LC_ALL=C sort`. That is locale-dependent ordering drift in a list this work doesn't cover.
7. **Test quality:**
   - Case 5 passes on `"phase" in p.lower()`, which would match almost any message.
   - Nothing tests "listed but not applied by a consumer".
   - Most cases run with `chain=None`, which disables check 5.

## 5. Is the filesystem the right source of truth?

It is sound for one question: is there a file nobody listed? It is a blind spot for the rest.
- **Listed but never applied:** the filesystem tells you nothing about this, as shown above.
- **Applied history that can change:** a deletion or rename passes if the manifest and the disk change together. You need the git comparison in item 2 for this.
- **Live:** the manifest is never compared to what has run on live.

Treat disk as the source for what exists, the manifest as the source for order, and the applied log from the driver as the source for what ran. Right now only the first two are checked, and only against each other.

## The three highest-value changes

1. Make the driver the only thing that applies migrations, and assert the applied set equals the on-disk set at the end of every run. If that is too much for now, make the validator check all three consumers.
2. Add the history-freeze check against `main`'s manifest and the file diff, so applied migrations cannot be reordered, removed or edited.
3. Fail closed. Make the missing-chain-script and empty-scan paths errors outside tests, and reject unknown manifest keys.

I did not run any code or modify anything. All of this comes from reading the files.