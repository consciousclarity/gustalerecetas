# Warm-cache staleness — the proposal, and how it was closed

**Status: BUILT. 2026-12-05.** The analysis below is kept as written,
because the reasoning is what the fix rests on. What changed is the
fix, and it is a bigger one than the one proposed here.

**What was proposed here:** widen the cache's stamp — make the shape
probe fail closed, make the blob endpoints fail the build, add a health
signal. The cache would still SERVE content.

**What was built instead:** the cache no longer serves content at all.
The detail and the journey are fetched for every dish on every run. The
cache is kept for one thing: to REPORT which dishes changed since the
last run.

**Why the proposed fix was not enough:** the stamp was widened in the
right places, but the stamp was never the real problem. The stamp was
the dish's `updatedAt` — the DISH ROW's timestamp — and a content edit
does not touch the dish row. It touches `dish_names`,
`dish_ingredients`, `dish_sources` and the journey beats. So:

    laksa             updatedAt 2026-10-26   13 names  4 ingredients
    pho-vietnamese   updatedAt 2026-10-26   17 names  6 ingredients

Both carry the SEED date, even though pho-vietnamese was re-bundled
live with new names, new ingredients and a new journey.

There is no signal the API exposes per dish that moves on a
name/ingredient/source edit. `edit_count` is bumped only by
`PATCH /api/dishes/:slug`, and the content tables have inconsistent
timestamp coverage — `dish_ingredients` has none at all. So no stamp
built from timestamps can work, and a content hash in the fetcher cannot
work either, because the cache-hit path returns BEFORE the detail is
fetched — the fetch the cache exists to avoid.

The only way to see a value-level change is to fetch the value. So the
fetch happens, always, and the cache reports instead of serves.

**What is proved:** `scripts/hermes/test-fetch-live-snapshot-content-version.mjs`
(22 checks). It asserts that the fetcher has no branch that serves a
cached detail, that the shape stamp is gone, that a failed journey
fetch STOPS the run, and that the content version moves on a changed
name, ingredient, source, journey beat or description — and does NOT
move on a reorder, nor on `updatedAt` alone.

---

## 1. The defect, reproduced

`apps/web/scripts/fetch-live-snapshot.mjs` is what the deploy build uses
to capture live data into the snapshot the Astro build reads.

It caches each dish's detail against the dish's `updatedAt` **plus the
SHAPE of the API's response**. The shape comes from a **probe** — one
fetch of the first dish.

**When the probe fails, the shape probe swallows the error:**

```js
async function computeShape() {
  ...
  try {
    probeDetail = await get(`/api/dishes/${encodeURIComponent(probeSlug)}`);
    return shapeOf(probeDetail);
  } catch (err) {
    log(`  WARN the shape probe for "${probeSlug}" failed: ${err.message}`);
    return cache.shape ?? null;      // <-- the PREVIOUS run's shape
  }
}
```

And then the per-dish worker serves from the cache when the cached shape
matches:

```js
if (cached && stamp && cached.stamp === stamp &&
    cached.detail && shape && cachedShape === shape) {
  details[slug] = cached.detail;     // served from CACHE
  return;
}
```

So when the API's dish-detail route is broken and the cache is warm,
**every dish is served from the previous run's cache, with no fetch, and
no error.**

### The reproduction

I ran the real fetcher against a mock API that starts healthy and then
starts returning 500 for the dish-detail route — the exact shape of the
#317 failure, where the detail query named a column the database did not
have.

```
=== RUN 1: the API is healthy ===
  exit=0
  detail fetches=4
  d1 in the snapshot: {"dish": {"slug": "d1", ...}, "dimensions": {"family": "f"}, ...}

=== RUN 2: the API is BROKEN (every detail 500s) ===
  exit=0
  detail fetches this run: 9
  [snapshot 1.6s]   WARN /api/dishes/map?limit=200: HTTP 500 for /api/dishes/map?limit=200
  [snapshot 3.1s]   WARN /api/dishes/featured: HTTP 500 for /api/dishes/featured
  [snapshot 4.7s]   WARN /api/atlas/counts: HTTP 404 for /api/atlas/counts
  [snapshot 6.2s]   WARN /api/atlas/connections: HTTP 404 for /api/atlas/connections
  [snapshot 6.3s]   WARN the shape probe for "d1" failed: HTTP 500 for /api/dishes/d1
  d1 in the snapshot: {"dish": {"slug": "d1", ...}, "dimensions": {"family": "f"}, ...}

  >>> THE BUG: the build SUCCEEDED and the snapshot still
      carries the PREVIOUS run's content.
```

**`exit=0`.** The deploy is green. The site serves the previous run's
dishes. Nothing in the pipeline objects.

---

## 2. The scope — it is wider than the dish details

Four more endpoints fail silently in the same run:

| endpoint | what it feeds | on failure |
|---|---|---|
| `/api/dishes/map?limit=200` | the atlas map | the blob is `undefined` |
| `/api/dishes/featured` | the homepage's twelve | the blob is `undefined` |
| `/api/atlas/counts` | the hero KPIs | the blob is `undefined` |
| `/api/atlas/connections` | the connection graph | the blob is `undefined` |

**And the log message lies about what happened.** It says:

```
WARN /api/dishes/map?limit=200: HTTP 500 for /api/dishes/map?limit=200
```

but for the four `blobs` it says:

```
WARN /api/${name}: ${err.message} -- keeping the previous value
```

**There is no previous value.** `blobs[name]` is simply left `undefined`.
The phrase "keeping the previous value" appears **exactly once** in the
whole file — in that log line. It is not true.

So a reader of the deploy log sees "keeping the previous value" and
concludes the site is still serving yesterday's data for those
sections. In fact those sections are served as **empty**.

---

## 3. What the fix has to preserve

The cache exists for a reason, and the reason is good. The build
directory on the VPS is **persistent**, and a full fetch costs ~46
requests and 45.8 seconds against ~32 000 requests and ~11 minutes
inside the build. The cache turns a 32 000-request build into a 46-request
one.

And the cache's correctness rule — *a dish is re-fetched only when its
`updatedAt` moved* — is the right rule for the thing it is designed for:
**a change to the DISH**. The dish's `updatedAt` moves when the dish
changes. That is exactly what the stamp tracks.

What the stamp cannot see is a change to the **API**: a new column, a
renamed field, a broken query. The shape was added to cover the first
case (a new field), and the `--no-cache` flag was added to cover the
second (a changed value in an unchanged shape).

**So the defect is precisely: the shape probe is the ONLY thing that
detects an API-level change, and it is the one thing allowed to fail
silently.**

---

## 4. The proposed fix

### 4a. The shape probe must not fall back to the cached shape

This is the root cause. Two changes, together:

**i. A failed probe must not be treated as "the shape has not
changed".**

Today `computeShape()` returns `cache.shape ?? null` on failure. The
`?? null` branch is the safe one (no shape → every cache entry misses →

everything is re-fetched). The `cache.shape` branch is the dangerous
one: it asserts "the API's shape is the same as last time" at the exact
moment we have no evidence for that.

**Proposal: on a failed probe, return `null`.** Then `shape` is null,
the worker's `shape &&` guard fails for every dish, and every dish is
re-fetched — which will then throw on the broken endpoint, and the
build **fails closed**.

That is the behaviour we want: a broken API should fail the build, not
serve stale data.

**ii. The probe must not be silently swallowed at all.**

The probe is one request. If it fails, that is a signal, and the
fetcher should say so loudly and **fail**, not warn.

**Proposal: the probe failure aborts the run** with a non-zero exit and
a message that names the endpoint and the status.

The cost: a transient blip on the probe fails the whole build. That is
acceptable — `get()` already retries 3× with backoff, so a blip that
survives 3 attempts is not a blip.

### 4b. The four blob endpoints must fail the build too

Today each is caught and logged, and the blob is left `undefined`. Two
options:

**Option A — fail closed.** Any of the four failing aborts the run.

**Option B — keep the previous value, for real.** Write the previous
snapshot's blob back, so the log message becomes true.

**I recommend Option A**, for these reasons:

- The mock is served from a JSON file. A missing blob is a **404** for
  that endpoint in the built site — the atlas map renders with no
  dishes, the homepage renders with no featured dishes, the hero KPIs
  render as zero. **That is a broken site baked with a green build**,
  which is the same class of defect as the dish pages.
- "Keeping the previous value" would mean the site shows a mixture of
  fresh and stale content, which is arguably worse than either: a
  reader sees some dishes updated and some not, with nothing saying so.

But Option B is defensible if the goal is "the deploy should not fail
because the atlas's connection graph is briefly unavailable". That is a
real operational preference, and it is yours to make.

**What I would do either way: fix the log message.** If Option A, the
message says the build is stopping. If Option B, the message must not
say "keeping the previous value" unless it actually does.

### 4c. The stamp should also cover the API's health

This is the belt-and-braces version, and it is the one that survives
the shape probe's own failure.

**Proposal: record the HTTP status of the probe in the cache's stamp.**
If the previous run's probe succeeded and this run's fails, the stamp
differs → the cache misses → everything is re-fetched → the fetch throws
→ the build fails closed.

This is a small change (one more field in the cache's stamp) and it
means the cache can never silently serve stale data after a broken API,
**even if the probe's own error handling is wrong**.

### 4d. What I would NOT change

- **The cache itself.** It is doing its job. The `updatedAt` stamp is
  the right rule for a change to the dish.
- **`--no-cache`.** It works, it is the documented escape hatch, and
  `GUSTALE_SNAPSHOT_NO_CACHE=1` is already the answer for "the API's
  values changed in a way the shape cannot see".
- **The shape stamp.** It is the right idea and it works — it is only
  its *failure path* that is wrong.

---

## 5. What the fix buys

| today | after |
|---|---|
| a broken dish-detail API → **green deploy, stale site** | → **red deploy**, the old site keeps serving |
| a broken map/featured/counts API → green deploy, **empty** sections | → red deploy |
| a log saying "keeping the previous value" when nothing was kept | the log says what happened |

The deploy already fails closed for a broken **list** endpoint — that
path was never the problem. This closes the detail path and the blob
paths.

**The blast radius is the build.** A broken API now fails the web
build. The deploy's `fetch_snapshot ... || exit 1` means the deploy
fails, and — because the API is swapped *before* the web build — the
site keeps serving the **previous** web images against the new API.
Which is the correct degraded state: the old content, not a mix.

---

## 6. The fix I would build if you approve it

In `apps/web/scripts/fetch-live-snapshot.mjs`:

1. `computeShape()` — on failure, **throw** rather than return
   `cache.shape`. One request, already retried 3×.
2. The shape stamp gains a `probeOk` flag, so a previously-successful
   probe that now fails invalidates the cache even if (1) regresses.
3. The four blob endpoints — **Option A**: any failure aborts the run
   with a message naming the endpoint. (Or Option B, if you prefer
   the deploy to survive a brief atlas outage.)
4. The `blobs` catch — the message stops claiming "keeping the
   previous value" unless it does.
5. A test that runs the fetcher against a mock that breaks the
   detail route mid-run and asserts the fetcher **exits non-zero**.
   The reproduction I wrote is that test, and it currently fails —
   which is the point.

---

## 7. Has it ever fired? NO — measured

I ran the two read-only probes. **The warm-cache staleness has never
happened in a recorded deploy.**

**Where the evidence is.** The fetcher's output does NOT go into the
VPS build log (`fetch_snapshot` runs at `build-web-live.sh:327`, and the
`build_log` file is created at line 375, after it). It goes to the SSH
session's stdout, which lands in the **GitHub Actions job log**. The
VPS's `/tmp/gustale-web-build-*.log` files contain **no** `[snapshot`
lines at all, so a grep there proves nothing — which is why I checked
the Actions logs instead.

**The scan:**

```
deploy jobs scanned : 8
snapshot lines seen : 50
WARN lines          : 0
```

Zero `WARN /api/...` lines and zero `shape probe` failures across
every deploy job whose log still carries the snapshot output. The two
older runs have no snapshot lines at all (they predate it or logged
elsewhere), so they are not evidence either way.

**What that means for the priority.** This is a **latent** risk, not a
live bug. The API has never been broken in a way that reached the
fetcher's detail path during a deploy. So:

- the fix is **preventive**, and it can follow the other PRs without
  pressure;
- but the reproduction above is real, and it is one broken API away
  from shipping stale dishes with a green deploy.

**And the log gap is itself worth fixing.** The VPS build log does not
carry the fetcher's output, so an operator reading the VPS logs cannot
see whether the snapshot was fresh or stale. That is the same class of
problem as the "keeping the previous value" message that is not true.

---

## 8. The recommendation

**Approve the fix.** It is preventive, so it is not urgent — but the
reproduction is real, and the failure is silent by construction.

Two things I would do even if the rest were deferred:

1. **Fix the log message** ("keeping the previous value"). It is wrong
   today, and a log that lies is how a real failure stays invisible.
2. **Write the probe's output into the VPS build log**, so an operator
   reading the VPS logs can see whether the snapshot was fresh.

If you want the urgency to change, the thing that would change it is a
broken API during a deploy — and the scan says there has not been one.

I would also keep the reproduction as a test: it is a gate that fails
today, and it is the thing that proves the fix works.
