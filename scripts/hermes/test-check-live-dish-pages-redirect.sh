#!/bin/bash
# Test the REDIRECT handling in scripts/check-live-dish-pages.sh.
#
# WHY THIS EXISTS
#
# Three published dishes were RETIRED by the slug merges, and their
# retired slug answers with a 301 to the survivor:
#
#     shakshouka   -> shakshuka
#     manti-food   -> manti
#     menemen-food -> menemen
#
# The redirect is the CORRECT behaviour -- the retired row is archived,
# not deleted, so the redirect is the only way in. But the check used
# `curl` WITHOUT `-L`, so it read the 301 as "not a real dish page":
#
#     /dishes/menemen-food/ is not a real dish page: http 301
#
# That failed run 47700578222 (SHA 618697e6) on 2026-12-06 and said so
# loudly -- "LIVE DISH PAGES ARE BROKEN" -- when the site was fine. The
# sample is spread across the list with a seed-derived jitter, so the
# failure is LATENT: the next green run does not fix it, and whichever
# deploy's sample lands on one of the three retired slugs fails.
#
# WHAT IT PROVES
#
# It runs the REAL check script against a local server that stands in
# for gustale.com, in three shapes:
#
#   1. a HEALTHY redirect  -> the check must PASS
#   2. a redirect whose TARGET is a not-found page -> the check must FAIL
#   3. a dish page that is simply missing -> the check must FAIL
#
# The script is exercised AS IT IS. It is not copied here and
# re-implemented, because a copy is a second implementation that drifts
# from the first.
set -uo pipefail

SCRIPT_UNDER_TEST="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/scripts/check-live-dish-pages.sh"

PORT="${DISH_PAGE_TEST_PORT:-8791}"
ROOT=$(mktemp -d)
SRV_PID=""
cleanup() {
  [ -n "$SRV_PID" ] && kill "$SRV_PID" 2>/dev/null
  rm -rf "$ROOT"
}
trap cleanup EXIT

if [ ! -f "$SCRIPT_UNDER_TEST" ]; then
  echo "FAIL: the check script is missing: $SCRIPT_UNDER_TEST"
  exit 1
fi

# A real dish page: big enough, a title, and a complete document.
# And a not-found page: the shape the check is looking for.
python3 - "$ROOT" <<'PY'
import pathlib, sys
root = pathlib.Path(sys.argv[1])
(root / 'dish.html').write_text(
    '<html><head><title>Menemen — Gustale</title></head><body>'
    + 'x' * 6000 + '</body></html>')
(root / 'notfound.html').write_text(
    '<html><head><title>Dish not found — Gustale</title></head><body>'
    + 'x' * 6000 + '</body></html>')
PY

# The sitemap has to list the four test slugs, because the check draws
# its sample from the sitemap.
cat > "$ROOT/sitemap-en.xml" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
XML
for s in menemen-food broken-food missing menemen; do
  printf '<url><loc>http://127.0.0.1:%s/dishes/%s/</loc></url>\n' "$PORT" "$s" >> "$ROOT/sitemap-en.xml"
done
printf '</urlset>\n' >> "$ROOT/sitemap-en.xml"

cat > "$ROOT/server.py" <<'PY'
import http.server, socketserver, sys, os
ROOT = sys.argv[1]
PORT = int(sys.argv[2])

class H(http.server.BaseHTTPRequestHandler):
    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _redirect(self, location):
        body = b'<html><head><title>301 Moved Permanently</title></head><body></body></html>'
        self.send_response(301)
        self.send_header('Location', location)
        self.send_header('Content-Type', 'text/html')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = self.path
        if path.startswith('/sitemap-en.xml'):
            self._send(200, open(os.path.join(ROOT, 'sitemap-en.xml'), 'rb').read(),
                       'application/xml')
        elif path.startswith('/api/dishes'):
            self._send(200, b'{"total": 4}', 'application/json')
        elif path.startswith('/dishes/menemen-food'):
            self._redirect('/dishes/menemen')
        elif path.startswith('/dishes/broken-food'):
            self._redirect('/dishes/missing')
        elif path.startswith('/dishes/menemen'):
            self._send(200, open(os.path.join(ROOT, 'dish.html'), 'rb').read(), 'text/html')
        else:
            self._send(200, open(os.path.join(ROOT, 'notfound.html'), 'rb').read(), 'text/html')

    def log_message(self, *a):
        pass

socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(('127.0.0.1', PORT), H) as httpd:
    httpd.serve_forever()
PY

python3 "$ROOT/server.py" "$ROOT" "$PORT" &
SRV_PID=$!
sleep 2

ORIGIN="http://127.0.0.1:$PORT"

export DISH_PAGE_ORIGIN="$ORIGIN"
export DISH_PAGE_API_BASE="$ORIGIN"
export DISH_PAGE_SAMPLE=4
export DISH_PAGE_BUDGET=60

# The seed must be HEX -- the script reads it as 16#... so the jitter is
# stable across reruns.
echo "=== the check against a server with one healthy redirect ==="
OUT=$(bash "$SCRIPT_UNDER_TEST" "0a1b2c3d4e5f60718293a4b5c6d7e8f901234567" 2>&1)
# Echo the check's output for the log, but DEFUSE its `::error::` lines
# first. Two of the four test slugs are broken on purpose, so the check
# prints real GitHub workflow commands ("LIVE DISH PAGES ARE BROKEN" …).
# Printed as-is, the runner turns them into red annotations on every PR,
# which reads as a live outage when it is only this fixture. The
# assertions below grep $OUT itself, which is unchanged.
printf '%s\n' "$OUT" | sed -E 's/::(error|warning|notice)::/[self-test \1] /' | sed 's/^/  /'

FAILED=0

# The three verdicts, read from the check's own per-slug lines.
#
#   /dishes/menemen/  OK  (...)             the survivor -- it is a real page
#   /dishes/menemen-food/ redirects to ... -- OK   the retired slug -- followed
#   /dishes/broken-food/ redirects to ... -- OK   followed, but the TARGET is
#                                                a not-found page, so the slug
#                                                itself must still FAIL
#   /dishes/missing/ ... not a real dish page     a plain missing page
#
# The check's OVERALL verdict is a failure here, and that is CORRECT: two
# of the four test slugs are genuinely broken on purpose. So the
# assertions are per-slug, not on the exit code.

if printf '%s' "$OUT" | grep -qE '/dishes/menemen/  OK'; then
  echo "  PASS: the survivor slug is a real page"
else
  echo "  FAIL: the survivor slug was not accepted"
  FAILED=1
fi

if printf '%s' "$OUT" | grep -qE '/dishes/menemen-food/ redirects to .* -- OK'; then
  echo "  PASS: the check FOLLOWED the retired slug's redirect instead of failing on the 301"
else
  echo "  FAIL: the check did not follow the redirect"
  FAILED=1
fi

if printf '%s' "$OUT" | grep -qE '/dishes/menemen-food/  OK'; then
  echo "  PASS: the retired slug passes once its redirect target is checked"
else
  echo "  FAIL: the retired slug still fails"
  FAILED=1
fi

if printf '%s' "$OUT" | grep -qE '/dishes/broken-food/ is not a real dish page'; then
  echo "  PASS: the check still fails a redirect whose TARGET is broken (the teeth are there)"
else
  echo "  FAIL: the check passed a broken redirect target -- the fix is too permissive"
  FAILED=1
fi

if printf '%s' "$OUT" | grep -qE '/dishes/missing/ is not a real dish page'; then
  echo "  PASS: the check still fails a plain missing page"
else
  echo "  FAIL: the check passed a missing page"
  FAILED=1
fi

echo
if [ "$FAILED" -eq 0 ]; then
  echo "THE DISH-PAGE CHECK FOLLOWS A REDIRECT, AND ONLY A GOOD ONE"
else
  echo "THE DISH-PAGE CHECK IS WRONG"
  exit 1
fi
