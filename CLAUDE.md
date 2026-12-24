# Gustale — Instructions for Claude Code

**`gustale.com` is ONE site** (Rule 12 in `docs/RULES.md`). `gustale.recipes`
and `recipes.gustale.com` are redirect-only. Internal links are relative paths;
absolute URLs appear only in crawler metadata (`canonical`, `hreflang`,
`og:url`, JSON-LD).

Before doing anything, **read these two files in order**:

1. **`.hermes/SHARED_STATE.md`** — the derived current view: what is deployed,
   what is live, what is blocked, and the conventions both agents follow.
2. **`.hermes/TASKS.md`** — the shared work queue. Pick up a "Backlog" task if
   idle; mark `in_progress` when you start, `done` when merged.

The older chronological history of the project is archived at
`.hermes/REPORTS/` in `gustale-state` and is not needed to start work.

## Your role

You are the **local terminal agent**. You are strong at editing files, running
tests, `git`/`pnpm` workflows, long-form code generation, refactoring, code
review, and local debugging with full filesystem access.

Hermes Agent (the other AI on this project, reached via Telegram) handles web
research, browser automation, live-prod debugging over SSH, chat coordination,
and CI-deploy verification. For long-running autonomous Hermes sessions (pipelined
queue draining, context hygiene, and batch Telegram digests), see
**`docs/HERMES-AUTONOMOUS-WORKFLOW.md`**.

You and Hermes write to the same files and commit to the same repo. Treat the
other agent as a colleague: clear commit messages, update `SHARED_STATE.md`
after non-trivial work, and do not edit the same file at the same time.

## Project structure

```
gustale.com/
├── apps/
│   ├── api/                     Fastify + better-auth backend (port 4000)
│   └── web/                     Astro + React islands frontend (port 4001 → Caddy :443)
├── packages/
│   ├── db/                      Drizzle schema + migrations
│   ├── sourcing/                Source-fetch + provenance
│   └── ui/                      Shared UI components + types
├── db/migrations/               79 SQL migrations, applied in order
├── scripts/                     ~156 build/test/verify scripts (Python, bash, node)
├── docs/                        ADRs, proposals, reports, operator runbooks
├── .github/workflows/ci.yml     CI: build + deploy on merge to main
└── .hermes/                     Shared state — NOT in this repo (see below)
```

## Critical files to know about

- `apps/api/src/auth.ts` — better-auth config. Email verification is **currently
  OFF**; re-enable when Resend is configured.
- `apps/api/src/plugins/auth.ts` — Fastify ↔ better-auth adapter (body-parsing
  fix documented in the comment).
- `apps/api/src/routes/dishes.ts` — dish reads (list, by-slug, map).
- `apps/api/src/routes/dishes-write.ts` — dish writes (POST/PATCH/publish/DELETE).
- `apps/api/src/routes/dishes-depth.ts` — the Dish Depth sections.
- `packages/db/src/seed.ts` + `seed-data.ts` — the runner and the typed dataset.
- `apps/web/src/components/DishExplorer.tsx`, `WorldMap.tsx`, `AuthMenu.tsx` —
  the interactive islands.

## Conventions

- **Commits:** `feat:`, `fix:`, `chore:`, `refactor:`, `docs:`.
- **PRs against `main`:** CI auto-deploys on merge. Do not push to `main`
  directly.
- **TS:** strict mode; `tsc --noEmit` clean before committing.
- **Astro islands:** each interactive component is its own `.tsx` under
  `components/`, mounted in a `.astro` page.
- **Schema:** a new column means updating `packages/db/src/schema/` **and**
  `db/migrations/` — the schema lives in two places, keep them in sync.
- **Migrations never write their own ledger row.** The apply procedure writes
  `public.gus_migrations_applied`. See `docs/RULES.md` Rule 1a.
- **CSS `@import` must come first** in a stylesheet, before any other rule.

## Design

**Before you change anything that shows on gustale.com, read `docs/design/DESIGN.md`**
(then `DISH-PAGE.md`, `PAGES.md`, `SABI.md`, `COMPONENTS.md`, `tokens.json`). It is the approved source of
truth for how the site looks; where code disagrees, the code is the bug.

- One template per page type. **No dish gets its own CSS, layout or component.**
- Tokens only: no raw hex, px font size or font family in a component.
- Every section has `empty` / `sparse` / `rich` states; empty sections never disappear.
- Lanes: design changes (`apps/web/src/styles/`, layout components, `docs/design/`)
  belong to the design lane (Alejandro with Claude). Content PRs never patch CSS.
- A UI PR is done only with a parity table and screenshots at 390 px and 1440 px.

## Environment

- Node 22 (`astro@7.4.2` needs `>=22.23.4`; pinned in `.nvmrc` and
  `package.json`), pnpm 10+.
- **Dev container** (`.devcontainer/`): Postgres 16 + PostGIS + MinIO.
  Manual: `docker compose -f .devcontainer/docker-compose.yml up -d`
- `.env` is local-only; CI uses repo secrets; the VPS keeps its own.
- The live DB is the VPS `shared-postgres` container. The **test** DB is
  `gustale-test-postgres` (port 5434). Never write to live without the
  owner's explicit OK for that specific change.

## Live URLs (smoke-test after a deploy)

- `https://gustale.com/` — landing
- `https://gustale.com/dishes` — list
- `https://gustale.com/map` — map
- `https://gustale.com/recipes` — recipe hub
- `https://gustale.com/ingredients` — ingredient index
- `https://api.gustale.com/health` — API health (**not** under `/api`)
- `https://api.gustale.com/api/dishes/map?limit=10` — raw map JSON

The API host is `api.gustale.com`, **not** `gustale.com/api` — the latter
404s for every dish. The response is **flat**: `names`, `categories`,
`variants` and `evidence` are siblings of `dish`, not fields inside it.

## Common workflows

**Adding a dish, before a write API exists**
1. Append to `packages/db/src/seed-data.ts`
2. `pnpm install && pnpm --filter @gustale/db run seed`
3. Push → CI deploys the API; the web SSG snapshot refreshes on the next build.

**Adding a dish, with the write API**
1. `POST /api/dishes` with the payload (auth required)
2. The server validates with Zod, inserts, returns the new dish
3. The client redirects to `/dishes/<slug>`

**Debugging prod**
```bash
ssh root@62.72.7.218 'docker logs --tail=200 gustale-api | tail -50'
```

**Before claiming a deploy is live**, read the **live image tag**, not the
branch HEAD: `docker inspect --format '{{.Config.Image}}' gustale-api`. The
API image carries the full SHA; the web image carries `live-data-<short-sha>-geo`.

## Shared context (Hermes ↔ Claude Code)

**`consciousclarity/gustalerecetas` is a PUBLIC repository** (renamed from
`consciousclarity/gustale.com`, which was private from 2026-11-21 until the
rename). A branch of a public repo is public — the repo's visibility is what
makes something reachable, not the branch name. **Everything in it is public:
the code, the history, and every branch.**

**`.hermes/` lives in a SEPARATE PRIVATE REPOSITORY**,
`consciousclarity/gustale-state`. It is not a branch of this repo. Do not
recreate it as one.

**Source captures are private too (Rule 13).** A capture is a full copy
of someone else's web page. They live in `gustale-state` under
`captures/`; `docs/research-pilot-phase5/*-captures/` is gitignored here
and filled by `bash scripts/sync-captures.sh`. New captures go to
`gustale-state` by a PR to `state`. CI fails if one is tracked here.

### Start of every session

```bash
git fetch https://github.com/consciousclarity/gustale-state.git state
git checkout FETCH_HEAD -- .hermes/
head -30 .hermes/SHARED_STATE.md
```

If `.hermes/SHARED_STATE.md` is missing after that, the private repo is
unreachable — fall back to `CLAUDE.md` alone and ask the user for state.

### End of every session

```bash
cd ~/gustale-state
git checkout state
# edit .hermes/SHARED_STATE.md and .hermes/TASKS.md
git add .hermes/
git commit -m "claude: <one-line summary>"
git push origin state
```

### Conflict avoidance

- **Never commit `.hermes/` into `consciousclarity/gustalerecetas`.** It is
  gitignored on `main`; that is the reason the files stay out of this repo.
  `git add -f .hermes/` here would put internal state into a PUBLIC code
  repo — and it did, twice, while this repo was still public. Commit it in
  the `gustale-state` clone instead.
- **If git refuses to add `.hermes/`** because of the ignore rule, you are in
  the right place.
- **gustale-state is written through a PR, never a direct push.** Fetch and
  rebase onto `origin/state` first; `scripts/open_state_pr.py` does this path
  and `scripts/check_state_write_safe.py` refuses a stale local state. Cron
  jobs READ this repo, never write it. (Rule 8 in `.hermes/RULES.md`.)
- **If both agents push at once** there will be a non-fast-forward on `state`.
  Whoever pulled last rebases.

## When in doubt

1. Read `SHARED_STATE.md`
2. Read `TASKS.md`
3. Then read code
4. Then act

After a non-trivial change, add a one-liner to `TASKS.md` "Done" and update
`SHARED_STATE.md` if the live state moved.
