#!/usr/bin/env bash
#
# The production health watchdog -- ONE command, read-only, unprivileged.
#
#   bash scripts/hermes/ops-health-check.sh
#
# WHAT IT IS
# ----------
# A single command that says whether the production host is healthy,
# for the parts of it that can fail silently. Every check here reads
# state and nothing else: no writes, no service restarts, no container
# changes, no database writes. It runs as `hermes`, unprivileged, and
# it never needs root.
#
# WHY IT EXISTS
# -------------
# The failures this catches are all INVISIBLE to the normal signals.
#
#   * A full disk does not announce itself. The site keeps serving
#     while the disk fills, and then a write fails at 100%.
#   * A stale deployed script reports success on every run. The timer
#     says "no content change" while running code that is eight days
#     old, and the only symptom is a page that does not show what it
#     should.
#   * A timer with `NextElapse: n/a` will never fire again, and
#     `systemctl status` still says "enabled".
#   * A backup that stopped finishing still leaves a log file, and the
#     log's last line is from whenever it last worked.
#   * A published port on 0.0.0.0 is reachable from the internet even
#     when the firewall says otherwise, because Docker's DNAT rules
#     are evaluated before the filter table.
#
# Each of those has bitten this host at least once.
#
# THE EXIT CODE
# -------------
#   0  everything healthy
#   1  at least one WARN or FAIL
#
# A WARN is not a failure, but it IS worth waking someone for: a disk
# at 86% is a disk that fills, and the whole point of the check is to
# say so before it is a problem rather than after.
#
# THE CHECKS
# ----------
#   1. disk usage on /              warn over 85%, fail over 92%
#   2. deploy drift                 the deployed scripts match the source
#   3. the Open Data timer          armed, and the last run succeeded
#   4. the Open Data public URLs    200, CORS, and the pinned build
#   5. the backup                   the last backup finished, recently
#   6. the hindsight bind           on the loopback, not on 0.0.0.0
#   7. the web port 4002            on the loopback, not on 0.0.0.0
#
# EVERY CHECK CAN BE TOLD WHERE TO LOOK, so the script is testable
# without a production host: see the environment variables below.
#
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

# ── the local addresses of a listening socket ───────────────────────────────
# `ss -ltn` prints: State Recv-Q Send-Q Local Peer
#
# The PEER column of a listening socket is ALWAYS `0.0.0.0:*`, so a
# check that greps the whole line for `0.0.0.0` matches EVERY listening
# socket on the host and reports a healthy loopback bind as exposed.
# Only the LOCAL address (field 4) says where the socket is bound.
#
# EVERY matching local address is returned, not just the first one.
# A single port can be bound by more than one socket -- a dual-stack
# listener shows up as BOTH `127.0.0.1:4002` and `[::]:4002`, and a
# container-published port can show up as both `0.0.0.0:4002` and
# `[::]:4002`. Taking only the first line would let a public bind hide
# behind a loopback one, which is exactly the failure this check
# exists to catch.
socket_local_addr() {
  ss -ltn 2>/dev/null | awk -v port=":$1" '$4 ~ port"$" {print $4}'
}

# The addresses, on one line, for a message.
socket_addrs_display() {
  printf '%s' "$1" | tr '\n' ' ' | sed 's/ *$//'
}

# Is the port PUBLIC? True if ANY of its local addresses is a wildcard.
#
# The wildcards that count:
#   0.0.0.0:*   the IPv4 wildcard -- every interface
#   [::]:*      the IPv6 wildcard -- every interface
#   *:*         the IPv4-or-IPv6 wildcard
#
# A loopback bind is `127.0.0.1:PORT` or `[::1]:PORT`, and neither is
# a wildcard.
socket_is_public() {
  local addr
  while IFS= read -r addr; do
    [ -n "$addr" ] || continue
    case "$addr" in
      0.0.0.0:*) return 0 ;;
      \[::\]:*)   return 0 ;;
      \*:*)       return 0 ;;
    esac
  done < <(socket_local_addr "$1")
  return 1
}

# ── overridable, so the unit test can drive every check ────────────────────
DISK_PATH="${OPS_HEALTH_DISK_PATH:-/}"
DISK_WARN_PCT="${OPS_HEALTH_DISK_WARN_PCT:-85}"
DISK_FAIL_PCT="${OPS_HEALTH_DISK_FAIL_PCT:-92}"
DRIFT_SCRIPT="${OPS_HEALTH_DRIFT_SCRIPT:-$REPO_ROOT/scripts/hermes/check-rebuild-script-drift.sh}"
OPEN_DATA_BASE="${OPS_HEALTH_OPEN_DATA_BASE:-https://gustale.com/open-data/v1}"
BACKUP_LOG="${OPS_HEALTH_BACKUP_LOG:-/home/deploy/gustale.com/backups/backup.log}"
BACKUP_MAX_AGE_HOURS="${OPS_HEALTH_BACKUP_MAX_AGE_HOURS:-36}"
HINDSIGHT_PORT="${OPS_HEALTH_HINDSIGHT_PORT:-8888}"
WEB_PORT="${OPS_HEALTH_WEB_PORT:-4002}"
CURL_BIN="${OPS_HEALTH_CURL:-curl}"

warn_count=0
fail_count=0

pass() { printf '  \033[32mPASS\033[0m  %s\n' "$*"; }
warn() { printf '  \033[33mWARN\033[0m  %s\n' "$*"; warn_count=$((warn_count + 1)); }
fail() { printf '  \033[31mFAIL\033[0m  %s\n' "$*"; fail_count=$((fail_count + 1)); }
info() { printf '        %s\n' "$*"; }
section() { printf '\n\033[1m%s\033[0m\n' "$*"; }

# ── 1. disk ────────────────────────────────────────────────────────────────
check_disk() {
  section "1. disk usage"
  local line pct
  line=$(df -P "$DISK_PATH" 2>/dev/null | awk 'NR==2 {print $5}')
  if [ -z "$line" ]; then
    fail "could not read the disk usage of $DISK_PATH"
    return
  fi
  pct="${line%%%}"
  if [ "$pct" -ge "$DISK_FAIL_PCT" ]; then
    fail "disk $DISK_PATH is ${pct}% full (fail threshold ${DISK_FAIL_PCT}%)"
    info "every write on this host is at risk"
  elif [ "$pct" -ge "$DISK_WARN_PCT" ]; then
    warn "disk $DISK_PATH is ${pct}% full (warn threshold ${DISK_WARN_PCT}%)"
    info "the docker build cache is the usual cause -- see the runbook"
  else
    pass "disk $DISK_PATH is ${pct}% full"
  fi
}

# ── 2. deploy drift ────────────────────────────────────────────────────────
check_drift() {
  section "2. deploy drift (the timer runs a COPY, not the repo)"
  if [ ! -f "$DRIFT_SCRIPT" ]; then
    fail "the drift check is not found at $DRIFT_SCRIPT"
    return
  fi
  local out rc
  # `bash` explicitly: the script is shipped 0644 (it is a script, not
  # a binary), and the health check must not depend on an exec bit
  # that a fresh checkout may not have.
  out=$(bash "$DRIFT_SCRIPT" 2>&1)
  rc=$?
  if [ "$rc" -eq 0 ]; then
    local n
    # Count the FILE lines only. The drift script's summary line also
    # contains the words "in sync", so a bare grep counts one too many.
    n=$(printf '%s\n' "$out" | grep -cE '^[[:space:]]+in sync[[:space:]]+')
    pass "every deployed artefact matches its source ($n in sync)"
  elif [ "$rc" -eq 1 ]; then
    fail "the DEPLOYED scripts have DRIFTED from the source"
    printf '%s\n' "$out" | grep -E 'DRIFT|NOT INSTALLED|MISSING' | while IFS= read -r l; do info "$l"; done
    info "the timer runs the deployed copy -- it is running the OLD code"
  else
    fail "the drift check could not run (exit $rc)"
    printf '%s\n' "$out" | tail -3 | while IFS= read -r l; do info "$l"; done
  fi
}

# ── 3. the Open Data timer ─────────────────────────────────────────────────
check_open_data_timer() {
  section "3. the Open Data export timer"
  local timer_out next
  timer_out=$(systemctl list-timers gustale-open-data.timer --no-pager 2>&1)
  next=$(printf '%s\n' "$timer_out" | awk '/gustale-open-data\.timer/ {print $1" "$2" "$3; exit}')
  if printf '%s\n' "$timer_out" | grep -q 'gustale-open-data.timer'; then
    if [ -z "$next" ] || printf '%s' "$next" | grep -qiE '^n/a'; then
      fail "gustale-open-data.timer is NOT ARMED -- it will never fire again"
    else
      pass "gustale-open-data.timer is armed (next elapse: $next)"
    fi
  else
    fail "gustale-open-data.timer is not listed -- it is not installed or not enabled"
  fi

  local svc
  svc=$(systemctl show gustale-open-data.service --property=ExecMainStatus --value 2>/dev/null)
  if [ -z "$svc" ]; then
    warn "gustale-open-data.service has never run (no recorded exit status)"
  elif [ "$svc" = "0" ]; then
    pass "the last gustale-open-data.service run exited 0"
  else
    fail "the last gustale-open-data.service run exited $svc"
    info "journalctl -u gustale-open-data.service -n 40"
  fi
}

# ── 4. the public Open Data URLs ───────────────────────────────────────────
# The stable tier and the PINNED tier, because they are served by
# different Caddy rules and either can break on its own.
check_open_data_http() {
  section "4. the public Open Data URLs"
  local body code cors
  body=$(mktemp)
  code=$("$CURL_BIN" -sS -o "$body" -D - --max-time 25 \
    "$OPEN_DATA_BASE/dataset.json" 2>/dev/null | tr -d '\r')
  local http
  http=$(printf '%s\n' "$code" | awk '/^HTTP\// {print $2; exit}')
  cors=$(printf '%s\n' "$code" | awk 'tolower($1)=="access-control-allow-origin:" {print $2; exit}')

  if [ "$http" = "200" ]; then
    pass "$OPEN_DATA_BASE/dataset.json returns 200"
  else
    fail "$OPEN_DATA_BASE/dataset.json returned '${http:-no response}'"
  fi
  if [ "$cors" = "*" ]; then
    pass "the stable tier sends Access-Control-Allow-Origin: *"
  else
    fail "the stable tier sends Access-Control-Allow-Origin: '${cors:-<none>}'"
  fi

  # The pinned build id, read from the manifest we just fetched.
  local build
  build=$(jq -r '.buildId // empty' "$body" 2>/dev/null || grep -oE '"buildId"[[:space:]]*:[[:space:]]*"[0-9a-f]{12}"' "$body" | grep -oE '[0-9a-f]{12}' | head -1)
  rm -f "$body"
  if [ -z "$build" ]; then
    warn "could not read a buildId from the manifest -- skipping the pinned-URL check"
    return
  fi

  local pcode pcors
  pcode=$("$CURL_BIN" -sS -o /dev/null -D - --max-time 25 \
    "$OPEN_DATA_BASE/$build/dataset.json" 2>/dev/null | tr -d '\r')
  local phttp pcache
  phttp=$(printf '%s\n' "$pcode" | awk '/^HTTP\// {print $2; exit}')
  pcors=$(printf '%s\n' "$pcode" | awk 'tolower($1)=="access-control-allow-origin:" {$1=""; sub(/^[ \t]+/,""); print; exit}')
  pcache=$(printf '%s\n' "$pcode" | awk 'tolower($1)=="cache-control:" {$1=""; sub(/^[ \t]+/,""); print; exit}')

  if [ "$phttp" = "200" ]; then
    pass "the pinned build $build returns 200"
  else
    fail "the pinned build $build returned '${phttp:-no response}'"
  fi
  if [ "$pcors" = "*" ]; then
    pass "the pinned tier sends Access-Control-Allow-Origin: *"
  else
    fail "the pinned tier sends Access-Control-Allow-Origin: '${pcors:-<none>}'"
  fi
  if printf '%s' "$pcache" | grep -q 'immutable'; then
    pass "the pinned tier is immutable ($pcache)"
  else
    warn "the pinned tier is not immutable (cache-control: '${pcache:-<none>}')"
  fi
}

# ── 5. the backup ──────────────────────────────────────────────────────────
check_backup() {
  section "5. the backup"
  if [ ! -f "$BACKUP_LOG" ]; then
    fail "no backup log at $BACKUP_LOG"
    return
  fi
  local last success_line stamp age_hours
  last=$(grep -n 'SUCCESS:' "$BACKUP_LOG" | tail -1)
  if [ -z "$last" ]; then
    fail "the backup log has no SUCCESS line -- no backup has ever completed"
    info "$BACKUP_LOG"
    return
  fi
  success_line=$(printf '%s\n' "$last" | sed 's/^[0-9]*://')
  stamp=$(printf '%s\n' "$success_line" | cut -d, -f1)
  # The log's timestamp is local, and `date -d` reads it as local, so
  # the two are comparable. A stamp that cannot be parsed is treated
  # as "infinitely old" -- an unparseable backup timestamp is a
  # failure, not a pass.
  local epoch
  epoch=$(date -d "$stamp" +%s 2>/dev/null || echo "")
  if [ -z "$epoch" ]; then
    fail "could not read the backup timestamp '$stamp'"
    info "$success_line"
    return
  fi
  age_hours=$(( ( $(date +%s) - epoch ) / 3600 ))
  # The warn threshold is 12 hours before the fail threshold, so a
  # backup that is drifting towards the limit is reported before it
  # trips it. It is computed in a variable: `$(( ... ))` inside a
  # `[` test is a syntax error.
  local warn_age=$(( BACKUP_MAX_AGE_HOURS - 12 ))

  if [ "$age_hours" -gt "$BACKUP_MAX_AGE_HOURS" ]; then
    fail "the last successful backup is ${age_hours}h old (limit ${BACKUP_MAX_AGE_HOURS}h)"
    info "$success_line"
  elif [ "$age_hours" -gt "$warn_age" ]; then
    warn "the last successful backup is ${age_hours}h old (limit ${BACKUP_MAX_AGE_HOURS}h)"
    info "$success_line"
  else
    pass "the last successful backup finished ${age_hours}h ago"
    info "$success_line"
  fi
}

# ── 6. the hindsight bind ──────────────────────────────────────────────────
# Hindsight is a USER unit here, so it is checked with `systemctl
# --user`; the port check is what matters either way.
check_hindsight_bind() {
  section "6. the hindsight bind (127.0.0.1, not 0.0.0.0)"
  local addrs
  addrs=$(socket_local_addr "$HINDSIGHT_PORT")
  if [ -z "$addrs" ]; then
    warn "nothing is listening on port $HINDSIGHT_PORT"
    info "the hindsight API may not be running"
    return
  fi
  if socket_is_public "$HINDSIGHT_PORT"; then
    fail "hindsight is bound on EVERY interface -- it should be on 127.0.0.1"
    info "bound on: $(socket_addrs_display "$addrs")"
  else
    pass "hindsight is bound to the loopback only ($(socket_addrs_display "$addrs"))"
  fi
}

# ── 7. the web port ────────────────────────────────────────────────────────
# The port that was serving the whole site straight past the firewall.
# It is now on the loopback, and this check says so on every run -- so
# a deploy that reopens it is noticed the next morning, not the next
# quarter.
check_web_port() {
  section "7. the web port $WEB_PORT (must be on 127.0.0.1)"
  local addrs
  addrs=$(socket_local_addr "$WEB_PORT")
  if [ -z "$addrs" ]; then
    fail "nothing is listening on port $WEB_PORT -- the web container is not serving"
    info "systemctl status gustale-rebuild-web.service"
    return
  fi
  if socket_is_public "$WEB_PORT"; then
    fail "port $WEB_PORT is published on EVERY interface -- it bypasses UFW"
    info "bound on: $(socket_addrs_display "$addrs")"
    info "docker publishes on 0.0.0.0 and its DNAT rules are evaluated"
    info "BEFORE the firewall's filter table -- so the port answers the"
    info "internet whether or not UFW allows it."
    info "fix: the next rebuild or CI deploy must publish 127.0.0.1:$WEB_PORT"
  else
    pass "port $WEB_PORT is published on the loopback only ($(socket_addrs_display "$addrs"))"
  fi
}

# ── run ────────────────────────────────────────────────────────────────────
main() {
  echo "gustale production health check"
  echo "  host: $(hostname -f 2>/dev/null || hostname)"
  echo "  when: $(date -Is)"

  check_disk
  check_drift
  check_open_data_timer
  check_open_data_http
  check_backup
  check_hindsight_bind
  check_web_port

  echo
  if [ "$fail_count" -gt 0 ]; then
    printf '\033[31m%d FAIL\033[0m, %d WARN\n' "$fail_count" "$warn_count"
    return 1
  fi
  if [ "$warn_count" -gt 0 ]; then
    printf '\033[33m0 FAIL, %d WARN\033[0m\n' "$warn_count"
    return 1
  fi
  printf '\033[32mhealthy\033[0m — 0 FAIL, 0 WARN\n'
  return 0
}

main "$@"
