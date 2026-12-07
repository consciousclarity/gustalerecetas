#!/usr/bin/env bash
#
# The health watchdog must be right about the host, and it must be right
# about what it does NOT check.
#
# WHY A UNIT TEST FOR A SCRIPT THAT READS A PRODUCTION HOST
# ---------------------------------------------------------
# Every check here is a judgement about whether the host is healthy,
# and every judgement can be wrong in a way that makes the check worse
# than useless:
#
#   * A check that reports a HEALTHY host as broken trains the reader to
#     ignore it. A watchdog that cries wolf is a watchdog that gets
#     deleted.
#   * A check that reports a BROKEN host as healthy is worse: it is the
#     whole reason the watchdog exists.
#
# So the test drives EVERY check against a stubbed host -- a stub
# `df`, a stub `systemctl`, a stub `ss`, a stub `curl`, a stub drift
# script and a stub backup log -- and asserts what the watchdog says
# and what it exits with.
#
# THE ONE THAT MATTERS MOST
# --------------------------
# The port check. `ss -ltn` prints the PEER address of a listening
# socket as `0.0.0.0:*` -- ALWAYS. So a check that greps the whole
# line for `0.0.0.0` matches every listening socket on the host and
# reports the loopback as exposed. The first version of this watchdog
# did exactly that, and it reported a healthy host as three failures.
#
# The test pins the healthy case as loudly as the broken one, because
# the broken case is the one that is obvious.
#
# It touches no production host: every command is a stub.
#
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
WATCHDOG="$SCRIPT_DIR/ops-health-check.sh"

fail=0
ok()  { echo "   PASS  $*"; }
bad() { echo "   FAIL  $*"; fail=1; }

echo "ops-health-check.sh tests"

if [ ! -f "$WATCHDOG" ]; then
  echo "   FAIL  $WATCHDOG not found" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
SHIM="$TMP/bin"
mkdir -p "$SHIM"

# ── the stubs ──────────────────────────────────────────────────────────────
# Each stub reads its scenario from an environment variable, so one
# test file can drive every case without rewriting the stubs.

cat > "$SHIM/df" <<'STUB'
#!/usr/bin/env bash
printf 'Filesystem     1024-blocks    Used Available Capacity Mounted on\n'
printf '/dev/sda1         193G   %s    34G    %s%% /\n' "${TEST_DF_USED:-100G}" "${TEST_DF_PCT:-50}"
STUB

cat > "$SHIM/systemctl" <<'STUB'
#!/usr/bin/env bash
case "${1:-}" in
  list-timers)
    if [ "${TEST_TIMER_STATE:-armed}" = "armed" ]; then
      printf 'NEXT                          LEFT LAST                         PASSED UNIT                    ACTIVATES\n'
      printf 'Mon 2026-12-07 18:50:14 WITA   12min Mon 2026-12-07 17:50:18 WITA  12min ago gustale-open-data.timer gustale-open-data.service\n'
    elif [ "${TEST_TIMER_STATE:-armed}" = "n_a" ]; then
      printf 'NEXT                          LEFT LAST                         PASSED UNIT                    ACTIVATES\n'
      printf 'n/a                           n/a Mon 2026-12-07 17:50:18 WITA  12min ago gustale-open-data.timer gustale-open-data.service\n'
    else
      printf '0 timers listed.\n'
    fi
    ;;
  show)
    printf '%s\n' "${TEST_SVC_STATUS:-0}"
    ;;
esac
exit 0
STUB

cat > "$SHIM/ss" <<'STUB'
#!/usr/bin/env bash
printf 'State  Recv-Q Send-Q Local Address:Port  Peer Address:Port\n'
printf '%s\n' "${TEST_SS_LINES:-LISTEN 0 4096 127.0.0.1:4002 0.0.0.0:*}"
STUB

cat > "$SHIM/curl" <<'STUB'
#!/usr/bin/env bash
# Mimics `curl -sS -o FILE -D - URL`: the HEADERS go to stdout (that
# is what `-D -` means) and the BODY goes to the file named by `-o`.
#
# The watchdog reads the headers from stdout and the manifest body
# from the file, so a stub that puts them anywhere else proves
# nothing.
url="${*: -1}"
code="${TEST_HTTP_CODE:-200}"
out=""
prev=""
for a in "$@"; do
  if [ "$prev" = "-o" ]; then out="$a"; fi
  prev="$a"
done
{
  printf 'HTTP/2 %s\n' "$code"
  printf 'access-control-allow-origin: %s\n' "${TEST_HTTP_CORS:-*}"
  printf 'cache-control: %s\n' "${TEST_HTTP_CACHE:-public, max-age=31536000, immutable}"
}
if [ -n "$out" ] && [ "$out" != "/dev/null" ]; then
  printf '{ "schemaVersion": "1.0.0", "buildId": "abc123def456" }\n' > "$out"
elif [ "${TEST_HTTP_BODY:-1}" = "1" ]; then
  printf '{ "schemaVersion": "1.0.0", "buildId": "abc123def456" }\n'
fi
exit 0
STUB

chmod +x "$SHIM"/*

# The stub drift script: its exit code is the scenario.
cat > "$TMP/drift.sh" <<'STUB'
#!/usr/bin/env bash
case "${TEST_DRIFT_RC:-0}" in
  0) echo "  in sync         /home/deploy/gustale-rebuild/rebuild-web-live.sh"; exit 0 ;;
  1) echo "  DRIFT           /home/deploy/gustale-rebuild/rebuild-web-live.sh"; exit 1 ;;
  *) echo "  MISSING SOURCE  scripts/hermes/rebuild-web-live.sh"; exit 2 ;;
esac
STUB

# The stub backup log.
#
# THE TIMESTAMP IS DYNAMIC, AND IT HAS TO BE.
#
# The watchdog's backup check asks "how old is the last SUCCESS line?"
# against a 36-hour limit. A HARDCODED timestamp would therefore be a
# time bomb: the stub says the backup finished at a fixed moment, and
# the moment that moment becomes more than 36 hours old -- which for a
# timestamp written in 2026 is about a day from now -- the "a fresh
# backup is healthy" assertion starts failing, and it fails FOREVER,
# on every run, on every machine, with nothing to do with the code.
#
# A test that expires is a test that gets deleted. So the stub claims
# the backup finished TWO HOURS AGO: comfortably inside the limit,
# whatever day the suite runs on.
FRESH_STAMP=$(date -d '2 hours ago' '+%Y-%m-%d %H:%M:%S,000')
printf '%s [INFO] SUCCESS: encrypted offsite backup complete: x.dump.gpg\n' \
  "$FRESH_STAMP" > "$TMP/backup.log"

# ── the runner ─────────────────────────────────────────────────────────────
# Runs the watchdog against the stubs and reports the exit code and the
# output, so each case can assert on both.
run_watchdog() {
  OUT="$TMP/out.txt"
  PATH="$SHIM:$PATH" \
  TEST_DF_PCT="${TEST_DF_PCT:-50}" \
  TEST_TIMER_STATE="${TEST_TIMER_STATE:-armed}" \
  TEST_SVC_STATUS="${TEST_SVC_STATUS:-0}" \
  TEST_SS_LINES="${TEST_SS_LINES:-LISTEN 0 4096 127.0.0.1:4002 0.0.0.0:*}" \
  TEST_HTTP_CODE="${TEST_HTTP_CODE:-200}" \
  TEST_HTTP_CORS="${TEST_HTTP_CORS:-*}" \
  TEST_HTTP_CACHE="${TEST_HTTP_CACHE:-public, max-age=31536000, immutable}" \
  TEST_DRIFT_RC="${TEST_DRIFT_RC:-0}" \
  OPS_HEALTH_DRIFT_SCRIPT="$TMP/drift.sh" \
  OPS_HEALTH_BACKUP_LOG="$TMP/backup.log" \
  OPS_HEALTH_OPEN_DATA_BASE="https://example.invalid/open-data/v1" \
  OPS_HEALTH_CURL="curl" \
    bash "$WATCHDOG" > "$OUT" 2>&1
  RC=$?
}

assert_rc() {
  if [ "$RC" = "$1" ]; then ok "$2"; else bad "$2 (exit $RC, wanted $1)"; fi
}
assert_says() {
  if grep -qiE "$1" "$OUT"; then ok "$2"; else
    bad "$2 (no match for /$1/ in the output)"
    sed 's/^/          /' "$OUT" | head -20
  fi
}
assert_not_says() {
  if grep -qiE "$1" "$OUT"; then
    bad "$2 (unexpectedly matched /$1/)"
    sed 's/^/          /' "$OUT" | head -20
  else ok "$2"; fi
}

# ═══════════════════════════════════════════════════════════════════════════
# 1. THE HEALTHY HOST
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "--- a healthy host ---"
# A loopback bind for BOTH ports, and the peer column filled in the
# way `ss` always fills it in.
export TEST_SS_LINES="LISTEN 0 4096 127.0.0.1:4002 0.0.0.0:*
LISTEN 0 2048 127.0.0.1:8888 0.0.0.0:*"
run_watchdog
assert_rc 0 "a healthy host exits 0"
assert_says "healthy" "a healthy host says so"
assert_says "disk / is 50% full" "the disk is reported"
assert_says "loopback only" "both ports are reported as loopback-only"
assert_not_says "EVERY interface" "a loopback bind is NOT reported as exposed"

# THE REGRESSION THIS TEST EXISTS FOR: the peer column.
echo ""
echo "--- the peer column is not the bind address ---"
if grep -q "0.0.0.0:\*" <<< "$TEST_SS_LINES"; then
  ok "the stub really does include the 0.0.0.0:* peer column"
else
  bad "the stub is missing the peer column, so this test proves nothing"
fi

# ═══════════════════════════════════════════════════════════════════════════
# 2. THE DISK
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "--- the disk ---"
TEST_DF_PCT=86 run_watchdog
assert_rc 1 "a disk at 86% exits 1"
assert_says "WARN" "a disk at 86% is a WARN"

TEST_DF_PCT=93 run_watchdog
assert_rc 1 "a disk at 93% exits 1"
assert_says "FAIL" "a disk at 93% is a FAIL"

TEST_DF_PCT=84 run_watchdog
assert_rc 0 "a disk at 84% is healthy"

# The threshold is INCLUSIVE: 85% already warns. A disk at 85% is
# five percent from full, and the point of the check is to say so
# while there is still time to act.
TEST_DF_PCT=85 run_watchdog
assert_rc 1 "a disk at exactly 85% already warns"
assert_says "WARN" "a disk at exactly 85% is a WARN"

# ═══════════════════════════════════════════════════════════════════════════
# 3. THE DEPLOY DRIFT
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "--- the deploy drift ---"
TEST_DRIFT_RC=1 run_watchdog
assert_rc 1 "a drifted deploy exits 1"
assert_says "DRIFTED" "drift is reported"

TEST_DRIFT_RC=2 run_watchdog
assert_rc 1 "an unrunnable drift check exits 1"

# ═══════════════════════════════════════════════════════════════════════════
# 4. THE TIMER
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "--- the Open Data timer ---"
TEST_TIMER_STATE=n_a run_watchdog
assert_rc 1 "an unarmed timer exits 1"
assert_says "NOT ARMED" "an unarmed timer is reported"

TEST_TIMER_STATE=missing run_watchdog
assert_rc 1 "a missing timer exits 1"

TEST_SVC_STATUS=1 run_watchdog
assert_rc 1 "a failed service run exits 1"
assert_says "exited 1" "a failed service run is reported"

# ═══════════════════════════════════════════════════════════════════════════
# 5. THE PUBLIC URLS
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "--- the public Open Data URLs ---"
TEST_HTTP_CODE=404 run_watchdog
assert_rc 1 "a 404 exits 1"
assert_says "returned '404'" "a 404 is reported"

TEST_HTTP_CORS="https://example.com" run_watchdog
assert_rc 1 "a missing CORS header exits 1"
assert_says "Access-Control-Allow-Origin" "the CORS header is reported"

TEST_HTTP_CACHE="public, max-age=300" run_watchdog
assert_rc 1 "a non-immutable pinned tier exits 1"
assert_says "not immutable" "a non-immutable pinned tier is reported"

# ═══════════════════════════════════════════════════════════════════════════
# 6. THE BACKUP
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "--- the backup ---"
# An old backup: two days ago, past the 36h limit.
OLD_STAMP=$(date -d '2 days ago' '+%Y-%m-%d %H:%M:%S,000')
printf '%s [INFO] SUCCESS: encrypted offsite backup complete: x.dump.gpg\n' "$OLD_STAMP" > "$TMP/backup.log"
run_watchdog
assert_rc 1 "a two-day-old backup exits 1"
assert_says "old" "an old backup is reported"

# A backup log with no SUCCESS line at all.
printf '%s [ERROR] something went wrong\n' "$FRESH_STAMP" > "$TMP/backup.log"
run_watchdog
assert_rc 1 "a backup log with no SUCCESS exits 1"
assert_says "no SUCCESS" "a backup log with no SUCCESS is reported"

# Restore the good log -- with the SAME dynamic stamp, for the same
# reason it is dynamic in the first place.
printf '%s [INFO] SUCCESS: encrypted offsite backup complete: x.dump.gpg\n' \
  "$FRESH_STAMP" > "$TMP/backup.log"
run_watchdog
assert_rc 0 "a fresh backup is healthy"

# ═══════════════════════════════════════════════════════════════════════════
# 7. THE SOCKET BINDS -- the important ones
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "--- the socket binds ---"
# A PUBLIC bind. The peer column is still 0.0.0.0:*, exactly as `ss`
# prints it -- so this case is the one a whole-line grep gets wrong.
TEST_SS_LINES="LISTEN 0 4096 0.0.0.0:4002 0.0.0.0:*
LISTEN 0 2048 127.0.0.1:8888 0.0.0.0:*" run_watchdog
assert_rc 1 "a public web port exits 1"
assert_says "EVERY interface" "a public web port is reported as exposed"
assert_says "bypasses UFW" "a public web port explains the UFW bypass"

# A PUBLIC HINDSIGHT PORT -- and only that.
#
# The web port is deliberately LEFT ON THE LOOPBACK here, so the only
# thing that can fail is the hindsight bind. The earlier version of
# this case had 4002 public as well, so the failure it saw could have
# come from the web port and the case proved nothing about hindsight.
TEST_SS_LINES="LISTEN 0 2048 0.0.0.0:8888 0.0.0.0:*
LISTEN 0 4096 127.0.0.1:4002 0.0.0.0:*" run_watchdog
assert_rc 1 "a public hindsight port exits 1"
assert_says "hindsight is bound on EVERY interface" "a public hindsight port is reported as exposed"
assert_not_says "port 4002 is published on EVERY interface" "the web port is NOT blamed for the hindsight failure"

# A DUAL-STACK SOCKET: a loopback IPv4 bind AND a wildcard IPv6 bind.
#
# This is the case that a "take the first line" check gets wrong. The
# first address is `127.0.0.1:4002`, which is perfectly safe, and a
# check that stops there reports the host as healthy -- while the
# `[::]:4002` socket beside it accepts a connection from ANY address.
#
# (A dual-stack listener on Linux normally shows up as a single
# `[::]:4002` socket that also serves IPv4. Docker's published ports
# show up as a `0.0.0.0:`/`[::]:` pair. Either way, the rule is the
# same: if ANY address on the port is a wildcard, the port is public.)
TEST_SS_LINES="LISTEN 0 4096 127.0.0.1:4002 0.0.0.0:*
LISTEN 0 4096 [::]:4002 [::]:*" run_watchdog
assert_rc 1 "a dual-stack socket with a wildcard v6 bind exits 1"
assert_says "port 4002 is published on EVERY interface" "a dual-stack socket is reported as exposed"
assert_not_says "port 4002 is published on the loopback only" "a dual-stack socket is NOT reported as loopback-only"

# Nothing listening on the web port at all.
TEST_SS_LINES="LISTEN 0 2048 127.0.0.1:8888 0.0.0.0:*" run_watchdog
assert_rc 1 "a missing web port exits 1"
assert_says "not serving" "a missing web port is reported"

# A wildcard IPv6 bind is public too.
TEST_SS_LINES="LISTEN 0 4096 [::]:4002 [::]:*
LISTEN 0 2048 127.0.0.1:8888 0.0.0.0:*" run_watchdog
assert_rc 1 "an IPv6 wildcard web port exits 1"

# ═══════════════════════════════════════════════════════════════════════════
# 8. THE SCRIPT'S OWN HYGIENE
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "--- the script's own hygiene ---"
if grep -qE 'docker (exec|run|system prune|volume prune)' "$WATCHDOG"; then
  bad "the watchdog runs a docker command -- it must only READ"
else
  ok "the watchdog never runs a docker command"
fi
if grep -qE '^\s*(sudo|rm -rf|mkfs|systemctl (start|stop|restart|enable|disable))' "$WATCHDOG"; then
  bad "the watchdog appears to CHANGE something"
else
  ok "the watchdog changes nothing"
fi
if grep -q 'psql\|INSERT\|UPDATE\|DELETE\|DROP' "$WATCHDOG"; then
  bad "the watchdog appears to touch the database"
else
  ok "the watchdog never touches the database"
fi

echo ""
if [ "$fail" -eq 0 ]; then
  echo "ALL PASS"
else
  echo "FAILED"
fi
exit "$fail"
