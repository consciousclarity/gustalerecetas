# PR #191 — closed, superseded by #283

**2026-11-24.** Recorded here because the supersession was never
written down anywhere: PR #191 was closed on GitHub, PR #283 was
merged, and neither PR's body says so.

## The two PRs

| | PR #191 | PR #283 |
|---|---|---|
| title | fix(ci): the Nightly has failed every night since 2026-11-02 — the role setup has to run before the GRANT | fix(ci): repair the four red main runs and the 19-day Nightly — the premature 0065 block, the sitemap count, the Telegram curl, and the missing role setup |
| branch | `fix/nightly-role-setup-and-dbname` | `fix/main-red-2026-11-21` |
| state | **closed, not merged** | **merged 2026-11-22 04:37:22 UTC** |

## What #191 was

The Nightly had failed **every night since 2026-11-02** — five
consecutive runs, all at the same step, all with the same error:

```
Full integration :: Reset database
  ERROR:  role "gustale" does not exist
  ##[error]Process completed with exit code 3.
```

Two independent defects, both in `.github/workflows/nightly.yml`:

1. **The GRANT had no target.** The reset step ran
   `GRANT ALL ON SCHEMA public TO gustale`, but `POSTGRES_USER` was
   `postgres`, so the container's only role was `postgres`. The role
   `gustale` is created by `scripts/ci-migration-role.sql` — and in
   the Nightly the file that applies it is the **chain, in the next
   step**. Commit `fb05999` had changed `POSTGRES_USER` from `gustale`
   to `postgres`, which was the right change, and the change that
   created the defect: with `POSTGRES_USER=gustale` the role existed
   from the moment the container booted.

2. **`ci.yml` was updated for that change and `nightly.yml` was
   not.** Two workflows, one role arrangement, and only one of them
   was updated.

## Why #283 superseded it

#283 repaired **the same missing role setup**, together with three
other red-`main` failures: the premature 0065 block, the sitemap
count, and the Telegram curl.

#191's own body already said the fix was needed in two places — its
branch *and* `main` — and warned that the break predated it. #283 did
both, and did them on `main`. So #283 was the complete repair and
#191 was a partial one aimed at a branch.

**#191 was therefore closed rather than merged:** its single fix was
subsumed by the merged #283, and merging it as well would have applied
the same change twice.

## What this means for the repo

- **Nothing was lost.** Every fix #191 carried is in #283, and #283
  is on `main`.
- **No `approved-live` label was ever needed** for either: #191 and
  #283 are CI-only changes and carry no migration. #283 merged with
  **no labels**, which is correct for a CI fix — the label is for
  live writes, and there was none.
- **Do not reopen #191.** If the Nightly breaks again, the branch is
  `fix/nightly-role-setup-and-dbname` and the fix is already on
  `main`; the answer is a new PR, not this one.
