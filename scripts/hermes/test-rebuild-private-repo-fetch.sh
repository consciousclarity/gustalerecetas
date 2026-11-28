#!/usr/bin/env bash
# Test that the rebuild script's fetch is correct for a PRIVATE repository.
#
# The repository became private on 2026-11-21. The script used to fetch
# ANONYMOUSLY on the assumption that "the repository is PUBLIC". That
# assumption is false, so the timer failed closed on every run:
#
#   remote: Repository not found.
#   fatal: Authentication failed for 'https://github.com/consciousclarity/gustale.com.git/'
#
# These tests assert the two properties that matter:
#
#   1. The script does NOT claim the repository is public, and does not
#      describe the fetch as anonymous.
#   2. The fetch uses a CREDENTIAL when one is available, and it is
#      passed as an `http.extraheader` for that ONE invocation -- so it
#      never lands in `.git/config` or in `git remote -v`.
#
# It also asserts that the credential helper stays DISABLED, so a PAT
# lying around in the environment is never consulted.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/scripts/hermes/rebuild-web-live.sh"
PASSED=0
FAILED=0

ok()   { PASSED=$((PASSED+1)); echo "  ok   $1"; }
bad()  { FAILED=$((FAILED+1)); echo "  FAIL $1"; }
check(){ if eval "$2"; then ok "$1"; else bad "$1"; fi; }

echo "=== 1. the script must not claim the repository is public ==="
# The phrase may appear ONLY inside a quoted block of past-tense
# history. Anything else is a live claim and a bug.
if grep -nE "The repository is PUBLIC" "$SCRIPT" >/dev/null 2>&1; then
  bad "the script still says 'The repository is PUBLIC'"
  grep -nE "The repository is PUBLIC" "$SCRIPT" | sed 's/^/       /'
else
  ok "no 'The repository is PUBLIC' claim"
fi

# Every remaining mention of "repository is public" must be inside a
# quoted historical block: the line must carry an opening quote.
UNQUOTED=0
while IFS= read -r l; do
  [ -n "$l" ] || continue
  linetext="$(sed -n "${l}p" "$SCRIPT")"
  case "$linetext" in
    *'"'*) : ;;   # the line opens the quotation -> historical, fine
    *)
      echo "  FAIL line $l: 'repository is public' is not marked as a quotation"
      echo "$linetext" | sed 's/^/       /'
      UNQUOTED=1
      ;;
  esac
done < <(grep -nE "repository is public" "$SCRIPT" | cut -d: -f1)

if [ "$UNQUOTED" -eq 0 ]; then
  ok "every 'repository is public' mention is a marked quotation of the old text"
else
  FAILED=$((FAILED+1))
fi

echo
echo "=== 2. the fetch must be able to carry a credential ==="
check "the script reads GUSTALE_REBUILD_TOKEN" \
  'grep -q "GUSTALE_REBUILD_TOKEN" "$SCRIPT"'
check "the token is passed as an http.extraheader" \
  'grep -q "http.https://github.com/.extraheader" "$SCRIPT"'
check "the extraheader uses the x-access-token form" \
  'grep -q "x-access-token:%s" "$SCRIPT"'

echo
echo "=== 3. the credential must not be able to persist ==="
check "the credential helper stays disabled for the fetch" \
  'grep -qE "git -c credential.helper=" "$SCRIPT"'
check "GIT_TERMINAL_PROMPT=0 is set" \
  'grep -q "GIT_TERMINAL_PROMPT=0" "$SCRIPT"'
check "GIT_ASKPASS is set" \
  'grep -q "GIT_ASKPASS=" "$SCRIPT"'
# The token must NOT be baked into the remote URL.
check "the token is NOT put into the remote URL" \
  '! grep -qE "remote set-url origin .*\\\$\{?GUSTALE_REBUILD_TOKEN" "$SCRIPT"'
check "the remote URL is a plain https URL with no credential" \
  '! grep -qE "remote set-url origin https://[^ ]*@" "$SCRIPT"'

echo
echo "=== 4. a fetch failure must still fail closed ==="
check "the fetch failure aborts the run" \
  'grep -q "ERROR: git fetch failed — ABORTING" "$SCRIPT"'
check "the failure message explains the private-repo cause" \
  'grep -q "an anonymous fetch CANNOT succeed" "$SCRIPT"'

echo
echo "=== 5. bash syntax ==="
if bash -n "$SCRIPT" 2>/dev/null; then
  ok "the script parses"
else
  bad "the script has a syntax error"
fi

echo
if [ "$FAILED" -gt 0 ]; then
  echo "FAILED: $FAILED of $((PASSED+FAILED))"
  exit 1
fi
echo "ALL PASS ($PASSED checks)"
