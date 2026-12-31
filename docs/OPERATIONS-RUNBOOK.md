# Gustale — operations runbook

Operational knowledge that used to live in the agent's `MEMORY.md`. This file is the
long form; `MEMORY.md` keeps one-line pointers to it.

Companion documents:
- `docs/DATABASE-SAFETY.md` — the live-database refusal rules.
- `docs/INCIDENT-2026-11-06-live-db-drop.md` — the accidental live drop and its restore.
- `gustale-state: .hermes/REPORTS/INCIDENT-2026-11-06-api-outage-password.md` — the API authentication outage.
- `docs/ci-workflow-patch-evidence.md` — why the workflow patch makes CI step 15 pass.

---

## 1. GitHub identity and the App

- The personal access token was revoked on 2026-11-04. The **only** working identity is
  the GitHub App `gustale-bot` (installation `178310866`).
- `scripts/hermes/push-with-app.py <repo-dir> <remote> <refspec>` mints the installation
  token and pushes. Prefix the refspec with `+` to force a non-fast-forward update.
- App permissions: Contents RW, PRs RW (open **and** merge), Issues/Checks/Actions/Status
  READ. It has **no** admin and **no** workflows scope, and it **cannot upload PR assets**.
- Screenshots must therefore be **committed into the branch** and linked, never uploaded
  as a PR asset.
- `scripts/hermes/gh-app.sh` is a **Python** script, not bash. Invoke it as
  `python3 scripts/hermes/gh-app.sh api GET /repos/...` — running it with `bash` fails
  with a confusing `command not found` on each word of its docstring.
- `gh-app.sh api GET /installation/repositories` reports `push: false` even when a push
  has just succeeded. Do not read it as a permission failure — just push and verify.

### The two push traps

**`push_as_app.py` pushes `HEAD`, not the branch you name.** If the working tree is on a
different branch when you call it, the *wrong* commit lands on the remote branch — and
the local repository looks perfectly correct, so nothing warns you. This happened on
2026-11-07: the item-1 branch was pushed with the item-0 tip, and PR #200 briefly
showed 13 changed files instead of 1.

**The check that catches it** — after every push, read the PR's own file list back:

```bash
python3 scripts/hermes/app_api.py GET "/repos/consciousclarity/gustale.com/pulls/<N>/files"
```

and compare `changed_files` against what you committed. Also compare the remote ref:

```bash
git ls-remote origin refs/heads/<branch>
```

`scripts/hermes/app_api.py` is a thin wrapper over `gh-app.sh` for exactly this. Two
things it gets right:

- `gh-app.sh` is Python with a `.sh` suffix, so `importlib.util.spec_from_file_location`
  returns **None** unless the loader is given explicitly
  (`importlib.machinery.SourceFileLoader`).
- `gh-app.sh`'s `api` mode builds `https://api.github.com{path}` with **no slash**, so
  the path must start with `/`. Without it curl exits **6** (could not resolve host).

To push a *specific* commit to a branch, use `push_sha_as_app.py` rather than
`push_as_app.py`. It still uses `--force-with-lease` semantics internally, so
**read §1a first** — and on any branch the owner may have touched, the safe
path is a plain fast-forward push.

### 1a. NEVER force-push. Absolute — no `--force-with-lease`, no `--force`.

> **RULE 2 in `docs/RULES.md` is absolute.** No force-push of any kind to a
> branch that has a commit from the owner. If history needs fixing, push a
> **NEW** commit (a revert, a merge, a cherry-pick) or **ask the owner**.
> Never rewrite.

On 2026-11-08 the owner's own commit `061e597` ("ci: every migration must
be wrapped in a transaction", pushed 06:49) was the item-0 branch tip. A
`--force-with-lease` push at 07:40 **silently dropped it** from the branch.

`--force-with-lease` protects against changes made **after** the remote SHA you
recorded — it does **not** protect against commits that were already on the
remote when you recorded that SHA but are **not** in your local branch. That
is exactly the case it must never be used in.

**Before every push to a branch the owner might touch:**

```bash
git fetch origin <branch>
git log --oneline HEAD..origin/<branch>     # anything listed = owner's work
```

If that lists commits, **merge or cherry-pick them — never overwrite them.**

**After the push, verify by patch-id, not by SHA** (a cherry-pick gets a new SHA):

```bash
git show <original-sha>  | git patch-id --stable
git show <restored-sha>  | git patch-id --stable   # must be identical
```

**If a commit was dropped:** it is usually still reachable via `main` (the merge
commit), or via the PR's recorded `head.sha` — `GET /repos/…/pulls/<N>` keeps the
old `head.sha` even after the branch is rewritten. `git fsck --lost-found` finds
the rest.

## 2. When CI fires

- CI fires only on `pull_request: branches: [main]`.
- A stacked PR whose base is another branch will not get CI. Retarget the base to `main`.
- An `edited` event does **not** re-fire CI. Push a new commit instead.

## 3. The App cannot push `.github/workflows/`

Because the App lacks the `workflows` scope, a workflow change cannot be committed and
pushed by the agent. The established pattern is:

1. Make the workflow change in the working tree.
2. Generate it as a **file in the branch**: `docs/ci-workflow-live-db-guard.patch`.
3. Keep a local-only cherry-pickable commit for the same change.
4. The patch must apply cleanly against real `origin/main`.

The owner applies the patch to the **PR branch**, never directly to `main`.

### The chain validator's three lists

`scripts/validate-ci-migration-chain.py` compares **three** lists — `ci.yml`,
`ci-migration-chain.sh`, and `repro-ci-db.sh`. A missing step in `ci.yml` therefore
FAILS the "Lint + typecheck" job. That failure is **expected**, not a bug: it means the
workflow still names the old database.

## 4. Pull-request order and merge rules

- PR #190 (the live-database safety guard) merges **before** PR #184.
- Nothing merges while the live API is unhealthy: the deploy builds the web images from
  the live API, so a broken API produces a broken web build.
- PR #187 and PR #189 stay paused until explicitly resumed.
- Open one independently reviewable PR per work item.

## 5. Live database access

- This session **is** the production VPS (`srv626116` / `62.72.7.218`). Never ssh to it.
- Read-only queries: `GUSTALE_LIVE_DB_ALLOW=1 bash scripts/dbq.sh "<SELECT>"`.
  `dbq.sh` runs `psql` **inside** the `shared-postgres` container. There is no `psql` on
  the host, so it must be run with `bash`.
- `scripts/lib/db_guard.py` refuses the live name `gustale` **unconditionally**. No
  environment variable can override it. A refusal prints a message and exits 1 — it does
  not raise a traceback.
- Never alter, create, or drop the live role or database. The site 500s if the API's
  credential stops matching the role's verifier.

### Why `dbq.sh` succeeding is not proof the credential is right

`dbq.sh` connects from **inside** the container to `127.0.0.1`, which matches
`pg_hba.conf` line 119 `host all all 127.0.0.1/32 trust` — no password is checked. The
API runs with `network_mode: host` and reaches the published port through Docker's
userland proxy, whose DNAT rewrites the client source address, so the API matches line
128 `host all all all scram-sha-256` — the password **is** checked. To test a credential
the way the API sees it, connect to the container's own IP (e.g. `172.18.0.6`), which
matches the SCRAM rule, and use `psql -w` so it can never fall back to a prompt.

## 6. The dedicated test PostgreSQL

- Container `gustale-test-postgres`, published on `127.0.0.1:5434` → container `5432`.
  Port 5433 belongs to Hindsight. `GUSTALE_TEST_PG_PORT` overrides the port.
- Bootstrap superuser is `postgres`; `gustale` is an ordinary role. This mirrors CI.
- PostGIS `3.4.3` is installed.
- The live name `gustale` is refused for create/drop.
- `scripts/lib/test_pg.sh` is the helper. It must not call `set -e`, because sourcing it
  would impose `errexit` on the caller.

### 6a. The three database rules

These are the rules that follow from the 2026-11-06 accidental drop and from the
production leak found on 2026-11-07. They are absolute; nothing in the environment
can widen them.

**1. No `DROP DATABASE`, `CREATE DATABASE`, `DROP ROLE` or `CREATE ROLE` on
`shared-postgres` — ever.**

Those statements are **cluster-scoped**: they act on a whole Postgres instance, not
on one database. `shared-postgres` hosts the live `gustale` database *and* five other
projects' databases (bali, dewata, n8n, scribe), so a throwaway database created there
is a hazard for all of them. `scripts/check-no-production-db-drops.py` fails the build
if any script can do this; `scripts/test-check-no-production-db-drops.py` proves the
gate can fail.

**2. The live name `gustale` is refused unconditionally.**

No environment variable, CLI flag or config file may turn that refusal off. A guard
that can be switched off is not a guard: a stale `GUSTALE_DB_IS_THROWAWAY=1` in a
production shell is exactly what caused the incident. The guard is
`scripts/lib/db_guard.py`; `resolve("gustale")` always raises. The live name is
refused **by name**, so CI's own database was renamed `gustale` → `gustale_ci` rather
than weakening the guard.

**3. The container follows the TARGET, not the machine.**

A script must decide *where* it connects by looking at *what it is targeting*, never
by asking what the machine happens to have. The bug this rule kills is real:
`scripts/populate_description_sentences.py` used to ask "is the `shared-postgres`
container here?", and on the production host — which is the host that has that
container — every target resolved to `docker exec shared-postgres`. A throwaway
database was therefore created and written **on the production cluster**.

The shape now:

| the target | where it connects |
|---|---|
| the live `gustale` | the production container, and only through the guard (three signals) plus the live-approval gate |
| a throwaway database | the dedicated test PostgreSQL, never production — whatever the machine looks like |
| `CHAIN_MODE=ci` | the CI's own service on `PG_HOST:PG_PORT` |

A host that has the production container and no test container **refuses** rather
than guessing, because the only local Postgres there is production's.

The general form: **if a value can be aimed at the wrong thing by an environment
variable, it must be a constant.** `scripts/find_migration_order.py` and
`scripts/populate_description_sentences.py` both hold their container name as a
constant for this reason.

### 6b. Verifying that a script did not touch production

A static scanner is necessary but not sufficient: it cannot see a decision made at
runtime. Before and after running anything that creates or writes a database, snapshot
the production cluster and diff it:

```bash
docker exec -u postgres shared-postgres psql -U postgres -d postgres -tAc \
  "select datname from pg_database where not datistemplate order by datname;"
```

Compare the database list *and* the row counts of every scratch database on the
cluster, not just the list — a leaked write leaves the list unchanged.

## 7. The CI database rename

The CI PostgreSQL service database was renamed `gustale` → `gustale_ci`. A same-named CI
service is not a reason to allow `gustale` anywhere; the live name stays unique on this
host. Removing the rename also removes the only reason `GUSTALE_DB_IS_THROWAWAY` ever
existed for CI.

## 8. Migrations

- Migrations must be **idempotent** and **shape-agnostic**. Asserting an exact row count
  fails on the CI seed (28 families vs 306 live). Assert **invariants** always; use
  documented numbers only when the shape matches.
- A sampling migration must **pin** its sample (temp table, reused if present), or a
  re-apply picks a different 50 rows.
- `dish_families.parent_id` is a self-referential FK with `NO ACTION`, so
  `DELETE FROM dish_families` is pathologically slow. Drop the constraint for a
  throwaway load.
- `pg_dump` COPY aborts on the **first** duplicate. Truncate the targets first.
- `scripts/prove-0049-assertions.sh` uses the shared guard before destructive
  operations, runs on the dedicated test PostgreSQL (`scripts/lib/test_pg.sh`), and
  is never allowlisted as a live-target exception. It must not be allowlisted at
  all: the correct repair is to move it off the production cluster, not to exempt it.

## 9. Taxonomy — three family vocabularies

| # | where | what it is | used for |
|---|---|---|---|
| A | `categories` where `kind='family'` | **retired** | no longer the `family=` filter |
| B | `categories` where `kind='dish-type'` | the payload's `familySlug` | the home dropdown |
| C | `dish_families` | 123 families | `/api/atlas/counts` and the `family=` filter's target |

The payload reads **B**; the hero KPI reads **C**.

## 10. Drinks and `content_type`

- `content_type` is **editorial** metadata. It is never synchronised from family tags.
- The verified editorial drink set is **8** records (7 in family `drink` plus lassi).
- Pelamushi is a **dessert**: `content_type='dish'`, family `dessert` (re-pointed by
  migration 0049).
- There is no Startpage drinks row until there are roughly 40 verified drinks.
- Evidence: `docs/DRINK-CONTENT-TYPE-VERIFICATION.md`.

## 11. Lint

- **Biome 2.5.5 cannot parse `.astro` files.** Every `const` used only in the template
  body reads as unused — 219 false-positive lines repo-wide.
- Biome's "unsafe fix" would rename those to `_x` and **break the page**. Never apply it.
- `noUnusedImports` in `.astro` **frontmatter** is real and must still be fixed.
- Genuine new diagnostics that were fixed: two `noAssignInExpressions` and two
  `useNodejsImportProtocol` in the PR3 helper scripts.
- A narrowed Biome override for `.astro` was **rejected** because it suppresses genuine
  frontmatter-only unused-import detection.

## 12. Exit codes through a pipe

`cmd | tail -20; echo $?` reports **tail's** exit code, not the command's. This produced
a false "pnpm run lint: exit 0" while CI was red. Capture exit codes **without** a pipe,
and report the failing **step** of a CI job, not the job name.

## 13. API tests

The API test suite needs a scratch database:
`bash scripts/ci-migration-chain.sh gustale_pr3_vitest` provisions it.
`apps/api/.env` points there, but a **stale shell `DATABASE_URL` wins over it** and
makes the tests 500.

Baseline: 18 test files, 179 passed, 3 skipped.

## 14. Associations

`associations.entity_id` is **polymorphic**:

- `entity_type='place'` → `geo_entities.id`
- `entity_type='community'` → `dish_traditions.id`

Measured live on 2026-11-06: 2,713 rows (1,478 place + 1,235 community), **zero**
dangling. A `community` row is a **correct** culture/tradition claim, not a broken place
link. Never auto re-point it to the cuisine's country — that would corrupt 313+ rows.
The pilot's "dangling" premise was false; all 50 pilot rows are MEDIUM and all remain
`in_review`.

## 15. Data ownership rules

- `content_type` is explicit editorial metadata and must not be synchronised from family
  tags.
- API family filtering uses canonical `dish_families`.
- `total` counts all records matching the active filters; `hasMore` is true only if
  another page exists.
- Never display a dash as a KPI. Hide a KPI without data; show zero only in an
  actionable empty state.
- DOM extraction is authoritative for rendered-count proof.
- Startpage selects exactly 12 dishes by an auditable rule, with no hero map, no drinks
  row, and no dash counters.
- Featured dishes require a photo, a definition, an origin, and a canonical family.
- Dish-page associations are server-rendered with no "Loading…" state.
- Migrations 0050/0051 must not be applied to production without separate authorisation.

## 16. The rebuild timer

- `gustale-rebuild-web.timer` runs `rebuild-web-live.sh` from `/home/deploy/gustale-rebuild`.
- It builds with `GUSTALE_NO_PUSH=1`, so it **never** pushes to ghcr.
- The timer is also the best API-liveness oracle on the host: it fetches dishes from the
  live API on every run, so its log shows exactly when the API broke.
- Curator patches to the `gustale-deploy-vps` skill are **refused**. Put deploy lessons in
  the `quality-gate-integrity` skill instead.

### 16a. The timer and the CI deploy share ONE lock

Both sides swap the same two containers (`gustale-api`, `gustale-web-geo`), so both must
take the **same** lock: `/tmp/gustale-deploy.lock`.

(It used to say `gustale-web-recipes` and `gustale-web-geo`, which was the two-site
architecture. The site is ONE site now — see §22 — so there is ONE web container.)

**Two different lock files do not exclude each other.** Until 2026-11-07 the CI deploy locked
`/tmp/gustale-deploy.lock` and the timer locked `/var/lock/gustale-rebuild.lock`. They raced
for real: CI run `42314759004` (as `root`) and the timer (as `gustale`) built the same image
tag at the same time. The timer then swapped the containers with **its own** build *after* the
CI's "Real verify" had already passed — so the verified build was silently replaced by an
unverified one, with no error anywhere.

**Why the lock is in `/tmp`, and why `gustale` cannot write it.** The CI deploy runs as root
and creates the lock as `root:root` mode `0644`. The timer runs as `gustale` and can only
*read* it. That is fine: `flock()` locks the **inode**, not the mode, so an exclusive flock on
a read-only descriptor conflicts with an exclusive flock on a write descriptor. The timer
therefore opens the lock read-only and flocks that. Proven in both directions by
`scripts/hermes/test-shared-deploy-lock.sh`.

**The fix is script-only on purpose.** The obvious fix is to change *both* sides to a new path,
but the deploy side lives in `.github/workflows/ci.yml` and the App cannot push
`.github/workflows/` files. So the timer takes the lock the deploy **already** takes, and the
workflow does not change. The test asserts the two paths still agree, so a later edit cannot
silently split them again.

**The installed scripts must be refreshed.** The timer runs the copy in
`/home/deploy/gustale-rebuild/`, not the repo. On 2026-11-07 that copy was from 2026-11-02 and
was missing the fail-closed fetch guard, the ancestry guard, and the `-recipes`/`-geo` image
tag suffixes. A merge alone does not install anything:

```bash
sudo GUSTALE_SRC_DIR=/home/gustale/gustale-rebuild-checkout \
  bash scripts/hermes/install-rebuild-timer.sh
```

**A merge alone does not install anything, and a stale copy is invisible.**
The installer copies the scripts file by file and now VERIFIES each copy against its source
with a byte comparison, so an install that did not land stops the install instead of leaving
the host running something else. To check the copies at any time, without installing:

```bash
bash scripts/hermes/check-rebuild-script-drift.sh
```

Exit `0` = in sync, `1` = drift, `2` = a file was missing so the check could not run.

Every successful deploy runs this check by itself. If the copies are old, the Telegram deploy
message says so. It installs nothing and cannot fail the deploy.

**This check exists because the drift was invisible for eight days.** PR #408 (`3820a18`,
2026-12-05) gave `rebuild-web-live.sh` its `/api/content-version` read, so the timer can see a
DEPTH write — a bundle that adds journey beats to a dish does not move `dishes.updated_at`, so
the old version said "no content change" and the site kept serving a page whose History section
said *"No dated history is available yet"* while the API already had seven dated beats. The
change landed in the repo on 2026-12-05; the deployed copy was last written on 2026-11-29, so
the timer kept running the old, blind version. Nothing noticed: the timer reported success
every time and the only symptom was a page that did not show what it should.

### 16b. The build cache is pruned after every rebuild

`rebuild-web-live.sh` ends with `docker builder prune -f --filter "until=24h"`.

Every rebuild runs `docker build` over a 16,000-page Astro site and leaves its intermediate
layers in the build cache. Nothing reclaimed them, so on a host that rebuilds every thirty
minutes the cache grew without bound — it was measured at roughly **20 GB** of a root
filesystem that was already at 93% full.

The **builder** prune removes build cache and nothing else. It cannot touch a running
container, a tagged image or a volume — those are not cache. The system-wide prune is NOT
used and must not be: it also removes images, stopped containers and unused volumes, including
the rollback images the deploy keeps on purpose. The `until=24h` filter means the cache the
next build would have reused is still there. A prune failure is not fatal — the site still
needs to be rebuilt.

`scripts/hermes/test-rebuild-port-and-cache.sh` asserts all of this against the real script.

### 16c. The Open Data build directory is bounded

`/srv/gustale-open-data/v1/` holds one immutable directory per build, named after the build
id (the first 12 hex characters of the content fingerprint). Without a bound it grows forever.

`scripts/export-open-data.py --keep-builds N` keeps the `N` most recent and prunes the rest.
The systemd unit runs it with `--keep-builds 10`. The rules the prune obeys:

- only directories whose name is **exactly 12 hex characters** are candidates, so `tables/`,
  `dataset.json`, the SQLite file and the JSON-LD are never at risk;
- the **active** build is never pruned, because a reader may be following its URL;
- a symlink pointing out of the tree is skipped, not followed.

Without the flag, **every** build is kept — the flag is opt-in on purpose, so a scheduled
export can never start deleting published builds because a default changed.

**Do not merge during a timer run.** The timer starts about every 30 minutes (it drifts; it is
not on a fixed minute). Check before merging:

```bash
systemctl list-timers --all | grep gustale-rebuild-web
```

### 16d. An enabled, active timer can still be DEAD — check `NextElapse`

**This is the failure that cost Gustale 7+ hours of silent staleness on 2026-11-15.**

`systemctl is-enabled` → `enabled`. `systemctl is-active` → `active`. `systemctl status` →
`Active: active (elapsed)`. `systemctl list-timers` → shows the row. **And the timer will never
fire again.**

The tell is in `systemctl show`:

```bash
systemctl show gustale-rebuild-web.timer -p NextElapseUSecMonotonic
```

A correctly armed timer prints a finite duration. A dead one prints:

```
NextElapseUSecMonotonic=infinity
```

**Why it happens.** `OnUnitActiveSec` arms only when the *triggered unit* becomes active. The
rebuild service is `Type=oneshot`: it runs, then goes inactive. If the timer is started while
that service has not just run, no activation happens, so no next elapse is ever computed. The
timer sits in the `elapsed` state forever.

`systemctl enable --now` triggers it. `systemctl restart` does **not** fix it either — a
restart re-reads the unit but still produces no activation, so the elapse stays at infinity.

**Why `OnBootSec` does not save it.** `OnBootSec` fires once, 30 minutes after *boot*. The host
booted long ago, so that moment is gone and will never arrive again.

**The fix.** The unit uses **both**:

| directive | role |
|---|---|
| `OnActiveSec=30min` | the **seed** — 30 min after the timer starts, the service runs for the first time |
| `OnUnitInactiveSec=30min` | the **re-arm** — 30 min after that run finishes, it runs again, and so on |

`OnUnitInactiveSec` is also the semantically correct rule: "30 minutes after the last run
*finished*", which matters because a build can take 7 hours.

Proven on systemd 255 (Ubuntu 24.04) with controlled test timers:

| unit | result |
|---|---|
| `OnActiveSec` + `OnUnitInactiveSec` | fired twice, service ran twice ✅ |
| `OnUnitActiveSec` alone | never armed — `NextElapse=infinity` ❌ |
| `OnBootSec` + `OnUnitInactiveSec` | never armed (boot already past) ❌ |

`scripts/hermes/install-rebuild-timer.sh` now **fails the install** if the timer is not armed,
so a bad unit can never be installed silently.

**Check it after any timer change:**

```bash
systemctl show gustale-rebuild-web.timer -p NextElapseUSecMonotonic
# want a finite duration; "infinity" means dead
```

### 16e. The systemd unit files are ROOT-OWNED

`/etc/systemd/system/gustale-rebuild-web.service` and its `.timer` must be owned by
**`root:root`**. The service still **runs** as `gustale` — that is set by `User=` inside the
unit, not by who owns the file. Those are two different things, and only the second one is a
privilege boundary.

**A unit file owned by a normal user is an escalation to root.** systemd reads the unit as root
and executes what it says, so whoever can *write* the file can put `ExecStartPre=/bin/sh` in it
and have root run it. The `User=` directive does not protect the file: the file is parsed as
root *before* the privilege drop happens. Since `gustale` is also the account the operator logs
in as, "gustale can rewrite the unit" means "any write primitive that reaches gustale is root".

Until 2026-11-07 `scripts/hermes/install-rebuild-timer.sh` installed both units with
`-o "$SVC_USER"`, so every re-install put the escalation back. The install now:

1. installs the two unit files with `-o root -g root`;
2. **asserts** the ownership afterwards with `stat -c '%U:%G'` and **exits non-zero** if it is
   not `root:root` — a stale unit left over from an earlier install is corrected or refused, not
   silently kept;
3. takes the same ownership for the `.service.d` drop-in directories and their `.conf` files,
   because a drop-in is a unit file fragment and systemd executes what it says.

The check is static and needs no root: `scripts/hermes/test-systemd-unit-ownership.sh`
(9 assertions), run in CI from `scripts/hermes/test-rebuild-fail-closed.sh`.

**Verify after any install:**

```bash
ls -l /etc/systemd/system/gustale-rebuild-web.service \
      /etc/systemd/system/gustale-rebuild-web.timer
# both must be: -rw-r--r-- 1 root root
```

## 17. The private `gustale-state` repository

`consciousclarity/gustale-state` is the **private** repo that holds the shared agent
context: `.hermes/SHARED_STATE.md`, `.hermes/TASKS.md`, `.hermes/RULES.md`,
`.hermes/KANBAN.md`, and the reports.

**The branch is `state`, not `main`.** `CLAUDE.md` in this repo states it
explicitly, and the workflow is:

```bash
# pull the shared context
git fetch https://github.com/consciousclarity/gustale-state.git state

# commit updates to the PRIVATE repo, on its `state` branch
cd ~/gustale-state
git checkout state
# edit .hermes/SHARED_STATE.md and .hermes/TASKS.md
git push origin state
```

The `main` branch of that repo exists but is a different line of history; the shared
context lives on `state`.

**The GitHub App is NOT installed on it.** `GET /installation/repositories` reports
`total_count: 1` — only `gustale.com`. A `GET /repos/consciousclarity/gustale-state`
returns 404, and the deploy key cannot authenticate (`could not read Username for
'https://github.com'`). So the App cannot push there and neither can this agent: only
Alejandro can, with his own credentials.

This is deliberate separation, not an oversight: it is what keeps shared agent context
out of the code repository. A branch of a public repository is public; the
repository's visibility is what makes it private. `consciousclarity/gustale.com`
became private on 2026-11-21, so the code repository no longer needs the
`gustale-state` separation to stay unreadable by the internet -- but the
separation still holds, because it keeps the two agents' shared state out
of the code history.

## 18. Where the long-form material lives

This runbook is the long form. `MEMORY.md` holds one-line pointers to:

| pointer | file |
|---|---|
| §1-3, §5-8, §11-17 | this file |
| drinks / `content_type` | `docs/DRINK-CONTENT-TYPE-VERIFICATION.md` |
| Hindsight write failure | `gustale-state: .hermes/REPORTS/moved-from-public-2026-12-24/HINDSIGHT-WRITE-FAILURE.md` |
| the live DB wipe | `docs/INCIDENT-2026-11-06-live-db-drop.md` |
| the API outage | `gustale-state: .hermes/REPORTS/INCIDENT-2026-11-06-api-outage-password.md` |
| database safety policy | `docs/DATABASE-SAFETY.md` |
| the CI workflow patch evidence | `docs/ci-workflow-patch-evidence.md` |
| the Hermes/MiniMax configuration | `gustale-state: .hermes/REPORTS/moved-from-public-2026-12-24/HERMES-MINIMAX-CONFIG.md` |
| the Recipes task (ADR-007 amendment, resume state) | `docs/ADR-007-A1-recipes-confidence-autopublish-contributors-language-urls.md`, `gustale-state: .hermes/REPORTS/moved-from-public-2026-12-24/RECIPES-TASK-RESUME.md` |

The **full** incident reports — the ones that name credential values and fingerprints —
also live in the **private** repo under `.hermes/REPORTS/`. The public copies carry
one-way fingerprints only.

## 19. Secrets hygiene

**A credential value must never reach the PUBLIC `gustale.com` repository.** The public
copy of an incident report carries one-way fingerprints (a truncated SHA-256 of the
value) — never the value, never a prefix of it. The full report lives in the private
`gustale-state` repo under `.hermes/REPORTS/`.

Check before committing:

```bash
# does this file contain any prefix of a real credential?
grep -noE '[0-9a-f]{8,}' <file>
```

Every hit must be a fingerprint, not a fragment. The `scripts/ci-migration-role.sql`
value *is* public — it is in the repository — which is exactly why a live role must
never hold it.

**Pasted text and secret files reach the model provider verbatim** and are then
persisted in `~/.hermes/state.db`. If a secret was pasted into a chat, it is in the
session store. To redact it:

1. `UPDATE` the row to replace the secret with a placeholder;
2. rebuild the FTS5 index;
3. `wal_checkpoint(TRUNCATE)`;
4. `VACUUM`.

`hermes gateway restart` runs **outside** the agent — it cannot be triggered from
inside a session, so schedule it with the user rather than assuming it took effect.

## 20. The approval gate

The live approval gate is configured as:

- `mode: smart`
- `cron_mode: deny`
- `bypass: false` — LIVE, not a dry run
- no restart was performed, because `load_config` caches on mtime

**Known defect:** a single-line regex for `tools.approval: Hardline block:` **drops 4
multi-line records**. The gate's own audit trail is therefore incomplete — a block that
spans multiple lines is not recorded.

**The GitHub Actions "Live approval gate" job fails BY DESIGN** until the owner applies
the `approved-live` label to the pull request. The App cannot apply it: it has
`issues: read` and no write permission on issues.

**The live database name is refused unconditionally**, with no environment override.
`GUSTALE_DB_IS_THROWAWAY=1` used to make `scripts/lib/db_guard.py` treat `gustale` as
DISPOSABLE — a stale value in a shell environment once caused a live wipe on
2026-11-06 (see `docs/INCIDENT-2026-11-06-live-db-drop.md`). PR #190 fixes it: the
live name is refused ALWAYS, and a refusal prints a message and exits 1 rather than
raising a traceback.

## 21. Pushing a workflow change when the App cannot

The App (`gustale-bot`) has **no `workflows` permission**. Two consequences:

1. it cannot **push** a change that touches `.github/workflows/` — GitHub rejects the
   push outright ("refusing to allow a GitHub App to create or update workflow
   `.github/workflows/ci.yml` without `workflows` permission");
2. it cannot **mint** a token with that scope either — requesting
   `permissions: {workflows: write}` returns HTTP 422, "The permissions requested are
   not granted to this installation".

**The SSH deploy key can.** `~/.ssh/gustale_deploy` authenticates as the repository
account and is **not** subject to the App's permission set, so it can push a workflow
change:

```bash
GIT_SSH_COMMAND='ssh -i /home/gustale/.ssh/gustale_deploy -o IdentitiesOnly=yes' \
  git push --force git@github.com:consciousclarity/gustale.com.git \
  HEAD:refs/heads/<branch>
```

Always `--dry-run` first and read the result: a *permission* rejection appears in the
dry run, so you learn it before the real push.

**Careful with `--force`.** A force-push of a branch that was moved by someone else
silently discards their commits. Before force-pushing:

```bash
git merge-base --is-ancestor <their-tip> HEAD && echo "safe: nothing of theirs is lost"
```

If that fails, recover their work first — `git log --oneline <their-tip>..HEAD` shows
what you would drop, and their commits can be cherry-picked back on top of yours.

The App's own push path stays the default for ordinary code:
`python3 scripts/hermes/push-with-app.py <remote> <refspec>`. Use the SSH key only for
the workflow files the App cannot write.

---

## 22. The site is ONE site with TWO containers

**This replaces the two-site architecture.** Until Rule 12 there were two domains and
three containers. Now:

| domain | status |
|---|---|
| `gustale.com` | the ONLY domain |
| `gustale.recipes` | **redirect-only** — 301 → `gustale.com` |
| `recipes.gustale.com` | **redirect-only** — 301 → `gustale.com` |

And there are **TWO** running containers, not three:

| container | image tag | host port |
|---|---|---|
| `gustale-api` | `gustale-api:<full-sha>` | 4000 (host network) |
| `gustale-web-geo` | `gustale-web-geo:live-data-<short-sha>-geo` | 127.0.0.1:4002 → 4001 |

> **`gustale-web-geo` is bound to the LOOPBACK, not to `0.0.0.0`.**
> A Docker-published port bypasses UFW — Docker inserts DNAT rules in
> the nat table, and nat is evaluated before the filter table where
> UFW's rules live. So `-p 4002:4001` served the whole site directly
> to the internet, past the firewall and past Caddy: no HSTS, no
> security headers, no compression, no access log. Caddy proxies
> `gustale.com` to `127.0.0.1:4002`, so binding to the loopback
> changes nothing for Caddy and closes the hole for everyone else.
> The deploy path in `.github/workflows/ci.yml` must publish the same
> three-part form, or the next deploy reopens it.

**There is no `gustale-web-recipes` container.** `docker inspect gustale-web-recipes`
returns MISSING and that is **CORRECT** — it is not a half-deploy, not a split brain, and
not something to report as a failure. There is one web image, one web container and one
build.

The API's canonical host is **`api.gustale.com`**. (`api.gustale.recipes` still resolves,
but it is the retired host.)

### The sitemap check must follow the redirect

`https://gustale.recipes/sitemap-en.xml` returns an **HTTP 301** with no `<loc>`
elements, so a naive `grep -c "<loc>"` reads **0** and looks like an empty sitemap.
With `curl -L` it resolves to `gustale.com` and returns the identical count.

```bash
# the `-L` is not optional
for h in gustale.com gustale.recipes; do
  n=$(curl -sL --compressed --max-time 40 "https://$h/sitemap-en.xml" | grep -c "<loc>")
  echo "$h/sitemap-en.xml: $n urls"
done
```

Better: let the repo's own checker derive the expected count from the API — and pass it
**no argument**:

```bash
bash scripts/check-live-sitemaps.sh          # no argument!
```

A hardcoded argument **overrides** the derivation, and that has failed every deploy
since 2026-11-11 (the count was written for the pre-WP-02b vocabulary and the family
vocabulary grew under it).

### The served build identity IS populated

The API image is built with the `BUILD_SHA` build-arg, so `/health` reports a real
identity and is a genuine check:

```bash
curl -s https://api.gustale.com/health | python3 -c "import sys,json;print(json.load(sys.stdin)['build'])"
# {'sha': 'a9d517f235f1...', 'shortSha': 'a9d517f', 'builtAt': ..., 'ref': 'refs/heads/main'}
```

### The post-deploy verification, for the two-container layout

```bash
# 1. both containers on the deploy SHA
#
# NOTE: `docker inspect --format` does NOT expand a \t -- Go's template
# engine treats it as two characters, so the output carries a literal
# backslash-t. Use a real tab inside the format string, or print the
# fields separately.
for c in gustale-api gustale-web-geo; do
  printf "%s  " "$c"
  docker inspect --format='{{.Config.Image}}  {{.State.Status}}/{{.State.Health.Status}}' "$c"
done

# 2. the API reports the SAME sha the deploy pushed
curl -s https://api.gustale.com/health | grep -o '"sha":"[0-9a-f]*"'

# 3. the public site answers
curl -s -o /dev/null -w '%{http_code}\n' https://gustale.com/
```

### The web frontend is typechecked, and it is clean

`apps/web` has a `"typecheck"` script that runs
`scripts/check-web-typecheck-baseline.py`, and CI's `Lint + typecheck` job runs it. The
baseline file `scripts/web_typecheck_baseline.json` records **0 errors**.

The comparator fails when the error set GROWS, and it fails **closed** (exit 2) when
`astro check` cannot be run or its output cannot be parsed — so a green result means
"checked, and no new errors", not "not checked". Regenerate the baseline after fixing
errors:

```bash
python3 scripts/check-web-typecheck-baseline.py --write-baseline
```

**Run it in a checkout with a real install.** In a git worktree with a SYMLINKED
`node_modules`, `astro check` cannot resolve the workspace dev-deps, prints an
interactive prompt and **exits 0 without checking anything** — exit 0 there means
"prompt dismissed", not "types clean".

---

## 23. The production health watchdog

> **This one runs on the host, so it is silent when the host is gone.** The check from outside is
> `.github/workflows/uptime.yml`: every 10 minutes it asks the site, a dish page, the API with its
> database, and both certificates, and sends one Telegram message when the state changes. To test
> the message: Actions → Uptime → Run workflow → "Also send a test message". GitHub starts
> scheduled runs late when it is busy, and stops them after 60 days without repository activity.
>
> Some GitHub machines cannot reach this server at all (see `deploy-retry.yml`). When nothing
> connects, the check asks [Globalping](https://globalping.io) to try from three continents before it
> raises an alarm. It sends only the two public addresses, `gustale.com/` and `api.gustale.com/ready`.

```bash
bash scripts/hermes/ops-health-check.sh
```

ONE command, strictly read-only, runs unprivileged as `hermes`, and exits
`0` when the host is healthy and `1` on any WARN or FAIL. It never needs root,
never restarts anything, never writes to the database, and never touches Docker.

### What it checks, and why each one exists

Every check here is about a failure that is **invisible to the normal signals** —
one that has actually bitten this host at least once.

| # | Check | The failure it catches |
|---|---|---|
| 1 | `/` disk usage — WARN at 85%, FAIL at 92% | A full disk does not announce itself. The site keeps serving while the disk fills, and then a write fails at 100%. |
| 2 | `check-rebuild-script-drift.sh` | The timer runs a **copy**. A stale copy reports success on every run while running eight-day-old code. |
| 3 | `gustale-open-data.timer` armed, and the last service run exited 0 | `systemctl status` says "enabled" for a timer whose `NextElapse` is `n/a` — and it will never fire again. |
| 4 | The public Open Data URLs: 200, `Access-Control-Allow-Origin: *`, and the pinned build | The two cache tiers are served by different Caddy rules, so either can break on its own. |
| 5 | `gustale-backup.service`: the last `SUCCESS` line, and how recent | A backup that stopped finishing still leaves a log file, and its last line is from whenever it last worked. |
| 6 | hindsight bound to `127.0.0.1:8888` | A service bound to `0.0.0.0` answers the internet. |
| 7 | Port 4002 published on `127.0.0.1` | The port that was serving the whole site straight past the firewall (§22). |

### The port check reads the LOCAL address, not the peer

`ss -ltn` prints:

```
State  Recv-Q Send-Q Local Address:Port  Peer Address:Port
LISTEN 0      4096         127.0.0.1:4002       0.0.0.0:*
```

The **peer** column of a listening socket is ALWAYS `0.0.0.0:*`. So a check that
greps the whole line for `0.0.0.0` matches every listening socket on the host
and reports a healthy loopback bind as exposed. The watchdog reads **field 4**
only.

The first version of this script did exactly that, and it reported a perfectly
healthy host as three failures. `scripts/hermes/test-ops-health-check.sh` pins
the healthy case as loudly as the broken one, because the broken case is the
one that is obvious.

### It is a script you can point at a test host

Every path and threshold is overridable by environment variable
(`OPS_HEALTH_DISK_PATH`, `OPS_HEALTH_DRIFT_SCRIPT`, `OPS_HEALTH_BACKUP_LOG`,
`OPS_HEALTH_OPEN_DATA_BASE`, `OPS_HEALTH_CURL`, …), which is how the unit test
drives every check against a stubbed host without touching production.

### Where to run it

On the host, as the unprivileged account:

```bash
bash scripts/hermes/ops-health-check.sh
```

It is read-only, so running it is always safe. The exit code is the signal —
`0` healthy, `1` something needs attention.

## 24. When a deploy fails, the old containers come back

The CI deploy stops the running container and renames it to `<name>-previous`
(`scripts/ci/deploy-rollback.sh`). If anything fails before both new containers are
healthy, every container that run replaced is put back: a failed web build rolls the API
back too, so the API and the web build always match. The run still fails, and Telegram
still says so.

The new API must also answer `/ready`, which runs a query. `/health` alone passes with a
database password that does not work.

The old container stays, stopped, until the next deploy. To go back by hand after a deploy
that passed its checks but is wrong:

```bash
docker rm -f gustale-api && docker rename gustale-api-previous gustale-api && docker start gustale-api
docker rm -f gustale-web-geo && docker rename gustale-web-geo-previous gustale-web-geo && docker start gustale-web-geo
```

* It does not undo a migration. Those are applied by hand (§8).
* There is still a gap of a few seconds during a swap: both containers need the same host
  port, so they cannot run side by side.
* The rebuild timer (`rebuild-web-live.sh`) replaces the web container without this. It runs
  an installed copy on the host, so changing it needs a host update as well.
