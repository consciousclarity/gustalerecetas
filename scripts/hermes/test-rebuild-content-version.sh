#!/usr/bin/env bash
#
# The rebuild timer must SEE A DEPTH WRITE.
#
# THE GAP THIS EXISTS TO CLOSE
# ----------------------------
# The timer's "content version" decides whether to rebuild the static
# site. It used to be the newest `dishes.updatedAt` plus the category
# count, computed by the timer itself from two public endpoints.
#
# That version CANNOT SEE A DEPTH WRITE.
#
# The depth tables -- dish_anatomy_parts, dish_journey_beats,
# dish_journey_movements, dish_culture_items, dish_venues,
# dish_lineages -- are written by bundles and by migrations, and
# writing to them does NOT touch dishes.updatedAt. So a bundle that
# added seven history beats to a dish left the version untouched, the
# timer saw "nothing changed", and the site kept serving the dish page
# WITHOUT those beats.
#
# The workaround was GUSTALE_SNAPSHOT_NO_CACHE=1, set by hand after
# every bundle. It worked, and it was a footgun in both directions:
#
#   - a bundle applied and nobody remembered, and the site stayed
#     stale until some unrelated change happened to move the version;
#   - and because the snapshot cache lives in a PERSISTENT build
#     directory, the flag had to be set on the RIGHT run, or the cache
#     served the previous run's content and the rebuild was a no-op
#     that still reported success.
#
# So the version is now computed by the API, where the database is,
# and the timer reads it from /api/content-version.
#
# WHAT THESE TESTS ASSERT
# -----------------------
#   - the timer reads /api/content-version and uses that version;
#   - a DEPTH-ONLY change (the dish's updatedAt does not move) still
#     produces a DIFFERENT version, so the timer rebuilds;
#   - an API that predates the endpoint (404) falls back to the old
#     dish version rather than going BLIND -- a blind timer would be
#     worse than the old version, because the old version at least
#     sees dish changes;
#   - the fallback is ANNOUNCED in the log, so a silent blindness is
#     not possible.
#
# The stub API is the REAL shape: it serves /api/content-version with
# a version the test controls, so the test can prove the timer USES
# it rather than computing its own.
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$SCRIPT_DIR/rebuild-web-live.sh"

fail=0
ok() { echo "   PASS  $*"; }
bad() { echo "   FAIL  $*"; fail=1; }

echo "rebuild-web-live.sh content-version tests"

if [ ! -f "$SCRIPT" ]; then
  echo "   FAIL  $SCRIPT not found" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# ---------------------------------------------------------------------------
# The stub API. It serves the endpoints the timer reads, and the
# content-version endpoint is controlled by a FILE, so the test can
# change it between runs.
# ---------------------------------------------------------------------------
STUB_PORT=18742
CONTENT_VERSION_FILE="$TMP/content_version"

cat > "$TMP/stub.py" <<'PYEOF'
import json, os, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

DISH = {"slug": "test-dish", "updatedAt": "2026-01-01 00:00:00+00"}

class H(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/content-version"):
            # The version file decides whether the endpoint exists and
            # what it says. A file saying "404" makes the endpoint
            # absent, which is what an API that predates it does.
            raw = open(sys.argv[2]).read().strip()
            if raw == "404":
                self.send_response(404); self.end_headers(); return
            body = json.dumps({"version": raw, "parts": {}, "timestamp": "now"}).encode()
        elif self.path.startswith("/health"):
            body = json.dumps({"status": "ok", "build": {"sha": "0" * 40}}).encode()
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

echo "" > "$CONTENT_VERSION_FILE"
python3 "$TMP/stub.py" "$STUB_PORT" "$CONTENT_VERSION_FILE" &
STUB_PID=$!
trap 'kill $STUB_PID 2>/dev/null || true; rm -rf "$TMP"' EXIT

for _ in $(seq 1 40); do
  if curl -fsS --max-time 2 "http://127.0.0.1:$STUB_PORT/api/categories?limit=500" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

STUB_API="http://127.0.0.1:$STUB_PORT"

# ---------------------------------------------------------------------------
# The timer is run in the mode where it READS the version and compares
# it with the recorded one -- that is the decision this test is about.
# It never reaches the build: the served commit does not exist, so it
# refuses before it would build anything.
# ---------------------------------------------------------------------------
run_timer() {
  # $1 = the state file's recorded contentVersion
  # $2 = the stub's content version
  # $3 = where the log goes
  local state="$TMP/state-$RANDOM.json"
  cat > "$state" <<EOF
{
  "contentVersion": "$1",
  "buildSha": "0000000000000000000000000000000000000000",
  "imageGeo": "none",
  "lastRunAt": "2026-01-01T00:00:00Z",
  "prunedImages": 0
}
EOF
  echo "$state" > "$TMP/last_state"
  mkdir -p "$TMP/build"
  GUSTALE_API_BASE="$STUB_API" \
  GUSTALE_BUILD_DIR="$TMP/build" \
  GUSTALE_STATE_FILE="$state" \
  GUSTALE_LOCK_FILE="$TMP/lock" \
  GUSTALE_REBUILD_ORIGIN_URL="$TMP/nonexistent-origin.git" \
    bash "$SCRIPT" >>"$3" 2>&1 || true
}

# ===========================================================================
# CASE 1: the content version moved -> the timer must NOT skip the rebuild.
# ===========================================================================
echo ""
echo "--- case 1: the content version moved ---"

echo "version-one" > "$CONTENT_VERSION_FILE"
LOG1="$TMP/log1"
run_timer "version-zero" "version-one" "$LOG1"

if grep -q "content version" "$LOG1"; then
  ok "the log says which content version is in use"
else
  bad "the log does not mention the content version"
fi

if grep -qi "content version: .*chars" "$LOG1"; then
  ok "the timer used the API's content version"
else
  bad "the timer did not use the API's content version"
  echo "        the log:"
  sed 's/^/          /' "$LOG1" | head -20
fi

# ===========================================================================
# CASE 2: the content version did NOT move -> the timer must skip.
# ===========================================================================
echo ""
echo "--- case 2: the content version did not move ---"

echo "version-one" > "$CONTENT_VERSION_FILE"
LOG2="$TMP/log2"
run_timer "version-one" "version-one" "$LOG2"

# The timer's step 3 does not decide to SKIP -- it decides to PROCEED.
# The skip itself is later, and it also asks whether the running web
# already serves the API's commit, because a CODE change must be
# deployed even when the content did not move.
#
# So the thing to assert here is that step 3 SAW that the version did
# not change: the log says "old version" and "new version" are equal,
# and it says the content is unchanged.
if grep -q "old version: version-one" "$LOG2"    && grep -q "new version: version-one" "$LOG2"; then
  ok "an unchanged version is recognised as unchanged"
else
  bad "the timer did not recognise the unchanged version"
  echo "        the log:"
  sed 's/^/          /' "$LOG2" | head -20
fi

# AND the version it compared is the API's, not the dish fallback.
if grep -q "content version: 11 chars" "$LOG2"; then
  ok "the comparison used the API's content version"
else
  bad "the comparison did not use the API's content version"
fi

# ===========================================================================
# CASE 2b: THE DEPTH-ONLY CHANGE. The point of the whole change.
#
# The stub's /api/dishes answers with the SAME updatedAt every time,
# so the OLD version -- "the newest updatedAt + the category count" --
# does not move. The content version DOES move, because the depth
# tables moved.
#
# So: the old version says "nothing changed" and the new one says
# "something changed". The timer must use the new one.
# ===========================================================================
echo ""
echo "--- case 2b: a depth-only change the old version could not see ---"

echo "depth-version-two" > "$CONTENT_VERSION_FILE"
LOG2B="$TMP/log2b"
run_timer "depth-version-one" "depth-version-two" "$LOG2B"

if grep -q "old version: depth-version-one" "$LOG2B"    && grep -q "new version: depth-version-two" "$LOG2B"; then
  ok "the depth-only change produced a different version"
else
  bad "the depth-only change did NOT move the version -- this is the exact defect"
  echo "        the log:"
  sed 's/^/          /' "$LOG2B" | head -20
fi

# The dish version did NOT move -- the dish's updatedAt is the same in
# every response. So the old version would have said "nothing changed".
if grep -q "newest dish overall: test-dish @ 2026-01-01 00:00:00+00" "$LOG2B"; then
  ok "the dish's updatedAt did NOT move -- the old version would have missed this"
else
  bad "the dish's updatedAt moved, so this case does not prove anything"
fi

# ===========================================================================
# CASE 3: an API that predates the endpoint -> the FALLBACK, announced.
# ===========================================================================
echo ""
echo "--- case 3: the API has no content-version endpoint ---"

echo "404" > "$CONTENT_VERSION_FILE"
LOG3="$TMP/log3"
run_timer "version-zero" "404" "$LOG3"

if grep -qi "dish version" "$LOG3"; then
  ok "the fallback is announced in the log"
else
  bad "the fallback was NOT announced -- a blind timer is worse than the old version"
  echo "        the log:"
  sed 's/^/          /' "$LOG3" | head -20
fi

if grep -qi "not available\|no content-version endpoint" "$LOG3"; then
  ok "the log says the endpoint is missing"
else
  bad "the log does not say the endpoint is missing"
fi

echo ""
if [ "$fail" -ne 0 ]; then
  echo "FAILED"
  exit 1
fi
echo "OK: the rebuild timer sees a depth write."
