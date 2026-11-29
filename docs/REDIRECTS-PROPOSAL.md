# The 301 redirects — the mechanism and where the map lives

**Status: proposal. Nothing has been changed.**

## THE CONSTRAINT THAT DECIDES IT

**The site ships as a fully static Astro build.** `apps/web/astro.config.mjs`
has no `output: "server"` and no adapter — just `integrations: [react()]`.
Caddy serves the static files.

That has one consequence that rules out the obvious answer:

> **`apps/web/src/middleware.ts` CANNOT serve a runtime 301.** The
> middleware exists and does real work (the /admin and /dashboard role
> gates), but its own header says it plainly: *"the site ships as a
> fully-static Astro build (no SSR adapter), so this middleware runs only
> during `astro build`."* A redirect emitted at build time would be baked
> into a static file — it would only ever fire for a page that was
> prerendered, which is not what a redirect for an OLD url is.

## THE THREE OPTIONS

### Option A — Caddy `redir` (RECOMMENDED)

Caddy has a first-class `redir` directive, and it is already the thing in
front of every request:

```caddy
redir /lineages/chili-condiment /families 301
```

**Why Caddy is the right place:**

- it is the only component that sees EVERY request, including ones that
  match no static file. Astro's prerendered 404 page does not.
- a 301 is an HTTP-level statement. The web server is where HTTP
  responses live.
- it costs nothing at request time — no application, no database, no
  lookup.

**The problem, and it is a real one:** the Caddyfile is **NOT deployed by
CI**. `.github/workflows/ci.yml` never references it, and the host's
`/etc/caddy/Caddyfile` (10.7 KB, dated Aug 18) has **diverged** from the
repo's `infra/prod/Caddyfile` (4.0 KB, dated Oct 29). The host file is
hand-edited.

So a redirect added to the repo's Caddyfile would not reach production.

**That makes this option's cost: the Caddyfile needs to come under
management.** Which is worth doing anyway — a hand-edited proxy config
that has drifted from its repo copy is a risk, and it already contains
the site-blocking rules.

### Option B — a static `redirects` map in the web build

Astro emits static HTML files. A redirect can be expressed as a static
file at the old path containing a `<meta http-equiv="refresh">`, or as a
`301` via a static-hosting adapter.

**Astro has a `redirects` config** in `astro.config.mjs`:

```js
redirects: {
  "/lineages/chili-condiment": "/families",
}
```

Astro generates a real redirect page for each entry at build time.

**Why this is attractive:**

- the map lives **in the repo, in the web app, next to the routes it
  redirects**. It is versioned, reviewable, and it deploys with the site
  automatically — no CI change, no host access.
- it is one file next to `src/pages/`, where someone changing a route
  will see it.

**Why it is not a true 301 in every case:** the redirect is emitted as an
HTML page. Whether the response is a `301` or a `200` with a meta-refresh
depends on the adapter and the server. **Caddy would serve the static
file as a 200**, and the meta-refresh would do the redirect in the
browser. For SEO that is materially worse than a real 301 — the search
engine follows the meta-refresh, but it is not the same signal, and a
crawler that does not execute JavaScript or honour meta-refresh sees a
200 with no content.

**This is the honest tradeoff: Option B is simpler to deploy and weaker
as a redirect.**

### Option C — the API

The API is a Fastify app and it could serve redirects. But it is
proxied at `/api/*` only, so `/lineages/...` never reaches it. Making it
work would mean routing the whole site through the API, which is a
massive change for a redirect map.

**Rejected.**

## THE RECOMMENDATION

**Option A (Caddy `redir`), and bring the Caddyfile under management in
the same PR.**

The redirect map lives in the Caddyfile, in the web host's block, because:

1. a 301 is an HTTP response, and Caddy is the HTTP server;
2. it works for every request, including the ones that match no file;
3. it is the only option that produces a **real 301** — which is what
   "a 301 redirect" means.

**But the map should NOT be hand-written into a hand-edited file.** The
proposal is:

- the **map** lives in the repo, in one place — `infra/prod/redirects.caddy`
  or a small JSON/YAML file that generates the Caddy block;
- a **generator** turns it into the Caddy snippet;
- the **deploy** copies the host Caddyfile into the repo (or the repo
  file into the host), adds the generated block, and reloads Caddy;
- the deploy **verifies** each redirect with a curl, so a broken map fails
  the deploy rather than shipping.

That is more machinery than the redirect map itself needs today. If the
redirect list is small — and it is, see below — a simpler version is
honest:

- the map is a **single file in the repo**: `infra/prod/redirects.txt`,
  one `from to` pair per line;
- the **Caddyfile** gets a `redir` block that is generated from it, and a
  CI step checks that the generated block matches the committed Caddyfile
  (so they cannot drift);
- the deploy copies the Caddyfile to the host and reloads Caddy.

**The minimum viable version is: the map file in the repo, the generated
Caddy block, and a CI check that they agree.** That gets the redirects
deployed by CI, which is the part that is currently missing.

## WHERE THE MAP LIVES

`infra/prod/redirects.txt`, next to the Caddyfile it feeds, because the
Caddyfile is the thing that consumes it and the two must not drift.

**Not** in the web app: the web app cannot emit a real 301 from a static
build, so a map there would be a map of meta-refreshes pretending to be
redirects.

## THE REDIRECTS THEMSELVES — WHAT NEEDS ONE

The old lineage pages. There are **14** legacy lineages in the database
and they have their own URLs today:

```
/lineages/chili-condiment      /lineages/curry-spiced-stew
/lineages/fermented-batter     /lineages/fermented-bean
/lineages/filled-dough         /lineages/flatbread
/lineages/fried-dough-pastry   /lineages/noodle-soup
/lineages/preserved-fish       /lineages/rice-pilaf
/lineages/skewered-grilled-meat /lineages/stuffed-leaves
/lineages/stuffed-pasta        /lineages/wrapped-leaf
```

**These pages still exist and still work** — `/lineages` is now "History &
connections" in the new navigation, and `/lineages/[slug]` is a real
page. So they are not broken URLs and they do not need redirects.

What they DO need is the question the user asked: the old LINEAGE URLs
should point at the new PLACES and FAMILIES, because "Chili Sauces and
Condiments" as a lineage is now a place or a family in the atlas.

That is a **semantic** decision, not a mechanical one:

| old lineage | the new home | a judgment call? |
|---|---|---|
| `/lineages/flatbread` | `/families` (flatbread is a family) | maybe — is there a `/family/flatbread`? |
| `/lineages/noodle-soup` | `/families` (noodle soup is a family) | maybe |
| `/lineages/rice-pilaf` | `/families` (rice is a family) | maybe |
| `/lineages/preserved-fish` | `/families` | maybe |
| `/lineages/filled-dough` | `/families` (dumpling) | **yes** — "filled dough across Eurasia" is broader than the dumpling family |
| `/lineages/chili-condiment` | `/places/mexico`? | **yes** — is it a place or a family? |
| `/lineages/fermented-batter` | `/families` | maybe |
| `/lineages/skewered-grilled-meat` | `/families` | maybe |

**A lineage is a CROSS-CUTTING THREAD — it can cut across several places
and several families.** Mapping it to one place is usually wrong, and
mapping it to one family is usually wrong too. The honest target for most
of them is the page that explains what they are: the families index, or
the places index.

**THE DATA SAYS SO.** Each legacy lineage's dishes, and the distinct
places and families they touch (live):

| lineage | dishes | places | families |
|---|---|---|---|
| chili-condiment | 2 | 4 | 2 |
| curry-spiced-stew | 6 | 12 | 2 |
| fermented-batter | 1 | 3 | 1 |
| fermented-bean | 2 | 4 | 1 |
| filled-dough | 4 | 8 | 2 |
| flatbread | 2 | 3 | 2 |
| fried-dough-pastry | 1 | 2 | 0 |
| noodle-soup | 4 | 5 | 2 |
| preserved-fish | 0 | 0 | 0 |
| rice-pilaf | 6 | 12 | 2 |
| skewered-grilled-meat | 2 | 4 | 2 |
| stuffed-leaves | 2 | 4 | 2 |
| stuffed-pasta | 2 | 4 | 2 |
| wrapped-leaf | 0 | 0 | 0 |

**Not one lineage maps to a single place.** The busiest two — curry-spiced-stew
and rice-pilaf — reach 12 distinct places each. Two lineages
(preserved-fish, wrapped-leaf) have no dishes at all.

So "redirect each lineage to its place" is not available as a rule. The
target has to be the page that now owns the IDEA — the families index or
the places index — unless a specific single target is chosen deliberately
for a particular lineage.

**My proposal for the map:** each old lineage URL 301s to the page that
now OWNS that idea — `/families` or `/places` — with the old lineage's
own page still reachable but demoted to a historical note. Where a lineage
maps cleanly to exactly one place or family, it goes there instead.

**I need the user's call on which**, because it is a content decision, and
a wrong 301 is worse than no 301.

## THE OTHER LEGACY URLS

There are also the old `/regions` and `/concepts` paths. `/regions` still
exists — it is now labelled "Places" in the navigation — so it needs no
redirect, only the label, which is done.

## WHAT I NEED FROM YOU

1. **Caddy or the static build?** (Caddy gives a real 301; the static
   build gives a meta-refresh and a 200)
2. **If Caddy** — is bringing the Caddyfile under CI management in scope
   for this PR, or a separate one?
3. **The map's targets** — each of the 14 lineages to `/families`,
   `/places`, or a specific page?
4. **A 404 for anything not in the map**, which is the current behaviour.
   Should there be a catch-all that 301s to the browse page instead?

---

# THE DISH REDIRECTS — a second, separate map

**This section was added on 2026-11-29. It is a different mechanism from
the one above, and it does not change any of the answers above.**

Everything above is about the site's **path** redirects: `/lineages` →
`/history`, `/place` → `/places`, `/map` → `/atlas`. A prefix moves, and
whatever follows it is carried across. Those are shipped and working —
the map lives in `apps/web/src/lib/redirects.ts` and is compiled into
nginx by `apps/web/scripts/generate-redirect-rules.mjs`.

**The dish redirects are the opposite shape.** A dish merge retires ONE
specific slug: `shakshouka` becomes `shakshuka`. That is an **exact
match**, not a prefix — `/dishes/shakshouka` moves, and
`/dishes/shakshouka-with-eggs` is a different dish that must not.

## WHY IT IS NEEDED

The identity audit (`docs/IDENTITY-AUDIT-2026-11-29.md`) makes the
redirect the FIRST condition of any merge:

> The redirect must exist before the merge. There is no `dish_redirects`
> table, no `merged_into` column and no redirect route in the codebase.
> Merging without one turns every inbound link to the losing slug into
> a 404.

Until this PR there was no mechanism to satisfy that condition. **This
PR is the mechanism, shipped empty.** It contains no redirects and no
merges — only the thing that will hold the redirects when a merge is
approved.

## WHERE THE MAP LIVES

`apps/web/src/lib/dish-redirects.ts` — a flat record of
`retired slug → surviving slug`.

**Not in the database.** A merge is a rare, editorial, reviewed event:
six slugs, each proposed and approved by the owner. The map is the
audit trail, and it is reviewed in the SAME pull request as the data
migration that does the merge — so the two cannot disagree. A table
would put the answer where the web build cannot see it, and would add a
migration to a chain that is already moving, for six rows that will
never change again.

## HOW IT BECOMES A REAL 301

The same nginx layer that carries the path redirects. The web image
serves the static build with nginx (`apps/web/nginx.conf`), and nginx
sees every request — including one that matches no static file. The
generator writes a block of `return 301` rules into `nginx.conf`.

The locale prefix is carried across, because a reader who followed a
link to the French page must land on the French page:

```
/dishes/shakshouka          → 301 /dishes/shakshuka
/fr/dishes/shakshouka       → 301 /fr/dishes/shakshuka
/dishes/shakshouka?utm=x    → 301 /dishes/shakshuka?utm=x
```

## THE RULES THE GENERATOR ENFORCES

1. **One hop only.** `a → b`, `b → c` is written `a → c`. A chain
   makes the reader wait twice, and a chain that closes is a loop.
2. **No self-redirect.** `a → a` is a loop, and nginx serves it
   forever.
3. **A slug is `[a-z0-9-]+` only.** A slug with a regex metacharacter
   in it changes the meaning of the generated rule.
4. **The target must have a page, and the retired slug must not.**
   Checked against the BUILT SITE, after the build — so a merge and its
   redirect cannot be applied apart from each other.

## THE PARSER DOES NOT SKIP WHAT IT DOES NOT UNDERSTAND

A parser that reads what it understands and skips the rest is a
parser that silently ships FEWER redirects than the map says — and
that is the exact failure this mechanism exists to prevent, and it is
invisible in the output. The build passes, the deploy passes, and a
retired slug 404s.

So the map is read strictly:

- the entries must be exactly `"from-slug": "to-slug",` — double
  quoted, lowercase slugs only;
- a spread, a computed key, a single-quoted value or a template
  literal is **rejected**, not skipped;
- comments are stripped first — whole-line, trailing and block — so a
  commented-out pair is never a live redirect.

Three real defects came out of this, and each of them was a silent
wrong answer rather than an error:

| The map had | The parser did | The result |
|---|---|---|
| a single-quoted value, a spread, a computed key | read 1 pair of 6 | five redirects quietly missing |
| a pair inside a `//` or `/* */` comment | read the comment | a LIVE redirect for a retired slug |
| a `}` inside a comment | ended the record early | the WHOLE MAP became empty |

The third is the worst of the three, and it is why the comments are
stripped BEFORE the braces are counted: a brace in a comment closes
the record, the map parses as an empty object, and every retired slug
404s while the build reports success.

## THE LOCALE LIST IS THE AUTHORITY, NOT A GUESS

The locale prefix used to be matched with `[a-z][a-z]` — "any two
lowercase letters". That matches every locale the site serves today,
so it looks right, and it is a guess about the SHAPE of a locale
code.

A three-letter locale would not match, so its retired slugs would
404. And the dist guard used `[a-z]{2}` too — so the guard, which is
the thing that is supposed to catch exactly that, would not see it
either. Both halves failing the same way is what makes it invisible.

So the alternation is built from `apps/web/src/lib/locales.ts`, the
same list the site builds its pages from, and the guard and the rules
read the same list. A new locale cannot be left out of the redirect
rules.

## THE IMAGE TAKES ITS CONFIG FROM THE BUILDER

The rules are GENERATED, so `nginx.conf` is generated output. The
image therefore has to take it from the stage that generated it:

```
COPY --from=builder /app/apps/web/nginx.conf /etc/nginx/conf.d/gustale-web.conf
```

Copying it from the build context instead copies the COMMITTED file
— the one written before the map changed — and the builder's rewrite
is discarded. That failure is invisible:

- the builder rewrites the file, so the build's own `--check` (run by
  `validate-build.mjs`) sees a config that MATCHES the map and passes;
- the image builds, the deploy succeeds, the health check passes;
- and the retired slug 404s, because the rule that would have
  redirected it was never in the shipped config.

And because the image no longer depends on the committed file, the
image is correct even if the committed config is behind — and the
stale COMMIT is caught where it belongs: the CI `--check` step
regenerates the block and diffs it against the committed file, on the
committed tree, and fails if they differ.

The build runs the generator with `--write`, not with a stricter mode,
and that is deliberate: the image does not read the committed file,
so failing the build for a file the image never uses would block the
very path that produces a correct image. A `--write-strict` mode
exists for a developer who wants the write AND a loud warning that
the committed config now needs committing.

## WHAT CI PROVES

- `--check` **regenerates** the block and diffs it against the file.
  (The old check grepped for one line, which passed when the block had
  drifted.)
- A **real nginx** runs every rule: a real 301, the locale carried
  across, the query string kept, a longer slug not caught, the Location
  header relative.
- The **built site** agrees: the target has a page, the retired slug
  does not — and the build itself is proved to be a real build first,
  so an empty map cannot pass by checking nothing.

Those checks found real bugs that reading the config did not:

- nginx's config parser rejects `[a-z]{2}` (it reads `{` as a block);
- a rule that puts the slash inside the locale group matches nothing
  at all — a silent no-op that looks like a missing page;
- the parser's three silent wrong answers, above;
- and the builder/context split, which shipped a config that was not
  the one the map asked for.

---

## A SECOND ROUND: WHAT A REVIEWER FOUND IN THE FIXES THEMSELVES

The four bugs above were found by the tests. A review of the FIXES
found five more, and every one of them had the same shape: **the
mechanism that was supposed to catch a lost redirect was itself
dropping redirects.**

### 5. A write to the map AFTER the record literal was silently dropped

The map is a record literal, and the parser read the record. But
nothing stopped the file from also writing to the map elsewhere:

```ts
export const DISH_REDIRECTS: Record<string, string> = {
  "shakshouka": "shakshuka",
};
DISH_REDIRECTS["manti-food"] = "manti";     // <-- invisible to the parser
Object.assign(DISH_REDIRECTS, { "nasi-campur": "nasi-goreng" });
```

Each of those produced a map with the right shape and the **wrong
contents**: the parser read the record, found it well-formed, and
returned it. The extra redirects were simply not there — no error, no
warning.

So the map must now be a plain record literal **and nothing else**.
Any mention of `DISH_REDIRECTS` outside the record literal is an
error, and the error says why: a redirect that cannot be seen is a
redirect that silently does not exist.

### 6. The declaration was found by SUBSTRING, so a leftover map won

The parser located the declaration with
`code.indexOf("export const DISH_REDIRECTS")` — which also matches
`DISH_REDIRECTS_LEGACY` and `DISH_REDIRECTS_V2`. The duplicate
check counted only the *real* declaration, so it passed — and then the
parser read whichever record appeared **first in the file**.

A `DISH_REDIRECTS_LEGACY` sitting above the real map meant the
generator compiled the **wrong redirects**, with no error.

The declaration is now matched with a word boundary, and the file may
hold **exactly one** map, named `DISH_REDIRECTS`.

### 7. The locale list was read with a filter that SKIPPED bad values

```js
const locales = [...m[1].matchAll(/"([a-z]{2,3})"/g)].map((x) => x[1]);
```

`"zh-tw"` and `...CORE_LOCALES` were **skipped** — and a locale that
is skipped here is a locale whose retired slugs 404, because no rule
matches its prefix. The validation that came *after* the filter could
never fire, because the filter had already thrown the bad value away.
**It was dead code giving false assurance.**

And the dist guard read the same list, so a locale the guard dropped
was a locale the guard could not check either. Both halves failing
identically is what made it invisible.

Every element must now be a quoted plain language code; anything else
is an error.

### 8. The locale list's own brackets were misread

The declaration is typed:

```ts
export const SITE_LOCALES: CoreLocale[] = [
```

The parser searched for the first `[` after the name — which is the
**type annotation's** bracket — so the list parsed as **empty**, and
the rules were compiled with no locale prefix at all. The same
silent-drop failure, in the locale list. The bracket searched for is
now the one after the `=`.

### 9. The harness overwrote the repository's real files

The harness wrote the fixture map and the fixture's rules into the
**repository's** `dish-redirects.ts` and `nginx.conf`, and put them
back afterwards. That is a race, not a test:

- two runs in one checkout each overwrite the other's files, and each
  restores a backup that may already be the other run's fixture;
- a run killed with `SIGKILL` leaves the repo carrying the fixture's
  rules for two fictional dishes, and the next `--check` fails for a
  reason that has nothing to do with the map;
- and the restore was verified against a backup taken **from the
  already-polluted file**, so the verification passed while the repo
  stayed wrong.

The harness now runs entirely against a **copy** of the tree in a
private directory. The generator resolves its paths from its own
location, so the copy works unchanged. Nothing in the repository is
written, so there is nothing to restore — and what is left is a
**check** that the repository is byte-identical to how it was found.
A check cannot be fooled by a backup taken from an already-polluted
file, and it runs even if the test was killed.

### THE NUMBER THAT MATTERS

Eight of the nine findings had the same failure mode, and it is worth
naming it plainly:

> **Every one of them was a mechanism that was supposed to catch a
> lost redirect, and was itself losing redirects.**

That is why the fixes are *errors* rather than *warnings*. A silent
skip is the one failure mode this mechanism cannot have: it would
ship a redirect that does not exist, invisibly, which is the exact
thing the mechanism exists to prevent.
