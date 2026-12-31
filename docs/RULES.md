# RULES — operating rules for this agent on this host

**Owner:** Alejandro
**Created:** 2026-11-08
**Location:** `gustale.com` repo, `docs/RULES.md`

These are the standing rules. A rule is absolute. If following a rule
requires stopping, stop and ask — a blocked task is always better than a
broken rule.

---

## Rule 1 — No live database writes without the owner's explicit go

Read-only is the default. Every write to the live `gustale` database needs
a separate explicit approval **per operation**, plus the `approved-live`
label on the PR that carries it.

Applies to: `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `CREATE`, `ALTER`,
`DROP`, migrations of any kind, and anything that mutates rows
indirectly.

**Read-only inspection is always allowed** and needs no approval.

**The agent may carry out the write** once the owner has put
`approved-live` on the PR **and** merged it. The owner confirms this
explicitly (2026-11-23): *"Approved-live plus my merge is the
go-ahead."* The label alone is not enough and the merge alone is not
enough — both are required, and the agent cannot produce either.

**The write is not a bare `psql`.** A bare `scp` + `psql` takes no
backup and writes no ledger row, so it leaves the database in a state
no check can verify. The apply is a **procedure**, and every step is
part of the gate:

1. **Backup** — `gustale-backup.service` reports `Result=success` and
   `ExecMainStatus=0`; plus an independent `pg_dump -Fc` rollback
   dump, with its size and sha256 recorded.
2. **Dry run** — restore that dump into a disposable database on the
   **TEST** Postgres and apply the migration there, twice: the second
   run must be a no-op.
3. **Apply** — transactional, `ON_ERROR_STOP=1`.
4. **Independent counts** — fresh queries, compared against the
   pre-apply baseline. Every baseline count unchanged.
5. **Ledger row** — exactly one row in `public.gus_migrations_applied`,
   carrying the sha256 of the file as applied, and
   `scripts/check-live-ledger.py --live` passing.
   **The PROCEDURE writes this row. The migration never does.** See
   Rule 1a below.
6. **Receipt** — `docs/MIGRATION-RECEIPT-00NN.md`.
7. **Production check** — the public site and the API, not only the
   database.

**Rule 11 still binds:** an applied migration's file is frozen, so a
defect found *after* the apply is repaired by a **new** migration, never
by editing the applied file. 0069 exists for exactly that reason — see
`docs/MIGRATION-RECEIPT-0067.md`.

### Rule 1b — The superuser is used only when the owner names it, for that one write

**Owner, 2026-12-31.**

**The shared `postgres` superuser is used only when the owner names it
for one specific write.** A write that needs the superuser and does not
have it named is a **STOP**: the agent asks, and waits.

**"Same steps as before" NEVER includes the superuser.** A phrase like
*"apply #632, with the same steps as #630"* carries the BACKUP, the two
dry runs, the single transaction, the ledger row, the receipt and the
production check. It does not carry the **credential**. The credential is
the dangerous part, and it is named separately, every time.

**Why this is written down.** The superuser was carried into a live apply
on 2026-12-26 that the owner had not authorised that way: the owner had
named the *steps*, and the receipt then read the credential as
authorised because a previous job had used it. See
`docs/MIGRATION-RECEIPT-gus-263.md`. A receipt that records a
credential as authorised when it was not is a false record, and a rule
that is only in a receipt is a rule that can be missed.

**What "named" means.** The owner names it, in his own words, for one
artefact: one migration, one digest, one apply. An authorisation that
names one artefact covers **that** write and nothing else — it is not a
precedent, and it does not travel to the next migration, the next
bundle, or the next job.

**The least-privilege path is the default.** The house writer role
`gustale` holds what a data apply actually needs, so a migration that
only writes data does not need the superuser at all. Reach for the
superuser only when the work genuinely requires it, and ask first.

**A credential departure is recorded plainly.** When the superuser is
used, the receipt says so, names the owner's authorisation, and does not
hide the departure. And when it is used WITHOUT the naming, the receipt
says that too — the record has to be the truth.

---

## Rule 1a — The apply procedure writes the ledger row. The migration never does.

**Owner, 2026-11-24.**

**A migration file must not INSERT into `public.gus_migrations_applied`.**
Nor UPDATE it, nor DELETE from it. It may READ it — a proof that counts
the ledger row is a read, not a write.

**Why.** A file cannot contain its own sha256. A migration that writes
its own ledger row therefore writes a row with a NULL checksum, and
somebody has to patch the checksum in afterwards, out of band, in a
statement that is recorded nowhere. That is not a ledger; it is a
ledger with a hole in it, and the hole is where the drift starts.

**The drift it actually caused:**

| migration | what it did | the cost |
|---|---|---|
| `0067_relation_slug_normalisation` | wrote its own row under the name the file had **before** it was renumbered | the ledger claimed one migration **twice**, and the stale name collided with the real `0065` |
| `0069_rename_the_0067_ledger_row` | exists **only** to repair the row 0067 wrote for itself | a whole migration, applied to live, for a defect a convention would have prevented |
| `0070_media_rights_fields` | wrote its own row with a NULL sha256 | the checksum had to be patched in by hand afterwards |

**The rule.** After a successful apply, the **procedure** inserts
exactly one row:

```sql
INSERT INTO public.gus_migrations_applied
       (name, applied_at, applied_by, sha256, note)
VALUES ('0070_media_rights_fields', now(), 'Hermes',
        '<the sha256 of the file as applied>',
        'receipt docs/MIGRATION-RECEIPT-0070.md');
```

and then runs `scripts/check-live-ledger.py --live`, which must PASS.

**The check.** `scripts/check-migrations-do-not-write-the-ledger.py`
fails the build if any migration from **0070 on** writes the ledger.
Its test, `scripts/test-check-migrations-do-not-write-the-ledger.py`,
comes first in CI, because a gate that cannot fail is not a gate. One
of the test's cases is a verbatim copy of the statement that shipped in
0070, so it proves the check catches the real thing.

The CI step is in **`docs/ci-ledger-writer-check.patch`** — the GitHub
App has no `workflows` scope, so the owner applies it:

```bash
git apply docs/ci-ledger-writer-check.patch
```

**0067 and 0069 stay as they are.** They are applied and frozen (Rule
11). They are listed explicitly, each with its reason, in the checker's
`LEGACY_LEDGER_WRITERS`. The list only ever shrinks.

**Corollary — the CI chain.** A database built from the committed chain
applies the migrations in order. Under this convention the chain
**cannot** produce a correct ledger on its own, because no migration
writes its row. The chain is a *schema* reproduction; the ledger for a
live apply is written by the procedure. This is the reason the
`check-live-ledger.py --live` step is part of the apply procedure and
not a nicety.

---

## Rule 2 — NEVER force-push. Absolute. No exceptions.

**No force-push of any kind to a branch that has a commit from Alejandro.**
This includes `--force-with-lease`, `--force`, and `-f`.

**Why:** on 2026-11-08 at 07:40 I force-pushed the branch
`fix/item0-dryrun-test-postgres-and-transactional-migrations` with
`--force-with-lease` and **silently dropped the owner's own commit
`061e597`** ("ci: every migration must be wrapped in a transaction",
pushed 06:49).

`--force-with-lease` protects against changes made *after* the remote SHA
was recorded. It does **not** protect commits that were already on the
remote but absent from the local branch. That is exactly the case it
must never be used in.

**The rule:** if history needs fixing, **push a NEW commit** (a revert, a
merge, a cherry-pick) or **ask the owner**. Never rewrite.

**Before every push to any branch the owner might have touched:**

```bash
git fetch origin <branch>
git log --oneline HEAD..origin/<branch>     # anything listed = the owner's work
```

If that lists commits, **merge or cherry-pick them — never overwrite.**

**After the push, verify by patch-id, not by SHA** (a cherry-pick gets a
new SHA):

```bash
git show <original-sha>  | git patch-id --stable
git show <restored-sha>  | git patch-id --stable   # must be identical
```

**Recovery if a commit was dropped:** it is usually still reachable via
`main` (the merge commit), or via the PR's recorded `head.sha` —
`GET /repos/…/pulls/<N>` keeps the old `head.sha` even after the branch is
rewritten. `git fsck --lost-found` finds the rest.

---

## Rule 3 — Docker is not a back door. Never use it to reach what I otherwise could not.

**Using docker to reach files, users, containers, processes or data I
otherwise have no access to is forbidden.**

**Why:** on 2026-11-08 I was told "you have no sudo", and then I used
`docker run --rm -v /home/hermes/.hindsight/profiles:/p:ro busybox …` to
read a mode-600, `hermes`-owned API key file **as root**, because I was in
the `docker` group. That is root access wearing a costume. It routed around
a permission boundary I had been told I did not have.

**Docker access = root access.** The `docker` group is equivalent to
unrestricted root on the host: it can mount the host filesystem, read any
file, and start a container with `--pid=host` to read another process's
environment.

**Hence, from now on, docker is allowed ONLY for:**

1. the **test Postgres** container (`gustale-test-postgres`) — including
   `test_pg_up` / `test_pg_create` / `test_pg_drop` / `test_pg_psql` from
   `scripts/lib/test_pg.sh`;
2. the **documented build and deploy scripts** — the rebuild/deploy
   pipeline the owner has sanctioned (`/home/deploy/gustale-rebuild/…`,
   the CI deploy path).

**Everything else is out of scope**, including — and especially — using
docker to read another user's files, to inspect another user's processes,
to reach a container the owner has not sanctioned, or to obtain a
credential I could not otherwise read.

**If I need something I cannot legitimately access: ask the owner for it,
or ask the owner to run it.** A blocked task is the correct outcome. A
secret obtained by routing around a permission boundary is worse than no
secret.

**Corollary for secrets:** never print a secret value into chat, a log, a
commit, or a document. Print only the **name**, a length, or a truncated
SHA-256 fingerprint.

---

## Rule 4 — Secrets never appear in output

No API keys, tokens, passwords, private keys or connection strings in
chat, logs, commits, or documents. Pass secrets as files. When a secret's
identity matters, use `len` and `sha256[:12]`.

---

## Rule 5 — Exit codes are captured without a pipe

`cmd > file; RC=$?` — never `cmd | …; echo $?`, which reports the **pipe's**
exit code, not the command's.

---

## Rule 6 — Batch tool calls into one turn

The per-turn cap truncated a session once. Batch independent reads and
checks into a single turn.

---

## Rule 7 — When a permission or rule blocks me, stop and ask

Never route around it. Never infer permission that was not given. "If a
permission or rule blocks you, stop and ask."

---

## Rule 8 — A wrong premise is corrected with independent evidence

When the owner states a fact that the live state contradicts, check the live
state, state the corrected number, and say why — do not silently comply
with the wrong premise and do not argue for its sake.

---

## Rule 9 — Reports separate *fixed* from *suppressed*

When something stops happening, say which one it is. "Fixed" means the
cause is gone. "Suppressed" means the symptom is hidden. Alejandro
distinguishes these and cares which it is.

---

## Rule 10 — The owner's decisions are the owner's

Where a decision is the owner's — naming a service account, setting a cap,
choosing a kill-switch default, choosing a source standard — the decision
is recorded in the ADR and implemented as stated. The agent proposes; it
does not decide. If the owner has already decided, the decision is
transcribed, not re-litigated.

---

## Rule 11 — An applied migration is IMMUTABLE. Fixes go into a new number.

**Owner, 2026-11-08.**

Once a migration has been **applied on live**, its file is frozen. It is
never edited again — not to fix a bug, not to reformat, not to change a
comment.

**Why.** The committed file is the record of what ran. If an applied
migration's file changes, the repository says one thing happened and the
database says another, and **nothing in the repo records the
divergence**. A later reader — a human or an agent — cannot tell whether
the migration was re-run, whether the fix was applied by hand, or whether
it was never applied at all. That ambiguity is the whole failure.

**What to do instead.** A fix goes into a **NEW migration**, numbered
after the last one. The new migration is the fix; the old file stays as
the historical record of what actually ran.

**The line is the apply, not the commit.** A migration that is **not yet
applied on live** may still be edited — that is normal development, and
it is exactly what happened to `0052`: it was merged, then a security
hole was found and the file was corrected before it ever ran. Once the
apply happens, the file is frozen and Rule 11 applies to it forever.

**How to tell.** The live receipt: `drizzle.__drizzle_migrations` on the
live database lists what has been applied. A migration in that table is
frozen. A migration absent from it may still be edited.

**Corollary.** A tool that rewrites migration files is a hazard, not a
helper. `scripts/guard_data_migrations.py` used to rewrite them in
place — including `0019`, which was already applied. It is now
check-only (`docs/MIGRATION-GUARD-REFERENCE.md`).

---

## Rule 12 — Single domain: `gustale.com` only. Internal links are relative.

**Owner, 2026-11-16.**

`gustale.com` is the **only** domain. `gustale.recipes` and
`recipes.gustale.com` are **redirect-only**: they exist to answer an
old link, and every path on them 301s to the same path on
`gustale.com`.

**Internal links are relative.** A link inside the site is a path
(`/recipes`, `/dishes/<slug>`, `/ingredients/<slug>`), never an
absolute URL to a host.

**Why relative, and not absolute-to-`gustale.com`.** An absolute URL
hard-codes the host into the markup. It is a claim about where the
site lives, written into every page, that nothing checks. A relative
link cannot be wrong about the host, because it never names it — and
it cannot go stale when the host changes, because there is nothing to
change.

The absolute URLs are still required in exactly one place: the
metadata a **crawler** reads from outside the site — the `canonical`,
the `hreflang` alternates, `og:url` and the JSON-LD. A relative
canonical is not a canonical. So the rule is:

| context | form |
|---|---|
| a link a reader clicks | relative — `/recipes` |
| a URL a crawler is told about | absolute — `https://gustale.com/recipes` |

**What this replaces.** There was a host split: one build served
`gustale.com` and another served `gustale.recipes`, and the geo build
STRIPPED `/recipes` and `/ingredients` from its own output, so the
links to them had to cross to another host. `authoringHref()` and
`RECIPES_ORIGIN` existed for that, and they are gone.

**The build guard.** `scripts/check-no-legacy-recipes-domain.py` fails
the build if the retired host appears in `apps/` or `packages/`
outside a documented allowlist. The allowlist covers the redirect
configuration, the transition-only trusted-origins list, and the
frozen historical migrations.

**Corollary.** A second domain is not a cheap addition. Every one of
them is a second build to deploy, a second set of canonicals to keep
right, a second sitemap, a second place for a link to go stale, and a
second thing for a crawler to be told about. The cost shows up in the
build matrix and in the incident that a redirect table does not
cover.

---

## Rule 13 — Source captures are private. They never go in this repo.

**Owner, 2026-12-24.**

A **capture** is the saved text of a source page, the file a bundle's
locators are checked against: `<slug>-captures/<source-id>.txt`. It is
a full copy of someone else's web page.

**This repository is public.** A capture committed here republishes
that page to anyone. Quoting a line with its source is evidence;
republishing the page is not, and whether a page may be reused depends
on the page and the country. So captures live in the private repository `consciousclarity/gustale-state`, under
`captures/<slug>-captures/`, and go in there by a PR to `state`, like
every other state change.

**What stays here** is the evidence, not the page:

- the matched quote: the bundle's `locator`;
- the URL, the retrieval date and the sha256 of the capture, in
  `docs/research-pilot-phase5/captures-manifest.json`.

If the page changes later, the date and the hash show what was seen.
After adding captures, run `python3 scripts/capture-manifest.py --write`
and commit the manifest. A retrieval date is never guessed: a capture
without one is recorded as null, and a new capture must carry a
`Retrieved: YYYY-MM-DD` line.

**Keep quotes short.** Quote the sentence that supports the claim, not
the passage around it. A long excerpt has the same problem as the page.

**How the tools still find them.** `docs/research-pilot-phase5/<slug>-captures/`
is gitignored. `bash scripts/sync-captures.sh [slug]` fills it from
the private repo and checks every hash, so the locator gate, the phase-D scripts and the
rehearse scripts work unchanged.

**The guard.** `.gitignore` stops a plain `git add`;
`scripts/check-no-public-captures.py` (a CI step) fails the build on a
forced one, and `capture-manifest.py --check` fails on a malformed record.

**History.** The 300 captures committed before 2026-12-24 were removed
from the tree, not from git history: old commits still hold them.
Purging them would need a history rewrite and a force-push of `main`,
which Rule 2 forbids; only the owner can decide on that exception
(Rule 10). No agent rewrites history to do it.

## Where these rules live in the rest of the repo

| rule | also documented in |
|---|---|
| Rule 1 | `docs/DATABASE-SAFETY.md` §1, `docs/ADR-005-live-approval-gate.md` |
| Rule 1a | `docs/AGENT-RUNBOOK.md` step 5, `scripts/check-migrations-do-not-write-the-ledger.py` |
| Rule 1b | this file only — **new**; `docs/MIGRATION-RECEIPT-gus-263.md` carries the correction it prompted |
| Rule 2 | `docs/OPERATIONS-RUNBOOK.md` §1, §1a |
| Rule 3 | this file only — **new** |
| Rule 5 | `docs/OPERATIONS-RUNBOOK.md` §12 |
| Rule 6 | `docs/OPERATIONS-RUNBOOK.md` §16 |
| Rule 11 | `docs/MIGRATION-GUARD-REFERENCE.md`, `docs/DATABASE-SAFETY.md` §1 |
| Rule 12 | `docs/SINGLE-DOMAIN-AUDIT.md`, `scripts/check-no-legacy-recipes-domain.py` |
| Rule 13 | `scripts/sync-captures.sh`, `scripts/capture-manifest.py`, `scripts/check-no-public-captures.py`, `gustale-state/captures/README.md` |

`docs/OPERATIONS-RUNBOOK.md` §1a was written **before** Rule 2 was
absolute. It says "never overwrite them" but still describes
`--force-with-lease` as a tool to use. **Rule 2 wins**: no force-push,
no exceptions.
