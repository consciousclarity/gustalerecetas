#!/usr/bin/env bash
# Check the programs that receive the server's SSH key.
#
# appleboy/ssh-action and scp-action are pinned to a commit, but each one
# DOWNLOADS a program at run time (drone-ssh, drone-scp) and hands it the
# key without checking it. A replaced release file would get the key even
# with the action pinned. So each job that uses them runs this first: it
# downloads the same files and stops unless the sha256 is the one below.
#
# For ssh-action it also puts the checked file where the action looks for
# an existing copy, so the action does not download again. scp-action
# always downloads; there the check only proves the file was right a
# moment earlier.
#
# TO UPDATE: change `version:` in the workflows and the line here in the
# same PR. scripts/ci/check-action-pins.py fails when they differ.
set -euo pipefail

SSH_VERSION="1.8.2"
SSH_SHA256="1e10a9972eef167d9ddbc39e1ba80f7d44a011b4a6bc4f6149434154d9b6bb24"
SCP_VERSION="1.8.0"
SCP_SHA256="05bed7f47f57fffadfa9c3e53ef5b203cb66b1bc83751e261246584c59ed7649"

# Where the runner unpacks actions: <work>/_actions/<owner>/<repo>/<ref>/
ACTIONS_DIR="${ACTIONS_DIR:-${RUNNER_WORKSPACE:-/nonexistent}/../_actions}"
BASE="${RELEASE_BASE:-https://github.com/appleboy}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

fetch() { # tool version sha256
  local file="$1-$2-linux-amd64"
  curl -fsSL --retry 5 --retry-all-errors --max-time 120 "$BASE/$1/releases/download/v$2/$file" -o "$work/$file"
  if ! echo "$3  $work/$file" | sha256sum --check --status; then
    echo "::error::$file is not the file we checked (sha256 $(sha256sum "$work/$file" | cut -d' ' -f1)). The SSH key was NOT handed to it."
    exit 1
  fi
  echo "  ok  $file"
}

fetch drone-ssh "$SSH_VERSION" "$SSH_SHA256"
fetch drone-scp "$SCP_VERSION" "$SCP_SHA256"

placed=0
for dir in "$ACTIONS_DIR"/appleboy/ssh-action/*/; do
  [ -f "$dir/entrypoint.sh" ] || continue
  install -m 0755 "$work/drone-ssh-$SSH_VERSION-linux-amd64" "$dir/"
  placed=1
done
if [ "$placed" = 1 ]; then
  echo "  ssh-action will use the checked copy"
else
  echo "::notice::ssh-action was not found under $ACTIONS_DIR; it will download its own copy of the file just checked"
fi
