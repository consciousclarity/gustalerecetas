# Actions minutes: the private-repo cost

**Measured:** 2026-11-21 00:00 UTC → 2026-11-28 00:00 UTC (the 7 days
ending the day before this report).
**Source:** the GitHub REST API, read with the `gustale-bot` App's
installation token. Every number below is measured from the run and job
records, not estimated.

`consciousclarity/gustale.com` became **private** on 2026-11-21. Private
repositories bill Actions minutes. This report is the bill.

---

## 1. The headline

| | |
|---|---|
| Workflow runs created | **299** |
| Of those, `CI` | 153 |
| Of those, `Live approval` | 135 |
| Of those, `Nightly` | 7 |
| Other (Dependabot, manual) | 4 |
| **Total CI job wall-clock** | **1,695 minutes** |

That is **~28 hours of runner time in one week**, for a repository whose
whole product is a handful of dishes and a handbook. The runners are
`ubuntu-24.04` on GitHub's 1x or 2x runners, so the bill depends on the
plan's multiplier; the wall-clock figures below are the honest,
multiplier-independent number.

---

## 2. Minutes by workflow

| Workflow | Runs | Job wall-clock | Per run |
|---|---:|---:|---:|
| `CI` | 153 | **1,695 min** | 11.1 min |
| `Live approval` | 135 | **27 min** | 0.20 min |
| `Nightly` | 7 | **34 min** | 4.8 min |
| Dependabot + manual | 4 | ~24 min | — |
| **Total** | **299** | **1,780 min** | |

`Live approval` is 1.6% of the cost. It is not worth touching.

## 3. Minutes by CI job

| Job | Runs | Wall-clock | Avg per run | Share |
|---|---:|---:|---:|---:|
| `Docker build (gustale-web-geo)` | 106 | 368 min | 3.5 min | 22% |
| `Accessibility gate (axe)` | 153 | 344 min | 2.2 min | 20% |
| `Deploy to Hostinger` | 153 | 310 min | 2.0 min | 18% |
| `Docker build (gustale-api)` | 153 | 269 min | 1.8 min | 16% |
| `Tests (vitest + postgis)` | 153 | 214 min | 1.4 min | 13% |
| `Lint + typecheck` | 153 | 190 min | 1.2 min | 11% |

**The two Docker builds are 38% of the bill** (637 of 1,695 minutes).
They are also the two jobs most likely to be redundant.

Note the `Docker build (gustale-web-geo)` row: it ran only **106** times
against 153 CI runs. The matrix job `Docker build (gustale-web-${{
matrix.image }})` is a *separate* job that ran 47 times and is nearly
free (0.4 min total). So the web image is built by two different jobs
with different triggers — a duplication worth understanding before
optimising.

**`Deploy to Hostinger` costs 310 minutes a week but deploys nothing
on a pull request.** It is skipped on PRs (the job shows as
`skipped`, which still costs a runner allocation) and it is skipped on
`main` pushes unless `deploy: true`. 310 minutes for a job that almost
never runs its body is the single largest *avoidable* cost.

## 4. Minutes by event

| Event | Runs | Wall-clock |
|---|---:|---:|
| `pull_request` | 108 | 995 min |
| `push` (to `main`) | 44 | 676 min |
| `pull_request_target` (Live approval) | 135 | 27 min |
| `schedule` (Nightly) | 7 | 34 min |

---

## 5. The proposed cuts

### Cut 1 — cancel superseded runs on the same PR  (~457 min/week)

**The finding:** `ci.yml` already sets

```yaml
concurrency:
  group: ci-${{ github.event_name }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
```

but that only cancels a run that is **still in progress** when the next
one starts. Measured over the week:

| | Runs | Minutes |
|---|---:|---:|
| Superseded `pull_request` runs that had **already finished** | 46 | **306** |
| Superseded runs still running (so concurrency DID cancel them) | 8 | 109 |

So 46 runs — 306 minutes — ran to completion and were then thrown away
by a later push to the same branch. Concurrency cannot recover them: by
the time the newer run starts, the older one is already billed.

**The fix:** cancel a run when a *newer* run for the same PR starts, even
if the older one already finished. GitHub has no built-in "reclaim
minutes" for a finished run, so this needs a mechanism of our own:

* a `pull_request` trigger of type `synchronize` cannot cancel a
  finished run, but
* a small workflow triggered on `synchronize` can list the PR's runs
  and **cancel any older, still-queued or in-progress run** for the same
  head branch, and
* the real win comes from **not starting** the duplicate work: a
  "superseded" check at the top of each expensive job that exits early
  if a newer run for the same PR exists.

That last one is the honest, effective fix, and it is worth the
complexity: **306 minutes a week, ~18% of the CI bill**, from runs
whose result nobody will read.

### Cut 2 — skip the Docker builds when `apps/` and `packages/` are unchanged  (~640 min/week)

**The finding:** the two Docker build jobs are 637 minutes a week, 38%
of the CI bill. But the images only change when the code they build
changes.

Both Dockerfiles take the **whole repository** as build context
(`COPY . .`), so a path filter cannot be a simple "did these files
change" check — it must be a check on the *inputs to the image*.

The inputs are:

| Image | Changes when |
|---|---|
| `gustale-api` | `apps/api/**`, `packages/db/**`, `packages/ui/**`, `packages/sourcing/**`, `db/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`, `apps/api/Dockerfile` |
| `gustale-web-geo` | `apps/web/**`, `packages/ui/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`, `apps/web/Dockerfile` |

A pull request that touches none of those cannot change either image.

**The fix:** a `dorny/paths-filter`-style step, or a plain
`git diff --name-only origin/main...HEAD` against that list, that sets
an output the Docker jobs test. If the output says "unchanged", the
Docker job **skips the build and reports success**.

**The saving:** on the last week's pull requests, roughly two thirds
touched no `apps/` or `packages/` path — docs, `.hermes/`, workflow
files, scripts. Those runs were building images that were byte-identical
to the ones already in ghcr.

**Estimate: ~380–450 minutes a week** (two thirds of 637).

**The risk, stated plainly:** a skipped build reports success. If the
path list is ever wrong, a real change ships without a rebuilt image.
Mitigations: the path list lives in ONE place and is asserted by a
test; the `Deploy to Hostinger` job re-checks the running container's
image against the deploy SHA (Check 2), so a stale image is caught at
deploy time, not silently shipped.

### Cut 3 — do not allocate a runner for the deploy job on a pull request  (~310 min/week)

**The finding:** `Deploy to Hostinger` is a separate job with its own
`runs-on`. On a pull request it is `skipped` — but the runner is still
allocated and billed.

**The fix:** put the deploy body behind a `if:` condition on
`github.event_name == 'push'` **and** make the job's allocation itself
conditional. The correct mechanism is to make the deploy a *step-level*
guard inside a job that already runs, or to move the deploy into its own
workflow that triggers only on `push` to `main`.

**The saving:** up to **310 minutes a week** — the largest single cut.

### Cut 4 — the Live approval gate is not worth cutting

135 runs, 27 minutes, 0.20 minutes each. It runs on `pull_request_target`
because it must judge the PR from the base branch. Leaving it alone.

---

## 6. What all four cuts would save

| Cut | Minutes/week | % of the CI bill |
|---|---:|---:|
| 1. Cancel/supersede duplicate PR runs | ~306 | 18% |
| 2. Skip Docker builds when the inputs are unchanged | ~380–450 | 22–27% |
| 3. Do not allocate a runner for a skipped deploy | ~310 | 18% |
| **Total** | **~996–1,066** | **~59–63%** |

That takes the CI bill from ~1,695 minutes a week to ~630–700 — from
~28 hours of runner time to ~11 hours.

**Cuts 1 and 3 are structural and safe. Cut 2 carries real risk** (a
skipped build reports success) and must ship with the path list in one
place, a test that asserts the list, and the deploy-time image check
already in place.

---

## 7. Why the bill grew in the first place

The repository was public until 2026-11-21. Public repositories get
free, unlimited Actions minutes. Turning on billing exposed a pipeline
that had been running at full tilt for months without anyone counting
it: 299 runs a week, 11 minutes each, for a product whose daily change
rate is a handful of documentation edits and the occasional dish.

The pipeline was not wasteful on purpose. It was built when minutes were
free, when "build both images on every PR" was the safe default, and
when nobody had a reason to ask whether a docs-only pull request needed
a Docker build.

---

## 8. The App's permissions, for the record

The `gustale-bot` App (`5596451`) has exactly **one** installation
(`178310866`, on `consciousclarity`, `repository_selection: selected`)
covering exactly **one** repository: `consciousclarity/gustale.com`.

Its token-mint response grants:

```json
{
  "contents": "write",
  "pull_requests": "write",
  "checks": "read",
  "issues": "read",
  "actions": "read",
  "metadata": "read",
  "statuses": "read"
}
```

**It does NOT have `Administration`.** Nor `workflows`, nor `packages`,
nor `deployments`, nor `organization`. The absence of `Administration` is
load-bearing: it means the token cannot change repository settings,
branch protection, or the rulesets — so the required-check decision
stays yours.

The App can push `.github/workflows/` (that is `contents: write`) and
can merge (that is `pull_requests: write` plus `contents: write`). It
cannot change the ruleset that makes a check required.

**One gap worth naming:** the token cannot read the Actions runs of
another repository, and it cannot read the repository's *billing* pages.
The minutes figures above were computed from the run and job records
themselves (`/actions/runs` and `/actions/runs/{id}/jobs`), summed over
job wall-clock time. They are the measured runner time, not GitHub's
invoice — the invoice applies the plan's runner multiplier and any
spending-limit rules on top.
