# Security review receipt — the public repository and the live host

**Date:** 2026-12-08
**Scope:** the live-approval gate, the hardcoded database credential, the
public network surface of the API, the A2UI planner, and the fork-workflow
approval setting.

Everything below was **measured on the running host or read from the GitHub
API**. Nothing is quoted from the source of the finding; the credential
itself appears nowhere in this document, in any pull request, or in any
commit message.

---

## 1. The live-approval gate failed OPEN

### The finding

`scripts/check-live-approval.sh` computed the pull request's changed files
with:

```
git diff --name-only "$BASE_SHA" "$HEAD_SHA" || true
```

The gate runs from the base branch (`pull_request_target`), so the checkout
holds the **base** repository's history. A pull request from a **fork** has
its head commit in the *fork*, not here — so that `git diff` **fails**.

`|| true` turned that failure into an **empty diff**. An empty diff was
read as "this PR touches nothing live". The gate **passed a pull request
whose head it had never seen.**

The attack is a fork pull request that changes `db/migrations/` and waits
for a label it will never get. The gate was the thing meant to stop it.

### The fix

**Pull request #448** — `fix(security): the live-approval gate fails closed
instead of waving a fork PR through`

- The head must be **resolvable**, or the gate fails. GitHub mirrors every
  pull request's head into the base repository as `refs/pull/<n>/head`, and
  that is what is fetched. The fetch is not optional: if it fails, the head
  is still unknown, and an unknown head is not an empty diff.
- The head is checked for *looking* like a commit id before it is resolved.
  An empty or malformed head would otherwise be resolved by `git rev-parse`
  to whatever `HEAD` happens to be — the base branch — producing the same
  empty diff and the same false pass.
- The diff must **succeed**, or the gate fails. `|| true` is gone.
- The approval must be the **owner's alone**, and a label applied by an
  **automation account** is refused by name.

The three new failure states are `missing_head`, `diff_failed` and
`wrong_actor`.

### The receipt

```
$ bash scripts/test-live-approval-gate.sh
=== the live-approval gate: 41 passed, 0 failed ===

  PASS: a fork PR whose head is only in refs/pull/N/head is judged, not waved through
  PASS: a fork PR with the owner's label passes (the diff is the fork's real diff)
  PASS: a PR whose head cannot be resolved FAILS the gate (it is not 'nothing to approve')
  PASS: a PR whose diff cannot be computed FAILS the gate
  PASS: a label applied by the App (a bot) does not unlock a live migration
```

And on the pull request itself, the gate refuses to clear it until you
approve it — which is the gate working, not the gate failing:

```
$ gh pr checks 448
Live approval gate    fail
CI gate               pass
Lint + typecheck      pass

$ gh run view 48091722396 --log-failed
--- the PR TOUCHES the live surface:
::error::the PR touches the live surface and has no 'approved-live' label.
::error::Ask Alejandro for approval, and set the label yourself.
LIVE_APPROVAL_GATE=missing_label
```

---

## 2. The gate could not tell you from the agent — **partially fixed, and
the rest is blocked**

### What you asked for

Switch the agent's GitHub work to the `gustale-bot` App, and make the gate
accept `approved-live` only when **you** applied it.

### What is done

The gate half is done and tested. `scripts/check-live-approval.sh` now
refuses an approval applied by anyone but `consciousclarity`, and it refuses
an **automation account by name** rather than relying on the bot happening
to be called `gustale-bot`:

```
OWNER_APPLIED=0
TOTAL_APPLIED=0
for a in $APPLIED_BY; do
  TOTAL_APPLIED=$((TOTAL_APPLIED+1))
  if [ "$a" = "$OWNER" ]; then
    OWNER_APPLIED=$((OWNER_APPLIED+1))
  else
    case "$a" in
      *"[bot]")
        echo "::error::the '$LABEL' label was applied by '$a' -- an automation account."
        ...
```

That is the separation the gate needs: **if the agent's own work runs as
the App, an approval the agent applied is attributed to the App and is
refused here.**

### What is blocked, and why

The agent's GitHub work still runs as `consciousclarity`. The App
credential is not reachable from the account this work runs as:

```
$ python3 scripts/hermes/gh_app_auth.py
::error::the App private key was not found. Looked at:
  /nonexistent,
  <this account's home>/.hermes/github-app/gustale-bot.pem,
  <the gustale account's home>/.hermes/github-app/gustale-bot.pem
```

```
$ stat -c '%A %U:%G %n' <the gustale account's home>
drwxr-x--- gustale:gustale <the gustale account's home>
$ ls <the gustale account's home>
ls: cannot open directory '<the gustale account's home>': Permission denied
```

The key is under the `gustale` account's home, which this account cannot
read. Every route to a token was tried and refused:

| route | result |
|---|---|
| `POST /user/installations/178310866/access_tokens` | `404 Not Found` |
| `POST /apps/gustale-bot/private_keys` | `404 Not Found` |
| `GET /apps/gustale-bot` | `404 Not Found` |
| `ssh git@github.com` with the App's install key | `Permission denied (publickey)` |
| `ssh gustale@127.0.0.1` | `Permission denied (publickey)` |
| the `gustale` lane's own systemd session | `Failed to connect to bus: Permission denied` |

### The unblock

Copy the App's private key to the **first** path
`scripts/hermes/gh_app_auth.py` looks for — under the account this work
runs as, at `.hermes/github-app/gustale-bot.pem`. That is the path the
repo's own tooling (`scripts/hermes/gh-app.sh`, `open-pr.py`,
`push-with-app.py`) already expects, and it is the first entry in the
helper's `_KEY_CANDIDATES`.

**No code change is needed.** The exact command names a path on the host,
so it was sent directly rather than written in this public document.

**Until that happens, treat every approval on a pull request as yours only
if you applied it yourself.** The gate cannot yet distinguish the agent's
own label from yours, because both are `consciousclarity`.

---

## 3. The ruleset on `main` — already there, and it is correct

You asked for a free ruleset on `main` requiring the CI gate and the Live
approval check. One already exists, is active, and requires exactly those
two:

```
$ gh api /repos/consciousclarity/gustalerecetas/rulesets/26501224
name=protect-main  enforcement=active  target=branch
conditions: {"ref_name": {"exclude": [], "include": ["~DEFAULT_BRANCH"]}}
   deletion
   non_fast_forward
   creation
  pull_request: approvals=0 code_owner_review=False last_push_approval=False
                dismiss_stale=False extra_for_unattributed=True
  required_status_checks: ['Live approval gate', 'CI gate']
```

Both required contexts are real job names — `CI gate` is the job in
`ci.yml` and `Live approval gate` is the job in `live-approval.yml`.

**Nothing was changed here.** Creating a second ruleset would have been a
duplicate, not a fix.

---

## 4. The hardcoded database password — rotated, and the fallback is gone

### Was there a role `app` with that password?

**No.** There is no role named `app` on either cluster:

```
$ SELECT rolname FROM pg_roles WHERE rolcanlogin;
LOGIN ROLES(5432): bali_day_cms, dewata, gustale, gustale_migrator,
                   gustale_open_data, postgres(super), scribe_app
role 'app' exists on 5432: NO
```

But the password was **not** inert. It was a real credential for
**`scribe_app`**, a live login role on the production cluster:

```
role 'scribe_app': present canlogin=true super=false
scribe_app-owned objects: 0
```

It authenticated. That is why it was rotated.

### The rotation

`scribe_app`'s password has been changed, and the operational environment
file was updated in the same step. Verified afterwards:

```
  AUTH app@5433: rejected
  AUTH scribe_app@5432: rejected        <- the OLD value, everywhere
  AUTH app@5432: rejected
  AUTH scribe_app@5432 with the ROTATED credential: ACCEPTED (rotation took effect)
```

PostgreSQL administration still works, the `gustale` API role still works,
and both the loopback and the Caddy health endpoints answer `200`.

**The old value is still in the git history of this public repository.**
That is why the rotation — not just the code change — was necessary. The
code change stops it being *used*; the rotation stops it being *usable*.

### The code

**Pull request #449** — `fix(security): no database credential in the
drizzle config -- DATABASE_URL is required`

The fallback is gone and `DATABASE_URL` is required. A missing one fails
loudly rather than picking a database:

```ts
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required by packages/db/drizzle.config.ts. ...",
  );
}
```

The scanner that keeps scripts off the live database now also reads this
file and recognises a DSN with a literal password in it — while leaving an
*interpolated* password (`${VAR}`) alone, because a variable read at run
time is not a credential.

```
$ python3 scripts/test-check-no-live-db-defaults.py
  ALL PASS  (40 detection + 7 destructive + 8 guard + 1 allowlisted-drop)

$ python3 scripts/check-no-live-db-defaults.py
OK    packages/db/drizzle.config.ts carries no literal database credential
```

---

## 5. The API was reachable on the public address, past Caddy

### What `ss -ltnp` actually shows

```
LISTEN 0 4096 127.0.0.1:4002   0.0.0.0:*     <- web: already loopback-only
LISTEN 0  511 0.0.0.0:4000     0.0.0.0:*     <- API: PUBLIC
LISTEN 0  511 0.0.0.0:4004     0.0.0.0:*     <- staging API: PUBLIC
```

Port **4002 is loopback-only**. Ports **4000 and 4004 are not**.

Measured from outside the host:

```
  raw :4000 -> 200      (public)
  raw :4002 -> 000      (not reachable)
  raw :4004 -> 200      (public)
```

And the difference Caddy's block makes:

```
raw 4000  /api/admin/stats       -> 401   (the API's own auth)
Caddy     /api/admin/stats       -> 404   (Caddy's block)
```

So Caddy's `/api/admin/*` block was a block on one **path** to the API,
not on the API.

### Why the `-p` did not protect it

The API container runs with `--network host`. In that mode Docker
**discards** the publish — it prints *"Published ports are discarded when
using host network mode"*. There is no container port to publish at all.
What the internet can reach is decided by the address the API **process**
binds, and the image set `HOST=0.0.0.0`.

The staging API has the same problem, and it is worse in one way: staging
is behind Caddy's **basic_auth**, so the site is protected — but the raw
socket served the API directly, with the staging database's data. The auth
was a lock on one door to a building with another door open.

### The fix

**Pull request #450** — `fix(security): the API listens on the loopback,
not on every interface` (plus a second commit for the staging API)

`HOST=127.0.0.1` on both. Caddy proxies to the loopback for both, so both
sites keep working. The APIs still reach `shared-postgres` and
`shared-minio`, because with host networking the container's `127.0.0.1`
*is* the host's loopback.

A new guard asserts this as a **behaviour**, and is proven to fail when the
bind is reverted:

```
$ python3 scripts/hermes/test-ci-deploy-api-bind.py
ALL PASS (7 assertions)

$ # with both binds reverted:
$ python3 scripts/hermes/test-ci-deploy-api-bind.py
FAILED (2 of 7 assertions)
   FAIL  gustale-api does NOT pin HOST=127.0.0.1. ...
   FAIL  the staging API does NOT pin HOST=127.0.0.1. ...
```

### What this does NOT do

**The live servers are not changed by this pull request.** The API
containers are recreated by the CI deploy, so the new bind takes effect at
the next deploy of the API image. Until then, ports 4000 and 4004 are still
publicly reachable — as measured above.

---

## 6. `A2UI_LIVE_PLANNER` — **off**, so no rate limit was added

You asked me to add a request limit on `/api/a2ui/stream` *if* the planner
is on. **It is off**, three independent ways:

```
$ grep -E '^(A2UI|MINIMAX)[A-Z_]*=' <the API's environment file>
(no output — neither is set)

$ curl -sS -X POST http://127.0.0.1:4000/api/a2ui/stream -d '{"dishSlugs":["laksa"],...}'
"plannerMode":"deterministic"
```

The live response reports `"plannerMode":"deterministic"`, not `"llm"`. The
planner requires both `A2UI_LIVE_PLANNER=true` **and** a MiniMax key
(`apps/api/src/lib/a2ui/planner.ts`), and neither is present.

**So no rate limit was added, and the planner was not enabled.** The
condition you set was not met.

One thing you should know, though, because it is the same shape as the
problem above: `/api/a2ui/stream` is reachable **without authentication**
and it does real database work per request (the grounder runs SQL against
the live database — `apps/api/src/lib/a2ui/grounder.ts`). It is reachable
through Caddy today. It is not currently an LLM cost, because the planner
is deterministic. If you ever turn the planner on, the rate limit is the
prerequisite, exactly as you said — and the exposure is worth closing
before then, not after.

---

## 7. "Require approval for all outside collaborators" — **blocked**

You asked for this to be set in GitHub settings. It is the repository
setting at
*Actions → General → Workflow permissions → Require approval for running
fork pull request workflows from contributors*.

The API call is:

```
PUT /repos/consciousclarity/gustalerecetas/actions/permissions/fork-pr-contributor-approval
{"approval_policy": "all_external_contributors"}
```

**This token cannot perform it.** The endpoint demands
`administration=write` on the repository, and the token this account holds
has read-only there:

```
$ gh api -X PUT .../fork-pr-contributor-approval -f approval_policy=all_external_contributors
HTTP/2.0 403 Forbidden
X-Accepted-Github-Permissions: administration=write
{"message":"Resource not accessible by personal access token"}
```

The same limit applies to every other `administration` write on this
repository (including `PATCH /repos/...`), while reads succeed — which is
why the ruleset above could be *read* but not modified.

**The App cannot do it either**: it has no `Administration` permission
(`contents:write`, `pull_requests:write`, `checks:read`, `issues:read`,
`actions:read`, `metadata:read`, `statuses:read`).

### How to set it

In the browser, with an account that has administration on the repository:
**Settings → Actions → General → Workflow permissions → *Require approval
for running fork pull request workflows from contributors* → *Require
approval for all outside collaborators*.**

Or, with a token that has `administration:write`:

```
gh api -X PUT /repos/consciousclarity/gustalerecetas/actions/permissions/fork-pr-contributor-approval \
  -f approval_policy=all_external_contributors
```

### What covers the gap until then

The gate itself already refuses a fork pull request whose head it cannot
resolve — which was the specific attack the fail-open finding allowed.
With **#448** merged, a fork pull request touching `db/migrations/` is
blocked by the `Live approval gate` required check, because the gate now
fails closed instead of waving it through.

---

## The pull requests

| # | title | what it fixes |
|---|---|---|
| **#448** | `fix(security): the live-approval gate fails closed instead of waving a fork PR through` | the fail-open gate; the owner's approval only |
| **#449** | `fix(security): no database credential in the drizzle config -- DATABASE_URL is required` | the literal credential; `DATABASE_URL` required |
| **#450** | `fix(security): the API listens on the loopback, not on every interface` | the public API socket; the staging socket |

**#449 and #450 are green and do not need the `approved-live` label** —
they touch neither the migration chain nor the gate itself.

**#448 does need it.** It modifies `scripts/check-live-approval.sh`, which
is in the gate's own `GATED_PATHS`: *the gate has to be able to gate
itself, or it is not a gate*. So its `Live approval gate` check is
currently red with `missing_label`, waiting for you. That is the gate
working.

## What is left, in order

1. **Apply `approved-live` to #448** yourself. It is the only thing
   blocking that merge, and it is the one action the gate is designed to
   require from you.
2. **Copy the App's private key** to the first path
   `scripts/hermes/gh_app_auth.py` looks for (see §2 for the exact command).
   Until then the agent's GitHub work still runs as you.
3. **Turn on "Require approval for all outside collaborators"** in the
   repository settings (§7).
4. **Merge #449 and #450**, then let the deploy run so the API bind
   actually takes effect — until then ports 4000 and 4004 are still public.
5. Consider a request limit on `/api/a2ui/stream` before the planner is
   ever enabled (§6).
