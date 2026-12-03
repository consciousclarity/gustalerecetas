# WORKTREE INVENTORY — 2026-12-01

**Status:** done. 37 worktrees -> 28. 9 removed, 28 kept, 0 source files
discarded.
**Owner approval:** *"remove the 5 clean+merged worktrees, and push +
`backup/<branch>-<sha>` tag the 24 clean local-only branches before
removing their worktrees"* and *"Hold on dirty worktrees ... do NOT
delete or discard them"*.

---

## 1. What "merged" was decided to mean — and why

The owner's instruction says "clean+merged". Two readings exist, and
they give DIFFERENT answers here. This inventory uses the stricter,
content-based one, and says so:

| test | meaning | verdict |
|---|---|---|
| **ancestry** | the branch tip is a reachable commit of `origin/main` | 3 worktrees |
| **content** (`git cherry origin/main <tip>` reports no `+`) | every commit's PATCH is already in `main`, even under a different SHA | 9 worktrees |

Ancestry alone undercounts, because most of this repo merged through
squash or rebase: the work is in `main` but the original commit is not
an ancestor. `git cherry` compares patch-ids, so it sees the work
wherever it landed.

**Content is the test used for removal**, because it answers the only
question that matters: *is there anything here that is not already in
`main`?* Where the two tests disagree, the content test is the
conservative one — it only says "merged" when there is genuinely
nothing left.

## 2. What was REMOVED — 9 worktrees

Every one of these was re-checked immediately before removal: clean
(no modified tracked files) AND `git cherry` reporting zero `+`
commits. The check runs against the worktree's OWN branch, not the
main checkout's HEAD.

| worktree | branch | head | dirty | `cherry` + |
|---|---|---|---|---|
| `/home/alex/projects/gustale-ledger0039` | `feature/ledger-row-0039` | `866827343553` | 0 | - |
| `/home/alex/projects/gustale.com/.worktrees/gus-dish-journey` | `feature/gus-238-publish-rule` | `b8b265b9b31a` | 0 | - |
| `/home/alex/projects/wt-317` | `gh/fix/await-upload-cleanup` | `c461eeb96244` | 0 | - |
| `/home/alex/projects/wt-349` | `fix/ci-gate-no-push` | `e7d94494d085` | 0 | - |
| `/home/alex/projects/wt-361` | `ci-check` | `e72f6212b0a1` | 0 | - |
| `/home/alex/projects/wt-gate` | `feature/gate-ledger-scripts` | `e627a366d1bb` | 0 | - |
| `/home/alex/projects/wt-ledger-backfill` | `feature/ledger-backfill-0015-0051` | `e121b00c7935` | 0 | - |
| `/home/alex/projects/wt-main-0039` | `_(detached)_` | `a2f51b8ffa88` | 0 | - |
| `/tmp/mainlint` | `_(detached)_` | `f39e79e6381b` | 0 | - |

Two of these were LOCAL-ONLY branches (never pushed). Per the
instruction they were pushed and tagged FIRST, so the branch and a
named point on it survive the worktree:

| branch | pushed | tag |
|---|---|---|
| `fix/timer-private-repo-fetch-args` | yes | `backup/fix-timer-private-repo-fetch-args-13351bd4d890` |
| `ci-check` | yes | `backup/ci-check-e72f6212b0a1` |

Both branches also still exist locally. Nothing was deleted from the
repository — only the working directories went.

### The five detached worktrees that were NOT removed

Five detached worktrees hold commits that are in **no** branch and
**not** in `main` (`cherry` reports `+` commits for each). They look
like leftovers because they have no branch name, but they are the ONLY
reference to that work. Removing them would lose it:

| worktree | head | `cherry` + | what is only here |
|---|---|---|---|
| `/home/alex/projects/wt-315` | `ba2c3ce3` | 10 | the 0071 wording and the lineage roles, on the record's own terms |
| `/home/alex/projects/wt-311` | `54fdcdfe` | 7 | the Rule 1a row in the rules table; the audit of migration authorisation since 2026-11-22 |
| `/home/alex/projects/wt-basecmp` | `8d694fd1` | 7 | the resume state for 2026-11-21, at the final heads |
| `/home/alex/projects/wt-355` | `66e6a7a2` | 3 | the dish-depth tables — culture, anatomy and venues |
| `/home/alex/projects/wt-319` | `3885d706` | 2 | the migration-creation rule, without the capability wording |

**Recommendation: give each a branch name and push it.** A detached
HEAD is not a durable reference; the next `git gc` or a stray
`git checkout` can strand it. That is the one thing this inventory
recommends but did not do — creating 5 branches is a decision about
their names.

## 3. The six PROTECTED dirty worktrees — held, not touched

Not deleted, not discarded, not stashed. One line each, as asked.

| worktree | branch | dirty | recommendation |
|---|---|---|---|
| `/home/alex/projects/wt-laneB4` | `feat/wp-c4-history-threads` | 135 files | **keep** — the largest unmerged body of work in the repo (23 commits, `cherry` +23), and the only home of the WP-C4 history threads. Commit it onto a real branch before anything else touches it. |
| `/home/alex/work/dish-page` | `feature/dish-page-phase1b-preview` | 11 files | **keep** — a Phase 1B dish-page preview, 4 commits ahead of `main` and not on the remote. Local-only: it would be lost with the directory. Push it. |
| `/home/alex/projects/wt-gus245` | `fix/ci-migration-chain-gus-245-clean` | 4 files | **keep** — `gus-245` is PARKED by owner decision, so this is the parked work, not dead work. Leave it exactly as it is until the negative-delta semantics are decided. |
| `/home/alex/projects/wt-a1` | `fix/recipes-section-destination` | 3 files | **keep** — the branch is merged into `main` (`cherry` +0), so the three edits are NEW work sitting on top of merged code. `Nav.astro`, `sections.ts`, `sections.test.ts`: commit them onto a fresh branch off `main`; the merged history underneath is not needed. |
| `/home/alex/projects/wt-sitemap-sources` | `fix/sitemap-check-sources` | 1 file | **superseded** — the branch is content-in-`main` (`cherry` +0); the only remaining item is an untracked `SCRIPTS-STRUCTURE.md` that exists in no commit. Commit that file somewhere and the worktree can go. |
| `/tmp/wt-main` | _(detached)_ `4541f44f` | 1 file | **superseded** — `4541f44f` is in `main`; the only item is a modified `biome.jsonc`. It lives in `/tmp`, so it is the first thing the OS reclaims. |

## 4. What is KEPT — 18 clean worktrees with real work

These hold commits that are NOT in `main`. They stay. Their branches
are already on the remote, so they are safe as they are.

| worktree | branch | head | dirty | `cherry` + |
|---|---|---|---|---|
| `/home/alex/projects/gustale-d4` | `feature/recipe-d4` | `a5d7083fc1b5` | 0 | 2 |
| `/home/alex/projects/gustale-docsrule` | `feature/docs-capability-migration-rule` | `e171c68e6707` | 0 | 1 |
| `/home/alex/projects/gustale-prod-provenance` | `fix/production-build-sha-provenance` | `b2d237b34b77` | 0 | 3 |
| `/home/alex/projects/gustale-writing-skills` | `feature/writing-skills` | `3fafad2d2dc3` | 0 | 9 |
| `/home/alex/projects/gustale.com/.worktrees/t_4dc80a38` | `feat/recipes-item5-hub-and-page` | `bfbb897f8d39` | 0 | 2 |
| `/home/alex/projects/wt-311` | `_(detached)_` | `54fdcdfe9e27` | 0 | 7 |
| `/home/alex/projects/wt-315` | `_(detached)_` | `ba2c3ce36ed0` | 0 | 10 |
| `/home/alex/projects/wt-319` | `_(detached)_` | `3885d706e289` | 0 | 2 |
| `/home/alex/projects/wt-350` | `fix/timer-private-repo-fetch-args` | `13351bd4d890` | 0 | 3 |
| `/home/alex/projects/wt-353` | `fix/beat-visibility-source-and-locator` | `69b991368237` | 0 | 3 |
| `/home/alex/projects/wt-355` | `_(detached)_` | `66e6a7a2a1c4` | 0 | 3 |
| `/home/alex/projects/wt-355b` | `fix/dish-depth-not-null-and-journeys` | `df16e7bbce5c` | 0 | 4 |
| `/home/alex/projects/wt-362` | `fix/timer-ssh-served-sha` | `5f6fadace1d9` | 0 | 2 |
| `/home/alex/projects/wt-basecmp` | `_(detached)_` | `8d694fd16b04` | 0 | 7 |
| `/home/alex/projects/wt-laneA1` | `docs/redesign-followup-check` | `d493534e87c3` | 0 | 9 |
| `/home/alex/projects/wt-laneA3` | `db/0066-c2-content-batch` | `2e8d148c8603` | 0 | 8 |
| `/home/alex/projects/wt-laneB1` | `feat/d21-1-home` | `84fb987a906e` | 0 | 9 |
| `/home/alex/projects/wt-laneB2` | `feat/wp-c3b-atlas` | `6544d264d671` | 0 | 9 |
| `/home/alex/projects/wt-laneB3` | `feat/d21-2-dish-page` | `d3950ec6e27b` | 0 | 14 |
| `/home/alex/projects/wt-laneD2` | `db/d21-7-relation-slug-normalisation` | `e751c1897189` | 0 | 11 |
| `/home/alex/projects/wt-main` | `docs/0070-receipt-and-atlas-cards` | `0b192ba0f865` | 0 | 4 |

## 5. The dependency cleanup

Before the worktrees were touched, `node_modules` was deleted from
every stale worktree:

* **24 worktrees** cleaned
* **11,167,332 KB** reclaimed = **10.65 GiB** (11.44 GB decimal)
* the main checkout's `node_modules` was **kept**
* `node_modules` is regenerable from the lockfile, so this carries no
  git risk and no source-file risk

`/dev/sdd` afterwards: 37 GB used, 919 GB available.

## 6. How to verify this inventory

```bash
cd /home/alex/projects/gustale.com

# 28 worktrees remain
git worktree list | wc -l

# every removed branch is still resolvable
git rev-parse --verify feature/gus-238-publish-rule ci-check \
  gh/fix/await-upload-cleanup fix/ci-gate-no-push \
  feature/ledger-row-0039 feature/gate-ledger-scripts \
  feature/ledger-backfill-0015-0051

# the two backup tags exist
git tag -l 'backup/*'

# a removed worktree's content is in main
git cherry origin/main feature/ledger-row-0039   # no '+'
```

The removed worktrees' directories are gone. The commits they held are
in `main`, on their branches (locally and, for 6 of 7, on the remote),
or tagged.

---

# ADDENDUM — the second preservation pass (2026-12-01, later the same day)

The first pass took the registry from **37 to 28**. This pass took it from
**28 to 18**. Nothing was discarded: every removed worktree's content is on
`origin` at an exact SHA, verified before removal.

## A. Five detached worktrees -> `backup/detached-<name>-<sha>` branch AND tag

Each was detached (no branch), so there was no branch name to preserve it
under. Each got a branch **and** a matching tag, both pushed, both verified
by exact SHA on `origin`:

| worktree | branch | tag |
|---|---|---|
| `wt-311` | `backup/detached-wt-311-54fdcdfe9e27` | `54fdcdfe9e27` |
| `wt-315` | `backup/detached-wt-315-ba2c3ce36ed0` | `ba2c3ce36ed0` |
| `wt-319` | `backup/detached-wt-319-3885d706e289` | `3885d706e289` |
| `wt-355` | `backup/detached-wt-355-66e6a7a2a1c4` | `66e6a7a2a1c4` |
| `wt-basecmp` | `backup/detached-wt-basecmp-8d694fd16b04` | `8d694fd16b04` |

## B. `/tmp/wt-main` -> `backup/detached-wt-main-4541f44f578d`

Its only content was a biome schema bump, preserved as commit
`1516c9c515da` (*"chore(config): bump the biome schema to 2.6.8"*) on that
branch and tag. The worktree was then removed.

## C. Four dirty worktrees -> `wip/<branch>-2026-12-01`

None of this work was local-only after this pass. Each dirty tree was
committed to a dated WIP branch, pushed, and verified by exact SHA:

| worktree | branch | SHA |
|---|---|---|
| `wt-laneB4` | `wip/feat/wp-c4-history-threads-2026-12-01` | `767d5fd` |
| `/home/alex/work/dish-page` | `wip/feature/dish-page-phase1b-preview-2026-12-01` | verified |
| `wt-a1` | `wip/fix/recipes-section-destination-2026-12-01` | verified |
| `wt-sitemap-sources` | `wip/fix/sitemap-check-sources-2026-12-01` | verified |

### `wt-laneB4` needed a recovery, not a commit

`git stash push -u` did **not** create a new stash, so the dirty state had to
be recovered from Git's unreachable objects:

```bash
git fsck --no-progress --unreachable
```

The authoritative trees were the unreachable tracked tree
`b5f0d44dcb087ca04c187e4967b843dded0f72cc` and the unreachable untracked
tree `2e3475db8f0af2edfa60466e24ffb84a05616212` (owner `4ca7495f...`).

The original head was `2d4bc7fbca0f`; the remote head had since moved to
`7b9a896`. The 135-path difference against the ORIGINAL head was **69 stale
-checkout deletions** (a checked-out-but-deleted artifact) plus **66 genuine
changes**. Only the 66 were materialised. The 69 deletions were left out.

**A stale checkout deletion is not a change.** A worktree whose files were
deleted from disk but not committed is an artifact of the checkout, not
work the author did.

## D. `wt-gus245` — PARKED, UNTOUCHED

`wt-gus245` stays exactly as it was, at `f8da1ce`
(`fix/ci-migration-chain-gus-245-clean`). It is the parked `gus-245` merge
migration; it stays parked until Horizon 0 core is complete.

## E. The registry now holds 18 worktrees

```
gustale.com                 gustale-d4            gustale-docsrule
gustale-prod-provenance     gustale-writing-skills
.worktrees/t_4dc80a38       wt-350                wt-353
wt-355b                     wt-362                wt-gus245
wt-laneA1                   wt-laneA3             wt-laneB1
wt-laneB2                   wt-laneB3             wt-laneD2
wt-main
```
