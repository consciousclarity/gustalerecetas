#!/usr/bin/env bash
#
# The rebuild timer's INSTALLER must produce an env file the rebuild
# script can actually run with, and the rebuild script must not
# mis-decide whether to rebuild.
#
# Three real defects, each of which made the timer fail or work
# wrongly, and each of which is invisible by reading the script:
#
#   1. THE INSTALLER DROPPED THE SSH ALIAS. The installer rewrote
#      /home/deploy/gustale-rebuild.env from scratch, keeping only
#      GITHUB_TOKEN* and GUSTALE_BUILD_DIR. The rebuild script needs
#      GUSTALE_REBUILD_SSH_ALIAS and REFUSES to run without it, so
#      installing the timer produced a timer that failed every 30
#      minutes with "GUSTALE_REBUILD_SSH_ALIAS is not set". The
#      installer made the thing it installed unusable.
#
#   2. THE SKIP WAS DECIDED BY A STALE STATE FILE. The state file's
#      buildSha is what the TIMER last built, but CI deploys the web
#      too and never writes that file. So after a CI deploy the state
#      file described a commit that was no longer running, and the
#      timer rebuilt the API's commit every 30 minutes for ever --
#      for a web that already ran the right code.
#
#   3. A SHALLOW FETCH PRODUCED A FALSE REFUSAL. The fetch is
#      --depth=50. If the API serves a commit more than 50 commits
#      back, `merge-base --is-ancestor` cannot find it, so the script
#      refused with "the served commit is not on main" -- when it IS
#      on main, and the only thing missing was depth.
#
# The tests are static where they can be (the installer is read, not
# run -- it needs root and a systemd) and behavioural where they must
# be (the rebuild script is run against a throwaway git repo).
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
INSTALLER="$SCRIPT_DIR/install-rebuild-timer.sh"
REBUILD="$SCRIPT_DIR/rebuild-web-live.sh"

fail=0
ok()  { echo "   PASS  $*"; }
bad() { echo "   FAIL  $*"; fail=1; }

echo "the rebuild timer's installer and skip logic"

if [ ! -f "$INSTALLER" ]; then
  echo "   FAIL  $INSTALLER not found" >&2
  exit 1
fi
if [ ! -f "$REBUILD" ]; then
  echo "   FAIL  $REBUILD not found" >&2
  exit 1
fi

# ===========================================================================
# CASE 1: the installer writes the SSH alias and the API base, and
#         never a rebuild token.
# ===========================================================================
echo ""
echo "--- case 1: the installer writes a usable env file ---"

# The installer is not RUN here: it needs root, a systemd and a real
# checkout. It is READ, and the env-file block is EXECUTED with the
# same shell fragment the installer uses, against a throwaway env
# file. That is the part that matters -- the block is what writes
# the file, and the block is plain shell.
#
# The block is extracted from the installer itself, so this test
# cannot drift from the installer: if the block changes, the test
# tests the new block.
ENV_BLOCK=$(awk '
  /^\{$/ && !seen { block_start = NR; seen = 1; next }
  seen && /^\}$/ { print; exit }
  seen { print }
' "$INSTALLER")

if [ -z "$ENV_BLOCK" ]; then
  bad "case 1: could not find the env-file block in the installer"
else
  TMPENV="$PWD/.test-env-file.$$"
  rm -f "$TMPENV"

  # Run the block with the installer's own variables, in a subshell.
  # HERMES_ENV points at a file that does NOT exist, so the token
  # branch is not taken -- which is the case we want to check (the
  # installer must not depend on a token being present).
  (
    HERMES_ENV="/nonexistent/hermes.env"
    SVC_USER="gustale" SVC_GROUP="gustale"
    TIMER_BUILD_DIR="/home/gustale/gustale-rebuild-checkout"
    GUSTALE_REBUILD_SSH_ALIAS="" GUSTALE_API_BASE=""
    export HERMES_ENV SVC_USER SVC_GROUP TIMER_BUILD_DIR
    unset GUSTALE_REBUILD_SSH_ALIAS GUSTALE_API_BASE
    eval "$ENV_BLOCK"
  ) > "$TMPENV" 2>/dev/null || true

  if [ ! -s "$TMPENV" ]; then
    bad "case 1: the env-file block produced nothing"
  else
    if grep -q "^GUSTALE_REBUILD_SSH_ALIAS=github-gustale-ro$" "$TMPENV"; then
      ok "case 1: it writes GUSTALE_REBUILD_SSH_ALIAS=github-gustale-ro"
    else
      bad "case 1: it does NOT write the default SSH alias"
      sed 's/^/        /' "$TMPENV"
    fi

    if grep -q "^GUSTALE_API_BASE=https://api.gustale.com$" "$TMPENV"; then
      ok "case 1: it writes GUSTALE_API_BASE=https://api.gustale.com"
    else
      bad "case 1: it does NOT write the default API base"
      sed 's/^/        /' "$TMPENV"
    fi

    if grep -q "^GUSTALE_REBUILD_TOKEN=" "$TMPENV"; then
      bad "case 1: it wrote a GUSTALE_REBUILD_TOKEN"
    else
      ok "case 1: it writes NO rebuild token"
    fi

    if grep -q "^GUSTALE_BUILD_DIR=" "$TMPENV"; then
      ok "case 1: it still writes GUSTALE_BUILD_DIR"
    else
      bad "case 1: it dropped GUSTALE_BUILD_DIR"
    fi
  fi
  rm -f "$TMPENV"
fi

# The installer must ALSO REFUSE an env file with no alias, and one
# with a token -- because it is the only thing that writes that file.
if grep -q 'grep -q "\^GUSTALE_REBUILD_SSH_ALIAS=" "\$ENV_FILE"' "$INSTALLER"; then
  ok "case 1: the installer checks the alias it wrote"
else
  bad "case 1: the installer does NOT check the alias it wrote"
fi
if grep -q 'grep -q "\^GUSTALE_REBUILD_TOKEN=" "\$ENV_FILE"' "$INSTALLER"; then
  ok "case 1: the installer refuses an env file carrying a token"
else
  bad "case 1: the installer does NOT refuse a token in the env file"
fi

# ===========================================================================
# CASE 2: the skip is decided by the RUNNING IMAGE, not by the state
#         file's buildSha.
# ===========================================================================
echo ""
echo "--- case 2: the skip follows the running image ---"

# The old condition was:
#
#   { [ "$BUILD_SHA" = "$PREV_BUILD_SHA" ] || [ "$RUNNING_WEB_SHORT" = "$BUILD_SHORT_SHA" ]; }
#
# The first half is the bug: it lets the STATE FILE authorise a skip.
# CI deploys the web and never writes that file, so the state file
# goes stale the moment CI deploys, and the comparison is against a
# commit that may not be running.
if grep -q '\$BUILD_SHA" = "\$PREV_BUILD_SHA"' "$REBUILD"; then
  bad "case 2: the skip still compares BUILD_SHA to the state file's PREV_BUILD_SHA"
else
  ok "case 2: the skip does NOT consult the state file's buildSha"
fi

# The skip must require the running image to match the API's commit.
if grep -q '\$RUNNING_WEB_SHA" = "\$BUILD_SHORT_SHA"' "$REBUILD"; then
  ok "case 2: the skip requires the running image to be the API's commit"
else
  bad "case 2: the skip does NOT require the running image to match"
fi

# And the running image must actually be READ.
if grep -q "docker inspect --format '{{.Config.Image}}' gustale-web-geo" "$REBUILD"; then
  ok "case 2: it reads the running web image"
else
  bad "case 2: it does NOT read the running web image"
fi

# ===========================================================================
# CASE 3: a shallow fetch must not produce a false refusal. The API
#         60 commits behind must still be found.
# ===========================================================================
echo ""
echo "--- case 3: a deep-enough API commit is found, not refused ---"

TMP="$(mktemp -d)"
# STUB_PID is unset in this file -- there is no stub API here. The
# trap must not `kill 0`, which is the whole process group (and
# would take the test runner down with it).
trap 'rm -rf "$TMP"' EXIT

ORIGIN="$TMP/origin"
BUILD="$TMP/build"
mkdir -p "$ORIGIN" "$BUILD"
git -C "$ORIGIN" init -q -b main
git -C "$ORIGIN" config user.email t@example.invalid
git -C "$ORIGIN" config user.name "Test"

# 80 commits on main. The API will serve the FIRST of them -- 79
# commits behind the tip, and deeper than the script's --depth=50.
OLD_SHA=""
for i in $(seq 1 80); do
  echo "line $i" >> "$ORIGIN/f.txt"
  git -C "$ORIGIN" add -A
  git -C "$ORIGIN" commit -q -m "commit $i"
  [ "$i" = "1" ] && OLD_SHA=$(git -C "$ORIGIN" rev-parse HEAD)
done
TIP_SHA=$(git -C "$ORIGIN" rev-parse HEAD)

git -C "$BUILD" init -q -b main
git -C "$BUILD" remote add origin "$ORIGIN"
# A SHALLOW clone, exactly as the script makes it.
git -C "$BUILD" fetch -q --no-tags --depth=50 origin main
git -C "$BUILD" checkout -q --force origin/main

# Does the shallow history contain the old commit?
if git -C "$BUILD" cat-file -e "${OLD_SHA}^{commit}" 2>/dev/null; then
  ok "case 3 (setup): the 50-deep history already contains the old commit"
  SKIP_DEEPEN=1
else
  ok "case 3 (setup): the 50-deep history does NOT contain the old commit"
  SKIP_DEEPEN=0
fi

# Now the deepening. `--deepen` extends the shallow history.
git -C "$BUILD" fetch -q --no-tags --deepen=150 origin main
if git -C "$BUILD" cat-file -e "${OLD_SHA}^{commit}" 2>/dev/null; then
  ok "case 3: deepening to 150 finds the old commit"
else
  bad "case 3: deepening to 150 did NOT find the old commit"
fi

# And the ancestry check must now succeed.
if git -C "$BUILD" merge-base --is-ancestor "$OLD_SHA" "$TIP_SHA"; then
  ok "case 3: the old commit is an ancestor of the tip after deepening"
else
  bad "case 3: the old commit is NOT an ancestor after deepening"
fi

# The SCRIPT must contain the deepening, and it must happen BEFORE
# the refusal.
if grep -q 'rebuild_deepen' "$REBUILD"; then
  ok "case 3: the rebuild script has a deepening fetch"
else
  bad "case 3: the rebuild script has NO deepening fetch"
fi
if grep -q -- '--deepen=' "$REBUILD"; then
  ok "case 3: the deepening uses --deepen (not --depth)"
else
  bad "case 3: the deepening does not use --deepen"
fi

# The deepening must come BEFORE the refusal in the file: a refusal
# that fires first can never be reached by a later deepen.
DEEPEN_LINE=$(grep -n "rebuild_deepen \"\$step\" main" "$REBUILD" | head -1 | cut -d: -f1 || true)
REFUSE_LINE=$(grep -n "is not on main (\$FETCHED_SHA)" "$REBUILD" | head -1 | cut -d: -f1 || true)
if [ -n "$DEEPEN_LINE" ] && [ -n "$REFUSE_LINE" ] && [ "$DEEPEN_LINE" -lt "$REFUSE_LINE" ]; then
  ok "case 3: the deepening happens BEFORE the refusal (line $DEEPEN_LINE < $REFUSE_LINE)"
else
  bad "case 3: the deepening does NOT happen before the refusal (deepen=$DEEPEN_LINE refuse=$REFUSE_LINE)"
fi

# The deepening must be BOUNDED: a foreign commit must end the loop.
if grep -q 'DEEPEN_STEPS="' "$REBUILD"; then
  ok "case 3: the deepening is bounded by a fixed list of steps"
else
  bad "case 3: the deepening is NOT bounded"
fi

# ===========================================================================
# CASE 4 (BEHAVIOURAL): the skip fires when, and only when, the
#         running web image IS the API's commit.
#
# The static checks above prove the shape of the condition. This
# proves it FIRES -- against the real script, with a stubbed docker
# that reports a chosen running image.
#
# The stub is a `docker` shim on PATH, the same technique the
# fail-closed test uses for git. The script reads the running image
# with:
#
#     docker inspect --format '{{.Config.Image}}' gustale-web-geo
#
# so the shim answers that one call with a tag the test chooses, and
# everything else with nothing. The script must then either skip (no
# build) or continue (a build), and the test watches for the build
# marker.
# ===========================================================================
echo ""
echo "--- case 4: the skip fires only when the running image matches ---"

# The stub API, so the script gets past the content check.
STUB_PORT=18741
cat > "$TMP/stub.py" <<'PYEOF'
import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

DISH = {"slug": "test-dish", "updatedAt": "2026-01-01 00:00:00+00"}

class H(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/health"):
            sha = open(sys.argv[2]).read().strip()
            body = json.dumps({"status": "ok", "build": {"sha": sha}}).encode()
        elif "/api/dishes" in self.path:
            body = json.dumps({"dishes": [DISH]}).encode()
        elif "/api/categories" in self.path:
            body = json.dumps({"categories": [{"slug": "c"}]}).encode()
        else:
            self.send_response(404); self.end_headers(); return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *a):
        pass

HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
PYEOF

HEALTH_SHA_FILE="$TMP/health_sha"
echo "$OLD_SHA" > "$HEALTH_SHA_FILE"
python3 "$TMP/stub.py" "$STUB_PORT" "$HEALTH_SHA_FILE" &
STUB_PID=$!
for _ in $(seq 1 40); do
  if curl -fsS --max-time 2 "http://127.0.0.1:$STUB_PORT/api/categories?limit=500" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done
STUB_API="http://127.0.0.1:$STUB_PORT"

# The docker shim: it reports ONE running image, chosen by the test.
DOCKER_SHIM="$TMP/bin"
mkdir -p "$DOCKER_SHIM"
cat > "$DOCKER_SHIM/docker" <<'SHIMEOF'
#!/usr/bin/env bash
# Shim: report the running web image as $STUB_RUNNING_IMAGE, and
# nothing for anything else.
if [ "$1" = "inspect" ] && printf '%s\n' "$@" | grep -q 'gustale-web-geo'; then
  echo "${STUB_RUNNING_IMAGE:-}"
  exit 0
fi
exit 0
SHIMEOF
chmod +x "$DOCKER_SHIM/docker"

# The build dir is a checkout of the origin at the tip, with a shallow
# history -- exactly the production shape.
git -C "$BUILD" fetch -q --no-tags origin main
git -C "$BUILD" checkout -q --force origin/main

# The state file says the content has NOT changed, so the ONLY thing
# that can stop a rebuild is the running image.
#
# The content version is not an arbitrary string: the script computes
# it as "<newest dish updatedAt>|categories=<count>", and the stub
# answers with the dish below. So the state file must carry THAT
# value, or the content check fails first and the skip is never
# reached -- which would make this test prove nothing.
CONTENT_VERSION="2026-01-01 00:00:00+00|categories=1"
STATE="$TMP/state-skip.json"
cat > "$STATE" <<EOF
{"contentVersion": "$CONTENT_VERSION", "buildSha": "$TIP_SHA", "imageRecipes": "x", "imageGeo": "y", "lastRunAt": "2026-01-01T00:00:00Z", "prunedImages": 0}
EOF

run_with_image() {  # $1 = the image tag the docker shim reports, $2 = log file
  set +e
  PATH="$DOCKER_SHIM:$PATH" \
  STUB_RUNNING_IMAGE="$1" \
  GUSTALE_API_BASE="$STUB_API" \
  GUSTALE_BUILD_DIR="$BUILD" \
  GUSTALE_REBUILD_ORIGIN_URL="$ORIGIN" \
  GUSTALE_API_HEALTH_URL="$STUB_API/health" \
  GUSTALE_LOCK_FILE="$TMP/lock-skip" \
  GUSTALE_STATE_FILE="$STATE" \
    bash "$REBUILD" > "$2" 2>&1
  local rc=$?
  set -e
  return $rc
}

# 4a: the running image IS the API's commit -> the timer must SKIP.
run_with_image "ghcr.io/x/gustale-web-geo:live-data-$(git -C "$ORIGIN" rev-parse --short=7 "$OLD_SHA")-geo" "$TMP/skip-match.log" || true
if grep -q "the web already runs the API's commit" "$TMP/skip-match.log"; then
  ok "case 4a: it skipped when the running image IS the API's commit"
else
  bad "case 4a: it did NOT skip when the running image IS the API's commit"
  sed 's/^/        /' "$TMP/skip-match.log" | tail -12
fi

# 4b: the running image is a DIFFERENT commit -> the timer must NOT
#      skip. The state file says the content has not changed, so
#      without the running-image check this is exactly the case that
#      would be skipped wrongly.
run_with_image "ghcr.io/x/gustale-web-geo:live-data-$(git -C "$ORIGIN" rev-parse --short=7 "$TIP_SHA")-geo" "$TMP/skip-miss.log" || true
if grep -q "the web already runs the API's commit" "$TMP/skip-miss.log"; then
  bad "case 4b: it SKIPPED even though the running image is a different commit"
  sed 's/^/        /' "$TMP/skip-miss.log" | tail -12
else
  ok "case 4b: it did NOT skip when the running image is a different commit"
fi

# 4c: the state file's buildSha says the API's commit, but the
#      running image is something else. The STATE FILE MUST NOT be
#      able to authorise a skip -- this is the whole point of the
#      fix, and it is the case CI creates.
cat > "$STATE" <<EOF
{"contentVersion": "$CONTENT_VERSION", "buildSha": "$OLD_SHA", "imageRecipes": "x", "imageGeo": "y", "lastRunAt": "2026-01-01T00:00:00Z", "prunedImages": 0}
EOF
run_with_image "ghcr.io/x/gustale-web-geo:live-data-$(git -C "$ORIGIN" rev-parse --short=7 "$TIP_SHA")-geo" "$TMP/skip-stale-state.log" || true
if grep -q "the web already runs the API's commit" "$TMP/skip-stale-state.log"; then
  bad "case 4c: a STALE state file authorised a skip (the CI-deploy case)"
  sed 's/^/        /' "$TMP/skip-stale-state.log" | tail -12
else
  ok "case 4c: a stale state file did NOT authorise a skip"
fi

kill "$STUB_PID" 2>/dev/null || true

echo ""
if [ "$fail" -eq 0 ]; then
  echo "ALL PASS"
else
  echo "SOME FAILED"
fi
exit "$fail"
