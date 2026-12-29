#!/usr/bin/env bash
# scripts/hermes/build-web-live.sh
#
# Build the Gustale web images on the VPS using LIVE data from the local
# API (127.0.0.1:4000), then optionally push to ghcr.io under a
# :live-data-<short-sha> tag so the deploy job can pull the live-data
# images and start the web containers from them.
#
# Why this exists: GHA cannot reach the VPS API through the firewall,
# so the GHA build uses an in-container mock (apps/web/scripts/mock-api.mjs).
# The static pages then bake the mock data, which is stale the moment
# any content changes via the API. This script does the build on the
# VPS itself, where 127.0.0.1:4000 is reachable, so the static pages
# reflect the live data.
#
# Usage (on the VPS):
#   ./scripts/hermes/build-web-live.sh <git-sha>
#
# Args:
#   <git-sha>  Required. The commit SHA to tag the images with. The deploy
#              job should pull gustale-web-geo:live-data-<short-sha>.
#
# Required env:
#   GITHUB_TOKEN     PAT or workflow token with packages:write on this repo.
#                    Only required if GUSTALE_NO_PUSH is NOT set to 1.
#   GITHUB_REPOSITORY  Default: consciousclarity/gustalerecetas
#   GITHUB_ACTOR       Default: $USER
#   GUSTALE_NO_PUSH     Set to 1 to skip the docker push. The image is still
#                       tagged with the ghcr.io/...:live-data-<short-sha>
#                       tag, but it lives only in the local docker cache.
#                       The rebuild timer (gustale-rebuild-web.timer) sets
#                       this because the local-only image is fine for the
#                       subsequent `docker run` that the timer does right
#                       after the build.
#
# Output (stdout, line-prefixed with "TAG=" for easy parsing by the deploy):
#   TAG=live-data-<short-sha>
#   IMAGE_GEO=ghcr.io/consciousclarity/gustalerecetas/gustale-web-geo:live-data-<short-sha>
# Also writes the lines to /tmp/gustale-web-live-tag.env for the deploy script.
#
# ONE IMAGE
# ---------
# This used to build TWO images -- a `recipes` variant and a `geo`
# variant -- because the site was two properties on two hosts. The
# recipes variant went with the recipes host; there is one site and one
# image.
#
# The geo variant is the one that is kept. It is the variant with the
# map and the terracotta hero, and it is the variant the site has
# always been served as.
#
# Notes:
#   - The script does NOT restart the running containers. The deploy
#     job (in .github/workflows/ci.yml) is responsible for pulling the
#     image and starting the container.
#   - The GHA-built :latest image is left untouched on ghcr. The
#     deploy job pulls by tag (live-data-<short-sha>), not by :latest.
#   - The build needs --network host so the build container can reach
#     127.0.0.1:4000 on the host. Without it, the build fails with
#     "API at http://127.0.0.1:4000/health not reachable after 60s".
#     That is needed for BUILD_DATA_SOURCE=live ONLY: for snapshot and
#     mock the build never talks to the host, and the host network
#     only exposes the container's :8742 to whatever is already on the
#     host's :8742 -- which is how a snapshot build once baked the
#     committed capture instead of the live snapshot. See build_one.

set -euo pipefail

if [ $# -ne 1 ]; then
  echo "Usage: $0 <git-sha>" >&2
  exit 2
fi

SHA="$1"
SHORT_SHA="$(echo "$SHA" | cut -c1-7)"

# The BUILD DATE -- the commit date of the commit being built.
#
# It becomes the sitemaps' <lastmod>, so it must say when the CONTENT
# last changed. The commit date is that truth; the wall clock is not
# (the rebuild timer rebuilds the same commit over and over, and a
# wall-clock lastmod would claim every page changed every time).
#
# It is the COMMITTER date, not the author date: the committer date is
# when the change landed, and it is what `git log --date=short` prints.
#
# The date is taken for the SPECIFIC SHA being built, not for HEAD.
# Those differ when the build is running against a checkout that has
# moved on, and the date must describe the content in the image.
#
# THE CALLER MAY SUPPLY IT. The date is read from git only when it was
# not given, because the SHA being built is sometimes not in this
# checkout -- CI builds a SHA it fetched, and a test builds a SHA that
# does not exist at all. Where that happens the caller knows the date
# and passes it in (GUSTALE_BUILD_DATE), and the sitemap generator
# still refuses to write a sitemap without one, so a missing date is
# still a build failure rather than a guess.
BUILD_DATE="${GUSTALE_BUILD_DATE:-}"
if [ -z "$BUILD_DATE" ]; then
  BUILD_DATE="$(git log -1 --date=short --format=%cd "$SHA" 2>/dev/null || true)"
fi
if ! printf '%s' "$BUILD_DATE" | grep -qE '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'; then
  echo "ERROR: could not read the commit date of $SHA (got '${BUILD_DATE:-}')." >&2
  echo "       The sitemaps' lastmod is generated from this date, and the" >&2
  echo "       generator refuses to guess one. Either $SHA is not in this" >&2
  echo "       checkout, or it must be supplied as GUSTALE_BUILD_DATE=YYYY-MM-DD." >&2
  exit 1
fi

REPO="${GITHUB_REPOSITORY:-consciousclarity/gustalerecetas}"
GITHUB_ACTOR="${GITHUB_ACTOR:-${USER:-hermes}}"
# THE TAG NAMES THE BUILD.
#
# There were once TWO web images, built from the same commit but as
# DIFFERENT builds: PUBLIC_DOMAIN=recipes and PUBLIC_DOMAIN=geo
# produced different static output (different sitemaps, different URLs).
# They used to share one tag, `live-data-<short-sha>`, which was wrong
# twice over:
#
#   1. It made the two images indistinguishable — the verify step could
#      not tell them apart, and neither could an operator.
#   2. It let a stale build-cache layer masquerade as the new one. On
#      2026-11-02 the recipes image carried a sitemap generated 13
#      minutes before the geo one, from a build that predated the fix.
#      Both containers reported the SAME tag and were "healthy", while
#      the two hosts served 1,531 and 1,643 sitemap URLs.
#
# So each build got its own tag, suffixed with the variant:
#   live-data-<short-sha>-recipes
#   live-data-<short-sha>-geo
#
# There is ONE image now, and it keeps the `-geo` suffix. The suffix is
# kept rather than dropped because the deploy verifies the tag against
# `live-data-<short-sha>-*`, and because a tag that changes shape is a
# tag every consumer has to be taught about again.
#
# TAG is the shared base; build_one appends the variant's suffix. TAG
# itself must be set here: the deploy checks it against
# live-data-<short-sha>, and `set -u` aborts on the first use if it is
# missing (which is how the 2026-11-04 deploy of cb12bfa failed).
TAG="live-data-${SHORT_SHA}"
REGISTRY="ghcr.io/${REPO}"
# The tag file is a per-run artefact. A fixed /tmp path collides between
# concurrent runs, and a leftover file owned by another user makes the
# final rm fail - which under `set -e` aborts the caller BEFORE its deploy
# step, even though the images built fine (seen 2026-10-26 during GUS-227).
#
# The caller may pass an explicit path (rebuild-web-live.sh does, so it can
# clean it up via a trap); standalone runs get their own mktemp file.
if [ -n "${GUSTALE_WEB_LIVE_TAG_FILE:-}" ]; then
  TAG_FILE="$GUSTALE_WEB_LIVE_TAG_FILE"
else
  TAG_FILE="$(mktemp /tmp/gustale-web-live-tag.XXXXXX.env)"
  trap 'rm -f "$TAG_FILE"' EXIT
fi

# -------------------------------------------------------------------------
# WRITE THE TAG FILE BEFORE THE BUILDS, NOT AFTER.
#
# THE 2026-11-13 FAILURE, AND WHY THE ORDER MATTERS
# ---------------------------------------------------
# The tag file used to be written AFTER both builds succeeded. The geo
# build failed, so the script died before writing it, and the caller's
# `source "$TAG_FILE"` read a ZERO-BYTE file.
#
# An empty file sources successfully and exports NOTHING. The caller's
# next line was:
#
#     : "${IMAGE_GEO:?build-web-live.sh did not write IMAGE_GEO}"
#
# and THAT is the trap. A `:?` parameter expansion is NOT a command:
#
#   * the ERR trap does not fire on it,
#   * the failure does not set a non-zero exit status,
#   * the script CONTINUES and exits 0.
#
# So the deploy wrote exactly one line to its log --
#
#     DEPLOY_EXIT_CODE=0
#
# -- for a deploy that had swapped the API and then died, leaving the
# web containers on the PREVIOUS SHA. The log said success. The site
# was half-deployed. Verified: run 43429059289, log 19 bytes.
#
# Two fixes, both needed:
#
#   1. Write the tag file BEFORE the builds. The tags are computed from
#      the SHA and are known up front, so there is no reason to wait for
#      the build to advertise them. A failed build then leaves a VALID
#      tag file, and the caller's `source` gets what it expects.
#
#   2. The caller's assertion must be a REAL command, not a `:?`
#      expansion. That is the caller's half of the fix -- see
#      scripts/hermes/rebuild-web-live.sh and the ci.yml deploy step.
#
# This function writes the file. It is called before the builds, and
# again after them (so the file's mtime reflects the build).
# -------------------------------------------------------------------------
write_tag_file() {
  rm -f "$TAG_FILE"
  cat >"$TAG_FILE" <<EOF
TAG=$TAG
TAG_GEO=$TAG-geo
IMAGE_GEO=$REGISTRY/gustale-web-geo:$TAG-geo
EOF
  # Make the file world-readable so the deploy script (running as root)
  # can `source` it even if the file was originally written by hermes
  # (the rebuild user).
  chmod 0644 "$TAG_FILE"
}

# Write it NOW, before anything can fail.
write_tag_file
NO_PUSH="${GUSTALE_NO_PUSH:-0}"

if [ "$NO_PUSH" != "1" ] && [ -z "${GITHUB_TOKEN:-}" ]; then
  echo "ERROR: GITHUB_TOKEN must be set (for docker login to ghcr.io). Or set GUSTALE_NO_PUSH=1 to skip the push and use the image locally only." >&2
  exit 1
fi

# The Dockerfile expects the build context to be the monorepo root.
# CWD must be the repo checkout with the requested SHA checked out.
# Caller (the deploy job) ensures this.
if [ ! -d apps/web ]; then
  echo "ERROR: cwd $(pwd) does not look like the gustale monorepo root (no apps/web)" >&2
  exit 1
fi

echo "=== Hermes VPS web build (live data) ==="
echo "  repo:    $REPO"
echo "  sha:     $SHA"
echo "  tag:     $TAG"
echo "  context: $(pwd)"
echo "  push:    $([ "$NO_PUSH" = "1" ] && echo "skipped (GUSTALE_NO_PUSH=1)" || echo "to ghcr")"

# Verify the API is reachable and the build will hit it.
echo ""
echo "--- API health check ---"
curl -fsS http://127.0.0.1:4000/health | head -c 200
echo ""

# Login to ghcr (only if we're going to push)
if [ "$NO_PUSH" != "1" ]; then
  echo ""
  echo "--- docker login to ghcr.io ---"
  echo "$GITHUB_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
fi

# ── the live snapshot ───────────────────────────────────────────────────────
#
# WHY A SNAPSHOT AND NOT `BUILD_DATA_SOURCE=live`
# -------------------------------------------------
# `live` points the Astro build straight at the running API, and the build
# then fetches EVERY page's data one request at a time. Measured on the
# 2026-11-16 build: 16,764 x GET /api/dishes/<slug> plus 16,757 x
# .../journey, at a sustained ~48 requests/second for 13+ minutes, while
# the Astro build sat at 25-32% CPU on 4 vCPUs. It was I/O-bound, not
# CPU-bound -- which is why the production build took 27 minutes (and 14
# hours on a contended day) while CI took 2m43s for the IDENTICAL page
# count.
#
# CI is fast only because it uses the mock: the same endpoints, served
# from an inlined JSON file. So the build does not need the network -- it
# needs the DATA in the shape the mock already reads.
#
# So: fetch the live data ONCE, into that shape, and serve it from the
# mock inside the build. Measured: 45.8 seconds and ~46 requests, versus
# ~32,000 requests and ~11 minutes inside the build.
#
# The snapshot is written into the build CONTEXT, so `COPY . .` carries it
# into the image.
SNAPSHOT_REL="apps/web/scripts/live-snapshot.json"
SNAPSHOT_PLACEHOLDER_REL="apps/web/scripts/live-snapshot.placeholder.json"
SNAPSHOT_CACHE_REL="apps/web/scripts/.live-snapshot-cache.json"

fetch_snapshot() {
  local api_base="${1:-http://127.0.0.1:4000}"
  echo ""
  echo "--- fetching the live snapshot from $api_base ---"
  # The fetch writes over the placeholder. The placeholder is committed
  # so the build CONTEXT always has a file at that path (the Dockerfile
  # does `COPY . .`), and the real snapshot is gitignored because it is
  # 7 MB of live data that changes on every build.
  if [ ! -f "$SNAPSHOT_REL" ] && [ -f "$SNAPSHOT_PLACEHOLDER_REL" ]; then
    cp "$SNAPSHOT_PLACEHOLDER_REL" "$SNAPSHOT_REL"
  fi
  # The fetcher is a plain node script; it needs no install because it
  # uses only node built-ins (fetch, fs).
  #
  # GUSTALE_SNAPSHOT_NO_CACHE=1 re-fetches every dish, ignoring the
  # snapshot cache. The cache's stamp is the dish's `updatedAt` plus the
  # SHAPE of the API's response, and neither can see a VALUE-level
  # change. So when the API's values change in a way the shape cannot
  # see -- the 2026-11-22 case being the dish-DETAIL route dropping an
  # UNLISTED placeholder family -- the build MUST be told, or the
  # persistent cache on the VPS keeps serving the stale values across
  # every rebuild and the fix never reaches the site.
  local snapshot_cache_args=()
  if [ "${GUSTALE_SNAPSHOT_NO_CACHE:-0}" = "1" ]; then
    echo "  GUSTALE_SNAPSHOT_NO_CACHE=1 -- re-fetching every dish"
    snapshot_cache_args=(--no-cache)
  fi
  # The fetcher's output is TEED TO A FILE, not just the console.
  #
  # WHY: the fetcher's output used to go to the SSH session's stdout and
  # nowhere else. The per-run VPS build log (`/tmp/gustale-web-build-*.log`)
  # is created AFTER this fetch, so the log an operator reads on the VPS
  # carried NO trace of the snapshot at all -- and the fetcher's
  # warnings (a failed shape probe, a failed blob) were invisible there.
  # They were only in the GitHub Actions job log, which is not where
  # anyone looks when the site is serving stale content.
  #
  # So the output is captured here and a ONE-LINE SUMMARY is written
  # next to it, so an operator can tell at a glance whether the
  # snapshot was fresh and how many dishes it carries.
  #
  # The summary is ALSO written to a per-run file beside the build logs,
  # so an operator finds it with the same glob they already use:
  #   /tmp/gustale-web-build-*.log
  # The build log for the DOMAIN is created later (inside build_one), so
  # the summary cannot go into it directly -- but it CAN go into a file
  # with the same name pattern, and that is where a reader looks.
  local snapshot_log
  snapshot_log="$(mktemp "${TMPDIR:-/tmp}/gustale-web-build-snapshot-XXXXXX.log")"
  if ! node apps/web/scripts/fetch-live-snapshot.mjs \
        --api "$api_base" \
        --out "$SNAPSHOT_REL" \
        --cache "$SNAPSHOT_CACHE_REL" \
        "${snapshot_cache_args[@]+"${snapshot_cache_args[@]}"}" \
        --concurrency "${GUSTALE_SNAPSHOT_CONCURRENCY:-24}" 2>&1 | tee "$snapshot_log"; then
    echo "ERROR: the live snapshot could not be fetched -- the build would fall back to the committed CI capture, which is STALE"
    echo "       the fetcher's output: $snapshot_log"
    return 1
  fi
  # THE SUMMARY: one line, in the per-run log, saying what the snapshot
  # holds and whether the fetcher warned about anything.
  #
  # The snapshot's own `generatedFrom` field carries the dish count and
  # the capture time, so the summary quotes the snapshot's own record of
  # itself rather than re-deriving it.
  #
  # HOW IT IS READ, AND WHY NOT WITH `sed`
  # ------------------------------------------
  # The snapshot is ONE line of JSON several megabytes long, and the
  # field is near its FRONT: `generatedFrom` is the first key the
  # fetcher writes (see fetch-live-snapshot.mjs). So the value is read
  # from a bounded PREFIX of the file -- the first few kilobytes -- and
  # never from the whole thing.
  #
  # The old expression was `sed -n 's/.*"generatedFrom":"\\([^"]*\\)".*/\1/p'`,
  # which failed on every build with
  #
  #     sed: -e expression #1, char 40: invalid reference \1 on `s' command's RHS
  #
  # Two things were wrong with it. Inside single quotes, `\\(` is a
  # LITERAL backslash followed by `(` -- not a capture group -- so the
  # group was never opened and `\1` had nothing to refer to. And the
  # leading `.*` is a GREEDY match over the whole line, which on a
  # multi-megabyte single line is the slowest way to find a key that
  # sits at the front.
  #
  # The fix below greps a bounded prefix with a NON-GREEDY pattern and
  # cuts the value out of it. `grep -m1` stops at the first match, so it
  # never walks the file.
  snapshot_generated_from() {
    local head_bytes="${1:-8192}"
    local value=""
    value=$(head -c "$head_bytes" "$SNAPSHOT_REL" 2>/dev/null \
      | grep -o -m1 '"generatedFrom"[[:space:]]*:[[:space:]]*"[^"]*"' \
      | head -1 \
      | sed 's/.*:[[:space:]]*"//; s/"$//') || true
    # If the field was not in the prefix -- a future writer that puts it
    # later in the object -- fall back to the whole file, still with a
    # non-greedy pattern and still stopping at the first match.
    if [ -z "$value" ]; then
      value=$(grep -o -m1 '"generatedFrom"[[:space:]]*:[[:space:]]*"[^"]*"' "$SNAPSHOT_REL" 2>/dev/null \
        | head -1 \
        | sed 's/.*:[[:space:]]*"//; s/"$//') || true
    fi
    printf '%s' "$value"
  }
  {
    printf 'snapshot: %s bytes | %s | captured %s' \
      "$(wc -c < "$SNAPSHOT_REL" | tr -d ' ')" \
      "$(snapshot_generated_from 8192)" \
      "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    if grep -q 'WARN' "$snapshot_log"; then
      printf ' -- THE FETCHER WARNED: %s warning(s), see %s' \
        "$(grep -c 'WARN' "$snapshot_log")" "$snapshot_log"
    fi
    printf '\n'
  } | tee -a "$snapshot_log"
  echo "  snapshot: $(wc -c < "$SNAPSHOT_REL") bytes"
  echo "  snapshot log: $snapshot_log"
}

# The data source for this build. `snapshot` is the default; `live` is the
# old slow path and `mock` is the committed CI capture.
#
# THIS IS SET BEFORE THE SNAPSHOT IS FETCHED, because the fetch only
# happens for `snapshot`.
DATA_SOURCE="${GUSTALE_BUILD_DATA_SOURCE:-snapshot}"

# The snapshot is fetched ONCE, before both builds, so the two images are
# built from the SAME data. (Fetching per image would double the cost
# and could produce two images with different content.)
#
# `GUSTALE_SKIP_SNAPSHOT=1` skips the fetch entirely and uses whatever
# snapshot file is already in the build context. That is what the
# tag-file test does -- it stubs docker and curl but has no API on
# :4000, so an unconditional fetch would abort the script before a
# single image was built.
if [ "$DATA_SOURCE" = "snapshot" ] && [ "${GUSTALE_SKIP_SNAPSHOT:-0}" != "1" ]; then
  fetch_snapshot "${GUSTALE_SNAPSHOT_API_BASE:-http://127.0.0.1:4000}" || exit 1
fi

# Build both web variants.
#
# The data source is `snapshot` by default: the in-container mock serving
# the live snapshot fetched above. That is the same code path CI uses,
# with live data. `live` (fetch straight from the API during the build)
# is kept for a one-off emergency build and is much slower.
#
# PUBLIC_DOMAIN picks the variant.
#
# --network host is required so the build container can reach
# 127.0.0.1:4000 on the host (default bridge network would route
# 127.0.0.1 to the container's own loopback, not the host's) -- and
# ONLY for BUILD_DATA_SOURCE=live, which is the only mode that talks
# to the host's API at all. The snapshot fetch happens on the HOST,
# before the build, so it needs no container networking.
#
# For snapshot and mock the build reaches nothing on the host, so the
# host network buys them nothing and costs them the container's :8742
# -- the port a stray host mock can already hold. See build_one.
build_one() {
  local domain="$1"
  local img_name="$2"
  # The per-build tag: the shared TAG plus THIS build's suffix (the third
  # argument). It must match what the tag file below advertises
  # ($TAG-recipes / $TAG-geo), or the deploy looks for an image that was
  # never built.
  local suffix="${3:?build_one needs a tag suffix}"
  local tag="${TAG}-${suffix}"
  local img="${REGISTRY}/${img_name}:${tag}"
  echo ""
  echo "--- building $img (PUBLIC_DOMAIN=$domain, BUILD_DATA_SOURCE=$DATA_SOURCE) ---"
  # Honour a caller-controlled no-cache toggle. The default is to use
  # buildx cache (fast), but a manual --force / GUSTALE_BUILD_NO_CACHE=1
  # forces a clean rebuild so fresh API data is reflected on the next
  # deploy. The earlier bug here was that buildx layer-cache hit on the
  # COPY-fetch-Dockerfile steps and re-baked the OLD data even when the
  # API had changed (2026-10-17).
  local -a cache_args=()
  if [ "${GUSTALE_BUILD_NO_CACHE:-0}" = "1" ]; then
    cache_args=(--no-cache --pull)
  fi
  # THE FULL LOG IS KEPT.
  #
  # The build used to be piped through `| tail -10`, which discarded
  # EVERYTHING the Astro build prints -- including the per-page timings.
  # That is why the 2026-11-14 14-hour build could not be diagnosed from
  # the retained logs: the instrumentation needed to answer "where did the
  # time go" was destroyed by the very script that produced it.
  #
  # The full output now goes to a per-run log; the console still shows
  # the tail, but the log keeps everything.
  local build_log
  build_log="$(mktemp "${TMPDIR:-/tmp}/gustale-web-build-${domain}-XXXXXX.log")"
  echo "  the full build log: $build_log"
  #
  # PIPESTATUS[0] is the docker build's exit code; `tail` is the LAST
  # command in the pipe, so $? would be tail's. A pipeline's exit status
  # is the LAST command's -- so the build's status must be captured from
  # PIPESTATUS, or a failed build would look like a success.
  #
  # AND `set -e` MUST BE DISABLED AROUND THE PIPELINE. The script runs
  # with `set -euo pipefail`, and with pipefail a pipeline whose FIRST
  # command fails aborts the script AT THE PIPELINE -- before PIPESTATUS
  # can be read. Without this, a failed build would abort the script
  # with no explanation and no log tail.
  #
  # Proven by scripts/test-parallel-build-wait.sh (case 4).
  # THE NETWORK, AND WHY IT DEPENDS ON THE DATA SOURCE.
  #
  # `--network host` makes the build container share the HOST's network
  # namespace, so a port bound inside the container is also bound on
  # the host. That is what lets the container reach the host's API on
  # 127.0.0.1:4000 -- the default bridge network routes 127.0.0.1 to
  # the CONTAINER's own loopback, not the host's.
  #
  # It is needed for BUILD_DATA_SOURCE=live, and ONLY for it.
  #
  # For `snapshot` and `mock` the build does not talk to the host at
  # all: the snapshot arrives through the build CONTEXT, and the mock
  # runs INSIDE the container. So the host network buys those two
  # nothing -- and it costs them something real:
  #
  #   * the container's mock binds :8742, which under --network host
  #     is ALSO the host's :8742. A stray host mock there makes the
  #     container's mock fail with EADDRINUSE, and the build then
  #     bakes the STRAY mock's data -- the committed capture (1,463
  #     dishes) instead of the live snapshot (1,435). A green build
  #     with the wrong data, which is the worst kind.
  #   * every container port is the host's, so a second concurrent
  #     build collides with the first.
  #
  # The default bridge network isolates the container's :8742 from the
  # host's completely: they are different namespaces, so nothing on
  # the host can be listening on the container's port and nothing the
  # container binds can be reached from the host.
  local -a network_args=()
  if [ "$DATA_SOURCE" = "live" ]; then
    network_args=(--network host)
  fi
  set +e
  docker build \
    "${cache_args[@]}" \
    "${network_args[@]}" \
    --build-arg PUBLIC_DOMAIN="$domain" \
    --build-arg BUILD_DATA_SOURCE="$DATA_SOURCE" \
    --build-arg PUBLIC_API_BASE=http://127.0.0.1:4000 \
    --build-arg BUILD_SHA="$SHA" \
    --build-arg BUILD_DATE="$BUILD_DATE" \
    -f apps/web/Dockerfile \
    -t "$img" \
    . 2>&1 | tee "$build_log" | tail -10
  local build_rc="${PIPESTATUS[0]}"
  set -e
  if [ "$build_rc" != "0" ]; then
    # THE STEP'S OWN OUTPUT, NOT THE END OF THE FILE. Docker closes a failed
    # build by printing the RUN command out of the Dockerfile. Ours is longer
    # than 40 lines, so `tail -40` showed only that, and never the error
    # (run 52463370563, 2026-12-29). What the build itself printed is on the
    # lines that begin with the step's number: "#27 81.4 text".
    echo "ERROR: the $domain build FAILED (rc=$build_rc). The last 60 lines the build printed ($build_log):"
    grep -E '^#[0-9]+ ' "$build_log" | tail -60 || true
    echo "--- the last 5 lines of the log ---"
    tail -5 "$build_log"
    return "$build_rc"
  fi

  # ─── THE IMAGE MUST PROVE ITS OWN PROVENANCE ──────────────────────────
  #
  # THE TAG IS NOT PROOF. A tag is a NAME; it says what the image was
  # called, not what it contains. On 2026-11-17 a staging deploy shipped
  # an image whose tag named one commit and whose content was another --
  # the build had run against a different checkout -- and every check
  # passed, because the only identity available was the tag.
  #
  # So the commit is written INTO the image at build time (the
  # Dockerfile's BUILD_SHA ARG -> dist/.build-sha), and it is read back
  # out of the finished image here. The value comes from the image's
  # own filesystem, so it cannot be inherited from anything else.
  #
  # A mismatch means the image does not contain the commit it claims,
  # and the build is REFUSED: the image is never pushed and never
  # deployed.
  local image_sha
  image_sha="$(docker run --rm --entrypoint sh "$img" -c \
    'cat /usr/share/nginx/html/.build-sha 2>/dev/null || cat /app/apps/web/dist/.build-sha 2>/dev/null || true' |
    tr -d '\r\n ')"
  if [ -z "$image_sha" ]; then
    echo "ERROR: the $domain image carries NO .build-sha -- it cannot prove its provenance."
    echo "  the build did not receive BUILD_SHA, or the Dockerfile did not write it."
    return 1
  fi
  if [ "$image_sha" != "$SHA" ]; then
    echo "ERROR: the $domain image claims to be $image_sha but $SHA was built."
    echo "  the tag and the content disagree. The image is NOT pushed and NOT deployed."
    return 1
  fi
  echo "  the image proves its provenance: $image_sha"

  if [ "$NO_PUSH" != "1" ]; then
    echo "  pushing $img to ghcr..."
    docker push "$img" | tail -5
  fi
}

# Each build gets a DISTINCT tag. The suffix is per-variant, so the two
# images can never share a tag — and a cached layer from one can never be
# served for the other.
#
# ONE BUILD.
#
# There used to be TWO builds, running in PARALLEL: a `recipes` variant
# and a `geo` variant. The parallel structure existed because two
# images that share every layer except the last Astro build are nearly
# free after the first one, and the wall-clock is the SLOWER of the two
# rather than their sum. (Measured on the 2026-11-16 run: recipes
# 14m10s, then geo 12m38s — 27m06s serial, against CI's 2m43s and
# 2m16s parallel.)
#
# With one image there is no second build to run in parallel with, and
# no second image to be confused with the first.
#
# The exit status is still captured explicitly. `wait` on a PID returns
# that child's status, and `set -e` is active, so a bare `wait` on a
# failing build would abort the script at that line -- before the
# handler below could report WHICH build broke. `set +e` around the
# wait disables that abort, and the status is read on the line
# immediately after.
#
# NOTE: this cannot be done in a command substitution. A subshell cannot
# `wait` for a PID that is not its own child, so `$( wait $PID; echo $? )`
# returns -1 and loses the real status. The parent must do the waiting.
#
# Proven by scripts/test-parallel-build-wait.sh (4 cases: both succeed,
# one fails, both fail, and the PIPESTATUS of `tee | tail`).
build_one geo     gustale-web-geo     geo &
GEO_PID=$!

set +e
wait "$GEO_PID"
GEO_RC=$?
set -e

if [ "$GEO_RC" != "0" ]; then
  echo ""
  echo "ERROR: the web image build FAILED -- geo rc=$GEO_RC"
  echo "  the build logs are in ${TMPDIR:-/tmp}/gustale-web-build-*.log"
  # The exit code must be the failing one, so a caller sees WHICH build
  # broke rather than a bare 1.
  exit "$GEO_RC"
fi

# Emit the deploy variables. The file was ALREADY written before the
# builds (see write_tag_file above and the note on the 2026-11-13
# failure). Rewrite it now so its mtime reflects the build, and so the
# values are provably the ones the builds used.
write_tag_file
cat "$TAG_FILE"

echo ""
echo "=== DONE ==="
if [ "$NO_PUSH" = "1" ]; then
  echo "  image built (local only): $REGISTRY/gustale-web-geo:$TAG-geo"
else
  echo "  image pushed: $REGISTRY/gustale-web-geo:$TAG-geo"
fi
echo "  tag file:      $TAG_FILE"
