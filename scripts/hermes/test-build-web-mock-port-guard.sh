#!/bin/bash
# The build's NETWORK, and the mock's PORT, proven.
#
# Run: bash scripts/hermes/test-build-web-mock-port-guard.sh
#
# WHY THIS TEST EXISTS
# -------------------
# A snapshot build once baked the WRONG DATA and still went green.
#
# The chain was:
#
#   1. a stray mock-api.mjs was left running on the HOST, holding
#      :8742;
#   2. the build ran `docker build --network host`, so the build
#      container shared the HOST's network namespace -- which means the
#      container's :8742 WAS the host's :8742;
#   3. the container's own mock could not bind, and died with
#      EADDRINUSE;
#   4. `wait-for-api.mjs` polls /health and exits 0 on the FIRST 200.
#      It cannot tell WHOSE mock answered, so it was satisfied by the
#      HOST's stray mock;
#   5. Astro baked the committed capture (1,463 dishes) instead of the
#      live snapshot (1,435).
#
# A green build with the wrong data is the worst kind of bug: nothing
# downstream can tell, because nothing downstream looks.
#
# The fix has TWO layers, and this test proves both:
#
#   a) the Dockerfile checks that the container's own mock is STILL
#      ALIVE after the wait, and aborts loudly if it is not -- so an
#      unknown listener can never answer the health check;
#   b) build-web-live.sh passes `--network host` ONLY for
#      BUILD_DATA_SOURCE=live. For snapshot and mock the build reaches
#      nothing on the host, so the host network buys them nothing --
#      and it is precisely what let the container's :8742 collide with
#      the host's.
#
# The Dockerfile layer is asserted HERE (the file's own text), because
# a Dockerfile cannot be executed by this test -- there is no docker on
# the CI runner and no image to build. The build-web-live.sh layer is
# asserted by RUNNING the script against a docker stub, which records
# the network each build was given.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$REPO_ROOT/scripts/hermes/build-web-live.sh"
DOCKERFILE="$REPO_ROOT/apps/web/Dockerfile"

PASS=0
FAIL=0
check() {
  local label="$1" got="$2" want="$3"
  if [ "$got" = "$want" ]; then
    echo "  OK   $label (got '$got')"
    PASS=$((PASS + 1))
  else
    echo "  FAIL $label (got '$got', want '$want')"
    FAIL=$((FAIL + 1))
  fi
}
check_contains() {
  local label="$1" haystack="$2" needle="$3"
  if printf '%s' "$haystack" | grep -qF -- "$needle"; then
    echo "  OK   $label"
    PASS=$((PASS + 1))
  else
    echo "  FAIL $label -- it does not mention: $needle"
    FAIL=$((FAIL + 1))
  fi
}
check_absent() {
  local label="$1" haystack="$2" needle="$3"
  if printf '%s' "$haystack" | grep -qF -- "$needle"; then
    echo "  FAIL $label -- it mentions: $needle"
    FAIL=$((FAIL + 1))
  else
    echo "  OK   $label"
    PASS=$((PASS + 1))
  fi
}

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin"

# A docker stub that records the -t tags, the BUILD_SHA and the NETWORK
# each build was given, and answers the provenance read the way a real
# image would, plus a curl stub.
#
# The shared stub is scripts/hermes/docker-stub.sh: it also answers
# `docker run ... cat .../.build-sha` with the BUILD_SHA the image was
# built with, because build-web-live.sh PROVES the image's provenance
# before it pushes, and a stub that cannot be read from makes the real
# script refuse to proceed.
# shellcheck source=scripts/hermes/docker-stub.sh
. "$(dirname "$0")/docker-stub.sh"
export DOCKER_BUILT="$TMP/built.txt"
export DOCKER_BUILT_SHA="$TMP/built-sha.txt"
export DOCKER_BUILT_NETWORK="$TMP/built-network.txt"
: > "$DOCKER_BUILT"
: > "$DOCKER_BUILT_SHA"
: > "$DOCKER_BUILT_NETWORK"
write_docker_stub "$TMP/bin/docker"
cat > "$TMP/bin/curl" <<'EOF'
#!/usr/bin/env bash
echo '{"status":"ok"}'
EOF
chmod +x "$TMP/bin/curl"

SHA="0123456789abcdef0123456789abcdef01234567"
BUILD_DATE="2026-11-17"

run_build() {
  # run_build <extra env assignments...>
  : > "$DOCKER_BUILT"
  : > "$DOCKER_BUILT_NETWORK"
  ( cd "$REPO_ROOT" && \
    PATH="$TMP/bin:$PATH" \
    GITHUB_REPOSITORY="consciousclarity/gustale.com" \
    GUSTALE_NO_PUSH=1 \
    GUSTALE_WEB_LIVE_TAG_FILE="$TMP/tag.env" \
    GUSTALE_BUILD_DATE="$BUILD_DATE" \
    "$@" \
    bash "$SCRIPT" "$SHA" ) > "$TMP/out.log" 2>&1
  echo $?
}

networks() {
  # The distinct networks the builds were given, one per line.
  sort -u "$DOCKER_BUILT_NETWORK" 2>/dev/null | tr '\n' ' ' | sed 's/ $//'
}

echo "=== 1. A SNAPSHOT build does NOT get --network host ==="
# This is the whole bug: under the host network the container's :8742
# is the host's :8742, and a stray host mock there steals it.
rc=$(run_build env GUSTALE_SKIP_SNAPSHOT=1 GUSTALE_BUILD_DATA_SOURCE=snapshot)
check "the exit code" "$rc" "0"
check "the networks the build was given" "$(networks)" ""

echo
echo "=== 2. A MOCK build does NOT get --network host either ==="
rc=$(run_build env GUSTALE_BUILD_DATA_SOURCE=mock)
check "the exit code" "$rc" "0"
check "the networks the build was given" "$(networks)" ""

echo
echo "=== 3. A LIVE build DOES get --network host ==="
# live is the one mode that talks to the host's API on 127.0.0.1:4000,
# and the default bridge network routes 127.0.0.1 to the CONTAINER's
# own loopback. So it must keep the host network.
rc=$(run_build env GUSTALE_BUILD_DATA_SOURCE=live)
check "the exit code" "$rc" "0"
check "the networks the build was given" "$(networks)" "host"

echo
echo "=== 4. The Dockerfile checks that ITS OWN mock is still alive ==="
# The other layer: even on the host network, or with a stray listener
# on some other port, the build must not bake a listener it does not
# own. `kill -0 "$MOCK_PID"` is the check -- it asks the OS whether
# that PID is still there, without signalling it.
DOCKER_TEXT="$(cat "$DOCKERFILE")"
check_contains "the Dockerfile checks the mock's own process" \
  "$DOCKER_TEXT" 'kill -0 "$MOCK_PID"'
check_contains "the Dockerfile aborts when the mock is gone" \
  "$DOCKER_TEXT" "exit 1"
check_contains "the Dockerfile says what went wrong" \
  "$DOCKER_TEXT" "EXITED during the build"
# The check must come AFTER the health wait, or it proves nothing:
# the mock is expected to die between the start and the wait.
WAIT_LINE="$(printf '%s' "$DOCKER_TEXT" | grep -n 'wait-for-api.mjs http://127.0.0.1:8742' | head -1 | cut -d: -f1)"
KILL_LINE="$(printf '%s' "$DOCKER_TEXT" | grep -n 'kill -0 "\$MOCK_PID"' | head -1 | cut -d: -f1)"
if [ -n "$WAIT_LINE" ] && [ -n "$KILL_LINE" ] && [ "$KILL_LINE" -gt "$WAIT_LINE" ]; then
  echo "  OK   the liveness check comes AFTER the health wait (line $KILL_LINE > $WAIT_LINE)"
  PASS=$((PASS + 1))
else
  echo "  FAIL the liveness check must come after the health wait (wait=$WAIT_LINE kill=$KILL_LINE)"
  FAIL=$((FAIL + 1))
fi

echo
echo "=== 5. The script's own comments say WHY ==="
SCRIPT_TEXT="$(cat "$SCRIPT")"
check_contains "the script explains the conditional network" \
  "$SCRIPT_TEXT" "ONLY for BUILD_DATA_SOURCE=live"
check_contains "the script names the EADDRINUSE failure it prevents" \
  "$SCRIPT_TEXT" "EADDRINUSE"

echo
echo "=== $PASS passed, $FAIL failed ==="
[ "$FAIL" -eq 0 ] || exit 1
echo "WEB_BUILD_MOCK_PORT_GUARD_OK=1"
