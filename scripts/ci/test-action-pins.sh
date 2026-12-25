#!/usr/bin/env bash
# Tests for check-action-pins.py and verify-ssh-clients.sh. No network.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fail=0
expect() { # name wanted-exit wanted-text command...
  local name="$1" want="$2" text="$3" out rc=0
  shift 3
  out="$("$@" 2>&1)" || rc=$?
  if [ "$rc" = "$want" ] && grep -qF -- "$text" <<<"$out"; then
    echo "  ok   $name"
  else
    echo "  FAIL $name (exit $rc, wanted $want with '$text')"
    echo "$out"
    fail=1
  fi
}

CI=.github/workflows/ci.yml
guard() { python3 scripts/ci/check-action-pins.py "$tmp/w.yml"; }
expect "the workflows are pinned" 0 "OK" python3 scripts/ci/check-action-pins.py
sed -E '0,/(ssh-action)@[0-9a-f]{40} # .*/s//\1@v1/' "$CI" >"$tmp/w.yml"
expect "a tag is refused" 1 "is not pinned to a commit" guard
sed -E 's/(login-action@[0-9a-f]{40}) # .*/\1/' "$CI" >"$tmp/w.yml"
expect "a pin without its version is refused" 1 "comment" guard
sed -E '0,/version: 1\.8\.2/s//version: 1.8.1/' "$CI" >"$tmp/w.yml"
expect "an unchecked program version is refused" 1 "must set \`version: 1.8.2\`" guard
grep -v 'run: bash scripts/ci/verify-ssh-clients.sh' "$CI" >"$tmp/w.yml"
expect "using the key before the check is refused" 1 "runs before" guard
sed "s/if: always() && steps.ssh_client.outcome == 'success'/if: always()/" "$CI" >"$tmp/w.yml"
expect "always() must not skip the check" 1 "runs after a failed SSH program check" guard

# A release whose file is not the one that was checked.
for t in "drone-ssh 1.8.2" "drone-scp 1.8.0"; do
  read -r tool v <<<"$t"
  mkdir -p "$tmp/rel/$tool/releases/download/v$v"
  echo "replaced" >"$tmp/rel/$tool/releases/download/v$v/$tool-$v-linux-amd64"
done
expect "a replaced program is refused" 1 "is not the file we checked" \
  env RELEASE_BASE="file://$tmp/rel" ACTIONS_DIR="$tmp/none" bash scripts/ci/verify-ssh-clients.sh

[ "$fail" = 0 ] && echo "ALL ACTION PIN TESTS PASSED"
exit "$fail"
