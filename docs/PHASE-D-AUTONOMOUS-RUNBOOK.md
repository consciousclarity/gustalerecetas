# Phase D Autonomous Batch Runbook

> **PAUSED, 2026-12-24.** The three-dish batch loop this runbook defines is
> stopped. The dish method (`HERMES_DISH_METHOD.md`, 2026-12-24) replaces it:
> one dish at a time, each with its own brief, and no quotas. The tools this
> runbook names (`scripts/phase-d/next-batch.py`, `stamp-and-verify.py`, the
> capture helpers) stay in use; the loop does not. Do not start a new batch
> from this file.

This runbook defines the zero-intervention loop for authoring, verifying,
merging, and applying Phase D practice-note batches (`docs/bundles/*.depth.yaml`)
across the remaining published catalogue once Hermes (`geekobot` and `hostibot`)
is active.

---

## 1. Two Lanes, Zero Collisions

| Lane | Owner | Responsibility | Live DB / VPS access |
| --- | --- | --- | --- |
| **Builder lane** | `geekobot` (WSL) or Antigravity | Pick next 3 unbundled dishes, fetch S1–S5 captures, author `.depth.yaml`, run `stamp-and-verify.py --write`, open PR | **None** (strictly PR-only) |
| **Ops lane** | `hostibot` (VPS) | Watch for merged Phase D batch PRs, dry-run & apply via `scripts/gustale-import`, graduate applied bundles out of `NOT_PUBLISHED_BUNDLES`, run `rebuild-web-live.sh` | Production apply only |

Because `next-batch.py` picks dishes deterministically from `origin/main` and
each batch runs in its own worktree off `origin/main`, only **one** Phase D
batch PR should be open at a time (or each new batch waits for the prior batch
PR to merge via `gh pr view` before running `next-batch.py`).

---

## 2. Builder Loop (One Command to Pick, One Command to Stamp & Gate)

### Step A — Pick & scaffold the next batch

```bash
git fetch origin main
python3 scripts/phase-d/next-batch.py --size 3 --json
```

Create a clean worktree on the reported branch name (`feat/phase-d-batch<N>`)
and scaffold capture directories:

```bash
git worktree add -B feat/phase-d-batch<N> .worktrees/phase-d-batch<N> origin/main
cd .worktrees/phase-d-batch<N>
python3 scripts/phase-d/next-batch.py --size 3 --scaffold
```

### Step B — Capture S1–S5 sources & author the 3 bundles
For each dish slug:
1. Fetch 3–5 S1–S5 sources (zero Wikipedia S6, zero unverified S7), including at
   least one source in the dish's own language when available.
2. Save clean verbatim body captures to
   `docs/research-pilot-phase5/<slug>-captures/<source_key>.txt` (1:1 with
   declared sources — delete any dropped capture).
3. Derive each source `id` deterministically via UUIDv5 with namespace
   `6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607` over the bare `<source_key>`.
4. Author `docs/bundles/<slug>.depth.yaml` (practice notes across `preparation`,
   `sensory`, `at_the_table`, `question`, `present_day`, and `study`).
5. Run an adversarial faithfulness pass: verify no prose claim asserts anything
   outside its own quoted `locator:` and zero first-person or research-apparatus
   words appear in reader-facing fields.

### Step C — Single-command stamp & verification gate

```bash
python3 scripts/phase-d/stamp-and-verify.py \
  --batch <N> \
  --slugs <slug1>,<slug2>,<slug3> \
  --write
```

This single command:
1. Parses every bundle via `scripts/lib/bundle.py` (duplicate-key & UUIDv5 checks).
2. Refuses Wikipedia/S6/S7 sources, uncited sources, missing captures, or orphan captures.
3. Runs `scripts/check-bundle-locators.py` (verbatim locator resolution + zero reader-text leaks).
4. Idempotently stamps exact `sha256` + insert counts into `scripts/live-declared-changes.txt`,
   registers the batch in `NOT_PUBLISHED_BUNDLES`, and writes `docs/BUNDLE-RECEIPT-phase-d-batch<N>.md`.
5. Runs all 6 repo Python validators (`test-bundle-parser`, `test-bundle-practice-notes`,
   `test-bundle-declarations`, `check-declared-changes-bind-to-files`,
   `validate-migration-manifest`, `test-check-bundle-locators`).

### Step D — Push, open PR, clean up worktree
Push the branch, open the PR against `main` (Phase D batch PRs do **not** touch
`db/migrations/` or `.github/workflows/`, so they do **not** require `approved-live`),
remove `.worktrees/phase-d-batch<N>`, and wait for merge before looping to Batch `<N+1>`.

---

## 3. Enabling Hands-Off Merging (Owner One-Time Choice)

With **GitHub Auto-Merge** enabled on the repository:
- Every Phase D batch PR runs full CI (`Detect changed paths`, `Tests`, `Lint + typecheck`, `CI gate`).
- If the owner enables auto-merge (or clicks Merge once per batch), the builder
  agent detects the merge and immediately starts Batch `<N+1>`.
- On the VPS, `hostibot` picks up newly merged bundles in `NOT_PUBLISHED_BUNDLES`,
  runs `scripts/gustale-import --dry-run` → `--apply`, removes them from
  `NOT_PUBLISHED_BUNDLES` in a graduation PR, and refreshes live web (`rebuild-web-live.sh`).

---

## 4. Ready-to-Use Hermes Queue Prompts (For Wednesday)

### For `geekobot` (WSL Builder Loop)
> Run the Phase D autonomous builder loop per `docs/PHASE-D-AUTONOMOUS-RUNBOOK.md`.
> 1. Wait until no open PR matches `feat/phase-d-batch*`.
> 2. Sync `origin/main` and run `python3 scripts/phase-d/next-batch.py --size 3 --json`.
> 3. In a clean worktree `.worktrees/phase-d-batch<N>`, fetch 3–5 S1–S5 captures per dish (0 Wikipedia), author the 3 `.depth.yaml` bundles, run an adversarial locator-faithfulness pass, and run `python3 scripts/phase-d/stamp-and-verify.py --batch <N> --slugs <s1,s2,s3> --write`.
> 4. Commit, push, open the PR, remove the worktree, and report the PR URL + SHA + CI status. Never merge PRs yourself and never write to live.

### For `hostibot` (VPS Ops Apply & Graduation)
> Check `NOT_PUBLISHED_BUNDLES` on `origin/main` (`scripts/test-bundle-practice-notes.py`).
> For every bound bundle merged to `main` that is not yet in the live `bundles_applied` ledger:
> 1. Run `scripts/gustale-import --dry-run` against live Postgres and verify counts match `scripts/live-declared-changes.txt`.
> 2. Apply with `scripts/gustale-import --apply` (transactional, idempotent).
> 3. Open a graduation PR removing the applied bundles from `NOT_PUBLISHED_BUNDLES` and updating the graduation receipt.
> 4. Trigger `rebuild-web-live.sh` so the new Field Guides appear on `gustale.com`.
