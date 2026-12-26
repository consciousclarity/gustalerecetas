#!/usr/bin/env bash
# After a deploy, WARN if the server's rebuild copies have drifted.
#
# WHY THIS IS A WARNING AND NOT A CHECK
# -------------------------------------
# `scripts/hermes/check-rebuild-script-drift.sh` already exists, and it
# already says exactly WHICH deployed file differs from its source and
# HOW to fix it. What it does not do is run itself.
#
# The rebuild timer does not run the repo's scripts. It runs COPIES in
# /home/deploy/gustale-rebuild, put there by
# scripts/hermes/install-rebuild-timer.sh, which somebody has to run by
# hand after a change. A copy made before a change is indistinguishable
# from a copy made after it, until the behaviour differs.
#
# That is not hypothetical. PR #408 taught rebuild-web-live.sh to read
# GET /api/content-version, so the timer could see a DEPTH write. The
# change landed in the repo on 2026-12-05; the deployed copy was last
# written on 2026-11-29. The timer ran the old, blind version for eight
# days, every deploy reported success, and the only symptom was a dish
# page whose History said "No dated history is available yet" while the
# API already had seven dated beats.
#
# So this runs the check after each deploy and puts the answer where a
# human will see it: the CI summary.
#
# WHAT IT DOES NOT DO
# -------------------
#   * it installs NOTHING -- no file is copied, no unit is reloaded;
#   * it never fails the job: every path ends in `exit 0`, so a drift
#     warning can never turn a good deploy red;
#   * it needs no privileges: the deployed files are world-readable.
#
# The fix itself stays a human's decision, because installing over a
# deployed copy is a change to what the timer runs.
#
# ENVIRONMENT
# -----------
#   GUSTALE_SSH_HOST, GUSTALE_SSH_USER, GUSTALE_SSH_KEY   the deploy's own
#   GUSTALE_DRIFT_CHECK   the server-side script (default below)
#   GITHUB_STEP_SUMMARY   written when set; otherwise the log only

set -uo pipefail

SUMMARY="${GITHUB_STEP_SUMMARY:-}"
REMOTE_CHECK="${GUSTALE_DRIFT_CHECK:-/home/deploy/gustale-build/scripts/hermes/check-rebuild-script-drift.sh}"

# Everything goes to the log, and to the summary when there is one.
say() {
  printf '%s\n' "$*"
  if [ -n "$SUMMARY" ]; then
    printf '%s\n' "$*" >> "$SUMMARY"
  fi
  return 0
}

say ""
say "## Rebuild script drift"

if [ -z "${GUSTALE_SSH_HOST:-}" ] || [ -z "${GUSTALE_SSH_USER:-}" ] || [ -z "${GUSTALE_SSH_KEY:-}" ]; then
  say ""
  say "Not checked: this step was not given the deploy's SSH host, user or key."
  say "This is a warning only -- the deploy is not affected."
  exit 0
fi

KEYFILE="$(mktemp)"
cleanup() { rm -f "$KEYFILE"; }
trap cleanup EXIT
printf '%s\n' "$GUSTALE_SSH_KEY" > "$KEYFILE"
chmod 600 "$KEYFILE"

# BatchMode: never prompt for a password. accept-new: the runner has
# never met this host, and refusing to connect would turn a warning into
# a failure. ConnectTimeout: a dead path must not hang the job.
OUTPUT="$(
  ssh -i "$KEYFILE" \
      -o BatchMode=yes \
      -o StrictHostKeyChecking=accept-new \
      -o ConnectTimeout=20 \
      "${GUSTALE_SSH_USER}@${GUSTALE_SSH_HOST}" \
      "bash '${REMOTE_CHECK}'" 2>&1
)"
RC=$?

case "$RC" in
  0)
    say ""
    say "In sync: every deployed rebuild artefact matches its source."
    ;;
  1)
    say ""
    say "### ⚠️ The deployed rebuild scripts have drifted"
    say ""
    say "The rebuild timer runs the DEPLOYED copies, not the repo, so it is"
    say "running code the repo no longer has. This step installs nothing."
    say ""
    say "To sync, run this yourself:"
    say ""
    say '```'
    say "sudo /home/deploy/gustale-build/scripts/hermes/install-rebuild-timer.sh"
    say '```'
    say ""
    say "Then verify: \`bash scripts/hermes/check-rebuild-script-drift.sh\`"
    say ""
    say "<details><summary>The drift report</summary>"
    say ""
    say '```'
    printf '%s\n' "$OUTPUT" >> "${SUMMARY:-/dev/null}"
    printf '%s\n' "$OUTPUT"
    say '```'
    say ""
    say "</details>"
    ;;
  2)
    say ""
    say "### ⚠️ The drift check could not compare every file"
    say ""
    say "A source or deployed file was missing, so the answer is incomplete."
    say "This is a warning only -- the deploy is not affected."
    say ""
    say '```'
    printf '%s\n' "$OUTPUT" >> "${SUMMARY:-/dev/null}"
    printf '%s\n' "$OUTPUT"
    say '```'
    ;;
  *)
    say ""
    say "Not checked: the drift check could not be reached (ssh exit $RC)."
    say "This is a warning only -- the deploy is not affected."
    say ""
    say '```'
    printf '%s\n' "$OUTPUT" >> "${SUMMARY:-/dev/null}"
    printf '%s\n' "$OUTPUT"
    say '```'
    ;;
esac

# Never fail. A warning that can fail a deploy is a check.
exit 0
