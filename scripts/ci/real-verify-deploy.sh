#!/usr/bin/env bash
# Post-deploy live verification ("Real verify"), executed on the deploy host
# over SSH after `Deploy via SSH`.
#
# Extracted from `.github/workflows/ci.yml` ("Real verify") so every check can
# be unit-tested against mocked docker/curl fixtures instead of living as 300+
# lines of untested inline YAML (#492).
#
# Required environment variables:
#   GITHUB_RUN_ID     GitHub Actions run ID (names /tmp/gustale-deploy-<id>.log)
#   DEPLOY_SHA        Full 40-char commit SHA being deployed
#   DEPLOY_BUILD_DIR  Repo checkout directory on the deploy host
#   DEPLOY_SSH_HOME   Home directory exported for Docker/SSH tooling
#
# Optional overrides (used by tests):
#   DEPLOY_LOG_DIR    Directory holding gustale-deploy-<id>.log (default: /tmp)
#   API_HEALTH_URL    Health endpoint URL (default: https://api.gustale.com/health)
#   LIVE_PAGE_URL     Dish page URL for Check 3 (default: https://gustale.com/dishes/bakso/)
#   LIVE_PAGE_PHRASE  Expected substring on LIVE_PAGE_URL (default: "Indonesian meatball")
set -euo pipefail

export HOME="${DEPLOY_SSH_HOME:?DEPLOY_SSH_HOME not forwarded}"

DEPLOY_LOG_DIR="${DEPLOY_LOG_DIR:-/tmp}"
DEPLOY_LOG="${DEPLOY_LOG_DIR}/gustale-deploy-${GITHUB_RUN_ID:?GITHUB_RUN_ID not forwarded}.log"
SHA="${DEPLOY_SHA:?DEPLOY_SHA not forwarded}"
SHORT_SHA="${SHA:0:7}"
BUILD_DIR="${DEPLOY_BUILD_DIR:?DEPLOY_BUILD_DIR not forwarded}"
API_HEALTH_URL="${API_HEALTH_URL:-https://api.gustale.com/health}"
LIVE_PAGE_URL="${LIVE_PAGE_URL:-https://gustale.com/dishes/bakso/}"
PHRASE="${LIVE_PAGE_PHRASE:-Indonesian meatball}"
FAILED=0

# --- Check 1: deploy log ---
echo "--- Check 1: deploy log ---"
if [ ! -f "$DEPLOY_LOG" ]; then
  echo "::error::Deploy log $DEPLOY_LOG not found. The deploy step did not write a log file."
  FAILED=1
else
  echo "--- $DEPLOY_LOG ---"
  cat "$DEPLOY_LOG"
  echo "--- end ---"
  if grep -qE "^DEPLOY_FAILED_AT=" "$DEPLOY_LOG"; then
    FAILED_AT=$(grep -E "^DEPLOY_FAILED_AT=" "$DEPLOY_LOG" | head -1)
    echo "::error::Deploy reported failure: $FAILED_AT"
    FAILED=1
  fi
  if ! grep -qE "^DEPLOY_EXIT_CODE=0$" "$DEPLOY_LOG"; then
    echo "::error::Deploy did not report DEPLOY_EXIT_CODE=0"
    FAILED=1
  fi
fi

# --- Check 2: docker inspect — containers on the deploy SHA ---
echo ""
echo "--- Check 2: docker inspect SHA ---"
EXPECTED_API="gustale-api:${SHA}"
EXPECTED_GEO="gustale-web-geo:live-data-${SHORT_SHA}-geo"

echo "--- container/image inventory ---"
docker ps -a --format '  {{.Names}}\t{{.Image}}\t{{.Status}}' 2>&1 || true
echo "--- gustale-* images present locally ---"
docker images --format '  {{.Repository}}:{{.Tag}}\t{{.CreatedSince}}' 2>&1 \
  | grep -E 'gustale-(api|web)' || echo "  (none)"

for ENTRY in "gustale-api:${EXPECTED_API}" "gustale-web-geo:${EXPECTED_GEO}"; do
  NAME="${ENTRY%%:*}"
  EXPECT_SUFFIX="${ENTRY#*:}"
  if ! docker inspect "$NAME" >/dev/null 2>&1; then
    echo "::error::Container $NAME is missing"
    FAILED=1
    continue
  fi
  IMAGE=$(docker inspect --format='{{.Config.Image}}' "$NAME" 2>/dev/null)
  case "$IMAGE" in
    *"$EXPECT_SUFFIX")
      echo "  $NAME: image=$IMAGE  OK"
      ;;
    *)
      echo "::error::$NAME: image=$IMAGE  expected suffix '$EXPECT_SUFFIX'"
      echo "::error::$NAME expected tag: $EXPECT_SUFFIX"
      echo "::error::$NAME actual   tag: ${IMAGE##*:}"
      echo "::error::$NAME actual  image: $IMAGE"
      FAILED=1
      ;;
  esac
done

# --- Check 2b: the SERVED build SHA ---
echo ""
echo "--- Check 2b: the SERVED build SHA ---"
SERVED_SHA=""
HEALTH_BODY=$(curl -fsS --max-time 20 "$API_HEALTH_URL" 2>&1) || {
  echo "::error::could not read the API health endpoint ($API_HEALTH_URL)"
  HEALTH_BODY=""
}
if [ -n "$HEALTH_BODY" ]; then
  SERVED_SHA=$(printf '%s' "$HEALTH_BODY" |
    sed -n 's/.*"sha"[[:space:]]*:[[:space:]]*"\([0-9a-f]\{7,40\}\).*/\1/p' | head -1)
  echo "  served sha: ${SERVED_SHA:-<not reported>}"
  if [ -z "$SERVED_SHA" ]; then
    echo "::warning::the API did not report a build SHA (the image predates the BUILD_SHA build arg)"
  elif [ "$SERVED_SHA" != "$SHA" ]; then
    echo "::error::THE SERVED SHA DOES NOT MATCH THE DEPLOYED SHA"
    echo "::error::  expected (the SHA being deployed): $SHA"
    echo "::error::  served  (what answered the request): $SERVED_SHA"
    echo "::error::the running API is NOT the build this deploy shipped"
    FAILED=1
  else
    echo "  served sha == deployed sha  OK"
  fi
else
  echo "::error::the API health check failed -- the deploy cannot be verified"
  FAILED=1
fi

# --- Check 3: live page renders the longDescription ---
echo ""
echo "--- Check 3: live page phrase ---"
PAGE=$(curl -fsS --max-time 10 "$LIVE_PAGE_URL" 2>&1) || {
  echo "::error::curl $LIVE_PAGE_URL failed"
  FAILED=1
}
# Use bash pattern match (no pipeline to `grep -q`) to avoid SIGPIPE (141) under pipefail.
if [ -n "${PAGE:-}" ] && [[ "$PAGE" == *"$PHRASE"* ]]; then
  echo "  $LIVE_PAGE_URL contains '$PHRASE'  OK"
else
  echo "::error::$LIVE_PAGE_URL does not contain '$PHRASE' (live data not on the page)"
  FAILED=1
fi

# --- Check 3b: every web container serves this run's SHA ---
echo ""
echo "--- Check 3: every web container serves this run's SHA ---"
for NAME in gustale-web-geo; do
  if ! docker inspect "$NAME" >/dev/null 2>&1; then
    echo "::error::Container $NAME is missing"
    FAILED=1
    continue
  fi
  IMAGE=$(docker inspect --format='{{.Config.Image}}' "$NAME" 2>/dev/null)
  case "$IMAGE" in
    *"live-data-${SHORT_SHA}-"*)
      echo "  $NAME: $IMAGE  OK"
      ;;
    *)
      echo "::error::$NAME is serving $IMAGE -- expected a live-data-${SHORT_SHA}-* image"
      echo "::error::$NAME expected tag: live-data-${SHORT_SHA}-*"
      echo "::error::$NAME actual   tag: ${IMAGE##*:}"
      FAILED=1
      ;;
  esac
done

# --- Check 4: both domains' sitemaps ---
echo ""
echo "--- Check 4: both domains' sitemaps ---"
if ! bash "$BUILD_DIR/scripts/check-live-sitemaps.sh"; then
  echo "::error::the sitemap check failed -- one of the two sites is serving a stale build"
  FAILED=1
fi

# --- Check 5: public dish pages ---
echo ""
echo "--- Check 5: public dish pages ---"
if ! bash "$BUILD_DIR/scripts/check-live-dish-pages.sh" "$SHA"; then
  echo "::error::the dish-page check failed -- the site is serving not-found pages in place of dish pages"
  FAILED=1
fi

if [ "$FAILED" = "1" ]; then
  echo ""
  echo "::error::Real verify FAILED for run $GITHUB_RUN_ID at SHA $SHORT_SHA"
  exit 1
fi
echo ""
echo "=== Real verify OK for run $GITHUB_RUN_ID at SHA $SHORT_SHA ==="
