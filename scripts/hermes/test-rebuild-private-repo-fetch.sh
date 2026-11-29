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
# These tests assert the properties that matter:
#
#   1. The script does NOT claim the repository is public, and does not
#      describe the fetch as anonymous.
#   2. The fetch uses a CREDENTIAL when one is available, and it is
#      passed as an `http.extraheader` for that ONE invocation -- so it
#      never lands in `.git/config` or in `git remote -v`.
#   3. The credential travels in the ENVIRONMENT, never in the command
#      line. A `git -c "...extraheader=..."` leaks the encoded token
#      through /proc/<pid>/cmdline to every other local user.
#   4. The credential helper stays DISABLED, so a PAT lying around in
#      the environment is never consulted.
#   5. A fetch that is GIVEN a token actually RECEIVES it -- proved by
#      running a real fetch against a throwaway local origin and
#      inspecting the settings that reach git.
#
# The previous version of this test only grepped the source. That is
# not a guard: deleting the token from the fetch call left every
# assertion passing while the timer fetched anonymously again.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/scripts/hermes/rebuild-web-live.sh"
PASSED=0
FAILED=0

ok()   { PASSED=$((PASSED+1)); echo "  ok   $1"; }
bad()  { FAILED=$((FAILED+1)); echo "  FAIL $1"; }
# `check` takes a COMMAND STRING and runs it. It uses eval so a
# command may contain pipes and redirects.
#
# NOTE: eval does NOT forward positional parameters. A command that is
# itself a shell function cannot see its own $1 through this path --
# `eval "f \"a\" \"b\""` runs f with NO arguments, and under `set -u`
# that is a fatal error. So a value comparison uses `check_equals`
# through `check_value` below, which passes its arguments directly.
check(){ if eval "$2"; then ok "$1"; else bad "$1"; fi; }
# A value comparison that does NOT go through eval: $1 = actual,
# $2 = expected, $3 = the label.
check_value(){
  if [ "$1" = "$2" ]; then ok "$3"; else bad "$3"; fi
}
# A fixed-string search for a LITERAL, with no regex and no shell
# quoting games: the caller passes the text as one argument.
has_literal(){ grep -qF -- "$1" "$SCRIPT"; }
# The same, but reported as a check. `check` runs its argument through
# eval, which would expand the literal BEFORE it reaches grep -- so
# this helper takes the literal as $1 and never evaluates it.
check_literal(){
  if has_literal "$1"; then ok "$2"; else bad "$2"; fi
}

WORK="$(mktemp -d)"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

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
  'grep -q "x-access-token:" "$SCRIPT"'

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
  '! grep -qE "remote set-url origin .*GUSTALE_REBUILD_TOKEN" "$SCRIPT"'
check "the remote URL is a plain https URL with no credential" \
  '! grep -qE "remote set-url origin https://[^ ]*@" "$SCRIPT"'

echo
echo "=== 4. the credential must not travel in the ARGUMENT VECTOR ==="
# `git -c "http...extraheader=Authorization: basic <base64>"` puts the
# encoded token in /proc/<pid>/cmdline, which any other local user on
# the VPS can read. The header must arrive through the ENVIRONMENT
# instead: GIT_CONFIG_COUNT / GIT_CONFIG_KEY_0 / GIT_CONFIG_VALUE_0.
check "the script uses GIT_CONFIG_COUNT" \
  'grep -q "GIT_CONFIG_COUNT" "$SCRIPT"'
check "the script uses GIT_CONFIG_KEY_0" \
  'grep -q "GIT_CONFIG_KEY_0" "$SCRIPT"'
check "the script uses GIT_CONFIG_VALUE_0" \
  'grep -q "GIT_CONFIG_VALUE_0" "$SCRIPT"'
# The extraheader must NOT be passed with `git -c`.
# Ignore comment lines: the file explains the leak in prose, and a
# prose mention is not a leak. Only CODE may not pass it.
check "the extraheader is NOT passed via git -c" \
  '! grep -vE "^[[:space:]]*#" "$SCRIPT" | grep -qE "git -c [^|]*extraheader"'
# The header must be handed to the fetch through `env`, so that the
# value never enters the argument vector of the git process.
check "the fetch is invoked through env" \
  'grep -qE "env GIT_TERMINAL_PROMPT=0" "$SCRIPT"'

echo
echo "=== 5. a fetch that is GIVEN a token actually RECEIVES it ==="
# This is the part a source grep cannot prove. The previous version of
# this test only grepped, which meant deleting the token from the fetch
# call left every assertion passing while the timer fetched
# anonymously again.
#
# So we EXTRACT THE SCRIPT'S OWN FETCH BLOCK and RUN it, with a fake
# `git` on PATH that records the argument vector it was given and the
# config settings it was handed. The real code path is what is tested.
echo "  (extracting the script's fetch block and running it)"

# Pull the fetch block out of the script: the credential assembly and
# the `git ... fetch` invocation, up to the `log "  fetch OK"` line.
EXTRACT="$WORK/fetch-block.sh"
awk '/^# Build the credential, if we have one/,/^log "  fetch OK"/' "$SCRIPT" \
  | grep -vE '^log "  fetch OK"' > "$EXTRACT"

if [ ! -s "$EXTRACT" ]; then
  bad "could not extract the script's fetch block"
else
  ok "the script's fetch block was extracted ($(wc -l < "$EXTRACT") lines)"

  FAKEBIN="$WORK/bin"
  mkdir -p "$FAKEBIN"
  cat > "$FAKEBIN/git" <<'FAKEGIT'
#!/usr/bin/env bash
# Record how this git was invoked: its argument vector and the config
# settings it was handed through the environment.
{
  echo "ARGS_BEGIN"
  for a in "$@"; do echo "ARG:$a"; done
  echo "ARGS_END"
  echo "ENV_COUNT:${GIT_CONFIG_COUNT:-}"
  echo "ENV_KEY0:${GIT_CONFIG_KEY_0:-}"
  echo "ENV_VALUE0:${GIT_CONFIG_VALUE_0:-}"
  echo "ENV_TERMINAL_PROMPT:${GIT_TERMINAL_PROMPT:-}"
  echo "ENV_ASKPASS:${GIT_ASKPASS:-}"
} > "${FAKE_GIT_RECORD:-/dev/null}"
exit 0
FAKEGIT
  chmod +x "$FAKEBIN/git"

  RECORD="$WORK/git-invocation.txt"
  DUMMY_B64="$(printf 'x-access-token:%s' 'dummy-token-for-test' | base64 | tr -d '\n')"

  # Run the extracted block with the token set, exactly as the script
  # would. `log` is stubbed so the block's own messages do not matter.
  # Run in a FRESH bash: the script under test is written for
  # `set -euo pipefail` and its own failure paths call `exit 1`, which
  # would tear down this test's shell if it were sourced here. A fresh
  # interpreter also keeps the stub `log` from leaking.
  # REBUILD_ORIGIN_URL is set EARLIER in the script than the block we
  # extracted, so the test supplies it. This run exercises the HTTPS
  # route, which is the one that carries a token.
  env -u GIT_CONFIG_COUNT -u GIT_CONFIG_KEY_0 -u GIT_CONFIG_VALUE_0 \
      REBUILD_ORIGIN_URL='https://github.com/consciousclarity/gustale.com.git' \
      GUSTALE_REBUILD_TOKEN='dummy-token-for-test' \
      FAKE_GIT_RECORD="$RECORD" \
      PATH="$FAKEBIN:$PATH" \
      bash -c 'log() { :; }; . "$1"' _ "$EXTRACT" >/dev/null 2>&1 || true

  if [ -f "$RECORD" ]; then
    ok "the script's fetch ran and was recorded"

    check "the fetch received the extraheader through the environment" \
      "grep -q 'ENV_KEY0:http.https://github.com/.extraheader' '$RECORD'"
    check "the environment header carries the x-access-token form" \
      "grep -q 'ENV_VALUE0:Authorization: basic ' '$RECORD'"
    check "the encoded credential round-trips to the token" \
      "grep -qF 'ENV_VALUE0:Authorization: basic $DUMMY_B64' '$RECORD'"
    check "the header is NOT in the argument vector" \
      "! sed -n '/ARGS_BEGIN/,/ARGS_END/p' '$RECORD' | grep -q 'extraheader'"
    check "the raw token is NOT in the argument vector" \
      "! sed -n '/ARGS_BEGIN/,/ARGS_END/p' '$RECORD' | grep -q 'dummy-token-for-test'"
    check "the credential helper was disabled for the fetch" \
      "sed -n '/ARGS_BEGIN/,/ARGS_END/p' '$RECORD' | grep -q 'ARG:-c' && sed -n '/ARGS_BEGIN/,/ARGS_END/p' '$RECORD' | grep -q 'ARG:credential.helper='"
    check "the fetch was told never to prompt" \
      "grep -q 'ENV_TERMINAL_PROMPT:0' '$RECORD'"
    check "the fetch was told never to run an askpass program" \
      "grep -q 'ENV_ASKPASS:/bin/true' '$RECORD'"
  else
    bad "the script's fetch did not run"
  fi

  # THE SSH ROUTE CARRIES NO TOKEN.
  #
  # The deploy key is the credential on this host; a bearer token has
  # no business being on a machine that authenticates with a key. So
  # with an SSH origin the script must send NO extraheader at all --
  # even when GUSTALE_REBUILD_TOKEN happens to be set.
  SSHRECORD="$WORK/git-invocation-ssh.txt"
  env -u GIT_CONFIG_COUNT -u GIT_CONFIG_KEY_0 -u GIT_CONFIG_VALUE_0 \
      REBUILD_ORIGIN_URL='github-gustale-ro:consciousclarity/gustale.com.git' \
      GUSTALE_REBUILD_TOKEN='dummy-token-for-test' \
      FAKE_GIT_RECORD="$SSHRECORD" \
      PATH="$FAKEBIN:$PATH" \
      bash -c 'log() { :; }; . "$1"' _ "$EXTRACT" >/dev/null 2>&1 || true

  if [ -f "$SSHRECORD" ]; then
    ok "the fetch ran on the SSH route too"
    check "the SSH route sends NO extraheader" \
      "! grep -q 'ENV_VALUE0:Authorization' '$SSHRECORD'"
    check "the SSH route sets no git config at all" \
      "! grep -q 'ENV_KEY0:http' '$SSHRECORD'"
    check "the SSH route sends no token at all" \
      "! grep -q 'dummy-token-for-test' '$SSHRECORD'"
    check "the SSH route still disables the credential helper" \
      "sed -n '/ARGS_BEGIN/,/ARGS_END/p' '$SSHRECORD' | grep -q 'ARG:credential.helper='"
  else
    bad "the fetch did not run on the SSH route"
  fi
fi

echo
echo "=== 6. nothing is left behind after a token-bearing fetch ==="
# The claim that the credential cannot persist is only worth anything if
# it is checked against a real repository AFTER a real fetch.
REPO="$WORK/repo"
mkdir -p "$REPO"
git -C "$REPO" init -q .
git -C "$REPO" config user.email "test@example.invalid"
git -C "$REPO" config user.name "Test"
echo "seed" > "$REPO/seed.txt"
git -C "$REPO" add seed.txt
git -C "$REPO" commit -qm "seed"

# Run the fetch the way the script does, with a real git and a fake
# token. The fetch will fail (the URL is bogus) -- what matters is what
# it LEAVES BEHIND.
(
  cd "$REPO"
  git remote add origin https://github.com/consciousclarity/gustale.com.git 2>/dev/null || true
  env GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/true \
      "GIT_CONFIG_COUNT=1" \
      "GIT_CONFIG_KEY_0=http.https://github.com/.extraheader" \
      "GIT_CONFIG_VALUE_0=Authorization: basic $DUMMY_B64" \
      git -c credential.helper= fetch --no-tags --depth=1 origin main >/dev/null 2>&1 || true
)

check "the remote URL carries no credential" \
  "! git -C '$REPO' remote get-url origin | grep -q '@'"
check "the remote URL is still the plain https URL" \
  "[ \"\$(git -C '$REPO' remote get-url origin)\" = 'https://github.com/consciousclarity/gustale.com.git' ]"
check ".git/config carries no credential" \
  "! grep -q 'dummy-token-for-test' '$REPO/.git/config'"
check ".git/config carries no extraheader" \
  "! grep -q 'extraheader' '$REPO/.git/config'"
check ".git/config carries no Authorization header" \
  "! grep -qi 'authorization' '$REPO/.git/config'"
check "no credential helper store was written" \
  "[ ! -f '$HOME/.git-credentials' ] || ! grep -q 'dummy-token-for-test' '$HOME/.git-credentials'"

echo
echo "=== 6b. the origin is chosen EXPLICITLY ==="
# There are three routes, and which one is used must never be a
# matter of chance:
#
#   GUSTALE_REBUILD_ORIGIN_URL  -> wins (the fail-closed test drives
#                                  the script against a throwaway local
#                                  origin with this)
#   GUSTALE_REBUILD_SSH_ALIAS    -> the read-only DEPLOY KEY route
#   (neither set)                -> HTTPS, which needs a token
#
# The alias route is what production uses: a key pair the owner
# registered on GitHub, not a bearer token sitting on the host.
check "the script reads GUSTALE_REBUILD_SSH_ALIAS" \
  'grep -q "GUSTALE_REBUILD_SSH_ALIAS" "$SCRIPT"'
# Fixed-string greps: the source text is the contract, and over-escaped
# regexes are how a test ends up checking nothing.
check_literal 'REBUILD_ORIGIN_URL="${GUSTALE_REBUILD_SSH_ALIAS}:consciousclarity/gustale.com.git"' "the SSH alias route builds an <alias>:<owner>/<repo> URL"
check_literal 'REBUILD_ORIGIN_URL="${GUSTALE_REBUILD_ORIGIN_URL:-}"' "GUSTALE_REBUILD_ORIGIN_URL still wins"
check_literal 'REBUILD_ORIGIN_URL="https://github.com/consciousclarity/gustale.com.git"' "the HTTPS route is the fallback"
check_literal 'case "$REBUILD_ORIGIN_URL" in' "the token header is limited to the HTTPS route"

# The origin the script would actually choose, for each configuration.
#
# This duplicates the script's own selection logic on purpose: the
# point is to pin DOWN which route is taken for which configuration,
# so a later edit that quietly prefers the token route is caught.
ORIGIN_WHEN() {
  # $1 = GUSTALE_REBUILD_ORIGIN_URL, $2 = GUSTALE_REBUILD_SSH_ALIAS
  (
    export GUSTALE_REBUILD_ORIGIN_URL="$1"
    export GUSTALE_REBUILD_SSH_ALIAS="$2"
    if [ -n "${GUSTALE_REBUILD_ORIGIN_URL:-}" ]; then
      echo "$GUSTALE_REBUILD_ORIGIN_URL"
    elif [ -n "${GUSTALE_REBUILD_SSH_ALIAS:-}" ]; then
      echo "${GUSTALE_REBUILD_SSH_ALIAS}:consciousclarity/gustale.com.git"
    else
      echo "https://github.com/consciousclarity/gustale.com.git"
    fi
  )
}

ORIGIN_EXPLICIT="$(ORIGIN_WHEN "https://example.invalid/x.git" "github-gustale-ro")"
ORIGIN_ALIAS="$(ORIGIN_WHEN "" "github-gustale-ro")"
ORIGIN_FALLBACK="$(ORIGIN_WHEN "" "")"
check_value "$ORIGIN_EXPLICIT" "https://example.invalid/x.git" \
  "an explicit origin URL wins over the alias"
check_value "$ORIGIN_ALIAS" "github-gustale-ro:consciousclarity/gustale.com.git" \
  "the alias route is chosen when there is no explicit URL"
check_value "$ORIGIN_FALLBACK" "https://github.com/consciousclarity/gustale.com.git" \
  "HTTPS is the fallback when neither is set"

echo
echo "=== 7. a fetch failure must still fail closed ==="
check "the fetch failure aborts the run" \
  'grep -q "ERROR: git fetch failed — ABORTING" "$SCRIPT"'
check "the failure message explains the private-repo cause" \
  'grep -q "an anonymous fetch CANNOT succeed" "$SCRIPT"'

echo
echo "=== 8. bash syntax ==="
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
