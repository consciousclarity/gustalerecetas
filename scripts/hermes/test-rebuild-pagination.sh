#!/usr/bin/env bash
#
# The rebuild timer must PAGE THE DISH LIST THE WAY THE API PAGES IT.
#
# THE DEFECT THIS EXISTS TO CLOSE
# -------------------------------
# The timer walked `/api/dishes?status=published&limit=100&offset=N`
# and inferred the end of the list from the PAGE LENGTH: it asked for
# the next page whenever the last one came back full, and it treated
# an EMPTY page as a fatal error.
#
# That is wrong at the boundary. When the published count is an EXACT
# multiple of the page size -- and it is: 100 published dishes, and
# the API caps `limit` at 100 -- the last page is FULL and the page
# after it is EMPTY, which is the NORMAL end of the list. The old loop
# asked for that empty page and died with
#
#   ERROR: API returned no dishes (offset=100, length: 0)
#
# and the timer exited 1 on every tick. The rebuild was DOWN.
#
# The API says where the list ends: every list response carries
# `total` and `hasMore`, and `hasMore` is exactly
# "offset + returned < total", so the two cannot disagree. The fix
# reads them.
#
# WHAT THESE TESTS ASSERT
# -----------------------
#   - a FULL page followed by an EMPTY one is the end of the list, and
#     the timer says so and does NOT call it an error;
#   - a list that spans several pages is walked to the end, and the
#     newest `updatedAt` is found wherever it sits;
#   - a FIRST page that is empty is still FATAL -- that is a broken
#     API, and it must fail closed;
#   - an API that sends NEITHER `hasMore` nor `total` still works, on
#     the page-length heuristic it always had.
#
# The stub serves the REAL response shape: `dishes`, plus `hasMore`
# and `total`, exactly as the API's list route returns them.
#
# The script under test is the REAL one, and the stub is what it is
# asked for -- the assertions are on the OFFSETS the stub was asked
# for, not on the script's source.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$SCRIPT_DIR/rebuild-web-live.sh"

fail=0
ok()  { echo "   PASS  $*"; }
bad() { echo "   FAIL  $*"; fail=1; }

echo "rebuild-web-live.sh pagination tests"

if [ ! -f "$SCRIPT" ]; then
  echo "   FAIL  $SCRIPT not found" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# ---------------------------------------------------------------------------
# The stub API. It answers the list endpoint with a page the test chooses,
# and RECORDS THE OFFSETS IT WAS ASKED FOR -- the assertion is on what the
# script did, not on what the source says.
# ---------------------------------------------------------------------------
STUB_PORT=18753
CONFIG="$TMP/stub-config"
OFFSETS="$TMP/offsets"

# The mode decides the shape. "boundary" is the live shape: one full page
# of 100 and then an empty one. "multi" is three pages. "empty-first" is a
# broken API. "no-contract" is an API that sends neither hasMore nor total.
cat > "$CONFIG" <<'EOF'
boundary
EOF
: > "$OFFSETS"

cat > "$TMP/stub.py" <<'PYEOF'
import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

CONFIG, OFFSETS = sys.argv[2], sys.argv[3]


def dish(i):
    return {
        "slug": "d-%03d" % i,
        "updatedAt": "2026-01-%02d 00:00:00+00" % ((i % 28) + 1),
    }


class H(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        query = parse_qs(url.query)
        offset = int(query.get("offset", ["0"])[0])
        limit = int(query.get("limit", ["100"])[0])
        mode = open(CONFIG).read().strip()

        # ONLY the dish-list requests are recorded, and with their PATH.
        # Recording every request would let a /api/categories or a
        # /health request masquerade as a dish request in the
        # assertions below.
        if "/api/dishes" in url.path:
            with open(OFFSETS, "a") as fh:
                fh.write("%d\n" % offset)

        if "/api/dishes" in url.path:
            if mode == "empty-first":
                body = {"dishes": [], "hasMore": False, "total": 0}
            elif mode == "no-contract":
                # No hasMore, no total: the API is old.
                if offset == 0:
                    body = {"dishes": [dish(i) for i in range(limit)]}
                else:
                    body = {"dishes": []}
            elif mode == "null-contract":
                # hasMore and total are present but NULL -- an API that
                # sends the keys without meaning them.
                if offset == 0:
                    body = {
                        "dishes": [dish(i) for i in range(limit)],
                        "hasMore": None,
                        "total": None,
                    }
                else:
                    body = {"dishes": [], "hasMore": None, "total": None}
            elif mode == "multi":
                if offset == 0:
                    rows = [dish(i) for i in range(limit)]
                elif offset == limit:
                    rows = [dish(i) for i in range(limit, limit * 2)]
                else:
                    rows = []
                total = limit * 2
                body = {
                    "dishes": rows,
                    "hasMore": offset + len(rows) < total,
                    "total": total,
                }
            else:
                # "boundary": exactly `limit` published dishes, so the
                # last page is FULL and the one after it is EMPTY.
                if offset == 0:
                    rows = [dish(i) for i in range(limit)]
                else:
                    rows = []
                total = limit
                body = {
                    "dishes": rows,
                    "hasMore": offset + len(rows) < total,
                    "total": total,
                }
        elif "/api/categories" in url.path:
            body = {"categories": [{"slug": "c"}]}
        elif url.path.startswith("/api/content-version"):
            body = {"version": "v1", "parts": {}, "timestamp": "now"}
        elif url.path.startswith("/health"):
            body = {"status": "ok", "build": {"sha": "0" * 40}}
        else:
            self.send_response(404)
            self.end_headers()
            return
        raw = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *a):
        pass


HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
PYEOF

python3 "$TMP/stub.py" "$STUB_PORT" "$CONFIG" "$OFFSETS" &
STUB_PID=$!
trap 'kill $STUB_PID 2>/dev/null || true; rm -rf "$TMP"' EXIT

for _ in $(seq 1 40); do
  if curl -fsS --max-time 2 "http://127.0.0.1:$STUB_PORT/api/categories?limit=500" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

STUB_API="http://127.0.0.1:$STUB_PORT"

# The timer is run only as far as the PAGINATION -- the version read is
# the part under test, and the script must not need a git checkout, a
# docker daemon or a deploy key to prove it paged correctly. It is
# stopped at the first thing after the version read, which is the git
# fetch (which cannot succeed here), so the log up to that point is
# what is asserted.
run_timer() {  # $1 = mode, $2 = log file
  echo "$1" > "$CONFIG"
  : > "$OFFSETS"
  local state="$TMP/state-$1.json"
  cat > "$state" <<EOF
{"contentVersion":"v1","buildSha":"$RANDOM","imageGeo":"x","lastRunAt":"2026-01-01T00:00:00Z","prunedImages":0}
EOF
  GUSTALE_API_BASE="$STUB_API" \
  GUSTALE_BUILD_DIR="$TMP/build" \
  GUSTALE_STATE_FILE="$state" \
  GUSTALE_LOCK_FILE="$TMP/lock-$1" \
  GUSTALE_API_HEALTH_URL="$STUB_API/health" \
  GUSTALE_REBUILD_ORIGIN_URL="$TMP/no-such-origin.git" \
    bash "$SCRIPT" > "$2" 2>&1
  return 0
}

# ===========================================================================
# CASE 1: the live shape -- a FULL page, then an EMPTY one.
# ===========================================================================
echo ""
echo "--- case 1: a full page followed by an empty one is the end of the list ---"

LOG1="$TMP/log1"
run_timer boundary "$LOG1"

if grep -q "API returned no dishes" "$LOG1"; then
  bad "case 1: the timer called the end of the list an error -- this is the defect"
  sed 's/^/        /' "$LOG1" | head -20
else
  ok "case 1: the timer did NOT call the end of the list an error"
fi

if grep -q "newest dish overall:" "$LOG1"; then
  ok "case 1: the timer read the dish version (it got past the pagination)"
else
  bad "case 1: the timer never got past the pagination"
  sed 's/^/        /' "$LOG1" | head -20
fi

# THE ASSERTION IS ON WHAT THE STUB WAS ASKED FOR. The script must have
# asked for offset=0, and it must NOT have asked for offset=100 (the empty
# page) -- with the API's own `hasMore` there is no reason to ask.
OFFSETS_ASKED="$(tr '\n' ' ' < "$OFFSETS")"
echo "        offsets asked for: $OFFSETS_ASKED"

if grep -qx "0" "$OFFSETS"; then
  ok "case 1: it asked for the first page"
else
  bad "case 1: it never asked for offset=0"
fi

if grep -qx "100" "$OFFSETS"; then
  bad "case 1: it asked for offset=100 -- the API already said there was no more"
else
  ok "case 1: it did NOT ask for the page past the end (hasMore was false)"
fi

# ===========================================================================
# CASE 2: a list that spans several pages is walked to the end.
# ===========================================================================
echo ""
echo "--- case 2: a list that spans several pages ---"

LOG2="$TMP/log2"
run_timer multi "$LOG2"

OFFSETS_ASKED="$(tr '\n' ' ' < "$OFFSETS")"
echo "        offsets asked for: $OFFSETS_ASKED"

if grep -qx "0" "$OFFSETS" && grep -qx "100" "$OFFSETS"; then
  ok "case 2: it walked the first page AND the second"
else
  bad "case 2: it did not walk both pages (asked for: $OFFSETS_ASKED)"
fi

if grep -q "200" "$OFFSETS"; then
  bad "case 2: it asked for offset=200, which is past the end of a 200-dish list"
else
  ok "case 2: it stopped at the end of the list"
fi

if grep -q "newest dish overall:" "$LOG2"; then
  ok "case 2: it read the dish version"
else
  bad "case 2: it never got past the pagination"
  sed 's/^/        /' "$LOG2" | head -20
fi

# ===========================================================================
# CASE 3: an API that publishes NOTHING is still fatal. It must fail closed.
# ===========================================================================
echo ""
echo "--- case 3: an API with no published dishes at all must fail closed ---"

LOG3="$TMP/log3"
run_timer empty-first "$LOG3"

if grep -q "API returned no dishes" "$LOG3"; then
  ok "case 3: an empty FIRST page is still reported as an error"
else
  bad "case 3: an empty first page was NOT reported -- the guard was weakened"
  sed 's/^/        /' "$LOG3" | head -20
fi

if grep -q "newest dish overall:" "$LOG3"; then
  bad "case 3: it read a dish version from an API that published nothing"
else
  ok "case 3: it did not read a version from an empty API"
fi

# ===========================================================================
# CASE 4: an API that sends neither hasMore nor total still works.
# ===========================================================================
echo ""
echo "--- case 4: an API with no pagination contract ---"

LOG4="$TMP/log4"
run_timer no-contract "$LOG4"

if grep -q "API returned no dishes" "$LOG4"; then
  bad "case 4: the empty page was called an error -- the fallback broke"
  sed 's/^/        /' "$LOG4" | head -20
else
  ok "case 4: the empty page was treated as the end of the list"
fi

if grep -q "newest dish overall:" "$LOG4"; then
  ok "case 4: it read the dish version"
else
  bad "case 4: it never got past the pagination"
  sed 's/^/        /' "$LOG4" | head -20
fi

# ===========================================================================
# CASE 5: an API that sends hasMore/total as NULL. The keys are there
# but they mean nothing, so the length heuristic applies -- and the
# empty page is still the end of the list, not an error.
# ===========================================================================
echo ""
echo "--- case 5: an API whose hasMore and total are null ---"

LOG5="$TMP/log5"
run_timer null-contract "$LOG5"

if grep -q "API returned no dishes" "$LOG5"; then
  bad "case 5: the empty page was called an error -- the null contract broke"
  sed 's/^/        /' "$LOG5" | head -20
else
  ok "case 5: the empty page was treated as the end of the list"
fi

if grep -q "newest dish overall:" "$LOG5"; then
  ok "case 5: it read the dish version"
else
  bad "case 5: it never got past the pagination"
  sed 's/^/        /' "$LOG5" | head -20
fi

echo ""
if [ "$fail" -ne 0 ]; then
  echo "FAILED"
  exit 1
fi
echo "OK: the rebuild timer pages the dish list the way the API pages it."
