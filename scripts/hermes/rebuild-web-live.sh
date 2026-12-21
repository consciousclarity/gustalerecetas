#!/usr/bin/env bash
# scripts/hermes/rebuild-web-live.sh
#
# Periodic rebuild + redeploy of the Gustale web images with live data.
# Designed to be run from the systemd timer `gustale-rebuild-web.timer`
# (every 30 minutes), OR manually after a content batch.
#
# This script is the source of truth for what the timer does. The timer
# unit file just calls this script; the actual logic is here.
#
# Behaviour:
#   1. Acquire an exclusive flock on $LOCK_FILE. If another run is in
#      progress, exit 0 (the timer will try again in 30 minutes).
#   2. Read the API's current "content version" — the newest dish
#      updatedAt + the total category count.
#   3. If the content version matches the last successful run, exit 0
#      without rebuilding or restarting anything.
#   4. If the content version has changed (or there's no prior state),
#      cd to the build dir (/home/deploy/gustale-build/), fetch +
#      check out the commit the API serves, build the web images with live data,
#      push to ghcr as live-data-<short-sha>, then pull + restart
#      the web containers.
#   5. Update the state file with the new content version.
#   6. Prune old live-data-* images, keeping the most recent 3.
#
# Args:
#   --force   Ignore the state file; rebuild unconditionally.
#             Useful for "I just merged code; rebuild now".
#
# Env:
#   GUSTALE_API_BASE    Default: https://api.gustale.com (gustale.recipes only redirects)
#   GUSTALE_REBUILD_SSH_ALIAS  Required: the SSH host alias of the read-only deploy key
#   GUSTALE_API_HEALTH_URL     Default: http://127.0.0.1:4000/health (what the API serves)
#   GUSTALE_BUILD_DIR   Default: /home/deploy/gustale-build
#   GUSTALE_LOCK_FILE   Default: /tmp/gustale-deploy.lock
#   GUSTALE_STATE_FILE  Default: /var/lib/gustale-rebuild/state.json
#   GITHUB_TOKEN        Required for `docker login ghcr.io` and `docker push`.
#                       The systemd service loads this from
#                       /home/deploy/gustale-rebuild.env via
#                       EnvironmentFile= in gustale-rebuild-web.service.
#
# Why this design:
#
#   * Always rebuilds from /home/deploy/gustale-build/, NEVER the
#     working folder. The script does `git fetch origin main && git
#     checkout --force origin/main` itself; the working folder is
#     never touched.
#
#   * The `flock` is the only thing that prevents overlapping runs.
#     The previous `ExecStartPre=/usr/bin/test -f /tmp/...lock` was
#     inverted — it returned 0 only when a stale lock existed, so
#     the service would silently fail to start except when an
#     orphaned lock was present.
#
#   * The lock is SHARED with the CI deploy. See Step 1 below: the
#     deploy takes /tmp/gustale-deploy.lock, and so do we. Two
#     different lock files do not exclude each other, and both sides
#     swap the same two web containers.
#
#   * Content-change detection means we don't restart the web
#     containers 48 times a day for no reason. State file is JSON,
#     written atomically (write-temp + rename), read on every run.
#
#   * Pruning old live-data-* images is essential: every rebuild
#     creates a new image, and over a month of rebuilds at 30 min
#     intervals you'd accumulate ~1500 images. We keep the most
#     recent 3, plus whatever's currently in use by the containers.

set -euo pipefail

API_BASE="${GUSTALE_API_BASE:-https://api.gustale.com}"
API_HEALTH_URL="${GUSTALE_API_HEALTH_URL:-http://127.0.0.1:4000/health}"
BUILD_DIR="${GUSTALE_BUILD_DIR:-/home/deploy/gustale-build}"
LOCK_FILE="${GUSTALE_LOCK_FILE:-/tmp/gustale-deploy.lock}"
STATE_FILE="${GUSTALE_STATE_FILE:-/var/lib/gustale-rebuild/state.json}"
LOG_PREFIX="[gustale-rebuild $(date -u +'%Y-%m-%dT%H:%M:%SZ')]"

FORCE=0
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    *) echo "$LOG_PREFIX Usage: $0 [--force]" >&2; exit 2 ;;
  esac
done

log() { echo "$LOG_PREFIX $*"; }

# --- Step 1: acquire an exclusive flock (non-blocking) ---
# If another run is in progress, exit 0. The timer will fire again in 30 min.
#
# THE LOCK IS SHARED WITH THE CI DEPLOY. This is the whole point of
# this file: the CI deploy and this timer both swap the SAME web
# container (gustale-web-geo), and until
# 2026-11-07 they used DIFFERENT lock files:
#
#   CI deploy  -> /tmp/gustale-deploy.lock
#   this timer -> /var/lock/gustale-rebuild.lock
#
# Two different lock objects do not exclude each other. On
# 2026-11-07 they raced for real: CI run 42314759004 (root) and this
# timer (gustale) built the SAME image tag at the same time, each
# holding its own lock. The timer then swapped the containers with its
# own build AFTER the CI's "Real verify" had already passed, so the
# verified build was silently replaced by an unverified one.
#
# So both sides now take the SAME lock: /tmp/gustale-deploy.lock,
# which the CI deploy already takes (see .github/workflows/ci.yml,
# DEPLOY_LOCK). Taking the CI's own lock means the deploy does not
# need to change at all -- which matters, because the GitHub App
# cannot push .github/workflows/ files.
#
# PERMISSIONS. The CI deploy runs as root and creates the lock file as
# root:root, mode 0644. The timer runs as `gustale`, which can READ
# that file but cannot open it for writing. But flock() only needs a
# file descriptor it can flock -- it does not need write access. A
# read-only descriptor flocks the SAME inode, so an exclusive flock on
# a read-only fd conflicts with an exclusive flock on a write fd. That
# was verified on this host (see scripts/hermes/test-shared-deploy-lock.sh,
# case 2), and it is what makes the shared lock work without any
# chown/chmod by root.
#
# If the write-open fails for ANY reason we fall back to a read-only
# open, and if THAT fails too we fall back to a per-run lock file so
# the timer still protects itself against its own concurrent runs even
# if the shared lock is unusable. A timer that cannot get the shared
# lock must NOT silently proceed to swap containers.
# IMPORTANT: Open the shared lock READ-ONLY first so this non-root timer
# NEVER creates `/tmp/gustale-deploy.lock` as `gustale:gustale`. On Linux
# hosts with `fs.protected_regular = 2` and sticky `/tmp` (1777), a
# `gustale`-owned file in `/tmp` blocks the root-run CI deploy from
# executing `exec 9>"$DEPLOY_LOCK"` (O_CREAT|O_WRONLY) with EACCES
# ("Permission denied"), breaking every subsequent deploy until chowned.
# (Hit live on 2026-12-21, CI run 50796984152.)
if { exec 9<"$LOCK_FILE"; } 2>/dev/null; then
  LOCK_OPEN_MODE="read-only"
elif [ "$(id -u)" -eq 0 ] && { mkdir -p "$(dirname "$LOCK_FILE")" 2>/dev/null; exec 9>"$LOCK_FILE"; } 2>/dev/null; then
  LOCK_OPEN_MODE="write"
else
  # Shared lock does not exist yet (or is unreadable) and we are not root:
  # do NOT create it in sticky /tmp as gustale. Fall back to a private lock
  # file so concurrent timer runs still exclude each other.
  if [ -n "${GUSTALE_LOCK_FILE:-}" ]; then
    LOCK_FILE="${LOCK_FILE}.timer.$$"
  else
    LOCK_FILE="$(dirname "$STATE_FILE")/rebuild.lock"
  fi
  mkdir -p "$(dirname "$LOCK_FILE")" 2>/dev/null || true
  exec 9>"$LOCK_FILE"
  LOCK_OPEN_MODE="private-fallback"
  log "NOTE: shared lock not yet present or readable; using private lock $LOCK_FILE (will NOT create /tmp/gustale-deploy.lock as non-root)."
fi
if ! flock -n 9; then
  log "another rebuild or deploy is in progress (lock held at $LOCK_FILE); exiting"
  exit 0
fi
# From here on, the lock is held. Any exit (normal or otherwise) releases it
# because the FD 9 closes on shell exit.
trap 'flock -u 9' EXIT

log "=== gustale-rebuild-web start ==="
log "  build_dir: $BUILD_DIR"
log "  api_base:  $API_BASE"
log "  state:     $STATE_FILE"
log "  lock:      $LOCK_FILE (held, opened $LOCK_OPEN_MODE)"
log "  force:     $FORCE"

# --- Step 2: read the API's current content version ---
# We use the public (no-auth) endpoints:
#   - /api/dishes?status=published&limit=100&offset=0..N — paginated, max
#     the API's `updatedAt` across pages (server-side sort is unreliable).
#   - /api/categories?limit=500 — total count
log ""
log "--- Reading API content version ---"

# Helper: read a JSON field from a string using jq (which is in the
# standard PATH; node is not on this host's user PATH).
read_json() {
  local body="$1"
  local filter="$2"
  printf '%s' "$body" | jq -r "$filter" 2>/dev/null
}

# Page through all published dishes and find the max(updatedAt). The
# public list endpoint does NOT honor sort/order params consistently
# (verified 2026-10-17), so we paginate and sort client-side. API caps
# limit at 100, so walk offset=0,100,200,... up to ~300 dishes.
#
# THE PAGE SIZE IS THE API'S CAP, NOT A CONSTANT WE INVENTED.
#
# The API caps `limit` at 100, and the LIST END is told to us by the
# API itself: every list response carries `total` and `hasMore`. Those
# two are the contract -- `hasMore` is exactly "offset + returned <
# total", so they cannot disagree with each other.
#
# We USE them. The old loop inferred the end from the page LENGTH
# alone: it asked for the next page whenever the last one came back
# full (100 dishes), and treated an EMPTY page as a fatal error. That
# is wrong at the boundary: when the published count is an EXACT
# multiple of the page size -- and it is, 100 published dishes -- the
# last page is FULL and the page after it is EMPTY, which is the
# normal end of the list. So the loop asked for that empty page and
# died with
#
#   ERROR: API returned no dishes (offset=100, length: 0)
#
# and the timer exited 1 on EVERY tick, taking the rebuild down with
# it. That is what the 2026-12-15 timer failure was.
#
# So: an empty page is the END of the list, not an error. It is only
# an error when it is the FIRST page -- that means the API published
# nothing at all, which is a broken API and must still fail closed.
NEWEST_DISH_UPDATED_AT=""
NEWEST_DISH_SLUG=""
offset=0
first_page=1
while :; do
  PAGE=$(curl -fsS --max-time 15 "$API_BASE/api/dishes?status=published&limit=100&offset=$offset" 2>&1) || {
    log "ERROR: failed to fetch dishes (offset=$offset) from $API_BASE: $PAGE"
    exit 1
  }
  page_count=$(read_json "$PAGE" '.dishes | length')
  [ -n "$page_count" ] 2>/dev/null || {
    log "ERROR: the API returned no dish list at offset=$offset (not an array)"
    exit 1
  }
  # THE API'S OWN PAGINATION CONTRACT. `hasMore` is "offset + returned
  # < total", and `total` is how many rows there are.
  #
  # They are read with `| tostring`, NOT with `// empty`, and that is
  # not a style choice: jq's `//` is the ALTERNATIVE operator, and it
  # treats `false` as absent as well as null -- so `.hasMore // empty`
  # on `{"hasMore":false}` yields the EMPTY STRING. That is precisely
  # the value this loop has to see, so `// empty` would erase it and
  # silently fall back to the length heuristic. `tostring` yields
  # "true" / "false" / "null", and "null" is the honest "this API does
  # not send it", which the length heuristic below still handles.
  page_has_more=$(read_json "$PAGE" '.hasMore | tostring')
  page_total=$(read_json "$PAGE" '.total | tostring')
  if [ "$page_count" -eq 0 ]; then
    # An empty page after the first one is the END of the list. The
    # first page being empty is a broken API, and that stays fatal.
    if [ "$first_page" -eq 1 ]; then
      log "ERROR: API returned no dishes (offset=$offset, length: $page_count)"
      exit 1
    fi
    log "  page offset=$offset: 0 dishes -- end of the list"
    break
  fi
  first_page=0
  # Update the running max from this page.
  page_max=$(read_json "$PAGE" '[.dishes[].updatedAt] | max // ""')
  page_max_slug=$(read_json "$PAGE" "[.dishes[] | select(.updatedAt == \"$page_max\")] | first | .slug // \"\"")
  if [ -n "$page_max" ] && { [ -z "$NEWEST_DISH_UPDATED_AT" ] || [ "$page_max" \> "$NEWEST_DISH_UPDATED_AT" ]; }; then
    NEWEST_DISH_UPDATED_AT="$page_max"
    NEWEST_DISH_SLUG="$page_max_slug"
  fi
  log "  page offset=$offset: $page_count dishes, max updatedAt on page = $page_max"
  # STOP WHEN THE API SAYS THERE IS NO MORE. `hasMore` is the API's own
  # answer, so the loop ends where the DATA ends rather than where a
  # page-length guess says it does.
  #
  # "null" is what an API that does not send `hasMore` produces, and
  # for that case the length heuristic still applies: a page that came
  # back short is the last one.
  #
  # The EMPTY string is the other "not sent" answer: `read_json`
  # returns empty when jq itself fails, so an unexpected body shape
  # arrives here as empty rather than as "null". It gets the same
  # treatment -- the heuristic -- and the empty-page branch above
  # catches the body shape that is not a list at all.
  if [ "$page_has_more" = "false" ]; then
    log "  the API reports no more dishes (total=$page_total)"
    break
  elif { [ "$page_has_more" = "null" ] || [ -z "$page_has_more" ]; } \
       && [ "$page_count" -lt 100 ]; then
    break
  fi
  offset=$((offset + 100))
  # Safety cap: 5 pages = 500 dishes, well above the current ~130 published.
  if [ "$offset" -gt 400 ]; then
    log "WARN: hit 5-page cap, stopping pagination"
    break
  fi
done
[ -n "$NEWEST_DISH_UPDATED_AT" ] || {
  log "ERROR: API returned no dishes across all pages"
  exit 1
}
log "  newest dish overall: $NEWEST_DISH_SLUG @ $NEWEST_DISH_UPDATED_AT"

CATEGORIES_BODY=$(curl -fsS --max-time 15 "$API_BASE/api/categories?limit=500" 2>&1) || {
  log "ERROR: failed to fetch categories from $API_BASE: $CATEGORIES_BODY"
  exit 1
}
CATEGORY_COUNT=$(read_json "$CATEGORIES_BODY" '.categories | length')
[ -n "$CATEGORY_COUNT" ] && [ "$CATEGORY_COUNT" -gt 0 ] 2>/dev/null || {
  log "ERROR: API returned no categories (length: $CATEGORY_COUNT)"
  exit 1
}
log "  category count: $CATEGORY_COUNT"

# THE CONTENT VERSION.
#
# THE OLD VERSION, WHICH IS BLIND:
#
#   $NEWEST_DISH_UPDATED_AT|categories=$CATEGORY_COUNT
#
# It cannot see a DEPTH write. The `bouillabaisse` bundle wrote 70
# rows into the depth tables; the dish row did not move, so this
# version did not move, so the timer said "no content change" and the
# site kept serving a page whose History section said "No dated
# history is available for bouillabaisse yet" while the API had seven
# dated beats. The operational answer was GUSTALE_SNAPSHOT_NO_CACHE=1,
# applied BY HAND after every bundle.
#
# THE NEW VERSION:
#
# `GET /api/content-version` hashes the CONTENT of the tables the
# pages render -- the depth tables among them. A count would not do
# (a count does not move when a row's text changes) and a timestamp
# would not do either (most of those tables have no updated_at column
# at all, and created_at does not move when a row is edited).
#
# So the content version is the primary one, and the dish version is
# the FALLBACK for an API that predates the endpoint.
CONTENT_VERSION_BODY=$(curl -fsS --max-time 20 "$API_BASE/api/content-version" 2>/dev/null || echo "")
CONTENT_VERSION=$(read_json "$CONTENT_VERSION_BODY" '.version' 2>/dev/null || echo "")

if [ -n "$CONTENT_VERSION" ]; then
  CURRENT_VERSION="$CONTENT_VERSION"
  log "  the content version: ${#CURRENT_VERSION} chars (it sees the depth tables)"
else
  CURRENT_VERSION="$NEWEST_DISH_UPDATED_AT|categories=$CATEGORY_COUNT"
  log "  the content version is UNAVAILABLE; using the dish version (blind to depth writes)"
fi

# --- Step 3: compare to last successful run ---
mkdir -p "$(dirname "$STATE_FILE")" 2>/dev/null || true
PREV_VERSION=""
PREV_BUILD_SHA=""
if [ -f "$STATE_FILE" ] && [ "$FORCE" = "0" ]; then
  PREV_VERSION=$(jq -r '.contentVersion // ""' <"$STATE_FILE" 2>/dev/null || echo "")
  PREV_BUILD_SHA=$(jq -r '.buildSha // ""' <"$STATE_FILE" 2>/dev/null || echo "")
  log "  previous:  $PREV_VERSION  build=$PREV_BUILD_SHA"
fi

# The rebuild is needed when EITHER the content changed OR the code
# changed.
#
# The code check was MISSING, and that is a real bug with a real
# consequence: a commit that changes the BUILD (a sitemap fix, a
# template change, anything in the web app) was never deployed by the
# timer, because the content version had not changed. The timer
# happily reported "No content change detected; exiting without
# rebuild" for a commit that was waiting to be deployed.
#
# On 2026-11-02 that is exactly how gustale.recipes kept serving a
# stale sitemap: the fix was merged, the timer ran, and it declined to
# rebuild because no dish had changed.
#
# The build sha is known only AFTER the fetch (step 4), so the
# comparison happens after the checkout, not here.

log ""
log "--- Content changed (or first run / forced) — proceeding with rebuild ---"
log "  old version: ${PREV_VERSION:-<none>}"
log "  new version: $CURRENT_VERSION"

# --- Step 4: cd to the build dir, fetch, check out the API's commit ---
cd "$BUILD_DIR"

# Ensure the build dir is a git checkout
if [ ! -d "$BUILD_DIR/.git" ]; then
  log "ERROR: $BUILD_DIR is not a git checkout"
  log "  initialise:  cd $BUILD_DIR && git init && git remote add origin github-gustale-ro:consciousclarity/gustalerecetas.git && git fetch --depth=50 origin main"
  log "  The repository is PRIVATE: the fetch uses the read-only deploy key (SSH alias)."
  exit 1
fi

# The deploy SSH user is root; the build dir is owned by hermes when the
# rebuild service runs. Git's safe.directory check would fire if the
# dir is owned by a different user.
git config --global --add safe.directory "$BUILD_DIR" 2>/dev/null || true

# THE FETCH.
#
# The repository is PRIVATE (since 2026-11-21). The timer reads it with a
# READ-ONLY DEPLOY KEY: a key pair whose private half never leaves this
# host, registered on the repo with write access off, and revocable from
# the repo's Deploy keys page in one click. Nothing expires, so nothing
# needs rotating.
#
# There is NO token route. A long-lived token in the timer's env file
# would be a bearer credential readable by anything that reads the
# file. If GUSTALE_REBUILD_TOKEN is set, the script refuses to run, so
# one cannot creep back in.
#
#   GUSTALE_REBUILD_SSH_ALIAS   the SSH host alias for the deploy key
#                               (production: github-gustale-ro)
#   GUSTALE_REBUILD_ORIGIN_URL  overrides the URL; ONLY the tests set it,
#                               to drive the script against a local origin
#
# The credential helper stays disabled and git never prompts, so nothing
# else is ever consulted.
if [ -n "${GUSTALE_REBUILD_TOKEN:-}" ]; then
  log "ERROR: GUSTALE_REBUILD_TOKEN is set. The timer uses the read-only deploy key only;"
  log "  remove the token from the env file. ABORTING."
  exit 1
fi
REBUILD_ORIGIN_URL="${GUSTALE_REBUILD_ORIGIN_URL:-}"
if [ -z "$REBUILD_ORIGIN_URL" ]; then
  if [ -z "${GUSTALE_REBUILD_SSH_ALIAS:-}" ]; then
    log "ERROR: GUSTALE_REBUILD_SSH_ALIAS is not set (production: github-gustale-ro)."
    log "  The repository is private and the deploy key is the only route. ABORTING."
    exit 1
  fi
  REBUILD_ORIGIN_URL="${GUSTALE_REBUILD_SSH_ALIAS}:consciousclarity/gustalerecetas.git"
fi
if ! git remote get-url origin 2>/dev/null | grep -qxF "$REBUILD_ORIGIN_URL"; then
  log "  switching origin to $REBUILD_ORIGIN_URL"
  git remote set-url origin "$REBUILD_ORIGIN_URL"
fi

rebuild_fetch() {
  env GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/true \
    git -c credential.helper= fetch --no-tags --depth=50 origin "$@"
}

# THE DEEPENING FETCH.
#
# `--deepen=N` EXTENDS the shallow history; `--depth=N` would REPLACE
# it (and git refuses both at once). So the two are separate
# functions, and the deepen one is the only thing that ever grows the
# history.
#
# The depth is relative to the current shallow boundary, so the
# numbers here are cumulative: deepening to 150 means 150 commits
# deep, not 150 more.
rebuild_deepen() {
  env GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/true \
    git -c credential.helper= fetch --no-tags --deepen="$1" origin "$2"
}

log "--- Fetching origin/main into $BUILD_DIR ---"
#
# FAIL CLOSED. A fetch that fails must ABORT the run.
#
# On 2026-11-03 the fetch in this dir failed, which FROZE origin/main at
# its old value, and the checkout that followed rolled the build dir
# BACKWARDS. A failed fetch is never followed by a checkout.
if ! rebuild_fetch main; then
  log "ERROR: git fetch failed — ABORTING without checkout or build."
  log "  The origin/main ref is UNCHANGED and may be STALE."
  log "  Continuing would deploy a stale commit. Refusing."
  log "  The fetch uses the deploy key. Check that the alias resolves and the key is accepted:"
  log "    ssh -T git@${GUSTALE_REBUILD_SSH_ALIAS:-<alias>}"
  exit 1
fi
log "  fetch OK"

FETCHED_SHA=$(git rev-parse origin/main 2>/dev/null || echo "")
if [ -z "$FETCHED_SHA" ]; then
  log "ERROR: the fetch reported success but origin/main does not resolve to a commit."
  log "  Refusing to check out or build. ABORTING."
  exit 1
fi
log "  origin/main: $FETCHED_SHA"

# WHAT TO BUILD: THE COMMIT THE API IS SERVING, NEVER origin/main's TIP.
#
# Code reaches production only through CI: CI tests a commit, then
# deploys the API and the web from it. This timer only refreshes the
# web pages with new DATA. On 2026-11-29 it built main's tip (32201a1)
# while that commit's CI had FAILED, so the web ran a commit CI never
# passed, next to an API on cdc92f6. Building the API's own commit
# keeps the web and the API on the same, CI-deployed code.
HEALTH_BODY=$(curl -fsS --max-time 10 "$API_HEALTH_URL" 2>/dev/null || echo "")
TARGET_SHA=$(printf '%s' "$HEALTH_BODY" | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
    print(((d.get("build") or {}).get("sha") or "").strip())
except Exception:
    print("")
' 2>/dev/null || echo "")
if ! printf '%s' "$TARGET_SHA" | grep -qE '^[0-9a-f]{40}$'; then
  log "ERROR: could not read the commit the API serves from $API_HEALTH_URL (got: '${TARGET_SHA}')."
  log "  Without it the timer cannot know which code CI deployed. Refusing to build. ABORTING."
  exit 1
fi
log "  the API serves: $TARGET_SHA"
if ! git cat-file -e "${TARGET_SHA}^{commit}" 2>/dev/null; then
  if ! rebuild_fetch "$TARGET_SHA"; then
    log "ERROR: could not fetch the served commit $TARGET_SHA. ABORTING."
    exit 1
  fi
fi

# THE FETCH MAY BE TOO SHALLOW. DEepen until the two connect.
#
# The fetch above is `--depth=50`: a SHALLOW clone, 50 commits of
# history. That is enough to see recent main, but not enough to see
# an OLD commit -- and the API's commit can be old. If CI has not
# deployed for a week, the API serves a commit 200 commits back, and
# a 50-commit-deep history does not contain it.
#
# The result is a false refusal. `merge-base --is-ancestor` cannot
# find the served commit among 50 commits of history, so the script
# reports "the served commit is not on main" and aborts -- when it IS
# on main, and the only thing missing is DEPTH.
#
# So the refusal is not made on the first "not an ancestor". The
# history is deepened -- in steps, to a limit -- and the check is
# retried after each step. The limit exists so that a genuinely
# foreign commit (a force-push, a commit from another branch) ends
# the loop instead of deepening forever.
#
# The depth grows 50 -> 150 -> 350 -> 750 -> 1550, so the number of
# fetches stays small (at most 5) while the reach grows fast enough
# that an API a week old is covered by the second step.
#
# `--deepen` is used rather than `--depth` because it EXTENDS the
# existing shallow history: `--depth=N` would rewrite the history to
# exactly N commits and discard what is already there.
DEEPEN_STEPS="150 350 750 1550 3150"
DEEPENED=0
if ! git merge-base --is-ancestor "$TARGET_SHA" "$FETCHED_SHA" 2>/dev/null; then
  log "  the served commit is not in the fetched history (it may just be too shallow)"
  for step in $DEEPEN_STEPS; do
    log "  deepening the history to $step commits..."
    if ! rebuild_deepen "$step" main; then
      log "  WARN: the deepen fetch failed; retrying the ancestry check as it stands"
      break
    fi
    DEEPENED=$((DEEPENED + 1))
    if git merge-base --is-ancestor "$TARGET_SHA" "$FETCHED_SHA" 2>/dev/null; then
      log "  the served commit is now connected to main (after $DEEPENED deepen step(s))"
      break
    fi
    log "  still not connected after deepening to $step"
  done
fi
if ! git merge-base --is-ancestor "$TARGET_SHA" "$FETCHED_SHA"; then
  log "ERROR: the served commit $TARGET_SHA is not on main ($FETCHED_SHA)."
  if [ "$DEEPENED" -gt 0 ]; then
    log "  The history was deepened $DEEPENED time(s) first, so this is not a"
    log "  shallow-fetch artefact: the commit really is not on main."
  fi
  log "  Refusing to build a commit main does not contain. ABORTING."
  exit 1
fi

# FAIL CLOSED, part 2: compare with the commit the WEB currently runs.
#
#   * the web runs an ancestor of the target -> normal, build it
#   * the web runs a DESCENDANT of the target -> the web is ahead of the
#     API (the 2026-11-29 case); rebuilding at the API's commit realigns
#     them
#   * neither -> unrelated history (force-push, reset): refuse
#
# THE RUNNING IMAGE IS THE SOURCE OF TRUTH HERE, NOT THE STATE FILE.
#
# This used to prefer the state file's buildSha, and only fall back
# to the running image. That was wrong for the same reason the skip
# was wrong: CI deploys the web and never writes the timer's state
# file, so the state file describes a commit that may no longer be
# running.
#
# The consequence was not a wrong build -- the ancestry check still
# passed -- but a wrong DIRECTION. On 2026-11-29 the state file said
# the timer had built 32201a1, while CI had since deployed the web at
# an older commit. The script compared the stale 32201a1 against the
# API's commit, decided "the web is ahead, realign", and rebuilt --
# when the web was not ahead at all.
#
# So the running image is read FIRST, and the state file is only a
# fallback for when the image cannot be read (a container that is not
# running, an older image naming scheme).
DEPLOYED_SHA=""
RUNNING_IMAGE=$(docker inspect --format '{{.Config.Image}}' gustale-web-geo 2>/dev/null || true)
if [ -n "$RUNNING_IMAGE" ]; then
  DEPLOYED_SHA=$(printf '%s' "$RUNNING_IMAGE" \
    | sed -n 's/.*live-data-\([0-9a-f]\{7,40\}\)\(-geo\)\{0,1\}$/\1/p' || true)
fi
if [ -z "$DEPLOYED_SHA" ]; then
  # Fall back to the state file's buildSha. This is a WEAKER source --
  # it may describe a commit that is no longer running -- but it is
  # better than no comparison at all, and it is the only thing
  # available when the container is not running.
  DEPLOYED_SHA="${PREV_BUILD_SHA:-}"
  [ -n "$DEPLOYED_SHA" ] && log "  WARN: the running image could not be read; falling back to the state file's buildSha"
fi
if [ -n "$DEPLOYED_SHA" ] && git cat-file -e "$DEPLOYED_SHA^{commit}" 2>/dev/null; then
  DEPLOYED_SHA=$(git rev-parse "$DEPLOYED_SHA" 2>/dev/null || echo "$DEPLOYED_SHA")
  if git merge-base --is-ancestor "$DEPLOYED_SHA" "$TARGET_SHA"; then
    log "  ancestry OK: $DEPLOYED_SHA is an ancestor of $TARGET_SHA"
  elif git merge-base --is-ancestor "$TARGET_SHA" "$DEPLOYED_SHA"; then
    log "  realigning: the web runs $DEPLOYED_SHA, ahead of the API's $TARGET_SHA."
    log "  Rebuilding at the API's commit, so the two match again."
  else
    log "ERROR: the served commit $TARGET_SHA is NOT a descendant of the deployed $DEPLOYED_SHA,"
    log "  and not an ancestor either: unrelated history. Refusing to check out or build."
    exit 1
  fi
fi

git checkout --quiet --force "$TARGET_SHA"
BUILD_SHA=$(git rev-parse HEAD)
BUILD_SHORT_SHA="${BUILD_SHA:0:7}"
log "  build sha: $BUILD_SHA (the API's commit)"

# Now that the sha is known, compare it to what already runs.
#
# THE SKIP IS DECIDED BY THE RUNNING IMAGE, NOT BY THE STATE FILE.
#
# The state file's buildSha is what THIS TIMER last built. But CI
# deploys the web too, and CI never writes the timer's state file --
# so the state file goes stale the moment CI deploys. Comparing
# buildSha to PREV_BUILD_SHA therefore compares the target against a
# value that may describe a commit that was never deployed, or one
# that has since been replaced by a CI deploy.
#
# That made the skip wrong in both directions:
#
#   * CI deployed commit X (the API's commit), and the content did
#     not change. The timer's state file still said Y (the timer's
#     last build). buildSha(X) != PREV_BUILD_SHA(Y), so the timer
#     rebuilt X -- a full image build and container swap, every 30
#     minutes, forever, for a web that was already running the right
#     code.
#
#   * The timer built X and wrote buildSha=X. Then a CI deploy
#     replaced the web with a different commit Z. The state file
#     still says X, the API serves Z, the timer rebuilds Z -- fine.
#     But if the API's commit went back to X, the timer would skip,
#     even though the running web is Z. The skip would be taken on
#     the strength of a state file that no longer describes anything
#     running.
#
# So the ONLY thing that may authorise a skip is the image the web
# container is ACTUALLY running. If the running image IS the API's
# commit, there is nothing to do. If it is not, the timer rebuilds --
# whatever the state file says.
#
# The image tag carries the short sha it was built from:
#
#     .../gustale-web-geo:live-data-32201a1-geo
#               └──────────┬──────────┘
#                          the short sha
#
# The comparison is on the SHORT sha, because that is what the tag
# carries. Both sides are truncated to 7 characters, so the
# comparison cannot fail on a length difference.
#
# The state file is still consulted for the CONTENT version, which is
# the other half of the skip: if the content changed, the pages need
# rebuilding even when the code has not.
RUNNING_WEB_SHORT=$(docker inspect --format '{{.Config.Image}}' gustale-web-geo 2>/dev/null \
  | sed -n 's/.*live-data-\([0-9a-f]\{7\}\)[0-9a-f]*\(-geo\)\{0,1\}$/\1/p' || true)
RUNNING_WEB_SHA=""
if [ -n "$RUNNING_WEB_SHORT" ]; then
  RUNNING_WEB_SHA=$(git rev-parse --short=7 "$RUNNING_WEB_SHORT" 2>/dev/null || echo "$RUNNING_WEB_SHORT")
fi
log "  the web currently runs: ${RUNNING_WEB_SHA:-<unknown>}"
log "  the API's commit:       $BUILD_SHORT_SHA"
if [ "$FORCE" = "0" ] \
   && [ "$CURRENT_VERSION" = "$PREV_VERSION" ] \
   && [ -n "$PREV_VERSION" ] \
   && [ -n "$RUNNING_WEB_SHA" ] \
   && [ "$RUNNING_WEB_SHA" = "$BUILD_SHORT_SHA" ]; then
  log ""
  log "--- No content change, and the web already runs the API's commit ---"
  log "  content:  $CURRENT_VERSION"
  log "  previous: $PREV_VERSION"
  log "  running:  $RUNNING_WEB_SHA (the API's commit)"
  log "  next run: see gustale-rebuild-web.timer"
  exit 0
fi

if [ "$CURRENT_VERSION" = "$PREV_VERSION" ] && [ -n "$PREV_VERSION" ]; then
  if [ "$RUNNING_WEB_SHA" = "$BUILD_SHORT_SHA" ]; then
    log "  the content is unchanged and the web already runs the API's commit"
    log "  but this is a FORCED run, so it rebuilds anyway"
  else
    log "  the content is unchanged, but the web does NOT run the API's commit"
    log "  (running $RUNNING_WEB_SHA, the API serves $BUILD_SHORT_SHA)"
    log "  rebuilding, so the web runs the API's commit"
  fi
fi

# --- Step 5: build the web images with live data ---
# The rebuild runs entirely on the VPS and consumes the image locally
# (the next step does `docker run` directly). It does NOT need to push
# the image to ghcr — that's only the deploy job's path. Set
# GUSTALE_NO_PUSH=1 to skip the push, which avoids the need for a
# packages:write token in /home/deploy/gustale-rebuild.env.
#
# We invoke build-web-live.sh from /home/deploy/gustale-rebuild/ (a
# non-git directory) rather than from the build dir, because the
# build dir is a git checkout that this script does `git checkout
# --force <the API's commit>` on — which would reset any local file changes,
# including the script itself. Keeping the script outside the build
# dir avoids that chicken-and-egg.
log ""
log "--- Building web images with live data ---"
# A per-run temp file, not a fixed /tmp path. A fixed path is a single
# point of failure: concurrent runs collide, and a leftover file owned by
# another user makes the final `rm` fail, which under `set -e` aborts the
# script BEFORE the deploy step even though the images built fine.
#
# build-web-live.sh already honours GUSTALE_WEB_LIVE_TAG_FILE, so the
# path is created here and passed down.
TAG_FILE="$(mktemp /tmp/gustale-web-live-tag.XXXXXX.env)"
# shellcheck disable=SC1090
cleanup_tag_file() { rm -f "$TAG_FILE"; }
trap cleanup_tag_file EXIT

GUSTALE_NO_PUSH=1 \
  GUSTALE_WEB_LIVE_TAG_FILE="$TAG_FILE" \
  /home/deploy/gustale-rebuild/build-web-live.sh "$BUILD_SHA"

# -------------------------------------------------------------------------
# READ THE TAG FILE SAFELY.
#
# THE 2026-11-13 FAILURE
# ----------------------
# The two lines below used to be:
#
#     source "$TAG_FILE"
#     : "${IMAGE_GEO:?build-web-live.sh did not write IMAGE_GEO}"
#     : "${IMAGE_GEO:?build-web-live.sh did not write IMAGE_GEO}"
#
# The build script wrote the tag file AFTER both builds succeeded. The
# geo build failed, so the file was ZERO BYTES. `source` on an empty
# file succeeds and exports nothing, and then the `:?` assertions
# fired -- but a `:?` parameter expansion is NOT A COMMAND:
#
#   * the ERR trap does not fire on it,
#   * it does not set a non-zero exit status,
#   * the script CONTINUES and exits 0.
#
# The deploy therefore reported success while the API had been swapped
# and the web containers had not. Verified on run 43429059289: the log
# held exactly one line, `DEPLOY_EXIT_CODE=0`, for a half-deployed
# site.
#
# Two things are now true:
#
#   1. build-web-live.sh writes the tag file BEFORE the builds, so a
#      failed build still leaves a VALID file.
#   2. The assertions here are REAL COMMANDS -- `test -n` -- which fire
#      the ERR trap, set a non-zero status, and abort the script.
#
# The file is also checked for being non-empty, because "the file
# exists" is not the same as "the file has what we need".
# -------------------------------------------------------------------------
if [ ! -s "$TAG_FILE" ]; then
  log "ERROR: the tag file $TAG_FILE is missing or EMPTY."
  log "  build-web-live.sh writes it BEFORE the builds now, so an empty"
  log "  file means the build script died before it could write it."
  exit 1
fi

# shellcheck disable=SC1090
source "$TAG_FILE"

if [ -z "${IMAGE_GEO:-}" ]; then
  log "ERROR: the tag file has no IMAGE_GEO (build-web-live.sh did not write it)."
  exit 1
fi
log "  $IMAGE_GEO"

# THE "TWO IMAGES MUST HAVE DISTINCT TAGS" CHECK IS GONE.
#
# There were two web images, built from the same commit as DIFFERENT
# builds (different PUBLIC_DOMAIN), and sharing one tag let a stale
# build-cache layer masquerade as a fresh one: the two hosts served
# 1,643 and 1,531 sitemap URLs on the same commit, with both
# containers "healthy".
#
# With ONE image that failure mode cannot happen. There is no second
# image for a cached layer to be confused with the first.

# --- Step 6: pull + restart the web containers ---
# With GUSTALE_NO_PUSH=1 the image is in the local docker cache; no
# pull is needed. The deploy path (without GUSTALE_NO_PUSH) DOES need
# to pull from ghcr because the images were built on a different host
# (the GHA runner). Here we always build locally, so always use the
# local image.
log ""
log "--- Restarting web containers with locally-built image ---"

deploy_container() {
  local NAME="$1"
  local IMAGE="$2"
  local HOST_PORT="$3"
  local CONTAINER_PORT="${4:-$3}"
  # THE BIND ADDRESS. This is the whole point of the change.
  #
  # Docker's `-p 4002:4001` publishes the container's port on EVERY
  # interface of the host: 0.0.0.0:4002. And a published Docker port
  # BYPASSES UFW. UFW's rules are applied to the host's INPUT chain,
  # but Docker inserts its own DNAT rules in the nat table, which are
  # evaluated BEFORE the filter table -- so a port published by Docker
  # is reachable from the internet whether or not UFW allows it.
  #
  # That is what happened here. Port 4002 was published on 0.0.0.0 and
  # answered HTTP 200 from the public internet, straight past the
  # firewall, serving the whole site without Caddy in front of it:
  # no HSTS, no security headers, no compression, and no access log.
  #
  # Caddy proxies gustale.com to 127.0.0.1:4002, so binding the port
  # to the LOOPBACK changes nothing for Caddy and closes the hole for
  # everyone else. Nothing else on this host uses 4002: the sitemap
  # check goes through https://gustale.com, and the smoke tests use
  # 127.0.0.1.
  #
  # `127.0.0.1:4002:4001` is the full three-part form: the address to
  # bind, the host port, the container port.
  local BIND_ADDR="${DOCKER_BIND_ADDR:-127.0.0.1}"
  log "  redeploying $NAME from $IMAGE on ${BIND_ADDR}:${HOST_PORT}:${CONTAINER_PORT}"
  docker stop "$NAME" 2>/dev/null || true
  docker rm   "$NAME" 2>/dev/null || true
  docker run -d --name "$NAME" --restart unless-stopped \
    -p "${BIND_ADDR}:${HOST_PORT}:${CONTAINER_PORT}" \
    "$IMAGE"
}

# ONE WEB CONTAINER.
#
# The gustale-web-recipes container is GONE. It was removed by the owner
# on 2026-11-17, after the 301 redirects were live and verified -- see
# docs/CUTOVER-recipes-gustale-com.md section 2 and
# scripts/verify-live-redirects.sh.
#
# It is not redeployed and not stopped here, because it does not exist.
# Stopping it here would take the old host down before its redirects
# were in place, and a retired host with no redirect is a 404 on every
# old URL.
deploy_container "gustale-web-geo" "$IMAGE_GEO" 4002 4001

# --- Step 7: healthcheck + prune old live-data images ---
log ""
log "--- Waiting 10s for healthcheck ---"
sleep 10
FAILED=0
for NAME in gustale-web-geo; do
  STATUS=$(docker inspect --format='{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$NAME" 2>/dev/null || echo "MISSING")
  log "  $NAME: $STATUS"
  if [ "$STATUS" != "running healthy" ] && [ "$STATUS" != "running  healthy" ]; then
    log "  ERROR: $NAME is not running+healthy"
    FAILED=1
  fi
done
if [ "$FAILED" = "1" ]; then
  log "  aborting state-file update; will retry on next run"
  exit 1
fi

# --- Step 7b: the SHA checks ---
#
# "running healthy" proves the container is up. It does NOT prove it is
# serving the build this run just made. The rebuild is the path that
# deployed on its own on 2026-11-14, BEFORE the CI deploy's checks were
# fixed -- so it needs the same checks, and it needs them to FAIL
# LOUDLY.
#
# The failure this guards against: the container was recreated from a
# retagged image, the deploy was rolled back, or a second process is
# bound to the port. The image tag says what the container was STARTED
# with; the SERVED identity says what answered the request.
#
# (1) EVERY WEB CONTAINER MUST SERVE THIS RUN'S SHA.
#
# The tag carries the short SHA, so this is the per-container form of
# the split-brain check that the sitemap comparison does by count.
log ""
log "--- Checking that the web container serves SHA $BUILD_SHORT_SHA ---"
SHA_FAILED=0
for NAME in gustale-web-geo; do
  IMAGE=$(docker inspect --format='{{.Config.Image}}' "$NAME" 2>/dev/null || echo "MISSING")
  case "$IMAGE" in
    *"live-data-${BUILD_SHORT_SHA}-"*)
      log "  $NAME: $IMAGE  OK"
      ;;
    *)
      log "  ERROR: $NAME is serving $IMAGE -- expected a live-data-${BUILD_SHORT_SHA}-* image"
      SHA_FAILED=1
      ;;
  esac
done
if [ "$SHA_FAILED" = "1" ]; then
  log "  aborting state-file update; the deployed containers are not on this build"
  exit 1
fi

# (1b) EVERY WEB IMAGE MUST PROVE ITS OWN PROVENANCE.
#
# The check above compares the container's image TAG with this run's
# SHA. A TAG IS A NAME, NOT PROOF: it says what the image was called,
# not what is inside it. On 2026-11-17 a staging deploy shipped an
# image whose tag named one commit and whose content was another -- the
# build had run against a different checkout -- and the tag check
# passed, because the tag was the only identity available.
#
# So the commit is written INTO the image at build time (the
# Dockerfile's BUILD_SHA ARG -> dist/.build-sha) and read back out of
# the RUNNING container here. The value comes from the image's own
# filesystem, so it cannot be inherited, mis-tagged or asserted.
#
# The full SHA is compared, not the short one: the short form is what
# the tag carries, and comparing short forms would compare the very
# thing that is being proven.
log ""
log "--- Checking that the web image proves its own provenance ---"
for NAME in gustale-web-geo; do
  IMAGE_ID=$(docker inspect --format='{{.Image}}' "$NAME" 2>/dev/null || echo "")
  if [ -z "$IMAGE_ID" ]; then
    log "  ERROR: $NAME has no image"
    SHA_FAILED=1
    continue
  fi
  # Read it out of the image itself, not from a container that might
  # be running something else.
  IMAGE_SHA=$(docker run --rm --entrypoint sh "$IMAGE_ID" -c \
    'cat /usr/share/nginx/html/.build-sha 2>/dev/null || true' | tr -d '\r\n ')
  if [ -z "$IMAGE_SHA" ]; then
    log "  ERROR: $NAME's image carries NO .build-sha -- it cannot prove its provenance"
    log "         the image predates the BUILD_SHA build arg, or the build did not write it"
    SHA_FAILED=1
  elif [ "$IMAGE_SHA" != "$BUILD_SHA" ]; then
    log "  ERROR: $NAME's image claims to be $IMAGE_SHA but $BUILD_SHA was deployed"
    log "         the tag and the content disagree"
    SHA_FAILED=1
  else
    log "  $NAME: the image proves $IMAGE_SHA  OK"
  fi
done
if [ "$SHA_FAILED" = "1" ]; then
  log "  aborting state-file update; a web image cannot prove its provenance"
  exit 1
fi

# (2) THE API'S OWN BUILD IDENTITY.
#
# The API reports the build it was made from at /health (the `build`
# object). It is the SHA the API IMAGE was built from, not the web
# build's SHA -- the two are different images and are expected to
# differ. So this check asserts that the API reports a build identity
# AT ALL, and that it is the SHA the API container was started with.
#
# It is the /health identity that proves the API serving traffic is
# the API that was deployed, and it is the same check the CI deploy
# runs (PR #232's Check 4).
log ""
log "--- Checking the API's served build identity ---"
API_IMAGE=$(docker inspect --format='{{.Config.Image}}' gustale-api 2>/dev/null || echo "MISSING")
API_EXPECTED_SHA=""
case "$API_IMAGE" in
  *gustale-api:*) API_EXPECTED_SHA="${API_IMAGE##*:}" ;;
esac

HEALTH_JSON=$(curl -fsS --max-time 10 "http://127.0.0.1:4000/health" 2>&1) || HEALTH_JSON=""
API_SERVED_SHA=$(printf '%s' "$HEALTH_JSON" \
  | grep -oE '"sha"[[:space:]]*:[[:space:]]*"[0-9a-f]{40}"' \
  | head -1 | grep -oE '[0-9a-f]{40}' || true)

if [ -z "$API_SERVED_SHA" ]; then
  # The API image predates the BUILD_SHA build arg, so it reports no
  # identity. That is not a failure of THIS rebuild -- it is a
  # pre-existing image. Say so explicitly rather than passing
  # silently.
  log "  the API does not report a build identity (its image predates the BUILD_SHA build arg) -- SKIPPED"
  log "  the API container image is: $API_IMAGE"
elif [ -n "$API_EXPECTED_SHA" ] && [ "$API_SERVED_SHA" != "$API_EXPECTED_SHA" ]; then
  log "  ERROR: the API is SERVING $API_SERVED_SHA but its container image says $API_EXPECTED_SHA"
  log "  aborting state-file update"
  exit 1
else
  log "  the API is SERVING $API_SERVED_SHA  OK"
fi

# (3) THE PUBLIC SURFACES MUST ANSWER.
#
# The containers can be healthy while the SITE behind them is not. The
# sitemap check below covers the content; this covers the fact that
# the public hostname answers at all.
#
# gustale.com is the ONLY site now. The retired hosts answer 301, and
# a 301 IS the correct answer for them -- the old check wanted a 200
# from gustale.recipes, which stopped being true the moment the
# redirects went live.
log ""
log "--- Checking that the public site answers ---"
for URL in "https://gustale.com/"; do
  CODE=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "$URL" 2>&1 || echo "000")
  log "  $CODE  $URL"
  if [ "$CODE" != "200" ]; then
    log "  ERROR: $URL did not return 200"
    SHA_FAILED=1
  fi
done

# The retired hosts must REDIRECT, not 404 and not 502. A retired host
# with no redirect is a 404 on every old URL, which is worse than the
# site it used to be.
for URL in "https://gustale.recipes/" "https://recipes.gustale.com/"; do
  CODE=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "$URL" 2>&1 || echo "000")
  log "  $CODE  $URL  (301 is the correct answer)"
  if [ "$CODE" != "301" ]; then
    log "  ERROR: $URL returned $CODE -- the retired host must 301 to gustale.com"
    SHA_FAILED=1
  fi
done
if [ "$SHA_FAILED" = "1" ]; then
  log "  aborting state-file update; a public site is not serving"
  exit 1
fi

#
# THE PRUNE THAT NEVER PRUNED
# ---------------------------
# This step has been reporting "pruned: 0" on every single run, for two
# independent reasons, and BOTH are fixed here.
#
# (1) THE PATTERN NEVER MATCHED. The image list is printed as
#     `{{.Repository}}:{{.Tag}} {{.CreatedAt}}` -- the creation time
#     TRAILS the tag on the same line. The old grep was
#     `grep -E 'live-data-[0-9a-f]{7,}$'`, anchored at the END of the
#     line, so it demanded a line ENDING with the tag. The line ends
#     with the timestamp instead, so it never matched. On top of that
#     the tag does not end with the hash either: it ends with the
#     VARIANT suffix (`-geo`, or the legacy `-recipes`), so even an
#     unanchored pattern for `live-data-<hash>` would not have matched
#     the tag.
#
# (2) THE IN-USE GUARD NEVER MATCHED. The in-use list was built from
#     `docker inspect --format='{{.Image}}'`, which is the image's
#     SHA256 ID, and compared against `$IMG`, which is a `repo:tag`
#     string. Those two can never be equal, so the guard was a no-op
#     too: an image a container was using would have been handed to
#     `docker rmi`.
#
# WHAT IS FIXED
# -------------
#   * the match is on the TAG, taken as field 1 of a `|`-separated
#     format, so the creation time cannot interfere with it;
#   * the tag pattern allows the optional variant suffix;
#   * the in-use guard checks BOTH the `.Config.Image` TAG and the
#     `.Image` ID of every container, running or stopped -- the same
#     standard PR #443 set for the GHCR deploy images;
#   * `docker rmi` is NEVER called with `-f`, so docker itself refuses
#     to remove an image a container refers to;
#   * a prune failure returns 0, so it cannot fail a deployed rebuild.
#
# AND IT DOES NOT FIGHT STEP 7b
# -----------------------------
# Step 7b prunes the GHCR deploy images, keeping the newest 3 per
# repository. This step prunes the LOCAL `live-data-*` tags -- the ones
# the CI deploy makes with `docker tag`, which live in the local
# `gustale-web-geo` repository and in no other. The two sets are
# DISJOINT by repository, so neither can remove an image the other is
# keeping, and an image is never handed to `docker rmi` twice.
#
# The list of repositories this step may touch is the LOCAL ones only,
# and it is written out below rather than derived from a pattern: a
# prune that reaches for "anything that looks like ours" eventually
# reaches for something that is not.
log ""
log "--- Pruning old live-data images, keeping newest 3 ---"
# Get all live-data-* images sorted by creation time (newest first),
# skip the first 3 (keep), and remove the rest. Don't touch images
# that are currently in use by the running containers.
#
# The gustale-web-recipes container was REMOVED on 2026-11-17, after
# the redirects went live. Its image is no longer in use by anything,
# so it is now a candidate for pruning like any other old image.
#
# The in-use list is built from the containers that EXIST, not from a
# hard-coded name: `docker inspect` on a missing container writes to
# stderr and returns nothing, so naming a container that is gone would
# put a non-empty error in the list and make the grep match nothing.
#
# BOTH FORMS OF REFERENCE ARE COMPARED. A container refers to its image
# two ways: by the TAG it was started with (`.Config.Image`) and by the
# image's own ID (`.Image`). Comparing only the ID against a `repo:tag`
# string -- which is what this step used to do -- matches nothing.
IN_USE_TAGS=$(docker ps -a --format '{{.Names}}' 2>/dev/null \
  | while read -r c; do docker inspect --format='{{.Config.Image}}' "$c" 2>/dev/null || true; done \
  | sort -u)
IN_USE_IDS=$(docker ps -a --format '{{.Names}}' 2>/dev/null \
  | while read -r c; do docker inspect --format='{{.Image}}' "$c" 2>/dev/null || true; done \
  | sort -u)
# The image list, with `|` between the fields so the creation time --
# which contains spaces -- cannot be confused with the tag.
#
# THE NEWEST THREE **PER REPOSITORY**. The old pipeline sorted every
# live-data image together and kept three overall, so with two local
# repositories the older one could be emptied entirely. The count is
# per repository, which is also what Step 7b does.
KEEP_LIVE_DATA="${GUSTALE_LIVE_DATA_IMAGE_KEEP:-3}"
PRUNE_LIST=$(docker images --format '{{.Repository}}|{{.Tag}}|{{.CreatedAt}}' 2>/dev/null \
  | awk -F'|' -v keep="$KEEP_LIVE_DATA" '
      # ONLY the local gustale-* repositories. The ghcr.io deploy images
      # are Step 7b'"'"'s, and the two steps must not both touch them.
      $1 ~ /^gustale-/ {
        # The tag, with the OPTIONAL variant suffix: `live-data-<hash>`
        # or `live-data-<hash>-geo` (or the legacy `-recipes`).
        if ($2 ~ /^live-data-[0-9a-f]{7,}(-geo|-recipes)?$/) {
          # The creation time, cut to the date and the clock: it carries
          # a timezone name after it, and the newest must sort first.
          print $1 "|" $2 "|" substr($3, 1, 19)
        }
      }' \
  | sort -t'|' -k1,1 -k3,3r \
  | awk -F'|' -v keep="$KEEP_LIVE_DATA" '{ n = ++seen[$1]; if (n > keep) print $1 ":" $2 }' || true)
PRUNE_COUNT=0
PRUNE_SKIPPED=0
PRUNE_FAILED=0
while IFS= read -r IMG; do
  [ -n "$IMG" ] || continue
  # In use BY TAG: the container was started with this exact tag.
  if printf '%s\n' "$IN_USE_TAGS" | grep -qxF "$IMG"; then
    PRUNE_SKIPPED=$((PRUNE_SKIPPED + 1))
    continue
  fi
  # In use BY ID: the container runs this image, whatever tag it
  # carries now.
  IMG_ID=$(docker image inspect --format '{{.Id}}' "$IMG" 2>/dev/null || true)
  if [ -n "$IMG_ID" ] && printf '%s\n' "$IN_USE_IDS" | grep -qxF "$IMG_ID"; then
    PRUNE_SKIPPED=$((PRUNE_SKIPPED + 1))
    continue
  fi
  # NEVER with -f: without it, docker refuses to remove an image any
  # container refers to, running or stopped.
  if docker rmi "$IMG" >/dev/null 2>&1; then
    PRUNE_COUNT=$((PRUNE_COUNT + 1))
  else
    PRUNE_FAILED=$((PRUNE_FAILED + 1))
  fi
done <<EOF
$PRUNE_LIST
EOF
log "  pruned:  $PRUNE_COUNT"
log "  skipped (in use): $PRUNE_SKIPPED"
log "  failed:  $PRUNE_FAILED"

log ""
log ""
# --- Step 7b: prune the GHCR DEPLOY images, keeping the newest 3 per repo ---
#
# THE 12 GB PROBLEM
# ------------------
# The deploy images are what the running containers are made of, and
# until now NOTHING removed the old ones. The prune above only ever
# looked for LOCAL `live-data-*` tags, so the `ghcr.io/...` images --
# the ones the CI deploy pulls and the ones the timer builds -- piled
# up until they had to be reclaimed BY HAND: roughly 12 GB on
# 2026-12-08.
#
# THE ALLOWLIST IS EXPLICIT
# -------------------------
# Four repositories, written out. A prune that reaches for "anything
# that looks like ours" eventually reaches for something that is not:
# a shared base image, another project's image, the rollback image a
# deploy keeps on purpose. So it is a LIST, and the code below only
# ever removes an image whose repository is IN the list.
#
# `-f` IS NEVER PASSED
# --------------------
# `docker rmi -f` removes an image even when a container still refers
# to it -- which is how the running container's image disappears out
# from under it. WITHOUT `-f`, docker refuses to remove an image that
# any container refers to, running OR stopped, so the rollback image
# a deploy keeps on purpose stays put. The in-use check below is the
# explicit one; the refusal is the backstop.
#
# A FAILURE RETURNS 0
# -------------------
# This runs AFTER the site has been rebuilt and redeployed. A failed
# prune is disk pressure for the NEXT run; it is not a reason to fail
# a rebuild that already shipped the site.
prune_ghcr_deploy_images() {
  local keep="${GUSTALE_GHCR_IMAGE_KEEP:-3}"
  local -a repos=(
    "ghcr.io/consciousclarity/gustalerecetas/gustale-api"
    "ghcr.io/consciousclarity/gustalerecetas/gustale-web-geo"
    "ghcr.io/consciousclarity/gustale.com/gustale-api"
    "ghcr.io/consciousclarity/gustale.com/gustale-web-geo"
  )
  local repo img id listing candidates
  local in_use_tags in_use_ids
  local pruned=0 skipped=0 failed=0

  # THE IMAGES THE CONTAINERS REFER TO. `docker ps -a` covers the
  # running containers AND the ones that exist but are stopped: both
  # keep their image alive.
  in_use_tags=$(docker ps -a --format '{{.Image}}' 2>/dev/null | sort -u || true)
  in_use_ids=$(docker ps -a --format '{{.Names}}' 2>/dev/null \
    | while read -r c; do docker inspect --format='{{.Image}}' "$c" 2>/dev/null || true; done \
    | sort -u || true)

  # The whole image list, once. `|` is the field separator because the
  # repository and the tag can never contain one, while the creation
  # time contains spaces.
  listing=$(docker images --format '{{.Repository}}|{{.Tag}}|{{.CreatedAt}}' 2>/dev/null || true)

  for repo in "${repos[@]}"; do
    # THIS repository's tags only -- the exact match IS the allowlist --
    # newest first, then everything past the newest $keep.
    #
    # The lines are read ONE AT A TIME, never word-split: the creation
    # time contains spaces, and a `for x in $list` would tear an image
    # reference in half.
    candidates=$(printf '%s\n' "$listing" \
      | awk -F'|' -v r="$repo" '$1 == r {print substr($3,1,19) "|" $1 "|" $2}' \
      | sort -t'|' -k1,1 -r \
      | tail -n +$((keep + 1)) \
      | awk -F'|' '{print $2":"$3}' || true)
    while IFS= read -r img; do
      [ -n "$img" ] || continue
      # Never remove an image a container refers to.
      if printf '%s\n' "$in_use_tags" | grep -qxF "$img"; then
        skipped=$((skipped + 1))
        continue
      fi
      id=$(docker image inspect --format '{{.Id}}' "$img" 2>/dev/null || true)
      if [ -n "$id" ] && printf '%s\n' "$in_use_ids" | grep -qxF "$id"; then
        skipped=$((skipped + 1))
        continue
      fi
      # NEVER with -f: docker then refuses to remove an image any
      # container refers to.
      if docker rmi "$img" >/dev/null 2>&1; then
        pruned=$((pruned + 1))
      else
        failed=$((failed + 1))
      fi
    done <<EOF
$candidates
EOF
  done

  log "  ghcr deploy images: pruned $pruned, skipped (in use) $skipped, failed $failed"
  return 0
}

log ""
log "--- Pruning old GHCR deploy images, keeping the newest 3 per repository ---"
prune_ghcr_deploy_images

# --- Step 7c: prune the BUILD CACHE ---
#
# THE 20 GB PROBLEM
# ------------------
# Every rebuild runs `docker build` over a 16,000-page Astro site, and
# every one of them leaves its intermediate layers in the build cache.
# The cache is only reclaimed by hand, so on a host that rebuilds every
# thirty minutes it grows without bound -- it was measured at roughly
# 20 GB of the root filesystem, on a filesystem that was already at
# 93% full.
#
# WHY THE BUILDER CACHE AND NOT THE WHOLE SYSTEM
# ----------------------------------------------
# The system-wide prune removes IMAGES, STOPPED CONTAINERS and unused
# VOLUMES as well as the cache. That is far too broad a tool to run
# automatically on a production host: it would delete the rollback
# images the deploy keeps on purpose, and it would take volumes with
# it.
#
# The builder prune removes BUILD CACHE and nothing else. It cannot
# touch a running container, a tagged image, or a volume -- those are
# not cache. The `until=24h` filter means it only removes cache older
# than a day, so the cache that the NEXT build would have reused is
# still there, and a build that runs immediately after this one is not
# slowed down.
#
# It is also SAFE TO RUN DURING A DEPLOY, because the running
# containers' images are not cache: they are images, and they are
# referenced by the containers.
#
# This is a FUNCTION so it can be tested on its own: the test runs it
# against a stubbed docker and asserts WHICH prune it asked for. A
# guard that cannot be proven to fail is worse than no guard.
prune_build_cache() {
  local before after
  before=$(docker system df --format '{{.Type}} {{.Size}}' 2>/dev/null \
    | grep -i 'build cache' | head -1 || true)
  # ── THE SIZE CEILING ──────────────────────────────────────────────────
  #
  # `until=24h` ALONE HAS NO SIZE CEILING, and on a busy day that is
  # not a slow leak, it is a fast one.
  #
  # The rebuild timer runs every thirty minutes, and each run leaves
  # its intermediate layers in the build cache. On 2026-12-07 -- four
  # deploys plus the half-hourly rebuilds -- the root filesystem went
  # from 72% to 85% in SEVEN AND A HALF HOURS. A time filter only
  # removes what is OLDER than the window, so on a busy day the cache
  # grows faster than the window ever retires it.
  #
  # So there are now TWO filters, and they do different jobs:
  #
  #   --filter "until=6h"      removes the STALE cache, so a build
  #                             that runs right after this one still
  #                             finds the layers it would have
  #                             reused. Six hours is four rebuild
  #                             cycles, which is enough to cover the
  #                             gap between two runs.
  #   --max-used-space 4GB     removes EVERYTHING above a hard ceiling,
  #                             however recent. This is the part that
  #                             makes the bound a BOUND: the cache
  #                             cannot exceed 4 GB no matter how many
  #                             builds happen in a day.
  #
  # THE FLAG IS DETECTED, NOT ASSUMED. Docker's buildx has renamed
  # this flag more than once: the older CLIs spell it `--keep-storage`,
  # and buildx v0.39 (the one on this host) spells it
  # `--max-used-space`. `docker builder prune --help` needs no docker
  # socket, so the script asks it which spelling it has.
  #
  # AND THE COMBINATION IS ALLOWED TO FAIL. If the CLI rejects
  # `--filter` together with the size flag, the prune would remove
  # NOTHING and the cache would keep growing -- which is the exact
  # failure this change exists to prevent, and it would be SILENT. So
  # the size-flag prune is tried first, and if it fails the time
  # filter is tried on its own, which is known to work.
  #
  # Either way it is BUILD CACHE ONLY, exactly like the rest of this
  # command. It cannot touch a running container, a tagged image or a
  # volume: those are not cache.
  local prune_args=(-f --filter "until=6h")
  local size_args=()
  local help_text
  help_text=$(docker builder prune --help 2>&1 || true)
  if printf '%s\n' "$help_text" | grep -q -- '--max-used-space'; then
    size_args=(--max-used-space 4GB)
  elif printf '%s\n' "$help_text" | grep -q -- '--keep-storage'; then
    size_args=(--keep-storage 4GB)
  fi

  local pruned=0
  if [ "${#size_args[@]}" -gt 0 ]; then
    if docker builder prune "${prune_args[@]}" "${size_args[@]}" >/dev/null 2>&1; then
      pruned=1
    fi
  fi
  # The fallback: the time filter alone. It is known to work, and it
  # is better than no prune at all.
  if [ "$pruned" -eq 0 ]; then
    if docker builder prune "${prune_args[@]}" >/dev/null 2>&1; then
      pruned=1
    fi
  fi

  if [ "$pruned" -eq 1 ]; then
    after=$(docker system df --format '{{.Type}} {{.Size}}' 2>/dev/null \
      | grep -i 'build cache' | head -1 || true)
    log "  build cache: ${before:-unknown} -> ${after:-unknown}"
    return 0
  fi
  # A prune failure must NEVER fail a rebuild. If the cache cannot be
  # pruned, the site still needs to be rebuilt, and the disk pressure
  # is a problem the NEXT run will hit again.
  log "  the build cache could not be pruned (this does NOT fail the rebuild)"
  return 0
}

log ""
log "--- Pruning the build cache (older than 6h, capped at 4GB) ---"
prune_build_cache

# --- Step 8: write the new state file ---
log ""
log "--- Writing new state file ---"
STATE_TMP="$STATE_FILE.tmp.$$"
cat >"$STATE_TMP" <<EOF
{
  "contentVersion": "$CURRENT_VERSION",
  "buildSha": "$BUILD_SHA",
  "imageGeo": "$IMAGE_GEO",
  "lastRunAt": "$(date -u +'%Y-%m-%dT%H:%M:%SZ')",
  "prunedImages": $PRUNE_COUNT
}
EOF
mv -f "$STATE_TMP" "$STATE_FILE"
log "  $STATE_FILE written"

log ""
# --- Step 9: the sitemap check on BOTH domains ---
# The rebuild is the thing that most often leaves the two sites out of
# step, so it must verify BOTH. A single-domain check would have called
# the 2026-11-02 state a clean rebuild.
log ""
log "--- Checking both domains' sitemaps ---"
# The check script is installed alongside the rebuild scripts on the
# VPS. It is also looked up relative to this script, so the rebuild
# works when run from a checkout.
CHECK_SCRIPT="/home/deploy/gustale-rebuild/scripts/check-live-sitemaps.sh"
if [ ! -f "$CHECK_SCRIPT" ]; then
  CHECK_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/check-live-sitemaps.sh"
fi
if [ ! -f "$CHECK_SCRIPT" ]; then
  log "ERROR: the sitemap check script is missing ($CHECK_SCRIPT) -- the rebuild cannot verify the two sites"
  exit 1
fi
# THE EXPECTED COUNT IS DERIVED, NOT HARDCODED.
#
# This call used to pass a hardcoded 1531. That number was written for
# the pre-WP-02b vocabulary -- 1474 dishes + 43 families + 12 lineages +
# 2 static -- and it went stale the moment the family vocabulary grew to
# 123 families (1611 URLs).
#
# The check script DERIVES the expected count from the live API. Passing
# an argument OVERRIDES that derivation, so the hardcoded argument
# defeated the whole point of the fix and made the timer fail every run
# even when both sites were serving the correct build.
#
# Observed on 2026-11-16: the timer built and deployed both web images
# correctly, both containers served the right SHA, both sites answered
# 200, and the check STILL failed -- because it compared 1611 against
# 1531. The site was healthy; the assertion was wrong.
#
# The CI workflow was fixed the same way in PR #241 (it calls the script
# with no argument). This is the same fix, applied to the timer.
if ! bash "$CHECK_SCRIPT"; then
  log "ERROR: the sitemap check failed -- one of the two sites is serving a stale build"
  exit 1
fi

log ""
log "=== gustale-rebuild-web OK at $BUILD_SHORT_SHA ==="
log "  newest dish: $NEWEST_DISH_SLUG @ $NEWEST_DISH_UPDATED_AT"
log "  category count: $CATEGORY_COUNT"
log "  image: $IMAGE_GEO"
log "  next run: see gustale-rebuild-web.timer"
