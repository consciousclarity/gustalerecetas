# Gustale Web — multi-stage Dockerfile
#
# Builds ONE site. `PUBLIC_DOMAIN` selects the VARIANT of that site
# (geo|recipes) — two skins of gustale.com, not two sites. There is one
# image and one container.
#
# Both variants use the same Astro codebase; the difference is the
# post-build filter (apps/web/scripts/post-build.mjs) that drops
# variant-specific pages from the dist/ tree. See the script for the
# page mapping.
#
# Stage 1: builder
#   Builds the Astro front-end with PUBLIC_DOMAIN set so the post-build
#   filter knows which pages to drop. PUBLIC_API_BASE is set at build
#   time so the SSR fetch resolves to the production API endpoint.
#
# Stage 2: runtime
#   nginx:alpine serving the static `dist/` directory on port 4001.
#   One image is produced from this same Dockerfile and deployed to one
#   container behind Caddy: gustale-web → gustale.com.
#
# ---------- Cache structure ----------
# Same pattern as apps/api/Dockerfile: copy pnpm-lock.yaml + the four
# workspace package.json files first, install (cacheable layer whose
# key is just those 7 files), then COPY . . for the build. Combined
# with `cache-from: type=gha` in ci.yml, source-only PRs reuse the
# install layer and skip ~60-90s of `pnpm install` work.
FROM node:22.23.4-slim AS builder

WORKDIR /app

# Install pnpm globally (matches the monorepo's packageManager field)
RUN npm install -g pnpm@11

# Set CI=true so pnpm doesn't try to purge node_modules interactively
ENV CI=true

# Cache-friendly install boundary: only files that affect the dep tree.
# See apps/api/Dockerfile for the full rationale.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/db/package.json     ./packages/db/
COPY packages/ui/package.json     ./packages/ui/
COPY apps/api/package.json        ./apps/api/
COPY apps/web/package.json        ./apps/web/

RUN pnpm install --frozen-lockfile

# Build only the web app. The filter ensures we don't waste time
# rebuilding @gustale/db / @gustale/api for a web-only change.
# PUBLIC_DOMAIN picks which page subset to keep (recipes|geo).
ARG PUBLIC_DOMAIN=recipes
# The API the build reads from. ONE API, on the same registrable domain
# as the site: https://api.gustale.com.
ARG PUBLIC_API_BASE=https://api.gustale.com
ENV PUBLIC_DOMAIN=${PUBLIC_DOMAIN}
ENV PUBLIC_API_BASE=${PUBLIC_API_BASE}

# BUILD_DATA_SOURCE controls where the build gets its data.
#   mock     (default) — start an in-container mock on :8742 from the
#                        committed seed. Used by GHA, which cannot reach
#                        the VPS due to firewall rules.
#   live              — fetch from a real API at PUBLIC_API_BASE. Used
#                        when building on the VPS itself (where the API
#                        is reachable on 127.0.0.1:4000). Skips the mock
#                        and the wait-for-mock step, so the build is
#                        faster and the static pages reflect the live
#                        data (newly-published dishes, updated
#                        longDescriptions, etc.) instead of the snapshot
#                        in mock-api-data.json.
#   snapshot          — LIVE DATA, fetched ONCE, served from a file.
#
# WHY `snapshot` EXISTS
# --------------------
# `live` was measured to be the reason the production build took 27
# minutes (and 14 hours on a bad day) while CI took 2m43s for the SAME
# page count. The difference is not the data and not the CPU -- it is the
# ROUND TRIPS:
#
#   the build fetched every page's data one request at a time --
#   16,764 x GET /api/dishes/<slug> plus 16,757 x .../journey, at a
#   sustained ~48 requests/second for 13+ minutes -- while the Astro
#   build sat at 25-32% CPU on 4 vCPUs. It was I/O-bound.
#
# CI builds the identical 1,474 dishes in 2m43s because it uses the
# mock: the same endpoints, served from an inlined JSON file. So the
# build does not need the network -- it needs the DATA in the shape the
# mock already reads.
#
# `snapshot` is that: `fetch-live-snapshot.mjs` fetches the live data
# once (45.8 seconds measured, ~46 requests, cached between runs) and
# writes it in the mock's own shape. The build then runs the mock
# against it. Same code path as CI, live data, no 32,000 round trips.
#
# The snapshot file is copied in by build-web-live.sh, which fetches it
# on the build host BEFORE the docker build.
ARG BUILD_DATA_SOURCE=mock
ENV BUILD_DATA_SOURCE=${BUILD_DATA_SOURCE}

# The live snapshot, when BUILD_DATA_SOURCE=snapshot. The path is
# inside the image; the host path is chosen by the caller.
ARG BUILD_SNAPSHOT_PATH="/app/apps/web/scripts/live-snapshot.json"
ENV BUILD_SNAPSHOT_PATH=${BUILD_SNAPSHOT_PATH}

# Optional CARTO basemap key. CARTO's *vector* basemap styles still load
# without a key, so this defaults to empty and the maps work keyless.
# If CARTO extends the key requirement to vector styles (they have said
# they may), setting this build arg is all that is needed — the key is
# attached to every basemaps.cartocdn.com request at runtime by
# apps/web/src/lib/basemap.ts.
#
# This is a public, browser-side token by design (like a Mapbox public
# token) — it is not a server secret, and the value never reaches the
# API container.
ARG PUBLIC_CARTO_API_KEY=""
ENV PUBLIC_CARTO_API_KEY=${PUBLIC_CARTO_API_KEY}

# The BUILD SCOPE. Both are optional and both default to the FULL
# production build, so the production images are unaffected.
#
#   PUBLIC_BUILD_LOCALES=en     -- one locale instead of ten
#   PUBLIC_BUILD_DISH_LIMIT=50  -- the first 50 dishes instead of 1,474
#
# A full production build of the recipes site is 16,589 pages and took
# 141 minutes on 2026-11-12. That is correct for production and
# useless for a staging environment, where the point is to SEE a
# change quickly. A scoped build covers the same code paths with a
# fraction of the pages, so a staging deploy finishes in minutes.
#
# See apps/web/src/lib/buildScope.ts for the rules.
ARG PUBLIC_BUILD_LOCALES=""
ARG PUBLIC_BUILD_DISH_LIMIT=""
ENV PUBLIC_BUILD_LOCALES=${PUBLIC_BUILD_LOCALES} \
    PUBLIC_BUILD_DISH_LIMIT=${PUBLIC_BUILD_DISH_LIMIT}

# The commit this image is built from.
#
# The image has to be able to PROVE its own provenance. On 2026-11-17 a
# staging deploy shipped an image built from a DIFFERENT commit than
# the one its tag named, and every check passed, because nothing in the
# image recorded which commit it came from. This ARG writes that commit
# into the built site, so a deploy can read it back out of the image
# and compare it with the commit it meant to deploy.
#
# It is deliberately a plain file in dist: the deploy script reads it
# out of the final nginx image, so it has to survive the COPY into
# /usr/share/nginx/html.
ARG BUILD_SHA="unknown"
ENV BUILD_SHA=${BUILD_SHA}

# The build date -- the COMMIT DATE of the commit being built.
#
# It is written into the sitemaps' <lastmod>, so it says when the
# CONTENT last changed, not when the image was assembled. The two
# differ, and the difference matters: the rebuild timer rebuilds the
# same commit repeatedly, and a wall-clock lastmod would tell a search
# engine that every page changed every time the timer fired.
#
# The build container has no git, so the date cannot be worked out
# there. It arrives from whoever ran the build (build-web-live.sh, and
# the CI workflow), which does have git.
#
# The sitemap generator REFUSES to write a sitemap without it, rather
# than falling back to today's date or to a hardcoded one -- both would
# be a claim about the content that is not true.
ARG BUILD_DATE="unknown"
ENV BUILD_DATE=${BUILD_DATE}

# Now copy the rest of the source. This layer's cache key is the full
# monorepo tree, so it (and everything below) invalidates on every commit.
COPY . .

# Clean the web app's previous build + Astro cache before building.
# This guards against stale `.astro/` cache producing a partial dist
# (we saw a CI run ship only 1 dish due to this). The post-build
# script also has a floor check, but a clean rebuild is cheaper than
# failing and re-running the whole pipeline.
RUN rm -rf /app/apps/web/dist /app/apps/web/.astro

# ADR-003 — fetch the self-hosted Noto faces.
#
# The @font-face rules are committed (apps/web/src/styles/noto.css) but
# the woff2 files are not: the CJK faces alone are tens of megabytes,
# and committing them to a public repository would be indefensible.
#
# The Google Fonts CSS API serves each family already split into
# unicode-range subsets, so this is the "subset per locale" the ADR
# asks for — a Latin page never pulls the CJK files.
#
# The fetch is cached in the layer: it only runs again when the script
# changes.
RUN node scripts/fetch_noto_fonts.mjs

# NOTE: The API health check (wait-for-api.mjs) runs inside this RUN
# against a local mock API on port 8742. We start the mock in the
# background, wait for it to become reachable, run the Astro build,
# and always clean up the mock process — even if the build fails.
# See apps/web/scripts/mock-api.mjs for the mock implementation.
#
# Why: GHA runner IPs are blocked by the VPS firewall, so the runner
# cannot reach the production API at api.gustale.com. The mock
# serves the same data shapes from the inlined 31-dish seed, making
# CI fully self-contained. No upstream API = no CI dependency.
#
# The PUBLIC_API_BASE=http://127.0.0.1:8742 prefix overrides the ENV
# for the build command only; the ARG and ENV defaults remain
# unchanged, so the production runtime image has no trace of the
# mock URL.

# Build step. Branches on BUILD_DATA_SOURCE:
#   mock     → start an in-container mock on :8742 from the committed
#               seed, wait for it, build
#   snapshot → the SAME mock, but serving the live snapshot that was
#               copied in at /build/live-snapshot.json. Same code path as
#               `mock`; only the data differs.
#   live     → trust PUBLIC_API_BASE (the caller chose it; must be
#               reachable on the build host), wait for its /health, check
#               the DATA endpoints it depends on, build
# In all cases the same pnpm build:recipes / build:geo script runs.
#
# `live` is kept for a one-off emergency build, but it is SLOW: it makes
# ~32,000 per-page API calls. `snapshot` is the normal path on the VPS.
#
# WHY `live` NEEDS A DATA CHECK AND THE OTHER TWO DO NOT
# ----------------------------------------------------
# `wait-for-api.mjs` polls only /health -- a LIVENESS check. The API
# process can be up and answering while a DATA endpoint 500s.
#
# Under `mock` and `snapshot` that does not matter much: the build
# talks to the in-container mock, and PR #333 made the snapshot fetcher
# FAIL CLOSED, so a broken API aborts the fetch and the build never
# starts.
#
# Under `live` the build talks to the REAL API, and several pages
# SOFT-FAIL a broken endpoint: `sources/[id].astro` returns `[]` from
# its getStaticPaths (so the build bakes ZERO source pages -- 240 on
# the live site), and the source index, the place index and the recipe
# hub each render a degraded page. So a `live` build against a
# half-broken API produces a site with whole sections MISSING, and a
# green build.
#
# So `live` gets the same fail-closed guard, one step earlier:
# `check-live-data-sources.mjs` checks every endpoint the build depends
# on, and the build does not start if one of them is broken.
#
# The snapshot arrives through the build CONTEXT: the caller writes it to
# apps/web/scripts/live-snapshot.json before the docker build, and the
# `COPY . .` above brings it in. A placeholder is committed so the file
# always exists -- without it the COPY would fail for the `mock` builds.
RUN if [ "$BUILD_DATA_SOURCE" = "live" ]; then \
      node apps/web/scripts/wait-for-api.mjs "$PUBLIC_API_BASE" && \
      node apps/web/scripts/check-live-data-sources.mjs "$PUBLIC_API_BASE" && \
      if [ "$PUBLIC_DOMAIN" = "geo" ]; then \
        pnpm --filter @gustale/web run build:geo; \
      else \
        pnpm --filter @gustale/web run build:recipes; \
      fi; \
    else \
      if [ "$BUILD_DATA_SOURCE" = "snapshot" ]; then \
        SNAPSHOT_FILE="$BUILD_SNAPSHOT_PATH" node apps/web/scripts/mock-api.mjs --port 8742 & \
      else \
        node apps/web/scripts/mock-api.mjs --port 8742 & \
      fi; \
      MOCK_PID=$!; \
      trap 'kill $MOCK_PID 2>/dev/null || true; wait $MOCK_PID 2>/dev/null || true' EXIT; \
      node apps/web/scripts/wait-for-api.mjs http://127.0.0.1:8742; \
      \
      # THE MOCK MUST STILL BE ALIVE AFTER THE WAIT. \
      # \
      # `wait-for-api.mjs` polls /health and exits 0 on the FIRST 200. \
      # It cannot tell WHOSE mock answered. So if the container's own \
      # mock died -- EADDRINUSE, because something else already had \
      # :8742 -- the wait would still succeed against that other \
      # listener, and the build would bake whatever that listener \
      # served. \
      # \
      # That is not hypothetical: a stray host mock on :8742 plus \
      # `docker build --network host` meant the container's mock could \
      # not bind, the wait got its 200 from the HOST's mock, and Astro \
      # baked the committed capture (1,463 dishes) instead of the live \
      # snapshot (1,435). A green build, the wrong data. \
      # \
      # So the mock's own process is checked: if it exited, the build \
      # ABORTS, loudly, rather than building against a listener it \
      # does not own. \
      if ! kill -0 "$MOCK_PID" 2>/dev/null; then \
        echo "ERROR: the mock API on port 8742 EXITED during the build."; \
        echo "ERROR: wait-for-api.mjs answered 200 from SOMETHING ELSE --"; \
        echo "ERROR: another listener on :8742 (a stray mock, or a host" \
        echo "ERROR: process visible to a --network host build) took the"; \
        echo "ERROR: port, so this build would bake that listener's data"; \
        echo "ERROR: instead of $BUILD_DATA_SOURCE's. Nothing was built."; \
        exit 1; \
      fi; \
      if [ "$PUBLIC_DOMAIN" = "geo" ]; then \
        PUBLIC_API_BASE=http://127.0.0.1:8742 BUILD_DATA_SOURCE="$BUILD_DATA_SOURCE" \
          BUILD_SNAPSHOT_PATH="$BUILD_SNAPSHOT_PATH" \
          pnpm --filter @gustale/web run build:geo; \
      else \
        PUBLIC_API_BASE=http://127.0.0.1:8742 BUILD_DATA_SOURCE="$BUILD_DATA_SOURCE" \
          BUILD_SNAPSHOT_PATH="$BUILD_SNAPSHOT_PATH" \
          pnpm --filter @gustale/web run build:recipes; \
      fi; \
    fi

# Record the commit in the built site.
#
# This runs AFTER the astro build, so it writes into the final dist,
# and it is a separate layer so it does not invalidate the build layer
# when only the SHA changes.
#
# The file lands in /usr/share/nginx/html/.build-sha in the runtime
# image (the whole dist is COPYed there). The deploy script reads it
# back out of the image and compares it with the commit it meant to
# deploy -- which is the only way to catch an image whose tag names
# one commit and whose content is another.
RUN printf '%s' "$BUILD_SHA" > /app/apps/web/dist/.build-sha

# ---------- Stage 2: runtime ----------
FROM nginx:1.27-alpine

# Drop the default nginx config; ship our own that:
#   - listens on 4001 (matches the Caddy upstream; non-privileged port)
#   - serves /_astro/* with a 1-year cache (hashed filenames = content-addressed)
#   - serves everything else with no-cache (HTML, CSS, JS, etc.)
#   - falls back to /index.html for unknown routes (Astro static routing)
#   - gzip on text-ish content
#
# THE CONFIG COMES FROM THE BUILDER, NOT FROM THE BUILD CONTEXT.
#
# This is the one line that decides whether the redirects work in
# production.
#
# The redirect rules in nginx.conf are GENERATED from
# apps/web/src/lib/redirects.ts and apps/web/src/lib/dish-redirects.ts
# by generate-redirect-rules.mjs, which the build runs with --write. So
# the file the builder holds is the CORRECT one -- it is the map,
# compiled.
#
# Copying `apps/web/nginx.conf` from the build context instead would
# copy the COMMITTED file -- the one written before the map was
# changed. The builder's rewrite would then be discarded, and
# production would serve whatever the last committed config said.
#
# That failure is invisible when it happens:
#
#   - the builder rewrites the file, so the build's own --check (run
#     by validate-build.mjs) sees a config that MATCHES the map and
#     passes;
#   - the image builds, the deploy succeeds, the health check passes;
#   - and the retired slug 404s, because the rule that would have
#     redirected it was never in the shipped config.
#
# The rule that redirects a retired dish slug is the entire point of
# this mechanism, so it cannot be allowed to depend on a human
# remembering to commit a generated file.
RUN rm -f /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/nginx.conf /etc/nginx/conf.d/gustale-web.conf

# Astro's build output. We COPY as root (the default for COPY) and keep
# the container running as root. The official nginx:alpine image also
# runs as root; switching to `USER nginx` here breaks because nginx
# cannot bind a non-privileged port without CAP_NET_BIND_SERVICE, and
# cannot reload config from /etc/nginx (which would need to be chowned).
# For a single-process container behind Caddy, root-in-container is the
# pragmatic choice. The host-level security boundary is Caddy + the VPS
# firewall, not the in-container uid.
COPY --from=builder /app/apps/web/dist/ /usr/share/nginx/html/

EXPOSE 4001

# Healthcheck: nginx serves a 200 on / for the index page
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O- http://127.0.0.1:4001/ >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
