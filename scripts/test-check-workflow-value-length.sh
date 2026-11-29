#!/usr/bin/env bash
# Test the workflow-value-length guard.
#
# The guard must FAIL on a value that carries an expression and is over
# the limit -- that is the bug that made PR #347's workflow invalid, with
# zero jobs in the run.
#
# It must PASS on:
#   * a long value with NO expression (GitHub does not limit those), and
#   * a short value that carries an expression, and
#   * a long value that carries an expression but is under the limit.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHECK="$ROOT/scripts/check-workflow-value-length.py"
PY="${PYTHON:-python3}"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/.github/workflows"

# python3 with PyYAML is required; skip cleanly if it is missing.
if ! "$PY" -c "import yaml" >/dev/null 2>&1; then
  echo "SKIP: PyYAML not available for '$PY'"
  exit 0
fi

run_guard() {
  # Run the guard with WORK as cwd, so it sees WORK/.github/workflows.
  (cd "$WORK" && "$PY" "$CHECK" >/dev/null 2>&1) && echo 0 || echo $?
}

expect() {
  local want="$1" got="$2" label="$3"
  if [ "$want" = "$got" ]; then
    echo "  ok   $label"
  else
    echo "  FAIL $label (expected exit $want, got $got)"
    exit 1
  fi
}

echo "1. an expression-bearing value over the limit must FAIL"
python3 - "$WORK/.github/workflows/big.yml" <<'PYEOF'
import sys
path = sys.argv[1]
head = "name: t\non: push\njobs:\n  j:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: |\n"
body = "          echo '${{ github.sha }}'\n"
pad = "          # padding padding padding padding padding padding padding\n"
with open(path, "w") as fh:
    fh.write(head)
    fh.write(body)
    for _ in range(400):
        fh.write(pad)
PYEOF
expect 1 "$(run_guard)" "expression-bearing value over the limit"

echo "2. a long value with NO expression must PASS"
rm -f "$WORK/.github/workflows/big.yml"
python3 - "$WORK/.github/workflows/long-no-expr.yml" <<'PYEOF'
import sys
path = sys.argv[1]
head = "name: t\non: push\njobs:\n  j:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: |\n"
pad = "          # padding padding padding padding padding padding padding\n"
with open(path, "w") as fh:
    fh.write(head)
    for _ in range(400):
        fh.write(pad)
PYEOF
expect 0 "$(run_guard)" "long value with no expression"

echo "3. a short expression-bearing value must PASS"
rm -f "$WORK/.github/workflows/long-no-expr.yml"
cat > "$WORK/.github/workflows/short.yml" <<'EOF'
name: t
on: push
jobs:
  j:
    runs-on: ubuntu-24.04
    steps:
      - run: echo "${{ github.sha }}"
EOF
expect 0 "$(run_guard)" "short expression-bearing value"

echo "4. an expression-bearing value just under the limit must PASS"
rm -f "$WORK/.github/workflows/short.yml"
python3 - "$WORK/.github/workflows/under.yml" <<'PYEOF'
import sys
path = sys.argv[1]
head = "name: t\non: push\njobs:\n  j:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: |\n"
body = "          echo '${{ github.sha }}'\n"
pad = "          # pad\n"
with open(path, "w") as fh:
    fh.write(head)
    fh.write(body)
    # ~19,000 characters total, under the 20,000 guard threshold.
    fh.write(pad * 1100)
PYEOF
expect 0 "$(run_guard)" "expression-bearing value under the limit"

echo "5. the repository's own workflows must PASS"
rm -f "$WORK/.github/workflows/under.yml"
(cd "$ROOT" && "$PY" "$CHECK" >/dev/null) && rc=0 || rc=$?
expect 0 "$rc" "the repo's real workflows"

echo "ALL PASS"
