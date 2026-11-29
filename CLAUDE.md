# Gustale — Instructions for Claude Code

Welcome to the gustale.com project. Before doing anything, **read these three files in order**:

1. **`.hermes/SHARED_STATE.md`** — current state of the project: what's deployed, known bugs, next-build priorities, conventions.
2. **`.hermes/TASKS.md`** — shared work queue. Pick up a "Backlog" task if you're idle. Mark "in_progress" when you start, "done" when merged.
3. **This file** — project conventions specific to Claude Code's role.

## Your role

You are the **local terminal agent**. Your strengths:

- Editing files, running tests, `git` workflows, `pnpm` operations
- Long-form code generation, refactoring, code review
- Local debugging with full filesystem access
- Working offline / without internet

Hermes Agent (the other AI working on this project, accessed via Telegram) handles:

- Web research, browser automation, MCP tools, web scraping
- Live prod debugging via SSH + docker exec on the VPS
- Coordinating with the user via chat
- Triggering CI deploys and verifying live URLs

You and Hermes write to the same files, commit to the same git repo, push to the same `main` branch for code deploys. **Shared agent context** (`.hermes/SHARED_STATE.md`, `.hermes/TASKS.md`) lives in a **separate private repository**, `consciousclarity/gustale-state` — see the "Shared context" section below. CI deploys code from `main`. Treat the other agent as a colleague: leave clear commit messages, update SHARED_STATE.md after non-trivial work, and don't both edit the same file at the same time.

## Project structure

```
gustale.com/
├── apps/
│   ├── api/                    Fastify + better-auth backend (port 4000)
│   └── web/                    Astro + React islands frontend (port 4001 → Caddy :443)
├── packages/
│   ├── db/                     Drizzle schema, migrations, seed
│   └── ui/                     Shared UI components + types
├── .devcontainer/              Dev container: Postgres 16 + PostGIS + MinIO
│   ├── devcontainer.json        VS Code Dev Containers config
│   ├── docker-compose.yml       Local dev services
│   └── setup.sh                Post-create: install deps, run migrations, seed buckets
├── .github/workflows/ci.yml      CI: build + deploy on merge to main
├── .hermes/                     Shared state, tasks, this file
└── docs/
    └── DEV_SETUP.md             Full local dev guide
```

## Critical files to know about

- `apps/api/src/auth.ts` — better-auth configuration. Email verification is **currently OFF** (TODO comment). Re-enable when Resend is configured.
- `apps/api/src/plugins/auth.ts` — Fastify ↔ better-auth adapter. The body-parsing fix is documented in the comment.
- `apps/api/src/routes/dishes.ts` — dish read endpoints (list, by-slug, map). Write endpoints NOT yet built.
- `packages/db/src/seed.ts` + `packages/db/src/seed-data.ts` — 120 dishes seeded. Adding new dishes = append to `seed-data.ts`, run `pnpm --filter @gustale/db run seed` (idempotent).
- `apps/web/src/components/DishExplorer.tsx` — the dish list React island.
- `apps/web/src/components/WorldMap.tsx` — the map React island.
- `apps/web/src/components/AuthMenu.tsx` — header auth state. Reads session cookie via better-auth client after hydration.

## Conventions

- **Commits:** `feat:`, `fix:`, `chore:`, `refactor:`, `docs:` prefixes.
- **PRs against `main`:** CI auto-deploys on merge to main. Don't push directly to main unless you want to skip review.
- **TS:** strict mode. `tsc --noEmit` clean before committing.
- **Astro islands:** every interactive component is a separate `.tsx` file under `components/`, mounted with `client:load` in `.astro` pages.
- **Schema:** any new column = update `packages/db/src/schema/index.ts` AND `db/schema.sql` (the schema lives in two places — keep them in sync).
- **Seeds:** `seed-data.ts` is the source of truth for content; `seed.ts` is the runner.

## Environment

- Node 22, pnpm 10+ (via corepack or npm)
- **Dev container** (`.devcontainer/`): Postgres 16 + PostGIS + MinIO
  - VS Code: open in container → done
  - Manual: `docker compose -f .devcontainer/docker-compose.yml up -d`
- Postgres 16 + PostGIS 3.4 (in shared-postgres container on VPS)
- MinIO for media storage
- `.env` is local-only — CI uses secrets; VPS uses `/root/.env`

## Live URLs (for smoke-testing after deploy)

- `https://gustale.com/` — landing
- `https://gustale.com/dishes` — list
- `https://gustale.com/map` — map
- `https://gustale.com/recipes` — recipe hub
- `https://gustale.com/ingredients` — ingredient index
- `https://api.gustale.com/health` — API health
- `https://api.gustale.com/api/dishes/map?limit=10` — raw map data (JSON)

## The site is ONE site

**`gustale.com` is the only domain.** `gustale.recipes` and
`recipes.gustale.com` are **redirect-only**: every path on them 301s to
the same path on `gustale.com`.

**Internal links are relative.** A link inside the site is a path
(`/recipes`, `/dishes/<slug>`, `/ingredients/<slug>`) — never an
absolute URL to a host. The absolute form is required in exactly one
place: the metadata a **crawler** reads from outside the site — the
`canonical`, the `hreflang` alternates, `og:url` and the JSON-LD. A
relative canonical is not a canonical.

This is Rule 12 in `docs/RULES.md`, and the build enforces it:
`scripts/check-no-legacy-recipes-domain.py` fails the build if the
retired host appears in `apps/` or `packages/` outside a documented
allowlist.

**What this replaces.** There used to be two builds of this app — one
for `gustale.com` and one for `gustale.recipes` — and the geo build
STRIPPED `/recipes` and `/ingredients` from its output, so the links to
them had to cross to another host. `authoringHref()` and
`RECIPES_ORIGIN` existed for that and are **gone**. Do not reintroduce
them, and do not add a second host.

## Common workflows

### Adding a new dish (when write API exists)
1. `POST /api/dishes` with the dish payload
2. Server validates with Zod, inserts, returns the new dish with its id
3. Client redirects to `/dishes/<slug>`

### Adding a new dish (today, before write API exists)
1. Append to `packages/db/src/seed-data.ts`
2. `pnpm install && pnpm --filter @gustale/db run seed`
3. Push to main → CI deploys API; after deployment, refresh the web SSG snapshot from the live API before rebuilding the web images.

### Debugging prod
```bash
ssh root@62.72.7.218 'docker logs --tail=200 gustale-api | tail -50'
```
(SSH key: `~/.ssh/gustale-cd/id_ed25519`)

## Shared context (Hermes ↔ Claude Code)

> **`consciousclarity/gustale.com` is a PRIVATE repository.** It became
> private on 2026-11-21. Everything below follows from that.
>
> **A branch of a public repository is public.** That is why the
> `private/state` branch that used to hold `.hermes/` was readable by
> anyone on the internet, unauthenticated — verified HTTP 200 on
> `raw.githubusercontent.com` before it was removed on 2026-10-29. The name
> of the branch is not what makes it private; the repository's visibility
> is. That history is why `.hermes/` was moved out, and it still
> matters: the lesson is "know what your repository's visibility makes
> reachable", not "the repo was public".
>
> **Now that the repo is private, `git clone` needs a credential.** An
> unauthenticated fetch fails with `remote: Repository not found.`
> — that is GitHub's way of saying "private, or you have no access".
> Use a credential: the deploy key alias `github-gustale:`, or a token
> passed as an `http.extraheader` for that one invocation. **Do not put
> a token in the remote URL** — it lands in `.git/config` and in
> `git remote -v`.
>
> **`.hermes/` lives in a SEPARATE PRIVATE REPOSITORY**,
> `consciousclarity/gustale-state`. It is not a branch of this repo. Do not
> recreate it as one — that is the mistake that was made, and it is the reason
> this section was rewritten.

### Start of every session

```bash
# Pull the latest shared state from the PRIVATE repo
git fetch https://github.com/consciousclarity/gustale-state.git state
git checkout FETCH_HEAD -- .hermes/

# Confirm you got fresh context
head -30 .hermes/SHARED_STATE.md
```

If `.hermes/SHARED_STATE.md` doesn't exist after that command, the private
repo is unreachable or you don't have access — fall back to reading CLAUDE.md
only and ask the user for current state.

### End of every session

```bash
# Commit your updates to the PRIVATE repo, on its `state` branch
# (work in a separate clone of gustale-state, NOT in this repo)
cd ~/gustale-state
git checkout state
# edit .hermes/SHARED_STATE.md and .hermes/TASKS.md
git add .hermes/
git commit -m "claude: <one-line summary of what you did>"
git push origin state
```

### Conflict avoidance

- **Never commit `.hermes/` into `consciousclarity/gustale.com`.** It is
  gitignored on `main`; the ignore rule is the reason the files stay out of
  this repo. `git add -f .hermes/` in THIS repo would put the internal
  state into the code repository — and it did, twice, while this repo was
  still public. Now that it is private the leak is closed, but the
  separation is still the right shape: `.hermes/` is shared state between
  two agents, not code.
- **If git refuses to add `.hermes/`** because of the ignore rule, you are in
  the right place — the ignore rule is doing its job. Commit it in the
  `gustale-state` clone instead.
- **If both agents push simultaneously** there'll be a non-fast-forward on
  `state`. Whoever pulled last rebases/merges; both agents should fetch
  before pushing.

## When in doubt

1. Read SHARED_STATE.md
2. Read TASKS.md
3. Then read code
4. Then act

If you make a non-trivial change, append a one-liner to TASKS.md "Done" section + update SHARED_STATE.md "Live features" if applicable.