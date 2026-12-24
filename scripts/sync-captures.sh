#!/usr/bin/env bash
# Fill docs/research-pilot-phase5/<slug>-captures/ from the PRIVATE
# state repo (Rule 13). The folder is gitignored here: this repo is
# public, and a capture is a full copy of someone else's web page.
#
#   bash scripts/sync-captures.sh            # every dish
#   bash scripts/sync-captures.sh ramen      # one dish
#
# Read-only against gustale-state: it fetches, it never pushes. New
# captures are added in a gustale-state clone and go in by a PR to
# `state`, like every other state change.
set -euo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
DEST="$REPO_ROOT/docs/research-pilot-phase5"
STATE_URL="${GUSTALE_STATE_URL:-https://github.com/consciousclarity/gustale-state.git}"
STATE_REF="${GUSTALE_STATE_REF:-state}"
SLUG="${1:-}"

cd "$REPO_ROOT"
if ! git fetch --quiet "$STATE_URL" "$STATE_REF"; then
  echo "sync-captures: cannot fetch $STATE_URL ($STATE_REF)." >&2
  echo "  The repo is private: use a credential (deploy key or token)." >&2
  exit 1
fi

if [[ -n "$SLUG" ]]; then
  path="captures/${SLUG}-captures"
else
  path="captures"
fi
if ! git cat-file -e "FETCH_HEAD:$path" 2>/dev/null; then
  echo "sync-captures: $path is not in gustale-state $STATE_REF." >&2
  exit 1
fi

# Extract into the gitignored folder without touching this repo's
# index: `git archive` writes a tar, never a checkout.
mkdir -p "$DEST"
git archive FETCH_HEAD "$path" | tar -x -C "$DEST" --strip-components=1 \
  --exclude='captures/README.md'

count=$(git ls-tree -r --name-only FETCH_HEAD "$path" | grep -c -- '-captures/' || true)
python3 "$REPO_ROOT/scripts/capture-manifest.py" --verify
echo "sync-captures: $count file(s) from gustale-state $STATE_REF -> docs/research-pilot-phase5/"
