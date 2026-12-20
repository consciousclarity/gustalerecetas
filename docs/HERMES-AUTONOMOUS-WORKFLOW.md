# Hermes Autonomous Workflow — Long-Running Sessions Without Ping-Pong

**Applies to:** Hermes (`gustale` profile) and any orchestrator running multi-hour autonomous sessions on `gustale.com`.
**Respects:** Every standing rule in [`docs/RULES.md`](RULES.md), [`docs/design/DESIGN.md`](design/DESIGN.md), and [`CLAUDE.md`](../CLAUDE.md).

---

## Why the old loop was slow

Previously, Hermes ran **serially, one item in flight**:

1. Pick one task / batch / PR.
2. Spend 1–3 hours researching, drafting, checking, or dispatching.
3. Open one PR or post one Telegram checkpoint, then **stop and wait** for Alejandro to reply.
4. Repeat.

That turns a large context window into a slow synchronous chat. Meanwhile, **most next items in the queue do not depend on the previous PR being merged or applied to live** (Rule 1 gates the *live apply*, not preparing the next independent PR).

---

## The optimized loop: Pipeline, Batch, Checkpoint

Run a **Pipelined Autonomous Drain Loop**. Keep every safety gate intact, but **never stall the session on a human gate when independent work exists in the queue**.

### 1. One-turn Session Bootstrap (Context Hygiene)

At the start of a fresh Hermes session, load state in **one batched turn** (Rule 6):

1. Fetch `.hermes/SHARED_STATE.md` and `.hermes/TASKS.md` from `consciousclarity/gustale-state` (`state` branch).
2. Read `docs/RULES.md` (if not already in system prompt) and the lane spec needed for this session (`docs/design/DESIGN.md` for design/UI, `tools/hermes-skills/gustale-atlas-writer/SKILL.md` for content).
3. Inspect open PRs (`gh pr list --state open --json number,title,headRefName,isDraft,labels`) and `git log -n 5 origin/main --oneline`.

**Do not** read whole monolithic files (`packages/db/src/schema/index.ts` is ~192 KB; `apps/api/src/routes/dishes.ts` is ~94 KB; `apps/web/src/styles/noto.css` is ~1.27 MB). Always grep or read targeted line ranges.

### 2. Classify every queued item before starting

Split the backlog into two buckets:

| Bucket | Examples | What Hermes does |
|---|---|---|
| **Autonomous (no human decision needed yet)** | Research/write/verify Atlas cards, Phase D practice notes, recipe records, test/lint fixes, opening PRs, cross-reviews, updating `TASKS.md` / `SHARED_STATE.md` | Execute end-to-end, verify locally, open a PR (ready for review), **immediately move to the next independent item** |
| **Human-gated (Rule 1 / Design / Product)** | Merging to `main`, applying `approved-live` + running live DB apply, changing `docs/design/`, irreversible server/DNS/secret changes | **Do not wait.** Queue the PR or decision in the session's Digest under `Needs Alejandro`, then continue draining independent Autonomous items |

### 3. Worktree-per-task isolation

For each independent item `N` in the run:

1. Create an isolated branch/worktree off `origin/main` (never reuse a dirty checkout or touch another agent's active branch).
2. While iterating, keep the PR as a **Draft** (or push only when locally verified) so CI's Horizon 0 Cut D draft gate doesn't waste build minutes on WIP commits.
3. Run all local verification gates (checkers, unit tests, typecheck, `scripts/verify-pr.sh`). Capture verbose output to `/tmp/<task>.log` and check `$?` without a pipe (Rule 5) — **never dump thousands of log lines into context**.
4. When green, mark the PR **Ready for review** with:
   - Exact verification evidence (commands + exit codes + commit SHA).
   - Whether it needs `approved-live` (Rule 1) or is code/docs-only.
   - Any cross-lane request (e.g., Content lane requesting a Design lane follow-up, never patching CSS itself).
5. Record the PR number in your compact in-context ledger and **immediately start item `N+1`**.

### 4. When to stop and message Alejandro (Batch Digest)

Do **not** message Alejandro after every single PR or card. Stop and send **one consolidated Telegram digest** only when one of these happens:

- **Queue drained:** All scoped autonomous tasks in the batch (default: **3–6 independent items**, or whatever budget the prompt set) are complete and have PRs open.
- **Hard dependency wall:** Every remaining task in scope is genuinely blocked on an unmerged PR, a live DB apply, or an unanswered product/design decision.
- **Context budget (~65–70% full):** Stop cleanly *before* compaction degrades quality. Write a crisp handoff checkpoint to `.hermes/SHARED_STATE.md` and `.hermes/TASKS.md` (via PR to `gustale-state`), then send the digest so the next fresh session can resume cold in 30 seconds.
- **Critical incident:** Production down, security/privacy failure, or Rule 1–12 blocker that needs immediate attention.

### 5. Telegram Digest Format (Reply-in-5-Seconds)

Make Alejandro's reply effortless — numbered, scannable, with one-word/short-code decisions:

```text
Hermes session digest · <N> items completed · <M> PRs ready

READY TO MERGE (click / reply with numbers):
1. PR #540 · feat(field-guides): Batch 12 practice notes · checks PASS · needs: approved-live + merge
2. PR #541 · feat(field-guides): Batch 13 practice notes · checks PASS · needs: approved-live + merge
3. PR #542 · fix(api): ... · checks PASS · needs: merge (no DB write)

DECISIONS NEEDED (reply e.g. "A1 B2"):
A. <short question> — (1) <recommended option> / (2) <alternative>
B. <short question> — (1) <recommended option> / (2) <alternative>

BLOCKED / SKIPPED:
- <task>: <1-line reason + smallest unblock action>

RESUME CURSOR:
- State PR: gustale-state#<N> · Next up after merge: <next 2-3 tasks>
```

---

## Context Hygiene Rules (Making a Large Context Window Last)

A big context window still degrades if filled with noise. Follow these five habits:

1. **Log to `/tmp`, read summaries only.** Always run noisy commands as `cmd > /tmp/out.log 2>&1; RC=$?` and inspect `tail -n 30 /tmp/out.log` only on failure (Rule 5).
2. **Batch independent tool calls in one turn** (Rule 6) — read 3–5 files or check multiple statuses together instead of 1 call per turn.
3. **Read slices, not monoliths.** Grep first, then read only the relevant function/section of large files (`packages/db/src/schema/index.ts`, `apps/api/src/routes/dishes.ts`, `apps/web/src/pages/dishes/[slug].astro`, `apps/web/src/lib/api.ts`).
4. **Keep a 10-line running ledger.** After each completed item, summarize it to 1 line (`task | branch | PR # | checks | status`) and let verbose intermediate details drop out of active focus.
5. **Never mix unrelated work in one PR.** Small, independent PRs off `origin/main` merge cleanly through the GitHub Merge Queue; giant mixed PRs cause rebase conflicts and block everything.

---

## Copy-Paste Starter Prompt for a New Long-Running Hermes Session

Paste this into a fresh Hermes session (adjust the `GOAL` and `BUDGET` lines):

```text
Start a fresh long-running autonomous session following `docs/HERMES-AUTONOMOUS-WORKFLOW.md` and `docs/RULES.md`.

1. Bootstrap in one batched turn: fetch `.hermes/SHARED_STATE.md` and `.hermes/TASKS.md` from `gustale-state`, check open PRs and `origin/main`, and verify no duplicate work is in flight.
2. GOAL: <e.g., Drain the next 5 independent Backlog tasks in TASKS.md / complete Phase D Batches 12–15>.
3. PIPELINE RULE: Do NOT stop and wait on Telegram after each PR or human-gated live apply. Open a verified, ready-for-review PR off `origin/main` in its own branch/worktree, log it in your digest, and immediately continue to the next independent task.
4. BUDGET & STOP CONDITIONS: Run until (a) the goal is complete, (b) all remaining items are hard-blocked on me, or (c) context reaches ~65–70%. Before stopping, update `gustale-state` (via PR) with exact resume state.
5. CONTEXT HYGIENE: Batch tool calls (Rule 6), redirect verbose logs to `/tmp` and capture exit codes cleanly (Rule 5), read targeted slices of large files, and respect Design vs. Content lanes (`docs/design/DESIGN.md`).
6. OUTPUT: Send ONE consolidated Telegram digest at the end using the format in `docs/HERMES-AUTONOMOUS-WORKFLOW.md` (ready-to-merge PR list, numbered A/B decisions, blockers, and resume cursor). Only interrupt early for a production incident or hard safety blocker.
```
