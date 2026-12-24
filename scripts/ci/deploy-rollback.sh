#!/usr/bin/env bash
# Keep the previous container until the new one is proven, and put it
# back when a deploy fails. Sourced by the deploy step in ci.yml.
#
# WHAT WENT WRONG WITHOUT IT. The deploy did `docker stop`, `docker rm`,
# `docker run`. Between the `rm` and a healthy new container there was
# nothing to go back to: an image that would not start left the site or
# the API down until a person rebuilt the old one by hand. A failure
# after the API swap also left a new API behind an old web build.
#
# HOW IT WORKS
#   keep_previous NAME   stop NAME and rename it to NAME-previous
#   rollback_swapped     put back every container this run replaced
#   wait_healthy NAME    poll until `running healthy`, or fail
#   commit_swapped       the new containers are proven: nothing to undo
#
# The old container is stopped, not left running: both use the same host
# port, so they cannot run side by side.
#
# NAME-previous STAYS after a successful deploy, stopped, until the next
# one. It costs one image on disk and it is the manual way back:
#
#   docker rm -f gustale-api \
#     && docker rename gustale-api-previous gustale-api \
#     && docker start gustale-api
#
# It never restarts by itself: Docker does not bring back a container
# that was stopped by hand under `--restart unless-stopped`.
#
# This does not touch the database. Migrations are applied by hand
# (docs/RULES.md), so a rollback here never crosses a schema change that
# the deploy itself made.

_SWAPPED=()

_exists() { docker inspect "$1" >/dev/null 2>&1; }
_running() { [ "$(docker inspect --format='{{.State.Running}}' "$1" 2>/dev/null || echo false)" = "true" ]; }

keep_previous() {
  local name="$1" prev="$1-previous"
  _exists "$name" || return 0

  # A deploy killed halfway can leave a dead NAME beside a good
  # NAME-previous. The good one is the one to keep.
  if _exists "$prev"; then
    if _running "$name"; then
      docker rm -f "$prev" >/dev/null
    else
      echo "  $name is not running and $prev exists: keeping $prev as the way back"
      _SWAPPED=("$name" ${_SWAPPED[@]+"${_SWAPPED[@]}"})
      docker rm -f "$name" >/dev/null
      return 0
    fi
  fi

  # Recorded BEFORE the stop, so a failure between the stop and the
  # rename is rolled back too. Newest first: undone in reverse order.
  _SWAPPED=("$name" ${_SWAPPED[@]+"${_SWAPPED[@]}"})
  docker stop "$name" >/dev/null
  docker rename "$name" "$prev"
}

wait_healthy() {
  local name="$1" polls="${2:-30}" status="missing" i
  for ((i = 1; i <= polls; i++)); do
    status=$(docker inspect --format='{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$name" 2>/dev/null || echo "missing")
    if [ "$status" = "running healthy" ]; then
      echo "  $name is running+healthy after $i poll(s)"
      return 0
    fi
    sleep "${ROLLBACK_POLL_SECONDS:-2}"
  done
  echo "  $name is not healthy after $polls polls (last status: $status)"
  return 1
}

commit_swapped() { _SWAPPED=(); }

rollback_swapped() {
  local name prev failed=0
  if [ "${#_SWAPPED[@]}" -eq 0 ]; then
    echo "--- Rollback: this run replaced no container ---"
    return 0
  fi
  echo "--- Rollback: putting back ${_SWAPPED[*]} ---"
  for name in "${_SWAPPED[@]}"; do
    prev="$name-previous"
    if _exists "$prev"; then
      docker rm -f "$name" >/dev/null 2>&1 || true
      docker rename "$prev" "$name" || { echo "::error::could not rename $prev back to $name"; failed=1; continue; }
    fi
    # No NAME-previous means the run died before the rename: the old
    # container still has its own name and only needs starting.
    if docker start "$name" >/dev/null && wait_healthy "$name"; then
      echo "  rolled back $name to $(docker inspect --format='{{.Config.Image}}' "$name" 2>/dev/null || echo '?')"
    else
      echo "::error::ROLLBACK FAILED for $name -- it needs a person"
      failed=1
    fi
  done
  _SWAPPED=()
  return "$failed"
}
