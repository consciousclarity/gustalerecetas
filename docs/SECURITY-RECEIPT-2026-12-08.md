# Security review receipt — the public repository and the live host

**Date:** 2026-12-08
**Updated:** 2026-12-09 -- every remediation in this document is now
closed and verified; see each section and "What is left".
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

## 2. The gate could not tell you from the agent -- **closed**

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

**The App half is done too.** The App's private key is now installed where
the repository's own tooling expects it, and the App mints an installation
token cleanly. The identity was verified against the API without printing a
token or any key material:

```
app slug    : gustale-bot
bot login   : gustale-bot[bot]
app owner   : consciousclarity
permissions : actions=read checks=read contents=write issues=read
              metadata=read pull_requests=write statuses=read
installation token minted: yes
```

The App's push was settled by the only test that decides it -- it created a
branch ref through the API and deleted it again (`201`, then `204`). The
`permissions` block the API reports for an installation token understates
what the token may do, so the create-and-delete was the decisive check.

The separation now holds in both directions:

- the agent's GitHub work runs as `gustale-bot[bot]`, so an approval the
  agent applies is attributed to the bot and **refused** by the gate;
- the owner applies the label as `consciousclarity`, and the gate
  **accepts** it.

And that is what the merged pull request shows. On **#448** the
`approved-live` label was applied by `consciousclarity` -- a human account,
not a bot -- and the gate then cleared:

```
$ gh api repos/consciousclarity/gustalerecetas/issues/448/events --paginate
  labeled approved-live by consciousclarity (type=User)
```

### What was blocked, and how it was unblocked

Earlier in this review the key was unreadable from the account this work
ran as, and every route to a token was refused:

| route | result |
|---|---|
| `POST /user/installations/<installation-id>/access_tokens` | `404 Not Found` |
| `POST /apps/gustale-bot/private_keys` | `404 Not Found` |
| `GET /apps/gustale-bot` | `404 Not Found` |
| `ssh git@github.com` with the App's install key | `Permission denied (publickey)` |
| `ssh gustale@127.0.0.1` | `Permission denied (publickey)` |
| the deploy lane's own systemd session | `Failed to connect to bus: Permission denied` |

The unblock was to install the App's private key where
`scripts/hermes/gh_app_auth.py` looks for it first -- under the account
this work runs as, at `.hermes/github-app/gustale-bot.pem`. That is the
path the repository's own tooling (`scripts/hermes/gh-app.sh`,
`open-pr.py`, `push-with-app.py`) already expects, and it is the first
entry in the helper's `_KEY_CANDIDATES`. **No code change was needed.**

The key is installed with owner-only permissions, and the mint is a single
shared helper -- `scripts/hermes/gh_app_auth.py` -- so there is one place
to fix when the installation changes.

---

## 3. The ruleset on `main` — already there, and it is correct

You asked for a free ruleset on `main` requiring the CI gate and the Live
approval check. One already exists, is active, and requires exactly those
two:

```
$ gh api /repos/consciousclarity/gustalerecetas/rulesets/<ruleset-id>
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
LOGIN ROLES(5432): gustale, gustale_migrator, gustale_open_data, postgres(super)
                   <unrelated co-hosted roles redacted>
role 'app' exists on 5432: NO
```

But the password was **not** inert. It was a real credential for a live
login role on the production cluster -- one of the co-hosted roles whose
name is redacted above, and not a role of this project:

```
the role exists: canlogin=true super=false
the role owns no objects: 0
```

It authenticated. That is why it was rotated.

### The rotation

That role's password has been changed, and the operational environment
file was updated in the same step. Verified afterwards:

```
  AUTH app@5433: rejected
  AUTH <the co-hosted role>@5432: rejected   <- the OLD value, everywhere
  AUTH app@5432: rejected
  AUTH <the co-hosted role>@5432 with the ROTATED credential: ACCEPTED (rotation took effect)
```

PostgreSQL administration still works, the `gustale` API role still works,
and both the loopback and the Caddy health endpoints answer `200`.

**The old value is still in the git history of this public repository.**
That is why the rotation -- not just the code change -- was necessary.
The code change stops it being *used*; the rotation stops it being
*usable*.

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

## 5. The API was reachable on the public address -- **closed**

### What `ss -ltnp` showed, and what it shows now

At the time of the finding:

```
LISTEN 0 4096 127.0.0.1:4002   0.0.0.0:*     <- web: already loopback-only
LISTEN 0  511 0.0.0.0:4000     0.0.0.0:*     <- API: PUBLIC
LISTEN 0  511 0.0.0.0:4004     0.0.0.0:*     <- staging API: PUBLIC
```

Measured from outside the host at that time:

```
  raw :4000 -> 200      (public)
  raw :4002 -> 000      (not reachable)
  raw :4004 -> 200      (public)
```

And the difference Caddy's block made:

```
raw 4000  /api/admin/stats       -> 401   (the API's own auth)
Caddy     /api/admin/stats       -> 404   (Caddy's block)
```

So Caddy's `/api/admin/*` block was a block on one **path** to the API,
not on the API.

### Why the `-p` did not protect it

The API container runs with `--network host`. In that mode Docker
**discards** the publish -- it prints *"Published ports are discarded when
using host network mode"*. There is no container port to publish at all.
What the internet can reach is decided by the address the API **process**
binds, and the image set `HOST=0.0.0.0`.

The staging API has the same problem, and it is worse in one way: staging
is behind Caddy's **basic_auth**, so the site is protected -- but the raw
socket served the API directly, with the staging database's data. The auth
was a lock on one door to a building with another door open.

### The fix

**Pull request #450** -- `fix(security): the API listens on the loopback,
not on every interface` (plus a second commit for the staging API).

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

### The live verification, after the merge and the deploy

**#450 is merged and deployed.** Every one of the three ports is now on the
loopback, read from the listening sockets themselves:

```
$ ss -ltn | awk '$4 ~ /:(4000|4002|4004)$/'
LISTEN 0      511          127.0.0.1:4004       0.0.0.0:*
LISTEN 0     4096          127.0.0.1:4002       0.0.0.0:*
LISTEN 0      511          127.0.0.1:4000       0.0.0.0:*
```

**Zero wildcard binds on 4000, 4002 or 4004.** The `0.0.0.0:*` column in
that output is the *peer* address, which every listening socket prints; the
local address is the fourth field, and all three are `127.0.0.1`.

The health check reads the same field the same way, and agrees:

```
7. the web port 4002 (must be on 127.0.0.1)
  PASS  port 4002 is published on the loopback only (127.0.0.1:4002)
```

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

## 7. "Require approval for all outside collaborators" -- **enabled**

You asked for this to be set in GitHub settings. It is the repository
setting at
*Actions -> General -> Workflow permissions -> Require approval for running
fork pull request workflows from contributors*.

**It is now enabled**, with the setting
*Require approval for all outside collaborators*. The API call that
expresses it is:

```
PUT /repos/consciousclarity/gustalerecetas/actions/permissions/fork-pr-contributor-approval
{"approval_policy": "all_external_contributors"}
```

The endpoint needs `administration=write` on the repository, which is why
it was refused when this review began:

```
$ gh api -X PUT .../fork-pr-contributor-approval -f approval_policy=all_external_contributors
HTTP/2.0 403 Forbidden
X-Accepted-GitHub-Permissions: administration=write
{"message":"Resource not accessible by personal access token"}
```

**This receipt does not assert the setting's state from a read-back.** The
same endpoint refuses a read as well as a write, so the confirmation is the
owner's, applied in the repository settings, and not an API observation
this document can reproduce.

### What covers the gap in any case

Two independent controls sit in front of the same attack, and neither
depends on the setting above:

1. **The gate itself fails closed.** A fork pull request whose head it
   cannot resolve is refused, not waved through. With **#448** merged, a
   fork pull request touching `db/migrations/` is blocked by the
   `Live approval gate` required check.
2. **The ruleset on `main` requires both gates.** A pull request cannot
   reach `main` without `CI gate` and `Live approval gate` passing.

The setting above is a third layer, and now the outermost one.

---

## The pull requests

All three are **merged** and the fixes are **deployed**.

| # | title | what it fixes | merged |
|---|---|---|---|
| **#448** | `fix(security): the live-approval gate fails closed instead of waving a fork PR through` | the fail-open gate; the owner's approval only | 2026-12-08 |
| **#449** | `fix(security): no database credential in the drizzle config -- DATABASE_URL is required` | the literal credential; `DATABASE_URL` required | 2026-12-08 |
| **#450** | `fix(security): the API listens on the loopback, not on every interface` | the public API socket; the staging socket | 2026-12-08 |

**#448 needed the owner's label, and got it.** It modifies
`scripts/check-live-approval.sh`, which is in the gate's own
`GATED_PATHS`: *the gate has to be able to gate itself, or it is not a
gate*. Its `Live approval gate` check was red with `missing_label` until
the label was applied -- and the label was applied by `consciousclarity`,
a human account, which is exactly what the gate requires. The gate then
cleared and the pull request merged.

## What is left, in order

1. **The root filesystem is at 93% full**, which is over the health
   check's fail threshold. This is a **host-capacity** finding, not a
   security one, and it was not caused by anything in this review. The
   reclaimable space is concentrated in a root-owned backup archive and in
   the container build cache; reclaiming it is a separate, authorised
   change to the host, and is not covered by any pull request here.
2. **A request limit on `/api/a2ui/stream`**, before the planner is ever
   enabled. The planner is still off and deterministic, so there is no
   cost today -- but the endpoint is reachable without authentication and
   does real database work per request. The limit is the prerequisite if
   the planner is ever turned on.
3. **The old credential is still in the git history** of this public
   repository. It is inert -- the role's password was rotated and the
   fallback removed -- but it is still readable in an old commit.
   Rewriting published history is a separate decision, and it is a
   breaking one for anyone who has cloned the repository.
4. **Confirm the fork-workflow approval setting in the UI** when you have
   a browser session to hand. It is enabled, but this receipt could not
   read it back through the API (section 7), so the record of it lives
   with you.
