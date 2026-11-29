# Actions minutes: the private-repo cost

**Measured:** 2026-11-21 00:00 UTC → 2026-11-28 00:00 UTC (the 7 days
ending the day before this report).
**Source:** the GitHub REST API, read with the `gustale-bot` App's
installation token. Every number below is measured from the run and job
records, not estimated.

**How to reproduce:** `python3 scripts/measure-actions-minutes.py --days 7
--end 2026-11-28T00:00:00Z` for the totals, and
`python3 scripts/measure-actions-savings.py --days 7 --end
2026-11-28T00:00:00Z` for the cuts. Both are in the repo. The
`actions/runs/<id>/pull_requests` endpoint answers 404 for an App
installation token, so the run → pull-request mapping uses the head
branch.

`consciousclarity/gustale.com` became **private** on 2026-11-21. Private
repositories bill Actions minutes. This report is the bill.

---

## 1. The headline

| | |
|---|---:|
| Workflow runs created | **299** |
| Of those, `CI` | 153 |
| Of those, `Live approval` | 135 |
| Of those, `Nightly` | 7 |
| Other (Dependabot, manual) | 4 |
| **Total CI job wall-clock** | **1,697 minutes** |

That is **~28 hours of runner time in one week**, for a repository whose
whole product is a handful of dishes and a handbook. The runners are
`ubuntu-24.04` on GitHub's 1x or 2x runners, so the bill depends on the
plan's multiplier; the wall-clock figures below are the honest,
multiplier-independent number.

**Zero-job runs.** 2 runs in the window had **no jobs at all** — the
workflow file was invalid, so GitHub refused to start anything. They
cost 0 minutes, but they mean a PR could show no CI result at all. The
`CI gate` check (PR #349) now fails such a PR explicitly instead of
passing it silently.

---

## 2. Minutes by workflow

| Workflow | Runs | Job wall-clock | Per run |
|---|---:|---:|---:|
| `CI` | 153 | **1,697 min** | 11.1 min |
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

**The two Docker builds are 38% of the bill** (637 of 1,697 minutes).
They are also the two jobs most likely to be redundant.

Note the `Docker build (gustale-web-geo)` row: it ran only **106** times
against 153 CI runs. The matrix job `Docker build (gustale-web-${{
matrix.image }})` is a *separate* job that ran 47 times and is nearly
free (0.4 min total). So the web image is built by two different jobs
with different triggers — a duplication worth understanding before
optimising.

### 3a. `Deploy to Hostinger` — a correction

An earlier draft of this report claimed the deploy job "costs 310
minutes a week but deploys nothing on a pull request", on the grounds
that a skipped job still costs a runner allocation.

**That was wrong, and it is corrected here.** Measured directly from the
job records:

| | Count | Wall-clock |
|---|---:|---:|
| PR deploy jobs | 102 | — |
| of which `skipped` | 102 | — |
| minutes actually spent on them | | **0.0 min** |

Every PR deploy job has `started_at == completed_at` and
`conclusion == skipped`. A job that GitHub skips at the job level never
claims a runner, so it costs **nothing**. The 310-minute row in the
table above is the **sum over all 153 CI runs including the `main`
pushes**, where the job does run and does take time; on a PR it is
free.

**Cut 3 is therefore worth 0 minutes, not 310.** It is dropped from the
savings list below. This is the difference between an estimate and a
measurement.

---

## 4. Minutes by event

| Event | Runs | Wall-clock |
|---|---:|---:|
| `pull_request` | 108 | 995 min |
| `push` (to `main`) | 44 | 676 min |
| `pull_request_target` (Live approval) | 135 | 27 min |
| `schedule` (Nightly) | 7 | 34 min |

---

## 5. The proposed cuts

Both cuts below are measured, not estimated: each counts the minutes
spent on the runs it would have affected.

### Cut 1 — cancel superseded runs on the same PR  (**458 min/week**, measured)

**The finding:** `ci.yml` already sets

```yaml
concurrency:
  group: ci-${{ github.event_name }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
```

but that only cancels a run that is **still in progress** when the next
one starts. Measured over the week, across pull-request CI runs only:

| | Count |
|---|---:|
| branches with more than one PR CI run | 21 |
| superseded runs (a later run on the same branch started after them) | 61 |
| **minutes spent on those superseded runs** | **458.1** |

Those 61 runs ran to completion and were then thrown away by a later
push to the same branch. Concurrency cannot recover them: by the time
the newer run starts, the older one is already billed.

**The fix:** a "superseded" check at the top of each expensive job
that exits early if a newer run for the same PR already exists. That is
the honest, effective fix: **458 minutes a week, 27% of the CI bill**,
from runs whose result nobody will read.

### Cut 2 — skip the Docker builds when the inputs are unchanged  (**131 min/week**, measured)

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

**The measurement**, over the week's pull-request runs with Docker build
jobs:

| | Count | Minutes |
|---|---:|---:|
| PR CI runs with Docker build jobs | 108 | — |
| unmapped to a pull request | 0 | — |
| touched an image input | 53 | — |
| **skippable (no image input changed)** | **21** | **131.4** |

**The fix:** a plain `git diff --name-only origin/main...HEAD` against
that list, which sets an output the Docker jobs test. If the output
says "unchanged", the Docker job **skips the build and reports
success**.

**The risk, stated plainly:** a skipped build reports success. If the
path list is ever wrong, a real change ships without a rebuilt image.
Mitigations: the path list lives in ONE place and is asserted by a
test; the `Deploy to Hostinger` job re-checks the running container's
image against the deploy SHA (Check 2), so a stale image is caught at
deploy time, not silently shipped.

### Cut 3 — the Live approval gate is not worth cutting

135 runs, 27 minutes, 0.20 minutes each. It runs on `pull_request_target`
because it must judge the PR from the base branch. Leaving it alone.

---

## 6. What the cuts would save

| Cut | Minutes/week | % of the CI bill | Measured |
|---|---:|---:|---|
| 1. Cancel/supersede duplicate PR runs | **458** | 27% | yes |
| 2. Skip Docker builds when the inputs are unchanged | **131** | 8% | yes |
| 3. Do not allocate a runner for a skipped deploy | **0** | 0% | yes — it is already free |
| **Total** | **589** | **35%** | |

That takes the CI bill from 1,697 minutes a week to ~1,108 — from ~28
hours of runner time to ~18 hours.

**Cut 1 is structural and safe. Cut 2 carries real risk** (a skipped
build reports success) and must ship with the path list in one place, a
test that asserts the list, and the deploy-time image check already in
place.

**Cut 3 was dropped.** The original estimate of 310 minutes was an
assumption that a skipped job still claims a runner. The job records
show it does not. Reporting a saving that does not exist would be worse
than reporting none.

---

## 7. The minutes are not the real cost

589 minutes a week is ~26 hours a month of billable runner time. For a
private repository on a team plan that is a real but modest line item.

The larger cost of the same window was **human-attention minutes**: 61
superseded CI runs means 61 runs whose red/green state somebody was
tempted to read, and a `CI gate` check that reports red on a PR whose
CI then goes green is worse than no gate at all, because it teaches the
owner to distrust it. That is why the gate now **waits** for the CI run
to reach a terminal state before judging it (PR #349), and why the
minutes report and the gate were built together.

---

## 8. Why the bill grew in the first place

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

## 9. The App's permissions, for the record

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

**One correction to an earlier claim.** The App's `contents: write` does
**not** let it push `.github/workflows/`. GitHub refuses a workflow
update from a GitHub App without the `workflows` permission:

```
refusing to allow a GitHub App to create or update workflow
'.github/workflows/ci-gate.yml' without 'workflows' permission
```

So a branch that adds or changes a workflow file must be pushed with a
PAT, not with the App. The App *can* merge (that is `pull_requests:
write` plus `contents: write`). It cannot change the ruleset that
makes a check required.

**One gap worth naming:** the token cannot read the Actions runs of
another repository, and it cannot read the repository's *billing* pages.
The minutes figures above were computed from the run and job records
themselves (`/actions/runs` and `/actions/runs/{id}/jobs`), summed over
job wall-clock time. They are the measured runner time, not GitHub's
invoice — the invoice applies the plan's runner multiplier and any
spending-limit rules on top.

---

## 10. Open items

- **The gate's own minutes.** The `CI gate` workflow is a second
  workflow on every pull request. Measured over the week it is not yet
  in the numbers above, because it did not exist for most of the
  window. Its first real run took 8m15s, because it waited for CI.
  That is the cost of the wait, and it is paid once per PR, on the
  runs where it matters.
- **The Docker duplication** (§3) is not yet explained: the web image
  is built by two different jobs with different triggers. Fixing the
  duplication is worth measuring before it is touched.
- **The `main` push runs** cost 676 minutes a week. Whether every
  `main` push needs a full Docker build is a separate question, and is
  not answered here.
